import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, type ManageBooking, type PublicVenue, type Slot } from '@booking/contracts';
import { addDays, normalizeEgPhone } from '@booking/core';
import { api } from './api';
import { messageOf, useAction, useNow, useQuery } from './query';

export const dateList = (today: string, windowDays: number) => Array.from({ length: windowDays + 1 }, (_, i) => addDays(today, i));
export const dayNote = (i: number) => (i === 0 ? 'النهارده' : i === 1 ? 'بكرة' : '');

/** ساعة المعاد (0-23) بتوقيت المكان، للساعة الدايرية */
export const hourIn = (iso: string, timeZone: string) =>
  Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone }).format(new Date(iso)));

export function useBookingFlow(venue: PublicVenue) {
  const [serviceId, setServiceId] = useState(venue.services[0]?.id ?? '');
  const [staffId, setStaff] = useState('any');
  const [date, setDateValue] = useState(venue.today);
  const [start, setStart] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [fields, setFields] = useState<{ start?: string; name?: string; phone?: string }>({});
  const [alternatives, setAlternatives] = useState<Slot[]>([]);
  const submitting = useAction();

  const service = venue.services.find((s) => s.id === serviceId);
  const staff = venue.staff.filter((p) => service?.staffIds.includes(p.id));
  const dates = useMemo(() => dateList(venue.today, venue.bookingWindowDays), [venue.today, venue.bookingWindowDays]);
  const slots = useQuery(serviceId ? `slots:${serviceId}:${staffId}:${date}` : null, () => api.public.slots(venue.slug, { serviceId, staffId, date }));

  // لو المعاد المختار اتاخد بعد التحديث، يتشال
  const list = slots.data?.slots;
  useEffect(() => {
    if (start && list && !list.some((s) => s.start === start)) setStart(null);
  }, [list, start]);

  const reset = () => {
    setStart(null);
    setAlternatives([]);
    submitting.clear();
  };
  // نفس الطلب = نفس المفتاح، فالضغط مرتين أو قطع النت ما يعملش حجزين
  const keyRef = useRef({ sig: '', key: '' });

  async function submit() {
    const errors: typeof fields = {};
    if (!start) errors.start = 'اختاري معاد الأول.';
    if (name.trim().length < 2) errors.name = 'اكتبي اسمك عشان نأكد المعاد.';
    if (!normalizeEgPhone(phone)) errors.phone = 'الرقم 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015.';
    setFields(errors);
    if (Object.keys(errors).length || !service) return errors;
    const body = { serviceId, staffId, start: start!, name: name.trim(), phone, policyVersion: venue.policyVersion };
    const sig = JSON.stringify(body);
    if (keyRef.current.sig !== sig) keyRef.current = { sig, key: crypto.randomUUID() };
    await submitting.run(async () => {
      try {
        const r = await api.public.book(venue.slug, body, keyRef.current.key);
        window.location.assign(`/m/${r.token}`);
      } catch (e) {
        if (e instanceof ApiError && e.code === 'slot_taken') {
          // بياناتها تفضل مكتوبة
          setAlternatives(e.details.alternatives ?? []);
          setStart(null);
          slots.reload();
        }
        throw e;
      }
    });
    return errors;
  }

  return {
    service, serviceId, staff, staffId, date, dates, start, name, phone, fields, alternatives,
    slots: { list: list ?? [], loading: slots.loading, error: slots.error ? messageOf(slots.error) : '', reload: slots.reload },
    busy: submitting.busy,
    error: submitting.message,
    selected: list?.find((s) => s.start === start) ?? alternatives.find((s) => s.start === start),
    setService(id: string) {
      setServiceId(id);
      if (!venue.services.find((s) => s.id === id)?.staffIds.includes(staffId)) setStaff('any');
      reset();
    },
    setStaff(id: string) {
      setStaff(id);
      reset();
    },
    setDate(d: string) {
      setDateValue(d);
      reset();
    },
    setStart(s: string) {
      setStart(s);
      setFields((f) => ({ ...f, start: undefined }));
    },
    /** اختيار من المواعيد البديلة (ممكن تكون في يوم تاني) */
    takeAlternative(s: Slot) {
      const d = new Intl.DateTimeFormat('en-CA', { timeZone: venue.timezone }).format(new Date(s.start));
      if (d !== date && dates.includes(d)) setDateValue(d);
      setStart(s.start);
      setAlternatives([]);
      submitting.clear();
    },
    setName,
    setPhone,
    submit,
  };
}
export type BookingFlow = ReturnType<typeof useBookingFlow>;

/** صفحة إدارة الحجز: انتظار العربون، التأكيد، التغيير، الإلغاء */
export function useManage(token: string) {
  const q = useQuery(`manage:${token}`, () => api.public.booking(token));
  const [local, setLocal] = useState<ManageBooking | null>(null);
  const action = useAction();
  const booking = local ?? q.data;
  const now = useNow(booking?.serverNow);
  const [copied, setCopied] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [changing, setChanging] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const [staffId, setStaffId] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const who = staffId ?? booking?.staffId ?? 'any';
  const day = date ?? booking?.venue.today ?? '';
  const slots = useQuery(changing && day ? `mslots:${day}:${who}` : null, () => api.public.manageSlots(token, { date: day, staffId: who }));

  const remaining = booking?.holdExpiresAt ? Date.parse(booking.holdExpiresAt) - now : null;
  const { reload } = q;
  // تحديث دوري وإنت مستنية التأكيد، وأول ما العداد يخلص
  const waiting = booking?.status === 'pending_deposit';
  const over = remaining !== null && remaining <= 0;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => {
      setLocal(null);
      reload();
    }, over ? 3000 : 10_000);
    return () => clearInterval(t);
  }, [waiting, over, reload]);

  const apply = async (fn: () => Promise<ManageBooking>, done: string) => {
    const r = await action.run(fn, done);
    if (r) setLocal(r);
    else reload();
    return r;
  };

  return {
    booking,
    loading: q.loading && !booking,
    notFound: q.error instanceof ApiError && q.error.status === 404,
    loadError: q.error && !booking ? messageOf(q.error) : '',
    reload,
    remaining,
    copied,
    async copy(text: string) {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        setCopied(false);
      }
    },
    busy: action.busy,
    error: action.message,
    success: action.success,
    claim: () => apply(() => api.public.claim(token), 'بلّغنا الاستقبال. أول ما الفلوس توصل هيتأكد معادك.'),
    confirmingCancel,
    setConfirmingCancel,
    async cancel() {
      await apply(() => api.public.cancel(token), 'معادك اتلغى.');
      setConfirmingCancel(false);
    },
    change: {
      open: changing,
      setOpen(v: boolean) {
        setChanging(v);
        setStart(null);
        action.clear();
      },
      date: day,
      dates: booking ? dateList(booking.venue.today, booking.venue.bookingWindowDays) : [],
      setDate(d: string) {
        setDate(d);
        setStart(null);
      },
      staffId: who,
      setStaffId(id: string) {
        setStaffId(id);
        setStart(null);
      },
      slots: slots.data?.slots ?? [],
      loading: slots.loading,
      start,
      setStart,
      async submit() {
        if (!start) return;
        const r = await apply(() => api.public.reschedule(token, { start, staffId: who }), 'معادك اتغير.');
        if (r) setChanging(false);
        else slots.reload();
      },
    },
  };
}
export type Manage = ReturnType<typeof useManage>;
