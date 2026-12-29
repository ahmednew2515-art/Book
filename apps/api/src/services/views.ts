import { and, eq, inArray } from 'drizzle-orm';
import { customerCanChange, formatDateTime, toWhatsappNumber, utcToLocal, type Role } from '@booking/core';
import { schema as s, messageBody, type Database, type Conn } from '@booking/db';
import type { BookingDetails, ManageBooking, TeamBooking } from '@booking/contracts';
import type { Booking, Venue } from './plan';

export async function teamBookings(db: Conn, venueId: string, list: Booking[], role: Role): Promise<TeamBooking[]> {
  if (!list.length) return [];
  const ids = list.map((b) => b.id);
  const [deposits, customers, units, failed] = await Promise.all([
    db.select().from(s.deposits).where(inArray(s.deposits.bookingId, ids)),
    db.select({ id: s.customers.id, phone: s.customers.phone }).from(s.customers).where(inArray(s.customers.id, list.map((b) => b.customerId))),
    db.select().from(s.resources).where(eq(s.resources.venueId, venueId)),
    db.select({ bookingId: s.messages.bookingId }).from(s.messages)
      .where(and(inArray(s.messages.bookingId, ids), eq(s.messages.status, 'failed'), eq(s.messages.handledManually, false))),
  ]);
  const staffOnly = role === 'staff';
  return list.map((b) => {
    const d = deposits.find((x) => x.bookingId === b.id);
    return {
      id: b.id, status: b.status, source: b.source, code: b.code, customerName: b.customerName,
      phone: staffOnly ? null : customers.find((c) => c.id === b.customerId)?.phone ?? null,
      serviceId: b.serviceId, serviceName: b.serviceName, staffId: b.staffId, businessDate: b.businessDate,
      startsAt: b.startsAt.toISOString(), endsAt: b.endsAt.toISOString(), price: b.price, stages: b.stages,
      resources: b.resourceIds.map((id) => units.find((u) => u.id === id)?.name ?? '').filter(Boolean),
      holdExpiresAt: b.holdExpiresAt?.toISOString() ?? null,
      deposit: d && !staffOnly ? { status: d.status, amount: d.amount, claimedAt: d.claimedAt?.toISOString() ?? null, waiveReason: d.waiveReason } : null,
      failedMessages: staffOnly ? 0 : failed.filter((f) => f.bookingId === b.id).length,
    };
  });
}

export const teamBooking = async (db: Conn, b: Booking, role: Role) => (await teamBookings(db, b.venueId, [b], role))[0]!;

export async function bookingDetails(db: Database, venue: Venue, b: Booking, role: Role): Promise<BookingDetails> {
  const base = await teamBooking(db, b, role);
  if (role === 'staff') return { ...base, messages: [] };
  const rows = await db.select().from(s.messages).where(eq(s.messages.bookingId, b.id)).orderBy(s.messages.scheduledAt, s.messages.createdAt);
  return {
    ...base,
    messages: rows.filter((m) => m.status !== 'cancelled').map((m) => {
      const { text } = messageBody(m.kind, m.params, m.bookingId, venue.primarySite);
      const due = m.scheduledAt.getTime() <= Date.now();
      // زر wa.me للرسايل المستحقة اللي ما اتبعتتش فعلًا (فشلت، أو المزود log)
      const needsHand = due && m.toPhone && !m.handledManually && (m.status === 'failed' || m.status === 'pending' || m.providerId?.startsWith('log:'));
      return {
        id: m.id, kind: m.kind, status: m.handledManually ? 'sent_manually' : m.providerId?.startsWith('log:') ? 'logged' : m.status,
        scheduledAt: m.scheduledAt.toISOString(), error: m.error, text,
        waUrl: needsHand ? `https://wa.me/${toWhatsappNumber(m.toPhone!)}?text=${encodeURIComponent(text)}` : null,
      };
    }),
  };
}

export async function manageView(db: Database, b: Booking): Promise<ManageBooking> {
  const [[venue], [staff], [dep]] = await Promise.all([
    db.select().from(s.venues).where(eq(s.venues.id, b.venueId)),
    db.select().from(s.staff).where(eq(s.staff.id, b.staffId)),
    db.select().from(s.deposits).where(eq(s.deposits.bookingId, b.id)),
  ]);
  const v = venue!;
  const now = Date.now();
  const holdOver = b.status === 'pending_deposit' && !!b.holdExpiresAt && b.holdExpiresAt.getTime() <= now;
  const status = holdOver ? 'expired' : b.status;
  return {
    status, code: b.code, customerName: b.customerName, serviceId: b.serviceId, serviceName: b.serviceName,
    staffId: b.staffId, staffName: staff!.name, startsAt: b.startsAt.toISOString(), endsAt: b.endsAt.toISOString(),
    when: formatDateTime(b.startsAt.getTime(), v.timezone), price: b.price,
    deposit: dep ? { status: dep.status, amount: dep.amount, claimed: !!dep.claimedAt } : null,
    holdExpiresAt: status === 'pending_deposit' ? b.holdExpiresAt?.toISOString() ?? null : null, holdExtended: b.holdExtended,
    canChange: (status === 'confirmed' || status === 'pending_deposit') && customerCanChange(b.startsAt.getTime(), b.cancelWindowHours, now),
    policyText: b.policyText, cancelWindowHours: b.cancelWindowHours,
    venue: {
      slug: v.slug, name: v.name, phone: v.phone, instapayAddress: v.instapayAddress, timezone: v.timezone,
      today: utcToLocal(now, v.timezone).date, bookingWindowDays: v.bookingWindowDays,
    },
    serverNow: new Date(now).toISOString(),
  };
}
