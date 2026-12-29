import { DateTime } from 'luxon';

/** تاريخ محلي بصيغة YYYY-MM-DD */
export type LocalDate = string;
/** فترة بالمللي ثانية UTC، على شكل [start, end) */
export interface Interval { start: number; end: number }

export const MINUTE = 60_000;
export const DEFAULT_TZ = 'Africa/Cairo';

export const overlaps = (a: Interval, b: Interval) => a.start < b.end && b.start < a.end;

function parts(date: LocalDate) {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return { year, month, day };
}

export function addDays(date: LocalDate, n: number): LocalDate {
  return DateTime.fromObject(parts(date), { zone: 'utc' }).plus({ days: n }).toISODate()!;
}

/** 0 = الأحد ... 6 = السبت */
export function weekdayOf(date: LocalDate): number {
  return DateTime.fromObject(parts(date), { zone: 'utc' }).weekday % 7;
}

/**
 * دقيقة محلية من نص ليل `date` (ممكن تعدي 1440 للشيفت اللي بعد نص الليل) إلى UTC.
 * وقت مش موجود (قفزة الصيفي) بيتزحلق لقدام.
 */
export function localToUtc(date: LocalDate, minute: number, tz = DEFAULT_TZ): number {
  const d = minute >= 1440 ? addDays(date, Math.floor(minute / 1440)) : date;
  const m = minute % 1440;
  return DateTime.fromObject({ ...parts(d), hour: Math.floor(m / 60), minute: m % 60 }, { zone: tz }).toMillis();
}

/** هل الوقت المحلي ده موجود فعلًا في اليوم ده (مش في ساعة القفزة)؟ */
export function localExists(date: LocalDate, minute: number, tz = DEFAULT_TZ): boolean {
  const back = DateTime.fromMillis(localToUtc(date, minute, tz), { zone: tz });
  return back.hour * 60 + back.minute === minute % 1440;
}

export function utcToLocal(ms: number, tz = DEFAULT_TZ): { date: LocalDate; minute: number } {
  const d = DateTime.fromMillis(ms, { zone: tz });
  return { date: d.toISODate()!, minute: d.hour * 60 + d.minute };
}

/** "10:30 ص" — أرقام 0-9 دايمًا */
export function formatTime(ms: number, tz = DEFAULT_TZ): string {
  const { minute } = utcToLocal(ms, tz);
  const h = Math.floor(minute / 60);
  return `${h % 12 || 12}:${String(minute % 60).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`;
}

const DAY_NAMES = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

export const dayName = (date: LocalDate) => DAY_NAMES[weekdayOf(date)]!;
export const dayMonth = (date: LocalDate) => `${parts(date).day} ${MONTHS[parts(date).month - 1]}`;
export const formatDate = (date: LocalDate) => `${dayName(date)} ${dayMonth(date)}`;
export const formatDateTime = (ms: number, tz = DEFAULT_TZ) =>
  `${formatDate(utcToLocal(ms, tz).date)} الساعة ${formatTime(ms, tz)}`;
