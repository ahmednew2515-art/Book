import { and, eq, gt, gte, lt, lte, ne, sql } from 'drizzle-orm';
import {
  addDays, localToUtc, shiftIntervals, shiftMinutes, dayMetrics,
  type Calendar, type Interval, type LocalDate, type MetricBooking, type Occupied,
} from '@booking/core';
import type { Conn } from '../client';
import { bookingBlocks, bookings, deposits, scheduleOverrides, schedules, staff, timeOff } from '../schema';

export async function loadCalendar(db: Conn, venueId: string, from: LocalDate, to: LocalDate = from): Promise<Calendar> {
  const [weekly, overrides] = await Promise.all([
    db.select().from(schedules).where(eq(schedules.venueId, venueId)),
    db.select().from(scheduleOverrides).where(and(eq(scheduleOverrides.venueId, venueId), lte(scheduleOverrides.dateFrom, to), gte(scheduleOverrides.dateTo, from))),
  ]);
  return { weekly: weekly.map((w) => ({ staffId: w.staffId, weekday: w.weekday, start: w.startMin, end: w.endMin })), overrides };
}

/** نافذة اليوم الواسعة: من نص ليل اليوم لحد ظهر اليوم اللي بعده (تغطي شيفت بعد نص الليل) */
export const dayWindow = (date: LocalDate, tz: string): Interval => ({ start: localToUtc(date, 0, tz), end: localToUtc(addDays(date, 2), 12 * 60, tz) });

export async function loadDay(db: Conn, venueId: string, date: LocalDate, tz: string, excludeBookingId?: string) {
  const w = dayWindow(date, tz);
  const blocks = await db.select({
    staffId: bookingBlocks.staffId, resourceId: bookingBlocks.resourceId,
    lo: sql<string>`extract(epoch from lower(${bookingBlocks.during})) * 1000`,
    hi: sql<string>`extract(epoch from upper(${bookingBlocks.during})) * 1000`,
  }).from(bookingBlocks).where(and(
    eq(bookingBlocks.venueId, venueId), eq(bookingBlocks.active, true),
    sql`${bookingBlocks.during} && tstzrange(${new Date(w.start).toISOString()}, ${new Date(w.end).toISOString()})`,
    excludeBookingId ? ne(bookingBlocks.bookingId, excludeBookingId) : undefined,
  ));
  const occupied: Occupied = { staff: new Map(), resources: new Map() };
  for (const b of blocks) {
    const [map, key] = b.staffId ? [occupied.staff, b.staffId] : [occupied.resources, b.resourceId!];
    map.set(key, [...(map.get(key) ?? []), { start: Number(b.lo), end: Number(b.hi) }]);
  }
  const off = await db.select().from(timeOff)
    .where(and(eq(timeOff.venueId, venueId), lt(timeOff.startsAt, new Date(w.end)), gt(timeOff.endsAt, new Date(w.start))));
  return { occupied, timeOff: off.map((t) => ({ staffId: t.staffId, start: t.startsAt.getTime(), end: t.endsAt.getTime() })) };
}

/** أرقام يوم واحد. الإشغال على دقايق الشيفت الفعلي ناقص الإجازات */
export async function dayReport(db: Conn, venueId: string, date: LocalDate, tz: string) {
  const [calendar, team, rows, off] = await Promise.all([
    loadCalendar(db, venueId, date),
    db.select().from(staff).where(eq(staff.venueId, venueId)).orderBy(staff.sort, staff.name),
    db.select({ b: bookings, d: deposits }).from(bookings).leftJoin(deposits, eq(deposits.bookingId, bookings.id))
      .where(and(eq(bookings.venueId, venueId), eq(bookings.businessDate, date))),
    db.select().from(timeOff).where(eq(timeOff.venueId, venueId)),
  ]);
  const minutes = new Map<string, number>();
  for (const s of team) {
    const shifts = shiftIntervals(calendar, s.id, date, tz);
    const absent = shifts.flatMap((sh) => off.filter((o) => o.staffId === s.id).map((o) => ({
      start: Math.max(sh.start, o.startsAt.getTime()), end: Math.min(sh.end, o.endsAt.getTime()),
    })).filter((i) => i.end > i.start));
    const total = shiftMinutes(shifts) - shiftMinutes(absent);
    if (s.active || rows.some((r) => r.b.staffId === s.id)) minutes.set(s.id, Math.max(0, total));
  }
  const list: MetricBooking[] = rows.map(({ b, d }) => ({
    staffId: b.staffId,
    // الحفظ اللي خلص ما يتحسبش حتى لو الـworker لسه ما شالوش
    status: b.status === 'pending_deposit' && b.holdExpiresAt && b.holdExpiresAt.getTime() <= Date.now() ? 'expired' : b.status,
    price: b.price, stages: b.stages, deposit: d ? { status: d.status, amount: d.amount } : null,
  }));
  const m = dayMetrics(list, minutes);
  return { ...m, byStaff: m.byStaff.map((s) => ({ ...s, name: team.find((t) => t.id === s.staffId)!.name })) };
}
