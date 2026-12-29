import { staffIntervals, visitInterval, type Stage } from './stages';
import { MINUTE, localExists, localToUtc, overlaps, weekdayOf, type Interval, type LocalDate } from './time';

/** شيفت بالدقايق المحلية. end > 1440 يعني بيعدي نص الليل */
export interface Shift { start: number; end: number }
export interface WeeklyShift extends Shift { staffId: string | null; weekday: number }
export interface Override {
  staffId: string | null;
  dateFrom: LocalDate;
  dateTo: LocalDate;
  closed: boolean;
  shifts: Shift[];
}
export interface Calendar { weekly: WeeklyShift[]; overrides: Override[] }

const covers = (o: Override, date: LocalDate) => o.dateFrom <= date && date <= o.dateTo;
/** لو فيه أكتر من استثناء: القفل يكسب، وبعده الفترة الأقصر */
function pick(overrides: Override[]): Override | undefined {
  return [...overrides].sort(
    (a, b) => Number(b.closed) - Number(a.closed) || (a.dateTo < a.dateFrom ? 0 : Date.parse(a.dateTo) - Date.parse(a.dateFrom) - (Date.parse(b.dateTo) - Date.parse(b.dateFrom))),
  )[0];
}

function venueShifts(cal: Calendar, date: LocalDate): Shift[] {
  const o = pick(cal.overrides.filter((x) => x.staffId === null && covers(x, date)));
  if (o) return o.closed ? [] : o.shifts;
  return cal.weekly.filter((w) => w.staffId === null && w.weekday === weekdayOf(date));
}

/**
 * شيفتات موظفة في يوم: استثناء خاص بيها أولًا، وبعده جدولها الأسبوعي (لو ليها جدول)،
 * وإلا مواعيد المكان. قفل المكان (عيد) بيقفل على الكل، ومواعيد المكان الخاصة (رمضان) بتغلب الجدول الأسبوعي.
 */
export function shiftsFor(cal: Calendar, staffId: string, date: LocalDate): Shift[] {
  const venueOverride = pick(cal.overrides.filter((x) => x.staffId === null && covers(x, date)));
  if (venueOverride?.closed) return [];
  const own = pick(cal.overrides.filter((x) => x.staffId === staffId && covers(x, date)));
  let shifts: Shift[];
  if (own) shifts = own.closed ? [] : own.shifts;
  else if (venueOverride) shifts = venueOverride.shifts;
  else if (cal.weekly.some((w) => w.staffId === staffId))
    shifts = cal.weekly.filter((w) => w.staffId === staffId && w.weekday === weekdayOf(date));
  else shifts = venueShifts(cal, date);
  return shifts.map(({ start, end }) => ({ start, end })).sort((a, b) => a.start - b.start);
}

export function shiftIntervals(cal: Calendar, staffId: string, date: LocalDate, tz?: string): Interval[] {
  return shiftsFor(cal, staffId, date).map((s) => ({ start: localToUtc(date, s.start, tz), end: localToUtc(date, s.end, tz) }));
}

export interface ResourceUnit { id: string; typeId: string }
export interface Occupied { staff: Map<string, Interval[]>; resources: Map<string, Interval[]> }

export interface PlanInput {
  calendar: Calendar;
  occupied: Occupied;
  timeOff: { staffId: string; start: number; end: number }[];
  /** الموظفات المؤهلات للخدمة بالترتيب */
  staffIds: string[];
  stages: Stage[];
  resourceTypeIds: string[];
  resources: ResourceUnit[];
  /** دقايق الشغل المحجوزة لكل موظفة في اليوم ده */
  load: Map<string, number>;
  date: LocalDate;
  tz?: string;
}

export interface Assignment { staffId: string; resourceIds: string[]; start: number }

const clear = (busy: Interval[] | undefined, want: Interval[]) => !want.some((w) => busy?.some((b) => overlaps(b, w)));

/** وحدة فاضية من كل نوع مطلوب، أو null */
export function pickResources(input: Pick<PlanInput, 'resourceTypeIds' | 'resources' | 'occupied'>, visit: Interval): string[] | null {
  const chosen: string[] = [];
  for (const typeId of input.resourceTypeIds) {
    const unit = input.resources.find((r) => r.typeId === typeId && !chosen.includes(r.id) && clear(input.occupied.resources.get(r.id), [visit]));
    if (!unit) return null;
    chosen.push(unit.id);
  }
  return chosen;
}

/** هل الموظفة دي تقدر تاخد الزيارة في الوقت ده؟ */
export function staffCanTake(input: PlanInput, staffId: string, start: number): boolean {
  const visit = visitInterval(start, input.stages);
  const inShift = shiftIntervals(input.calendar, staffId, input.date, input.tz).some((s) => s.start <= visit.start && visit.end <= s.end);
  if (!inShift) return false;
  const want = staffIntervals(start, input.stages);
  const off = input.timeOff.filter((t) => t.staffId === staffId);
  return clear(input.occupied.staff.get(staffId), want) && clear(off, want);
}

/**
 * «أي حد فاضي»: أقل موظفة عندها دقايق شغل في اليوم ده.
 * التساوي بيتحسم بترتيب القايمة.
 */
export function assign(input: PlanInput, start: number): Assignment | null {
  const resourceIds = pickResources(input, visitInterval(start, input.stages));
  if (!resourceIds) return null;
  const free = input.staffIds.filter((id) => staffCanTake(input, id, start));
  if (!free.length) return null;
  const staffId = free.reduce((best, id) => ((input.load.get(id) ?? 0) < (input.load.get(best) ?? 0) ? id : best));
  return { staffId, resourceIds, start };
}

/** كل بدايات المواعيد الممكنة في اليوم، كل `slotMinutes` من بداية كل شيفت */
export function availableSlots(input: PlanInput, slotMinutes: number, notBefore: number): number[] {
  const starts = new Set<number>();
  for (const staffId of input.staffIds) {
    for (const shift of shiftsFor(input.calendar, staffId, input.date)) {
      for (let m = shift.start; m < shift.end; m += slotMinutes) {
        if (!localExists(input.date, m, input.tz)) continue;
        const t = localToUtc(input.date, m, input.tz);
        if (t > notBefore) starts.add(t);
      }
    }
  }
  return [...starts].sort((a, b) => a - b).filter((t) => assign(input, t) !== null);
}

/** أقرب مواعيد للوقت المطلوب */
export function nearest(slots: number[], wanted: number, n = 4): number[] {
  return [...slots].sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted)).slice(0, n).sort((a, b) => a - b);
}

export const shiftMinutes = (intervals: Interval[]) => intervals.reduce((a, i) => a + (i.end - i.start) / MINUTE, 0);
