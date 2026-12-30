import { randomInt } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import {
  MINUTE, UNDO, canTransition, utcToLocal, customerCanChange, depositAfterCancel, extendHold, type Stage,
} from '@booking/core';
import {
  schema as s, audit, bookingToken, cancelPendingMessages, deactivateBlocks, enqueueBookingMessage, enqueueReminders,
  expireHolds, lockVenue, notifyVenue, sha256, type Database, type Tx,
} from '@booking/db';
import { HttpError, conflict, invalidState, notFound, pgCode } from '../errors';
import {
  alternatives, conflictingBookings, getService, insertBlocks, place, slotTaken, stillFree,
  type Booking, type Shape, type Venue,
} from './plan';

export interface Actor { userId: string | null; name: string }
export const CUSTOMER: Actor = { userId: null, name: 'العميلة' };

/**
 * كل تعديل على الجدول: transaction + قفل المكان + إنهاء الحفظ المنتهي.
 * الـexclusion constraint هو الحماية الأخيرة.
 */
export async function mutate<T>(db: Database, venueId: string, fn: (tx: Tx, venue: Venue) => Promise<T>): Promise<T> {
  try {
    // الإنهاء في transaction لوحده عشان يفضل حتى لو العملية بعده اترفضت
    await db.transaction(async (tx) => {
      await lockVenue(tx, venueId);
      await expireHolds(tx, venueId);
    });
    return await db.transaction(async (tx) => {
      const venue = await lockVenue(tx, venueId);
      if (!venue) throw notFound();
      await expireHolds(tx, venueId);
      const out = await fn(tx, venue);
      await notifyVenue(tx, venueId);
      return out;
    });
  } catch (e) {
    if (pgCode(e) === '23P01') throw conflict('slot_taken', 'المعاد ده اتاخد. اختاري غيره.', { alternatives: [] });
    throw e;
  }
}

export async function getBooking(tx: Tx | Database, venueId: string, id: string) {
  const [b] = await tx.select().from(s.bookings).where(and(eq(s.bookings.venueId, venueId), eq(s.bookings.id, id)));
  if (!b) throw notFound('الحجز مش موجود');
  return b;
}
const getDeposit = async (tx: Tx, bookingId: string) => (await tx.select().from(s.deposits).where(eq(s.deposits.bookingId, bookingId)))[0];
const phoneOf = async (tx: Tx, b: Booking) => (await tx.select({ phone: s.customers.phone }).from(s.customers).where(eq(s.customers.id, b.customerId)))[0]?.phone ?? null;
const log = (tx: Tx, b: { venueId: string; id: string }, actor: Actor, action: string, data?: Record<string, unknown>) =>
  audit(tx, { venueId: b.venueId, userId: actor.userId, actor: actor.name, action, entity: 'booking', entityId: b.id, data });
const update = async (tx: Tx, b: Booking, set: Partial<typeof s.bookings.$inferInsert>) =>
  (await tx.update(s.bookings).set(set).where(eq(s.bookings.id, b.id)).returning())[0]!;

async function newCode(tx: Tx, venueId: string) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    const code = Array.from({ length: 5 }, () => alphabet[randomInt(alphabet.length)]).join('');
    const [taken] = await tx.select({ id: s.bookings.id }).from(s.bookings).where(and(eq(s.bookings.venueId, venueId), eq(s.bookings.code, code)));
    if (!taken) return code;
  }
}

export interface NewBooking {
  serviceId: string; staffId: string; start: string; name: string; phone: string; policyVersion?: number;
  waiveReason?: string; depositReceived?: boolean;
}

export async function createBooking(
  db: Database, venueId: string, input: NewBooking, opts: { source: 'online' | 'phone'; actor: Actor; key?: string },
) {
  const requestHash = sha256(JSON.stringify([input.serviceId, input.staffId, input.start, input.name, input.phone]));
  return mutate(db, venueId, async (tx, venue) => {
    if (opts.key) {
      const [seen] = await tx.select().from(s.idempotencyKeys).where(and(eq(s.idempotencyKeys.venueId, venueId), eq(s.idempotencyKeys.key, opts.key)));
      if (seen) {
        if (seen.requestHash !== requestHash) throw new HttpError(422, 'key_reused', 'مفتاح الطلب اتستخدم قبل كده بطلب مختلف');
        return { booking: await getBooking(tx, venueId, seen.bookingId), replayed: true };
      }
    }
    const online = opts.source === 'online';
    if (online && !venue.setupCompleted) throw conflict('not_ready', 'المكان لسه بيجهز صفحة الحجز');
    const svc = await getService(tx, venueId, input.serviceId);
    if (!svc.active) throw conflict('service_unavailable', 'الخدمة دي مش متاحة دلوقتي');
    if (input.staffId !== 'any' && !svc.staffIds.includes(input.staffId)) throw conflict('staff_unavailable', 'الموظفة دي مش بتقدم الخدمة دي');
    if (online && input.policyVersion !== venue.policyVersion) throw conflict('policy_changed', 'سياسة المكان اتغيرت. راجعيها وأكدي تاني.');
    const start = Date.parse(input.start);
    const now = Date.now();
    if (start < now - (online ? 0 : 60 * MINUTE)) throw conflict('past', 'المعاد ده عدى');
    if (start > now + (venue.bookingWindowDays + 1) * 24 * 60 * MINUTE) throw conflict('too_far', 'المعاد أبعد من المسموح');

    if (online) {
      const [blocked] = await tx.select().from(s.blockedPhones).where(and(eq(s.blockedPhones.venueId, venueId), eq(s.blockedPhones.phone, input.phone)));
      if (blocked) throw new HttpError(403, 'blocked', 'مش هينفع تحجزي من اللينك. كلمي المكان.');
      if (svc.deposit > 0) {
        const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(s.bookings)
          .innerJoin(s.customers, eq(s.customers.id, s.bookings.customerId))
          .where(and(eq(s.bookings.venueId, venueId), eq(s.bookings.status, 'pending_deposit'), eq(s.customers.phone, input.phone)));
        if (n >= venue.maxPendingPerPhone) throw new HttpError(429, 'too_many_pending', 'عندك حجوزات مستنية العربون. حوّلي أو الغي واحد الأول.');
      }
    }

    const shape: Shape = { stages: svc.stages, resourceTypeIds: svc.resourceTypeIds, staffIds: input.staffId === 'any' ? svc.staffIds : [input.staffId] };
    const spot = await place(tx, venue, shape, start, { grid: online });

    const [customer] = await tx.insert(s.customers).values({ venueId, name: input.name, phone: input.phone })
      // من اللينك ما ينفعش حد يغيّر اسم عميلة مسجلة بمجرد ما يعرف رقمها
      .onConflictDoUpdate({ target: [s.customers.venueId, s.customers.phone], set: { name: online ? sql`customers.name` : input.name } }).returning();

    const needsDeposit = svc.deposit > 0;
    const waived = needsDeposit && !online && !!input.waiveReason;
    const received = needsDeposit && !online && !waived && !!input.depositReceived;
    const pending = needsDeposit && !waived && !received;
    const id = crypto.randomUUID();
    const [booking] = await tx.insert(s.bookings).values({
      id, venueId, customerId: customer!.id, customerName: input.name, serviceId: svc.id, staffId: spot.staffId, resourceIds: spot.resourceIds,
      status: pending ? 'pending_deposit' : 'confirmed', source: opts.source, businessDate: spot.date,
      startsAt: new Date(start), endsAt: new Date(start + svc.stages.reduce((a, x) => a + x.minutes, 0) * MINUTE),
      serviceName: svc.name, price: svc.price, depositAmount: svc.deposit, stages: svc.stages, code: await newCode(tx, venueId),
      tokenHash: sha256(bookingToken(id)),
      holdExpiresAt: pending ? new Date(now + venue.holdMinutes * MINUTE) : null,
      policyText: venue.policyText, policyVersion: venue.policyVersion, cancelWindowHours: venue.cancelWindowHours,
      createdBy: opts.actor.userId,
    }).returning();
    const b = booking!;
    await insertBlocks(tx, b);
    if (needsDeposit) {
      await tx.insert(s.deposits).values({
        venueId, bookingId: id, amount: svc.deposit, status: waived ? 'waived' : received ? 'received' : 'waiting',
        waiveReason: waived ? input.waiveReason : null, receivedAt: received ? new Date() : null, handledBy: waived || received ? opts.actor.userId : null,
      });
    }
    if (pending) await enqueueBookingMessage(tx, venue, b, input.phone, 'hold');
    else {
      await enqueueBookingMessage(tx, venue, b, input.phone, 'confirmed');
      await enqueueReminders(tx, venue, b, input.phone);
    }
    if (opts.key) await tx.insert(s.idempotencyKeys).values({ venueId, key: opts.key, requestHash, bookingId: id });
    await log(tx, b, opts.actor, 'booking.created', { source: opts.source, code: b.code, ...(waived ? { waiveReason: input.waiveReason } : {}) });
    return { booking: b, replayed: false };
  });
}

async function confirm(tx: Tx, venue: Venue, b: Booking) {
  const next = await update(tx, b, { status: 'confirmed', holdExpiresAt: null });
  await cancelPendingMessages(tx, b.id);
  const phone = await phoneOf(tx, b);
  await enqueueBookingMessage(tx, venue, next, phone, 'confirmed');
  await enqueueReminders(tx, venue, next, phone);
  return next;
}

async function cancel(tx: Tx, venue: Venue, b: Booking, by: 'venue' | 'customer', actor: Actor) {
  if (!canTransition(b.status, 'cancelled')) throw invalidState();
  const next = await update(tx, b, { status: 'cancelled', holdExpiresAt: null });
  await deactivateBlocks(tx, b.id);
  await cancelPendingMessages(tx, b.id);
  const dep = await getDeposit(tx, b.id);
  if (dep) await tx.update(s.deposits).set({ status: depositAfterCancel(dep.status, by, customerCanChange(b.startsAt.getTime(), b.cancelWindowHours, Date.now())) }).where(eq(s.deposits.id, dep.id));
  await enqueueBookingMessage(tx, venue, next, await phoneOf(tx, b), 'cancelled');
  await log(tx, b, actor, 'booking.cancelled', { by });
  return next;
}

export type TeamAction = 'arrive' | 'complete' | 'no_show' | 'cancel' | 'undo';

export function teamAction(db: Database, venueId: string, id: string, action: TeamAction, actor: Actor) {
  return mutate(db, venueId, async (tx, venue) => {
    const b = await getBooking(tx, venueId, id);
    if (action === 'cancel') return cancel(tx, venue, b, 'venue', actor);
    if (action === 'undo') {
      const back = UNDO[b.status];
      if (!back) throw invalidState();
      if (!(await stillFree(tx, venue, b))) throw conflict('slot_taken', 'الوقت ده اتحجز لحد تاني، مش هينفع تتراجعي.');
      const next = await update(tx, b, { status: back, completedAt: null });
      await tx.delete(s.bookingBlocks).where(eq(s.bookingBlocks.bookingId, b.id));
      await insertBlocks(tx, next);
      if (b.status === 'no_show') await tx.update(s.deposits).set({ status: 'received' }).where(and(eq(s.deposits.bookingId, b.id), eq(s.deposits.status, 'kept')));
      await log(tx, b, actor, 'booking.undo', { from: b.status, to: back });
      return next;
    }
    const to = ({ arrive: 'arrived', complete: 'completed', no_show: 'no_show' } as const)[action];
    if (!canTransition(b.status, to)) throw invalidState();
    // «وصلت» و«خلصت» لمعاد يوم لسه ما جاش كانت بتفضّي وقته لعميلة تانية
    if (to !== 'no_show' && b.businessDate > utcToLocal(Date.now(), venue.timezone).date) throw conflict('too_early', 'المعاد ده لسه يومه ما جاش');
    if (to === 'no_show' && b.startsAt.getTime() > Date.now()) throw conflict('too_early', 'المعاد لسه ما جاش');
    const next = await update(tx, b, { status: to, completedAt: to === 'completed' ? new Date() : null });
    if (to === 'no_show') {
      await deactivateBlocks(tx, b.id);
      await cancelPendingMessages(tx, b.id);
      await tx.update(s.deposits).set({ status: 'kept' }).where(and(eq(s.deposits.bookingId, b.id), eq(s.deposits.status, 'received')));
    }
    if (to !== 'no_show') await cancelPendingMessages(tx, b.id);
    if (to === 'completed') {
      // خلصت بدري: الباقي يتفضى
      const now = new Date().toISOString();
      await tx.update(s.bookingBlocks).set({ active: false }).where(and(eq(s.bookingBlocks.bookingId, b.id), sql`lower(${s.bookingBlocks.during}) >= ${now}::timestamptz`));
      await tx.update(s.bookingBlocks).set({ during: sql`tstzrange(lower(${s.bookingBlocks.during}), ${now}::timestamptz)` })
        .where(and(eq(s.bookingBlocks.bookingId, b.id), eq(s.bookingBlocks.active, true), sql`upper(${s.bookingBlocks.during}) > ${now}::timestamptz`));
    }
    await log(tx, b, actor, `booking.${to}`);
    return next;
  });
}

export function reschedule(db: Database, venueId: string, id: string, input: { start: string; staffId?: string }, by: 'team' | 'customer', actor: Actor) {
  return mutate(db, venueId, async (tx, venue) => {
    const b = await getBooking(tx, venueId, id);
    const allowed = by === 'team' ? ['pending_deposit', 'confirmed', 'arrived'] : ['pending_deposit', 'confirmed'];
    if (!allowed.includes(b.status)) throw invalidState();
    const now = Date.now();
    const start = Date.parse(input.start);
    if (by === 'customer') {
      if (!customerCanChange(b.startsAt.getTime(), b.cancelWindowHours, now)) throw conflict('window_closed', 'مهلة التغيير من اللينك خلصت. كلمي المكان.');
      if (start < now || start > now + (venue.bookingWindowDays + 1) * 24 * 60 * MINUTE) throw conflict('past', 'المعاد ده مش متاح');
    }
    if (b.status !== 'arrived' && start < now - 60 * MINUTE) throw conflict('past', 'المعاد ده عدى');
    const svc = await getService(tx, venueId, b.serviceId);
    const wanted = input.staffId ?? b.staffId;
    if (wanted !== 'any' && !svc.staffIds.includes(wanted)) throw conflict('staff_unavailable', 'الموظفة دي مش بتقدم الخدمة دي');
    // المدة والمراحل المنسوخة مع الحجز هي اللي بتتنقل
    const shape: Shape = { stages: b.stages, resourceTypeIds: svc.resourceTypeIds, staffIds: wanted === 'any' ? svc.staffIds : [wanted] };
    const spot = await place(tx, venue, shape, start, { excludeBookingId: b.id, grid: by === 'customer' });
    await tx.delete(s.bookingBlocks).where(eq(s.bookingBlocks.bookingId, b.id));
    const next = await update(tx, b, {
      startsAt: new Date(start), endsAt: new Date(start + (b.endsAt.getTime() - b.startsAt.getTime())),
      businessDate: spot.date, staffId: spot.staffId, resourceIds: spot.resourceIds,
    });
    await insertBlocks(tx, next);
    await cancelPendingMessages(tx, b.id);
    const phone = await phoneOf(tx, b);
    if (next.status === 'confirmed') {
      await enqueueBookingMessage(tx, venue, next, phone, 'rescheduled');
      await enqueueReminders(tx, venue, next, phone);
    }
    await log(tx, b, actor, 'booking.rescheduled', { from: b.startsAt.toISOString(), to: next.startsAt.toISOString() });
    return next;
  });
}

/** التأخير: مد المرحلة الأخيرة. لو هيخبط في حجز تاني بنرجّع المتأثرين */
export function extendBooking(db: Database, venueId: string, id: string, minutes: number, actor: Actor) {
  return mutate(db, venueId, async (tx) => {
    const b = await getBooking(tx, venueId, id);
    if (!['pending_deposit', 'confirmed', 'arrived'].includes(b.status)) throw invalidState();
    const stages: Stage[] = b.stages.map((x, i) => (i === b.stages.length - 1 ? { ...x, minutes: x.minutes + minutes } : x));
    const affected = await conflictingBookings(tx, b, stages);
    if (affected.length) throw conflict('affects_bookings', 'المد هيخبط في حجوزات تانية. انقليها الأول.', { affectedIds: affected.map((a) => a.id) });
    await tx.delete(s.bookingBlocks).where(eq(s.bookingBlocks.bookingId, b.id));
    const next = await update(tx, b, { stages, endsAt: new Date(b.endsAt.getTime() + minutes * MINUTE) });
    await insertBlocks(tx, next);
    await log(tx, b, actor, 'booking.extended', { minutes });
    return next;
  });
}

export type DepositAction = { action: 'received' | 'refunded' | 'kept' } | { action: 'waive'; reason: string };

export function depositAction(db: Database, venueId: string, id: string, input: DepositAction, actor: Actor) {
  return mutate(db, venueId, async (tx, venue) => {
    let b = await getBooking(tx, venueId, id);
    const dep = await getDeposit(tx, b.id);
    if (!dep) throw invalidState();
    const set = async (values: Partial<typeof s.deposits.$inferInsert>) => {
      await tx.update(s.deposits).set({ ...values, handledBy: actor.userId }).where(eq(s.deposits.id, dep.id));
    };
    let alts: Awaited<ReturnType<typeof alternatives>> | undefined;
    if (input.action === 'received') {
      if (dep.status !== 'waiting') throw invalidState();
      if (b.status === 'pending_deposit') {
        await set({ status: 'received', receivedAt: new Date() });
        b = await confirm(tx, venue, b);
      } else if (b.status === 'expired' && b.startsAt.getTime() > Date.now() && (await stillFree(tx, venue, b))) {
        await set({ status: 'received', receivedAt: new Date() });
        await tx.delete(s.bookingBlocks).where(eq(s.bookingBlocks.bookingId, b.id));
        await insertBlocks(tx, b);
        b = await confirm(tx, venue, b);
      } else if (b.status === 'expired' || b.status === 'cancelled') {
        await set({ status: 'refund_due', receivedAt: new Date() });
        const svc = await getService(tx, venueId, b.serviceId);
        alts = await alternatives(tx, venue, { stages: b.stages, resourceTypeIds: svc.resourceTypeIds, staffIds: svc.staffIds }, b.startsAt.getTime());
      } else throw invalidState();
    } else if (input.action === 'waive') {
      if (dep.status !== 'waiting' || b.status !== 'pending_deposit') throw invalidState();
      await set({ status: 'waived', waiveReason: input.reason });
      b = await confirm(tx, venue, b);
    } else {
      if (dep.status !== 'refund_due') throw invalidState();
      await set({ status: input.action, refundedAt: input.action === 'refunded' ? new Date() : null });
    }
    await log(tx, b, actor, `deposit.${input.action}`, input.action === 'waive' ? { reason: input.reason } : {});
    return { booking: b, alternatives: alts };
  });
}

// ---- من لينك العميلة ----

export async function findByToken(db: Database | Tx, token: string) {
  const [b] = await db.select().from(s.bookings).where(eq(s.bookings.tokenHash, sha256(token)));
  if (!b) throw notFound('اللينك ده غلط أو منتهي');
  return b;
}

export function claimDeposit(db: Database, b0: Booking) {
  return mutate(db, b0.venueId, async (tx, venue) => {
    const b = await getBooking(tx, b0.venueId, b0.id);
    const dep = await getDeposit(tx, b.id);
    if (b.status !== 'pending_deposit' || !dep) throw conflict('hold_ended', 'الحفظ انتهى. احجزي معاد تاني أو كلمي المكان.');
    if (dep.claimedAt) return b; // مرة واحدة بس
    await tx.update(s.deposits).set({ claimedAt: new Date() }).where(eq(s.deposits.id, dep.id));
    const until = extendHold({ holdExpiresAt: b.holdExpiresAt!.getTime(), extended: b.holdExtended, extendMinutes: venue.holdExtendMinutes, now: Date.now() });
    const next = until ? await update(tx, b, { holdExpiresAt: new Date(until), holdExtended: true }) : b;
    await log(tx, b, CUSTOMER, 'deposit.claimed');
    return next;
  });
}

export function customerCancel(db: Database, b0: Booking) {
  return mutate(db, b0.venueId, async (tx, venue) => {
    const b = await getBooking(tx, b0.venueId, b0.id);
    if (!customerCanChange(b.startsAt.getTime(), b.cancelWindowHours, Date.now())) throw conflict('window_closed', 'مهلة الإلغاء من اللينك خلصت. كلمي المكان.');
    return cancel(tx, venue, b, 'customer', CUSTOMER);
  });
}

export { slotTaken };
