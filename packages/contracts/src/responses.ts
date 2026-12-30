import { z } from 'zod';
import { BOOKING_STATUSES, DEPOSIT_STATUSES, ROLES } from '@booking/core';

const stage = z.object({ kind: z.enum(['work', 'wait', 'finish']), minutes: z.number(), needsStaff: z.boolean() });
const shift = z.object({ start: z.number(), end: z.number() });

export const publicVenue = z.object({
  slug: z.string(), name: z.string(), area: z.string(), phone: z.string(), timezone: z.string(),
  ready: z.boolean(), today: z.string(), bookingWindowDays: z.number(), policyText: z.string(), policyVersion: z.number(),
  cancelWindowHours: z.number(), holdMinutes: z.number(), productName: z.string(),
  services: z.array(z.object({ id: z.string(), name: z.string(), description: z.string(), price: z.number(), deposit: z.number(), minutes: z.number(), staffIds: z.array(z.string()) })),
  staff: z.array(z.object({ id: z.string(), name: z.string(), title: z.string() })),
});
export const slots = z.object({ date: z.string(), slots: z.array(z.object({ start: z.string(), label: z.string() })) });

export const manageBooking = z.object({
  status: z.enum(BOOKING_STATUSES), code: z.string(), customerName: z.string(), serviceId: z.string(), serviceName: z.string(),
  staffId: z.string(), staffName: z.string(), startsAt: z.string(), endsAt: z.string(), when: z.string(),
  price: z.number(), deposit: z.object({ status: z.enum(DEPOSIT_STATUSES), amount: z.number(), claimed: z.boolean() }).nullable(),
  holdExpiresAt: z.string().nullable(), holdExtended: z.boolean(), canChange: z.boolean(), policyText: z.string(), cancelWindowHours: z.number(),
  venue: z.object({ slug: z.string(), name: z.string(), phone: z.string(), instapayAddress: z.string(), today: z.string(), bookingWindowDays: z.number(), timezone: z.string() }),
  serverNow: z.string(),
});
export const createdBooking = z.object({ token: z.string(), booking: manageBooking });

export const me = z.object({
  user: z.object({ id: z.string(), username: z.string(), displayName: z.string(), phone: z.string().nullable() }),
  memberships: z.array(z.object({ venueId: z.string(), slug: z.string(), venueName: z.string(), role: z.enum(ROLES), staffId: z.string().nullable(), setupCompleted: z.boolean() })),
  productName: z.string(),
});
export const invitePreview = z.object({ venueName: z.string(), displayName: z.string(), role: z.enum(ROLES) });

export const teamBooking = z.object({
  id: z.string(), status: z.enum(BOOKING_STATUSES), source: z.enum(['online', 'phone']), code: z.string(),
  customerName: z.string(), phone: z.string().nullable(), serviceId: z.string(), serviceName: z.string(), staffId: z.string(),
  businessDate: z.string(), startsAt: z.string(), endsAt: z.string(), price: z.number(), stages: z.array(stage),
  resources: z.array(z.string()), holdExpiresAt: z.string().nullable(),
  deposit: z.object({ status: z.enum(DEPOSIT_STATUSES), amount: z.number(), claimedAt: z.string().nullable(), waiveReason: z.string().nullable() }).nullable(),
  failedMessages: z.number(),
});
export const daySchedule = z.object({
  date: z.string(), today: z.string(), serverNow: z.string(), timezone: z.string(), slotMinutes: z.number(), venueName: z.string(),
  staff: z.array(z.object({ id: z.string(), name: z.string(), title: z.string(), shifts: z.array(z.object({ start: z.string(), end: z.string() })) })),
  services: z.array(z.object({ id: z.string(), name: z.string(), price: z.number(), deposit: z.number(), minutes: z.number(), staffIds: z.array(z.string()) })),
  bookings: z.array(teamBooking),
  timeOff: z.array(z.object({ id: z.string(), staffId: z.string(), start: z.string(), end: z.string(), reason: z.string() })),
});
export const bookingDetails = teamBooking.extend({
  messages: z.array(z.object({ id: z.string(), kind: z.string(), status: z.string(), scheduledAt: z.string(), error: z.string().nullable(), text: z.string(), waUrl: z.string().nullable() })),
});
export const depositQueue = z.object({ items: z.array(teamBooking) });
export const timeOffList = z.object({ items: z.array(z.object({ id: z.string(), staffId: z.string(), staffName: z.string(), start: z.string(), end: z.string(), reason: z.string() })) });
export const timeOffCreated = z.object({ id: z.string(), affected: z.array(teamBooking) });

export const dashboard = z.object({
  date: z.string(), count: z.number(), value: z.number(), depositReceived: z.number(), depositWaiting: z.number(),
  noShowCount: z.number(), lostMinutes: z.number(), utilization: z.number(),
  byStaff: z.array(z.object({ staffId: z.string(), name: z.string(), workMinutes: z.number(), shiftMinutes: z.number(), utilization: z.number() })),
  week: z.array(z.object({ date: z.string(), lostMinutes: z.number(), value: z.number() })),
  attention: z.object({ claimed: z.number(), waiting: z.number(), refunds: z.number(), failedMessages: z.number() }),
});
export const adminService = z.object({
  id: z.string(), name: z.string(), description: z.string(), price: z.number(), deposit: z.number(), active: z.boolean(),
  stages: z.array(stage), resourceTypeIds: z.array(z.string()), staffIds: z.array(z.string()),
});
export const setup = z.object({
  settings: z.object({
    slug: z.string(), name: z.string(), area: z.string(), phone: z.string(), instapayAddress: z.string(),
    slotMinutes: z.number(), holdMinutes: z.number(), holdExtendMinutes: z.number(), cancelWindowHours: z.number(),
    bookingWindowDays: z.number(), maxPendingPerPhone: z.number(), policyText: z.string(), primarySite: z.enum(['glass', 'soft', 'safi']),
    summaryEnabled: z.boolean(), setupCompleted: z.boolean(),
  }),
  services: z.array(adminService),
  staff: z.array(z.object({ id: z.string(), name: z.string(), title: z.string(), active: z.boolean() })),
  resourceTypes: z.array(z.object({ id: z.string(), name: z.string() })),
  resources: z.array(z.object({ id: z.string(), typeId: z.string(), name: z.string(), active: z.boolean() })),
  schedules: z.array(z.object({ staffId: z.string().nullable(), weekday: z.number(), start: z.number(), end: z.number() })),
  overrides: z.array(z.object({ id: z.string(), staffId: z.string().nullable(), name: z.string(), dateFrom: z.string(), dateTo: z.string(), closed: z.boolean(), shifts: z.array(shift) })),
  members: z.array(z.object({ id: z.string(), userId: z.string(), displayName: z.string(), username: z.string(), role: z.enum(ROLES), staffId: z.string().nullable() })),
  blockedPhones: z.array(z.string()),
});
export const audit = z.object({ items: z.array(z.object({ id: z.number(), at: z.string(), actor: z.string(), action: z.string(), entity: z.string(), entityId: z.string().nullable(), data: z.record(z.string(), z.unknown()) })), next: z.number().nullable() });
export const customers = z.object({ items: z.array(z.object({ id: z.string(), name: z.string(), phone: z.string().nullable(), bookings: z.number(), anonymized: z.boolean() })) });
export const invited = z.object({ url: z.string() });
export const ok = z.object({ ok: z.literal(true) });
