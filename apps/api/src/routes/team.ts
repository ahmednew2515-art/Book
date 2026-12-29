import type { FastifyInstance } from 'fastify';
import { and, desc, eq, gt, inArray, isNotNull, lt, or, sql } from 'drizzle-orm';
import { addDays, can, shiftIntervals, totalMinutes, utcToLocal } from '@booking/core';
import { schema as s, audit, loadCalendar, type Database } from '@booking/db';
import { requests as q, type DaySchedule } from '@booking/contracts';
import { HttpError, conflict, forbidden, notFound } from '../errors';
import { idParam, member, parse, type Member } from '../http';
import { createBooking, depositAction, extendBooking, getBooking, mutate, reschedule, teamAction } from '../services/booking';
import { getService, loadServices, slotsFor, slotView, type Venue } from '../services/plan';
import { bookingDetails, teamBooking, teamBookings } from '../services/views';

export async function venueById(db: Database, id: string): Promise<Venue> {
  const [v] = await db.select().from(s.venues).where(eq(s.venues.id, id));
  if (!v) throw notFound();
  return v;
}

export function teamRoutes(app: FastifyInstance, db: Database) {
  const base = '/venues/:venueId';
  /** الموظفة تشوف وتعدي على حجوزاتها بس (404 لغيرها) */
  const visible = async (m: Member, id: string) => {
    const b = await getBooking(db, m.venueId, id);
    if (!can(m.role, 'schedule.all') && b.staffId !== m.staffId) throw notFound('الحجز مش موجود');
    return b;
  };

  app.get(`${base}/day`, async (req): Promise<DaySchedule> => {
    const m = await member(db, req, 'schedule.own');
    const venue = await venueById(db, m.venueId);
    // ينهي الحفظ المنتهي قبل العرض
    await mutateIfDue(db, m.venueId);
    const now = Date.now();
    const today = await businessToday(db, venue, now);
    const { date: wanted } = req.query as { date?: string };
    const date = wanted ? parse(q.localDate, wanted) : today;
    const all = can(m.role, 'schedule.all');
    const [calendar, team, services, rows, off] = await Promise.all([
      loadCalendar(db, m.venueId, date),
      db.select().from(s.staff).where(eq(s.staff.venueId, m.venueId)).orderBy(s.staff.sort, s.staff.name),
      loadServices(db, m.venueId),
      db.select().from(s.bookings).where(and(eq(s.bookings.venueId, m.venueId), eq(s.bookings.businessDate, date))).orderBy(s.bookings.startsAt),
      db.select().from(s.timeOff).where(and(eq(s.timeOff.venueId, m.venueId), lt(s.timeOff.startsAt, new Date(Date.parse(`${addDays(date, 2)}T00:00:00Z`))), gt(s.timeOff.endsAt, new Date(Date.parse(`${addDays(date, -1)}T00:00:00Z`))))),
    ]);
    const mine = all ? rows : rows.filter((b) => b.staffId === m.staffId);
    const shown = team.filter((p) => (all ? p.active || rows.some((b) => b.staffId === p.id) : p.id === m.staffId));
    return {
      date, today, serverNow: new Date(now).toISOString(), timezone: venue.timezone, slotMinutes: venue.slotMinutes, venueName: venue.name,
      staff: shown.map((p) => ({
        id: p.id, name: p.name, title: p.title,
        shifts: shiftIntervals(calendar, p.id, date, venue.timezone).map((i) => ({ start: new Date(i.start).toISOString(), end: new Date(i.end).toISOString() })),
      })),
      services: all ? services.filter((x) => x.active).map((x) => ({ id: x.id, name: x.name, price: x.price, deposit: x.deposit, minutes: totalMinutes(x.stages), staffIds: x.staffIds })) : [],
      bookings: await teamBookings(db, m.venueId, mine, m.role),
      timeOff: off.filter((o) => all || o.staffId === m.staffId).map((o) => ({ id: o.id, staffId: o.staffId, start: o.startsAt.toISOString(), end: o.endsAt.toISOString(), reason: o.reason })),
    };
  });

  app.get(`${base}/availability`, async (req) => {
    const m = await member(db, req, 'booking.write');
    const venue = await venueById(db, m.venueId);
    const { serviceId, staffId, date, bookingId } = req.query as Record<string, string>;
    const d = parse(q.localDate, date);
    const svc = await getService(db, m.venueId, parse(q.uuid, serviceId));
    const who = !staffId || staffId === 'any' ? svc.staffIds : svc.staffIds.filter((x) => x === staffId);
    const own = bookingId ? await getBooking(db, m.venueId, parse(q.uuid, bookingId)) : null;
    const slots = await slotsFor(db, venue, { stages: own?.stages ?? svc.stages, resourceTypeIds: svc.resourceTypeIds, staffIds: who }, d, Date.now() - venue.slotMinutes * 60_000, own?.id);
    return { date: d, slots: slotView(venue, slots) };
  });

  app.get(`${base}/bookings/:id`, async (req) => {
    const m = await member(db, req, 'schedule.own');
    const b = await visible(m, idParam(req));
    return bookingDetails(db, await venueById(db, m.venueId), b, m.role);
  });

  app.post(`${base}/bookings`, async (req, reply) => {
    const m = await member(db, req, 'booking.write');
    const body = parse(q.phoneBooking, req.body);
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !/^[\w-]{8,100}$/.test(key)) throw new HttpError(400, 'idempotency_required', 'طلب ناقص');
    const { booking, replayed } = await createBooking(db, m.venueId, body, { source: 'phone', actor: m.actor, key });
    return reply.status(replayed ? 200 : 201).send(await teamBooking(db, booking, m.role));
  });

  app.post(`${base}/bookings/:id/status`, async (req) => {
    const m = await member(db, req, 'booking.attend');
    const { action } = parse(q.bookingAction, req.body);
    if (!can(m.role, 'booking.write') && action !== 'arrive' && action !== 'complete') throw forbidden();
    const b = await visible(m, idParam(req));
    return teamBooking(db, await teamAction(db, m.venueId, b.id, action, m.actor), m.role);
  });

  app.post(`${base}/bookings/:id/reschedule`, async (req) => {
    const m = await member(db, req, 'booking.write');
    const body = parse(q.reschedule, req.body);
    return teamBooking(db, await reschedule(db, m.venueId, idParam(req), body, 'team', m.actor), m.role);
  });

  app.post(`${base}/bookings/:id/extend`, async (req) => {
    const m = await member(db, req, 'booking.write');
    const { minutes } = parse(q.extendBooking, req.body);
    const id = idParam(req);
    try {
      return await teamBooking(db, await extendBooking(db, m.venueId, id, minutes, m.actor), m.role);
    } catch (e) {
      if (e instanceof HttpError && e.code === 'affects_bookings') {
        const rows = await db.select().from(s.bookings).where(and(eq(s.bookings.venueId, m.venueId), inArray(s.bookings.id, e.extra.affectedIds as string[])));
        throw conflict(e.code, e.message, { affected: await teamBookings(db, m.venueId, rows, m.role) });
      }
      throw e;
    }
  });

  app.post(`${base}/bookings/:id/deposit`, async (req) => {
    const m = await member(db, req, 'deposit.manage');
    const body = parse(q.depositAction, req.body);
    const r = await depositAction(db, m.venueId, idParam(req), body, m.actor);
    return { ...(await teamBooking(db, r.booking, m.role)), alternatives: r.alternatives };
  });

  app.get(`${base}/deposits`, async (req) => {
    const m = await member(db, req, 'deposit.manage');
    await mutateIfDue(db, m.venueId);
    const rows = await db.select({ b: s.bookings }).from(s.deposits).innerJoin(s.bookings, eq(s.bookings.id, s.deposits.bookingId))
      .where(and(eq(s.deposits.venueId, m.venueId), or(
        eq(s.deposits.status, 'refund_due'),
        and(eq(s.deposits.status, 'waiting'), eq(s.bookings.status, 'pending_deposit')),
        and(eq(s.deposits.status, 'waiting'), isNotNull(s.deposits.claimedAt), inArray(s.bookings.status, ['expired', 'cancelled'])),
      )))
      .orderBy(desc(s.deposits.claimedAt), s.bookings.startsAt);
    return { items: await teamBookings(db, m.venueId, rows.map((r) => r.b), m.role) };
  });

  app.post(`${base}/messages/:id/manual-sent`, async (req) => {
    const m = await member(db, req, 'booking.write');
    const done = await db.update(s.messages).set({ handledManually: true, status: 'sent', sentAt: new Date() })
      .where(and(eq(s.messages.venueId, m.venueId), eq(s.messages.id, idParam(req)))).returning();
    if (!done.length) throw notFound();
    return { ok: true };
  });

  app.get(`${base}/time-off`, async (req) => {
    const m = await member(db, req, 'timeoff.view_own');
    const rows = await db.select({ o: s.timeOff, name: s.staff.name }).from(s.timeOff).innerJoin(s.staff, eq(s.staff.id, s.timeOff.staffId))
      .where(and(eq(s.timeOff.venueId, m.venueId), gt(s.timeOff.endsAt, new Date()), can(m.role, 'timeoff.manage') ? undefined : eq(s.timeOff.staffId, m.staffId!)))
      .orderBy(s.timeOff.startsAt);
    return { items: rows.map(({ o, name }) => ({ id: o.id, staffId: o.staffId, staffName: name, start: o.startsAt.toISOString(), end: o.endsAt.toISOString(), reason: o.reason })) };
  });

  app.post(`${base}/time-off`, async (req, reply) => {
    const m = await member(db, req, 'timeoff.manage');
    const body = parse(q.timeOffInput, req.body);
    const out = await mutate(db, m.venueId, async (tx) => {
      const [p] = await tx.select().from(s.staff).where(and(eq(s.staff.venueId, m.venueId), eq(s.staff.id, body.staffId)));
      if (!p) throw notFound('الموظفة مش موجودة');
      const [row] = await tx.insert(s.timeOff).values({ venueId: m.venueId, staffId: p.id, startsAt: new Date(body.start), endsAt: new Date(body.end), reason: body.reason }).returning();
      // ما بنلغيش حاجة: بنعرض المتأثر عشان يتنقل
      const affected = await tx.selectDistinct({ id: s.bookingBlocks.bookingId }).from(s.bookingBlocks).where(and(
        eq(s.bookingBlocks.venueId, m.venueId), eq(s.bookingBlocks.staffId, p.id), eq(s.bookingBlocks.active, true),
        sql`${s.bookingBlocks.during} && tstzrange(${body.start}::timestamptz, ${body.end}::timestamptz)`,
      ));
      const list = affected.length
        ? await tx.select().from(s.bookings).where(and(inArray(s.bookings.id, affected.map((a) => a.id)), inArray(s.bookings.status, ['pending_deposit', 'confirmed', 'arrived'])))
        : [];
      await audit(tx, { venueId: m.venueId, userId: m.userId, actor: m.name, action: 'timeoff.created', entity: 'staff', entityId: p.id, data: { from: body.start, to: body.end } });
      return { id: row!.id, list };
    });
    return reply.status(201).send({ id: out.id, affected: await teamBookings(db, m.venueId, out.list, m.role) });
  });

  app.delete(`${base}/time-off/:id`, async (req) => {
    const m = await member(db, req, 'timeoff.manage');
    const id = idParam(req);
    await mutate(db, m.venueId, async (tx) => {
      const gone = await tx.delete(s.timeOff).where(and(eq(s.timeOff.venueId, m.venueId), eq(s.timeOff.id, id))).returning();
      if (!gone.length) throw notFound();
      await audit(tx, { venueId: m.venueId, userId: m.userId, actor: m.name, action: 'timeoff.removed', entity: 'staff', entityId: gone[0]!.staffId });
    });
    return { ok: true };
  });
}

/** ينهي الحفظ المنتهي بس لو فيه حاجة منتهية، عشان القراءة ما تاخدش قفل على الفاضي */
export async function mutateIfDue(db: Database, venueId: string) {
  const [due] = await db.select({ id: s.bookings.id }).from(s.bookings)
    .where(and(eq(s.bookings.venueId, venueId), eq(s.bookings.status, 'pending_deposit'), lt(s.bookings.holdExpiresAt, new Date()))).limit(1);
  if (due) await mutate(db, venueId, async () => {});
}

/** «النهارده»: لو لسه شيفت امبارح شغال (بعد نص الليل) يبقى امبارح */
export async function businessToday(db: Database, venue: Venue, now: number) {
  const date = utcToLocal(now, venue.timezone).date;
  const prev = addDays(date, -1);
  const calendar = await loadCalendar(db, venue.id, prev);
  const team = await db.select({ id: s.staff.id }).from(s.staff).where(and(eq(s.staff.venueId, venue.id), eq(s.staff.active, true)));
  const running = team.some((p) => shiftIntervals(calendar, p.id, prev, venue.timezone).some((i) => i.start <= now && now < i.end));
  return running ? prev : date;
}
