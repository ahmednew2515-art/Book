import { and, eq, inArray } from 'drizzle-orm';
import {
  addDays, assign, availableSlots, formatTime, nearest, staffIntervals, utcToLocal, visitInterval, workMinutes, holdsTime,
  shiftIntervals, MINUTE, type LocalDate, type PlanInput, type Stage,
} from '@booking/core';
import { schema as s, loadCalendar, loadDay, range, type Conn, type Tx } from '@booking/db';
import { conflict, notFound } from '../errors';

export type Venue = typeof s.venues.$inferSelect;
export type Booking = typeof s.bookings.$inferSelect;

export interface ServiceDef {
  id: string; name: string; description: string; price: number; deposit: number; active: boolean;
  stages: Stage[]; resourceTypeIds: string[]; staffIds: string[];
}

/** خدمات المكان بمراحلها. staffIds: النشطين بس، بترتيب الفريق */
export async function loadServices(db: Conn, venueId: string): Promise<ServiceDef[]> {
  const [services, stages, types, links, team] = await Promise.all([
    db.select().from(s.services).where(eq(s.services.venueId, venueId)).orderBy(s.services.sort, s.services.name),
    db.select().from(s.serviceStages).where(eq(s.serviceStages.venueId, venueId)).orderBy(s.serviceStages.position),
    db.select().from(s.serviceResourceTypes).where(eq(s.serviceResourceTypes.venueId, venueId)),
    db.select().from(s.staffServices).where(eq(s.staffServices.venueId, venueId)),
    db.select().from(s.staff).where(eq(s.staff.venueId, venueId)).orderBy(s.staff.sort, s.staff.name),
  ]);
  return services.map((v) => ({
    id: v.id, name: v.name, description: v.description, price: v.price, deposit: v.deposit, active: v.active,
    stages: stages.filter((x) => x.serviceId === v.id).map(({ kind, minutes, needsStaff }) => ({ kind, minutes, needsStaff })),
    resourceTypeIds: types.filter((x) => x.serviceId === v.id).map((x) => x.typeId),
    staffIds: team.filter((p) => p.active && links.some((l) => l.staffId === p.id && l.serviceId === v.id)).map((p) => p.id),
  }));
}

export interface Shape { stages: Stage[]; resourceTypeIds: string[]; staffIds: string[] }

export async function planInput(db: Conn, venue: Venue, shape: Shape, date: LocalDate, excludeBookingId?: string): Promise<PlanInput> {
  const [calendar, day, units, dayBookings] = await Promise.all([
    loadCalendar(db, venue.id, date),
    loadDay(db, venue.id, date, venue.timezone, excludeBookingId),
    db.select().from(s.resources).where(and(eq(s.resources.venueId, venue.id), eq(s.resources.active, true))).orderBy(s.resources.name),
    db.select({ id: s.bookings.id, staffId: s.bookings.staffId, stages: s.bookings.stages, status: s.bookings.status })
      .from(s.bookings).where(and(eq(s.bookings.venueId, venue.id), eq(s.bookings.businessDate, date))),
  ]);
  const load = new Map<string, number>();
  for (const b of dayBookings) if (holdsTime(b.status) && b.id !== excludeBookingId) load.set(b.staffId, (load.get(b.staffId) ?? 0) + workMinutes(b.stages));
  return {
    calendar, ...day, ...shape, date, tz: venue.timezone, load,
    resources: units.map((u) => ({ id: u.id, typeId: u.typeId })),
  };
}

export const slotView = (venue: Venue, starts: number[]) => starts.map((t) => ({ start: new Date(t).toISOString(), label: formatTime(t, venue.timezone) }));

export async function slotsFor(db: Conn, venue: Venue, shape: Shape, date: LocalDate, notBefore = Date.now(), excludeBookingId?: string) {
  return availableSlots(await planInput(db, venue, shape, date, excludeBookingId), venue.slotMinutes, notBefore);
}

/** أقرب مواعيد فاضية: نفس اليوم، وإلا أول يوم بعده فيه مكان */
export async function alternatives(db: Conn, venue: Venue, shape: Shape, wanted: number, excludeBookingId?: string) {
  let date = utcToLocal(Math.max(wanted, Date.now()), venue.timezone).date;
  for (let i = 0; i < 8; i++, date = addDays(date, 1)) {
    const slots = await slotsFor(db, venue, shape, date, Date.now(), excludeBookingId);
    if (slots.length) return slotView(venue, nearest(slots, wanted));
  }
  return [];
}

export async function slotTaken(db: Conn, venue: Venue, shape: Shape, wanted: number, excludeBookingId?: string) {
  return conflict('slot_taken', 'المعاد ده اتاخد. دي أقرب مواعيد فاضية.', { alternatives: await alternatives(db, venue, shape, wanted, excludeBookingId) });
}

/**
 * يلاقي يوم العمل (الشيفت اللي المعاد جواه، حتى لو بعد نص الليل) ويوزع الموظفة والموارد.
 * grid: الحجز من اللينك لازم يكون على مواعيد الشبكة
 */
export async function place(
  tx: Tx, venue: Venue, shape: Shape, start: number, opts: { excludeBookingId?: string; grid: boolean },
): Promise<{ date: LocalDate; staffId: string; resourceIds: string[] }> {
  const local = utcToLocal(start, venue.timezone).date;
  for (const date of [local, addDays(local, -1)]) {
    const input = await planInput(tx, venue, shape, date, opts.excludeBookingId);
    if (opts.grid && !availableSlots(input, venue.slotMinutes, Date.now()).includes(start)) continue;
    const found = assign(input, start);
    if (found) return { date, ...found };
  }
  throw await slotTaken(tx, venue, shape, start, opts.excludeBookingId);
}

export async function insertBlocks(tx: Conn, b: { id: string; venueId: string; staffId: string; resourceIds: string[]; startsAt: Date; stages: Stage[] }) {
  const start = b.startsAt.getTime();
  const rows = [
    ...staffIntervals(start, b.stages).map((i) => ({ staffId: b.staffId, resourceId: null, i })),
    ...b.resourceIds.map((resourceId) => ({ staffId: null, resourceId, i: visitInterval(start, b.stages) })),
  ];
  await tx.insert(s.bookingBlocks).values(rows.map((r) => ({
    venueId: b.venueId, bookingId: b.id, staffId: r.staffId, resourceId: r.resourceId, during: range(r.i.start, r.i.end),
  })));
}

/** الحجوزات التانية اللي بتتعارض مع فترات الحجز ده */
export async function conflictingBookings(tx: Conn, b: Booking, stages: Stage[]) {
  const day = await tx.select().from(s.bookings).where(and(eq(s.bookings.venueId, b.venueId), inArray(s.bookings.status, ['pending_deposit', 'confirmed', 'arrived'])));
  const mine = staffIntervals(b.startsAt.getTime(), stages);
  const visit = visitInterval(b.startsAt.getTime(), stages);
  return day.filter((o) => {
    if (o.id === b.id) return false;
    const theirs = visitInterval(o.startsAt.getTime(), o.stages);
    const staffHit = o.staffId === b.staffId && staffIntervals(o.startsAt.getTime(), o.stages).some((x) => mine.some((y) => x.start < y.end && y.start < x.end));
    const resourceHit = o.resourceIds.some((r) => b.resourceIds.includes(r)) && theirs.start < visit.end && visit.start < theirs.end;
    return staffHit || resourceHit;
  });
}

/** هل نفس الموظفة والموارد لسه فاضيين لنفس المعاد؟ (للتراجع وتأكيد العربون المتأخر) */
export async function stillFree(tx: Tx, venue: Venue, b: Booking) {
  const input = await planInput(tx, venue, { stages: b.stages, resourceTypeIds: [], staffIds: [b.staffId] }, b.businessDate, b.id);
  const start = b.startsAt.getTime();
  const visit = visitInterval(start, b.stages);
  const want = staffIntervals(start, b.stages);
  const hit = (list: { start: number; end: number }[] | undefined, w: { start: number; end: number }[]) => list?.some((x) => w.some((y) => x.start < y.end && y.start < x.end));
  const off = input.timeOff.filter((t) => t.staffId === b.staffId);
  return !hit(input.occupied.staff.get(b.staffId), want) && !hit(off, want) && !b.resourceIds.some((r) => hit(input.occupied.resources.get(r), [visit]));
}

export async function outsideHours(db: Conn, venue: Venue, b: Booking) {
  const calendar = await loadCalendar(db, venue.id, b.businessDate);
  const end = b.startsAt.getTime() + b.stages.reduce((a, x) => a + x.minutes, 0) * MINUTE;
  return !shiftIntervals(calendar, b.staffId, b.businessDate, venue.timezone).some((i) => i.start <= b.startsAt.getTime() && end <= i.end);
}

export async function getService(db: Conn, venueId: string, serviceId: string) {
  const svc = (await loadServices(db, venueId)).find((x) => x.id === serviceId);
  if (!svc) throw notFound('الخدمة مش موجودة');
  return svc;
}
