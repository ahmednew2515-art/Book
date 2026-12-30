import { and, eq, inArray } from 'drizzle-orm';
import { MINUTE, formatDateTime, formatMoney, renderMessage, TEMPLATES } from '@booking/core';
import type { Conn } from '../client';
import { messages, type MessageKind } from '../schema';
import { manageUrl } from '../token';

export interface MessageBooking {
  id: string; venueId: string; customerName: string; serviceName: string; startsAt: Date; depositAmount: number; code: string;
}
export interface MessageVenue { name: string; instapayAddress: string; timezone: string; primarySite: 'glass' | 'soft' | 'safi' }

function paramsFor(v: MessageVenue, b: MessageBooking) {
  return {
    name: b.customerName, venue: v.name, service: b.serviceName,
    when: formatDateTime(b.startsAt.getTime(), v.timezone),
    amount: formatMoney(b.depositAmount), instapay: v.instapayAddress, code: b.code,
  };
}

/** اللينك بيتضاف وقت الإرسال بس، عشان الرمز ما يتخزنش */
export function messageBody(kind: MessageKind, params: Record<string, string>, bookingId: string | null, site: 'glass' | 'soft' | 'safi') {
  const full = bookingId && (TEMPLATES[kind].vars as readonly string[]).includes('link') ? { ...params, link: manageUrl(site, bookingId) } : params;
  return { full, text: renderMessage(kind, full) };
}

/** outbox: لازم يتنادى جوه نفس transaction الحجز */
export async function enqueueBookingMessage(
  tx: Conn, v: MessageVenue, b: MessageBooking, phone: string | null, kind: MessageKind, scheduledAt = new Date(),
) {
  if (!phone) return;
  await tx.insert(messages).values({
    venueId: b.venueId, bookingId: b.id, kind, toPhone: phone, params: paramsFor(v, b), scheduledAt,
    expectedStartsAt: b.startsAt, dedupeKey: `${b.id}:${kind}:${b.startsAt.getTime()}`,
  }).onConflictDoUpdate({
    target: messages.dedupeKey,
    set: { status: 'pending', scheduledAt, attempts: 0, error: null },
    setWhere: eq(messages.status, 'cancelled'),
  });
}

/** التذكير اللي وقته عدى وقت الحجز بيتساب */
export async function enqueueReminders(tx: Conn, v: MessageVenue, b: MessageBooking, phone: string | null, now = Date.now()) {
  for (const [kind, hours] of [['reminder_24h', 24], ['reminder_3h', 3]] as const) {
    const at = b.startsAt.getTime() - hours * 60 * MINUTE;
    if (at > now) await enqueueBookingMessage(tx, v, b, phone, kind, new Date(at));
  }
}

export async function cancelPendingMessages(tx: Conn, bookingId: string) {
  await tx.update(messages).set({ status: 'cancelled' })
    .where(and(eq(messages.bookingId, bookingId), inArray(messages.status, ['pending', 'failed'])));
}
