import { and, eq, inArray, lte, sql } from 'drizzle-orm';
import type { Conn, Tx } from '../client';
import { auditLog, bookingBlocks, bookings, venues } from '../schema';
import { cancelPendingMessages } from './messages';

/** كل عملية بتغير الجدول تاخد القفل ده جوه الـtransaction */
export async function lockVenue(tx: Tx, venueId: string) {
  const [v] = await tx.select().from(venues).where(eq(venues.id, venueId)).for('update');
  return v;
}

export async function deactivateBlocks(tx: Conn, bookingId: string) {
  await tx.update(bookingBlocks).set({ active: false }).where(eq(bookingBlocks.bookingId, bookingId));
}

/** بيوصل للمستمعين بعد الـcommit بس */
export async function notifyVenue(tx: Conn, venueId: string) {
  await tx.execute(sql`select pg_notify('venue_changed', ${venueId})`);
}

export async function audit(
  tx: Conn,
  entry: { venueId: string; userId: string | null; actor: string; action: string; entity: string; entityId?: string; data?: Record<string, unknown> },
) {
  await tx.insert(auditLog).values(entry);
}

/** انتهاء الحفظ. بيتنادى من الـworker، ومن أي عملية حجز بعد القفل */
export async function expireHolds(tx: Tx, venueId: string, now = new Date()) {
  const due = await tx.update(bookings).set({ status: 'expired' })
    .where(and(eq(bookings.venueId, venueId), eq(bookings.status, 'pending_deposit'), lte(bookings.holdExpiresAt, now)))
    .returning({ id: bookings.id });
  if (!due.length) return 0;
  await tx.update(bookingBlocks).set({ active: false }).where(inArray(bookingBlocks.bookingId, due.map((d) => d.id)));
  for (const d of due) {
    await cancelPendingMessages(tx, d.id);
    await audit(tx, { venueId, userId: null, actor: 'النظام', action: 'booking.expired', entity: 'booking', entityId: d.id });
  }
  await notifyVenue(tx, venueId);
  return due.length;
}
