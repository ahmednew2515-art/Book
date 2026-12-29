import { and, eq, inArray, lt, lte, sql } from 'drizzle-orm';
import { MINUTE, addDays, formatDate, formatMoney, shiftIntervals, utcToLocal } from '@booking/core';
import { schema as s, dayReport, expireHolds, loadCalendar, lockVenue, messageBody, notifyVenue, type Database } from '@booking/db';
import { SendError, type Provider } from './providers';

export const MAX_ATTEMPTS = 5;

/** الرسايل اللي وقتها جه */
export async function dueMessages(db: Database, now = new Date(), limit = 100) {
  const rows = await db.select({ id: s.messages.id }).from(s.messages)
    .where(and(eq(s.messages.status, 'pending'), lte(s.messages.scheduledAt, now))).orderBy(s.messages.scheduledAt).limit(limit);
  return rows.map((r) => r.id);
}

/**
 * يبعت رسالة واحدة. الحجز (claim) ذرّي فمفيش تكرار، وبيتأكد إن الحجز لسه قائم وفي نفس المعاد.
 * بيرمي خطأ بس لو ينفع نعيد المحاولة.
 */
export async function sendMessage(db: Database, provider: Provider, id: string, now = Date.now()) {
  const [m] = await db.update(s.messages).set({ status: 'sending', attempts: sql`${s.messages.attempts} + 1`, sentAt: new Date(now) })
    .where(and(eq(s.messages.id, id), eq(s.messages.status, 'pending'), lte(s.messages.scheduledAt, new Date(now)))).returning();
  if (!m) return 'skipped' as const;
  const finish = async (set: Partial<typeof s.messages.$inferInsert>) => {
    await db.update(s.messages).set(set).where(eq(s.messages.id, id));
    await notifyVenue(db, m.venueId);
  };
  const [venue] = await db.select().from(s.venues).where(eq(s.venues.id, m.venueId));
  if (m.bookingId) {
    const [b] = await db.select().from(s.bookings).where(eq(s.bookings.id, m.bookingId));
    const wanted = m.kind === 'hold' ? 'pending_deposit' : m.kind === 'cancelled' ? 'cancelled' : 'confirmed';
    const sameTime = b?.startsAt.getTime() === m.expectedStartsAt?.getTime();
    const tooLate = !!b && m.kind !== 'cancelled' && b.startsAt.getTime() <= now;
    const holdOver = m.kind === 'hold' && !!b?.holdExpiresAt && b.holdExpiresAt.getTime() <= now;
    if (!b || b.status !== wanted || !sameTime || tooLate || holdOver) {
      await finish({ status: 'cancelled' });
      return 'cancelled' as const;
    }
  }
  if (!m.toPhone) {
    await finish({ status: 'cancelled' });
    return 'cancelled' as const;
  }
  try {
    const { full } = messageBody(m.kind, m.params, m.bookingId, venue!.primarySite);
    const providerId = await provider.send({ id, to: m.toPhone, kind: m.kind, params: full });
    await finish({ status: 'sent', providerId, error: null, sentAt: new Date() });
    return 'sent' as const;
  } catch (e) {
    const retry = e instanceof SendError && e.retry && m.attempts < MAX_ATTEMPTS;
    const error = e instanceof SendError ? e.message : 'خطأ غير متوقع';
    await finish({ status: retry ? 'pending' : 'failed', error });
    if (retry) throw e;
    return 'failed' as const;
  }
}

/** رسالة فضلت «بتتبعت» (الـworker وقع): ما نعيدهاش، تظهر للاستقبال */
export async function markStuck(db: Database, now = Date.now()) {
  await db.update(s.messages).set({ status: 'failed', error: 'مش مؤكد إنها اتبعتت. ابعتيها يدوي.' })
    .where(and(eq(s.messages.status, 'sending'), lt(s.messages.sentAt, new Date(now - 10 * MINUTE))));
}

export async function expireAll(db: Database, now = new Date()) {
  const venues = await db.selectDistinct({ id: s.bookings.venueId }).from(s.bookings)
    .where(and(eq(s.bookings.status, 'pending_deposit'), lte(s.bookings.holdExpiresAt, now)));
  let n = 0;
  for (const v of venues) {
    n += await db.transaction(async (tx) => {
      await lockVenue(tx, v.id);
      return expireHolds(tx, v.id, now);
    });
  }
  return n;
}

/** ملخص اليوم بعد قفل آخر شيفت، مرة واحدة لكل صاحبة مكان ليها موبايل */
export async function dailySummaries(db: Database, now = Date.now()) {
  const venues = await db.select().from(s.venues).where(and(eq(s.venues.summaryEnabled, true), eq(s.venues.setupCompleted, true)));
  for (const v of venues) {
    const today = utcToLocal(now, v.timezone).date;
    for (const date of [addDays(today, -1), today]) {
      const calendar = await loadCalendar(db, v.id, date);
      const team = await db.select({ id: s.staff.id }).from(s.staff).where(and(eq(s.staff.venueId, v.id), eq(s.staff.active, true)));
      const closes = Math.max(0, ...team.flatMap((p) => shiftIntervals(calendar, p.id, date, v.timezone).map((i) => i.end)));
      if (!closes || now < closes || now - closes > 6 * 60 * MINUTE) continue;
      const owners = await db.select({ id: s.users.id, phone: s.users.phone }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
        .where(and(eq(s.memberships.venueId, v.id), inArray(s.memberships.role, ['owner'])));
      const withPhone = owners.filter((o) => o.phone);
      if (!withPhone.length) continue;
      const r = await dayReport(db, v.id, date, v.timezone);
      const params = {
        venue: v.name, date: formatDate(date), count: String(r.count), value: formatMoney(r.value),
        deposits: formatMoney(r.depositReceived), noshow: String(r.noShowCount), usage: `${r.utilization}%`,
      };
      await db.insert(s.messages).values(withPhone.map((o) => ({
        venueId: v.id, kind: 'daily_summary' as const, toPhone: o.phone, params, scheduledAt: new Date(now), dedupeKey: `summary:${v.id}:${date}:${o.id}`,
      }))).onConflictDoNothing();
    }
  }
}

export async function maintenance(db: Database, now = Date.now()) {
  await expireAll(db, new Date(now));
  await markStuck(db, now);
  await dailySummaries(db, now);
}
