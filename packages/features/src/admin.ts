import { useLive } from './schedule';
import { useState } from 'react';
import { ApiError, type AdminService, type AuditPage, type Setup, type TeamBooking, type VenueClient } from '@booking/contracts';
import { api } from './api';
import { messageOf, useAction, useQuery } from './query';
import { inputToPiasters, minutesToTime, priceToInput, timeToMinutes } from './text';

export function useDashboard(venueId: string | undefined) {
  const [date, setDate] = useState<string | undefined>();
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const q = useQuery(venueId ? `dash:${venueId}:${date ?? ''}` : null, async () => {
    const data = await api.venue(venueId!).dashboard(date);
    setUpdatedAt(Date.now());
    return data;
  });
  const live = useLive(venueId, q.reload);
  return { data: q.data, loading: q.loading && !q.data, error: q.error && !q.data ? messageOf(q.error) : '', setDate, reload: q.reload, live, updatedAt };
}

/** كل إعدادات المكان + عمليات الحفظ */
export function useSetup(venueId: string | undefined) {
  const q = useQuery(venueId ? `setup:${venueId}` : null, () => api.venue(venueId!).setup());
  const action = useAction();
  const [affected, setAffected] = useState<TeamBooking[]>([]);
  async function save<T>(fn: (v: VenueClient) => Promise<T>, done = 'اتحفظ'): Promise<T | undefined> {
    setAffected([]);
    const r = await action.run(async () => {
      try {
        return await fn(api.venue(venueId!));
      } catch (e) {
        if (e instanceof ApiError) setAffected(e.details.affected ?? []);
        throw e;
      }
    }, done);
    if (r !== undefined) q.reload();
    return r;
  }
  return {
    data: q.data as Setup | undefined, loading: q.loading && !q.data, error: q.error ? messageOf(q.error) : '', reload: q.reload,
    busy: action.busy, actionError: action.message, success: action.success, affected, setAffected, clear: action.clear, save,
    client: venueId ? api.venue(venueId) : undefined,
  };
}
export type SetupState = ReturnType<typeof useSetup>;

export interface StageDraft { kind: 'work' | 'wait' | 'finish'; minutes: string; needsStaff: boolean }

export function useServiceEditor(setup: SetupState) {
  const blank = () => ({ name: '', description: '', price: '', deposit: '0', active: true, stages: [{ kind: 'work', minutes: '45', needsStaff: true }] as StageDraft[], resourceTypeIds: [] as string[], staffIds: [] as string[] });
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [draft, setDraft] = useState(blank);
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  return {
    editing, draft,
    open(s?: AdminService) {
      setup.clear();
      setEditing(s?.id ?? 'new');
      setDraft(s ? { ...s, price: priceToInput(s.price), deposit: priceToInput(s.deposit), stages: s.stages.map((x) => ({ ...x, minutes: String(x.minutes) })) } : blank());
    },
    close: () => setEditing(null),
    set: (patch: Partial<ReturnType<typeof blank>>) => setDraft((d) => ({ ...d, ...patch })),
    setStage: (i: number, patch: Partial<StageDraft>) => setDraft((d) => ({ ...d, stages: d.stages.map((x, j) => (j === i ? { ...x, ...patch } : x)) })),
    addStage: () => setDraft((d) => ({ ...d, stages: [...d.stages, { kind: 'wait', minutes: '30', needsStaff: false }] })),
    removeStage: (i: number) => setDraft((d) => ({ ...d, stages: d.stages.filter((_, j) => j !== i) })),
    toggleStaff: (id: string) => setDraft((d) => ({ ...d, staffIds: toggle(d.staffIds, id) })),
    toggleType: (id: string) => setDraft((d) => ({ ...d, resourceTypeIds: toggle(d.resourceTypeIds, id) })),
    async save() {
      const body = {
        name: draft.name, description: draft.description, price: inputToPiasters(draft.price), deposit: inputToPiasters(draft.deposit), active: draft.active,
        stages: draft.stages.map((s) => ({ ...s, minutes: Number(s.minutes) })), resourceTypeIds: draft.resourceTypeIds, staffIds: draft.staffIds,
      };
      if (await setup.save((v) => v.saveService(body, editing === 'new' ? undefined : editing!))) setEditing(null);
    },
  };
}

export interface DayDraft { weekday: number; shifts: { start: string; end: string }[] }

/** مواعيد أسبوعية للمكان (staffId = null) أو لموظفة. نهاية قبل البداية = بعد نص الليل */
export function useWeekEditor(setup: SetupState) {
  const [staffId, setStaffId] = useState<string | null>(null);
  const [edited, setEdited] = useState<DayDraft[] | null>(null);
  const saved: DayDraft[] = [6, 0, 1, 2, 3, 4, 5].map((weekday) => ({
    weekday,
    shifts: (setup.data?.schedules ?? []).filter((s) => s.staffId === staffId && s.weekday === weekday).map((s) => ({ start: minutesToTime(s.start), end: minutesToTime(s.end) })),
  }));
  const days = edited ?? saved;
  const patch = (weekday: number, shifts: DayDraft['shifts']) => setEdited(days.map((d) => (d.weekday === weekday ? { ...d, shifts } : d)));
  return {
    staffId,
    setStaffId(v: string | null) {
      setStaffId(v);
      setEdited(null);
    },
    days,
    addShift: (weekday: number) => patch(weekday, [...days.find((d) => d.weekday === weekday)!.shifts, { start: '12:00', end: '21:00' }]),
    removeShift: (weekday: number, i: number) => patch(weekday, days.find((d) => d.weekday === weekday)!.shifts.filter((_, j) => j !== i)),
    setShift: (weekday: number, i: number, p: Partial<{ start: string; end: string }>) =>
      patch(weekday, days.find((d) => d.weekday === weekday)!.shifts.map((s, j) => (j === i ? { ...s, ...p } : s))),
    async save() {
      const body = {
        staffId,
        days: days.map((d) => ({
          weekday: d.weekday,
          shifts: d.shifts.map((s) => {
            const start = timeToMinutes(s.start);
            const end = timeToMinutes(s.end);
            return { start, end: end <= start ? end + 1440 : end };
          }),
        })),
      };
      if (await setup.save((v) => v.saveSchedule(body))) setEdited(null);
    },
  };
}

export function useOverrideForm(setup: SetupState) {
  const blank = { name: '', dateFrom: '', dateTo: '', closed: false, staffId: '', start: '20:00', end: '02:00' };
  const [form, setForm] = useState(blank);
  return {
    form,
    set: (p: Partial<typeof blank>) => setForm((f) => ({ ...f, ...p })),
    async submit() {
      const start = timeToMinutes(form.start);
      const end = timeToMinutes(form.end);
      const r = await setup.save((v) => v.addOverride({
        staffId: form.staffId || null, name: form.name, dateFrom: form.dateFrom, dateTo: form.dateTo || form.dateFrom, closed: form.closed,
        shifts: form.closed ? [] : [{ start, end: end <= start ? end + 1440 : end }],
      }), 'اتضافت');
      if (r) {
        setForm(blank);
        setup.setAffected(r.affected);
      }
    },
  };
}

export function useInviteMember(setup: SetupState) {
  const [url, setUrl] = useState('');
  return {
    url,
    async invite(v: { displayName: string; role: 'owner' | 'reception' | 'staff'; staffId: string }) {
      const r = await setup.save((c) => c.invite({ displayName: v.displayName, role: v.role, staffId: v.staffId || null }), 'لينك الدعوة جاهز');
      if (r) setUrl(r.url);
    },
  };
}

export function useAudit(venueId: string | undefined) {
  const [pages, setPages] = useState<(number | undefined)[]>([undefined]);
  const q = useQuery(venueId ? `audit:${venueId}:${pages.at(-1) ?? ''}` : null, () => api.venue(venueId!).audit(pages.at(-1)));
  return {
    data: q.data as AuditPage | undefined, loading: q.loading && !q.data, error: q.error ? messageOf(q.error) : '',
    older: () => q.data?.next && setPages((p) => [...p, q.data!.next!]),
    newer: () => setPages((p) => (p.length > 1 ? p.slice(0, -1) : p)),
    canNewer: pages.length > 1,
  };
}

export function useCustomers(venueId: string | undefined) {
  const [search, setSearch] = useState('');
  const q = useQuery(venueId ? `customers:${venueId}:${search}` : null, () => api.venue(venueId!).customers(search));
  const action = useAction();
  return {
    search, setSearch, items: q.data?.items, loading: q.loading && !q.data, busy: action.busy, error: action.message, success: action.success,
    async anonymize(id: string) {
      if (await action.run(() => api.venue(venueId!).anonymize(id), 'بياناتها اتمسحت')) q.reload();
    },
  };
}

export const WIZARD_STEPS = ['بيانات المكان', 'مواعيد العمل', 'الفريق', 'الكراسي والأجهزة', 'الخدمات', 'جاهزة'] as const;
export function useWizard(setup: SetupState) {
  const [step, setStep] = useState(0);
  return {
    step, setStep,
    next: () => setStep((s) => Math.min(WIZARD_STEPS.length - 1, s + 1)),
    back: () => setStep((s) => Math.max(0, s - 1)),
    async finish() {
      if (await setup.save((v) => v.completeSetup(), 'صفحة الحجز جاهزة')) window.location.assign('/team');
    },
  };
}

/** موبايل صاحبة المكان للملخص اليومي */
export function useProfile() {
  const action = useAction();
  const q = useQuery('profile', () => api.auth.me());
  return {
    phone: q.data?.user.phone ?? '',
    busy: action.busy, error: action.message, success: action.success,
    save: (phone: string) => action.run(() => api.auth.profile({ phone: phone.trim() || null }), 'اتحفظ'),
  };
}
