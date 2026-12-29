import { useEffect, useRef, useState } from 'react';
import { ApiError, NetworkError, type BookingDetails, type DaySchedule, type Slot, type TeamBooking, type VenueClient } from '@booking/contracts';
import { addDays, normalizeEgPhone, totalMinutes } from '@booking/core';
import { api } from './api';
import { messageOf, useAction, useNow, useOnline, useQuery } from './query';
import { readSnapshot, registerServiceWorker, saveSnapshot } from './offline';

export type LiveState = 'live' | 'polling' | 'offline';

/** جدول مباشر بـSSE. لو الاتصال قطع: تحديث كل 15 ثانية مع توضيح الحالة */
export function useLive(venueId: string | undefined, onChange: () => void): LiveState {
  const online = useOnline();
  const [connected, setConnected] = useState(true);
  const cb = useRef(onChange);
  useEffect(() => {
    cb.current = onChange;
  });
  useEffect(() => {
    if (!venueId || !online) return;
    const es = new EventSource(api.venue(venueId).eventsUrl);
    const up = () => {
      setConnected(true);
      cb.current();
    };
    es.addEventListener('ready', up);
    es.addEventListener('changed', () => cb.current());
    es.onerror = () => {
      setConnected(false);
      if (es.readyState === EventSource.CLOSED) cb.current();
    };
    return () => es.close();
  }, [venueId, online]);
  useEffect(() => {
    if (!venueId || !online || connected) return;
    const t = setInterval(() => cb.current(), 15_000);
    return () => clearInterval(t);
  }, [venueId, online, connected]);
  return !online ? 'offline' : connected ? 'live' : 'polling';
}

export function useSchedule(venueId: string | undefined) {
  const [date, setDate] = useState<string | null>(null);
  const q = useQuery(venueId ? `day:${venueId}:${date ?? 'today'}` : null, async () => {
    const v = api.venue(venueId!);
    const data = await v.day(date ?? undefined);
    // آخر نسخة من النهارده وبكرة تفضل على الجهاز
    if (data.date === data.today) {
      void v.day(addDays(data.today, 1)).then((next) => saveSnapshot(venueId!, data, next), () => {});
    }
    return data;
  });
  const live = useLive(venueId, q.reload);
  useEffect(registerServiceWorker, []);

  const offline = live === 'offline' || q.error instanceof NetworkError;
  let data: DaySchedule | undefined = q.data;
  let updatedAt: number | null = null;
  if (venueId && offline && typeof window !== 'undefined') {
    const snap = readSnapshot(venueId);
    const cached = snap?.days[date ?? snap.today];
    if (snap && cached) {
      data = cached;
      updatedAt = snap.savedAt;
    }
  }
  const now = useNow(data?.serverNow, 15_000);
  return {
    data, loading: q.loading && !data, error: q.error && !data ? messageOf(q.error) : '', reload: q.reload,
    live, offline, updatedAt, readOnly: offline, now,
    date: data?.date ?? date ?? '',
    setDate,
    goToday: () => setDate(null),
    move: (days: number) => data && setDate(addDays(data.date, days)),
  };
}
export type Schedule = ReturnType<typeof useSchedule>;

export const bookingsOf = (day: DaySchedule, staffId: string) => day.bookings.filter((b) => b.staffId === staffId);
export const isVisible = (b: TeamBooking) => b.status !== 'cancelled' && b.status !== 'expired';
export const staffName = (day: DaySchedule, id: string) => day.staff.find((s) => s.id === id)?.name ?? '';

/** حدود عرض الجدول: من أول شيفت أو حجز لآخر واحد */
export function dayBounds(day: DaySchedule) {
  const starts = [...day.staff.flatMap((s) => s.shifts.map((x) => Date.parse(x.start))), ...day.bookings.filter(isVisible).map((b) => Date.parse(b.startsAt))];
  const ends = [...day.staff.flatMap((s) => s.shifts.map((x) => Date.parse(x.end))), ...day.bookings.filter(isVisible).map((b) => Date.parse(b.endsAt))];
  if (!starts.length) return null;
  const hour = 3_600_000;
  const start = Math.floor(Math.min(...starts) / hour) * hour;
  const end = Math.ceil(Math.max(...ends) / hour) * hour;
  return { start, end, hours: Array.from({ length: (end - start) / hour + 1 }, (_, i) => start + i * hour) };
}

export function stageTimes(b: TeamBooking) {
  let t = Date.parse(b.startsAt);
  return b.stages.map((s) => {
    const at = t;
    t += s.minutes * 60_000;
    return { ...s, at };
  });
}

/** تفاصيل حجز وكل العمليات عليه */
export function useBookingPanel(venueId: string | undefined, id: string | null, version: unknown, onChanged: () => void) {
  const q = useQuery(venueId && id ? `booking:${venueId}:${id}` : null, () => api.venue(venueId!).booking(id!));
  const action = useAction();
  const { reload } = q;
  const { clear } = action;
  useEffect(() => {
    reload();
  }, [version, reload]);
  const [affected, setAffected] = useState<TeamBooking[]>([]);
  const [alternatives, setAlternatives] = useState<Slot[]>([]);
  const [moving, setMoving] = useState<{ date: string; staffId: string; start: string | null } | null>(null);
  useEffect(() => {
    setAffected([]);
    setAlternatives([]);
    setMoving(null);
    clear();
  }, [id, clear]);
  const booking: BookingDetails | undefined = q.data?.id === id ? q.data : undefined;

  const slots = useQuery(
    venueId && booking && moving ? `move:${booking.id}:${moving.date}:${moving.staffId}` : null,
    () => api.venue(venueId!).slots({ serviceId: booking!.serviceId, staffId: moving!.staffId, date: moving!.date, bookingId: booking!.id }),
  );

  const run = async <T,>(fn: (v: VenueClient) => Promise<T>, done: string) => {
    const r = await action.run(async () => {
      try {
        return await fn(api.venue(venueId!));
      } catch (e) {
        if (e instanceof ApiError) setAffected(e.details.affected ?? []);
        throw e;
      }
    }, done);
    if (r !== undefined) {
      setAffected([]);
      reload();
      onChanged();
    }
    return r;
  };

  return {
    booking,
    loading: q.loading && !booking,
    loadError: q.error && !booking ? messageOf(q.error) : '',
    busy: action.busy,
    error: action.message,
    success: action.success,
    affected,
    alternatives,
    act: (a: 'arrive' | 'complete' | 'no_show' | 'cancel' | 'undo') =>
      run((v) => v.action(id!, a), { arrive: 'اتسجل إنها وصلت', complete: 'اتسجل إنها خلصت', no_show: 'اتسجل إنها ما جتش', cancel: 'الحجز اتلغى', undo: 'اتراجعنا' }[a]),
    async deposit(body: { action: 'received' | 'refunded' | 'kept' } | { action: 'waive'; reason: string }) {
      const r = await run((v) => v.deposit(id!, body), body.action === 'received' ? 'اتأكد وصول العربون' : 'تم');
      if (r?.alternatives) setAlternatives(r.alternatives);
    },
    extend: (minutes: number) => run((v) => v.extend(id!, minutes), `المعاد اتمد ${minutes} دقيقة`),
    sent: (messageId: string) => run((v) => v.messageSent(messageId), 'اتعلّمت إنها اتبعتت'),
    move: {
      state: moving,
      open: () => booking && setMoving({ date: booking.businessDate, staffId: booking.staffId, start: null }),
      close: () => setMoving(null),
      set: (patch: Partial<{ date: string; staffId: string; start: string | null }>) => setMoving((m) => m && { ...m, start: null, ...patch }),
      slots: slots.data?.slots ?? [],
      loading: slots.loading,
      async submit() {
        if (!moving?.start) return;
        const r = await run((v) => v.reschedule(id!, { start: moving.start!, staffId: moving.staffId }), 'المعاد اتنقل');
        if (r) setMoving(null);
      },
    },
  };
}
export type BookingPanel = ReturnType<typeof useBookingPanel>;

/** حجز تليفون من نفس الجدول: خدمة، معاد، اسم، موبايل */
export function usePhoneBooking(venueId: string | undefined, day: DaySchedule | undefined, onDone: (b: TeamBooking) => void) {
  const [open, setOpen] = useState(false);
  const [serviceId, setServiceId] = useState('');
  const [staffId, setStaffId] = useState('any');
  const [date, setDate] = useState('');
  const [start, setStart] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [deposit, setDeposit] = useState<'wait' | 'received' | 'waive'>('wait');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const action = useAction();
  const service = day?.services.find((s) => s.id === serviceId);
  const slots = useQuery(
    venueId && open && serviceId && date ? `phone:${serviceId}:${staffId}:${date}` : null,
    () => api.venue(venueId!).slots({ serviceId, staffId, date }),
  );
  const keyRef = useRef({ sig: '', key: '' });
  return {
    open,
    show(prefill?: { staffId?: string }) {
      if (!day) return;
      setOpen(true);
      setServiceId(day.services[0]?.id ?? '');
      setStaffId(prefill?.staffId ?? 'any');
      setDate(day.date < day.today ? day.today : day.date);
      setStart(null);
      setName('');
      setPhone('');
      setDeposit('wait');
      setReason('');
      setProblem('');
      action.clear();
    },
    close: () => setOpen(false),
    services: day?.services ?? [],
    staff: day?.staff.filter((p) => service?.staffIds.includes(p.id)) ?? [],
    service,
    serviceId,
    setServiceId(v: string) {
      setServiceId(v);
      setStaffId('any');
      setStart(null);
    },
    staffId,
    setStaffId(v: string) {
      setStaffId(v);
      setStart(null);
    },
    date,
    setDate(v: string) {
      setDate(v);
      setStart(null);
    },
    slots: slots.data?.slots ?? [],
    loading: slots.loading,
    start, setStart, name, setName, phone, setPhone, deposit, setDeposit, reason, setReason,
    busy: action.busy,
    error: problem || action.message,
    async submit() {
      const issue = !start ? 'اختاري المعاد' : name.trim().length < 2 ? 'اكتبي اسم العميلة' : !normalizeEgPhone(phone) ? 'رقم الموبايل مش صحيح'
        : service && service.deposit > 0 && deposit === 'waive' && reason.trim().length < 3 ? 'اكتبي سبب الإعفاء' : '';
      setProblem(issue);
      if (issue) return;
      const body = {
        serviceId, staffId, start: start!, name: name.trim(), phone,
        ...(service!.deposit > 0 && deposit === 'waive' ? { waiveReason: reason.trim() } : {}),
        ...(service!.deposit > 0 && deposit === 'received' ? { depositReceived: true } : {}),
      };
      const sig = JSON.stringify(body);
      if (keyRef.current.sig !== sig) keyRef.current = { sig, key: crypto.randomUUID() };
      const r = await action.run(async () => {
        try {
          return await api.venue(venueId!).createBooking(body, keyRef.current.key);
        } catch (e) {
          if (e instanceof ApiError && e.code === 'slot_taken') {
            setStart(null);
            slots.reload();
          }
          throw e;
        }
      });
      if (r) {
        setOpen(false);
        onDone(r);
      }
    },
  };
}
export type PhoneBooking = ReturnType<typeof usePhoneBooking>;

export function useDeposits(venueId: string | undefined) {
  const q = useQuery(venueId ? `deposits:${venueId}` : null, () => api.venue(venueId!).deposits());
  const live = useLive(venueId, q.reload);
  const action = useAction();
  return {
    items: q.data?.items, loading: q.loading && !q.data, error: q.error ? messageOf(q.error) : '', live,
    busy: action.busy, actionError: action.message, success: action.success,
    async resolve(id: string, a: 'received' | 'refunded' | 'kept') {
      const r = await action.run(() => api.venue(venueId!).deposit(id, { action: a }), a === 'received' ? 'اتأكد وصول العربون' : 'تم');
      if (r) q.reload();
    },
  };
}

export function useTimeOff(venueId: string | undefined) {
  const q = useQuery(venueId ? `timeoff:${venueId}` : null, () => api.venue(venueId!).timeOff());
  const action = useAction();
  const [affected, setAffected] = useState<TeamBooking[]>([]);
  return {
    items: q.data?.items, loading: q.loading && !q.data, error: q.error ? messageOf(q.error) : '',
    busy: action.busy, actionError: action.message, success: action.success, affected,
    async add(v: { staffId: string; from: string; to: string; reason: string }) {
      if (!v.staffId || !v.from || !v.to) return;
      const r = await action.run(
        () => api.venue(venueId!).addTimeOff({ staffId: v.staffId, start: new Date(v.from).toISOString(), end: new Date(v.to).toISOString(), reason: v.reason }),
        'الإجازة اتسجلت',
      );
      if (r) {
        setAffected(r.affected);
        q.reload();
      }
    },
    async remove(id: string) {
      if (await action.run(() => api.venue(venueId!).removeTimeOff(id), 'الإجازة اتشالت')) q.reload();
    },
  };
}

export const minutesOfService = totalMinutes;
