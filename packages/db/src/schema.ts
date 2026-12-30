import { sql } from 'drizzle-orm';
import {
  bigserial, boolean, customType, date, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid,
} from 'drizzle-orm/pg-core';
import type { BookingStatus, DepositStatus, Role, Shift, Stage, StageKind } from '@booking/core';

const tstz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => tstz('created_at').notNull().defaultNow();
/** tstzrange بصيغة نصية؛ الكتابة بـ range() */
export const tstzrange = customType<{ data: string }>({ dataType: () => 'tstzrange' });
export const range = (start: number, end: number) => `[${new Date(start).toISOString()},${new Date(end).toISOString()})`;

export const venues = pgTable('venues', {
  id: id(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  area: text('area').notNull().default(''),
  phone: text('phone').notNull().default(''),
  instapayAddress: text('instapay_address').notNull().default(''),
  timezone: text('timezone').notNull().default('Africa/Cairo'),
  slotMinutes: integer('slot_minutes').notNull().default(15),
  holdMinutes: integer('hold_minutes').notNull().default(30),
  holdExtendMinutes: integer('hold_extend_minutes').notNull().default(60),
  cancelWindowHours: integer('cancel_window_hours').notNull().default(24),
  bookingWindowDays: integer('booking_window_days').notNull().default(30),
  maxPendingPerPhone: integer('max_pending_per_phone').notNull().default(2),
  policyText: text('policy_text').notNull().default(''),
  policyVersion: integer('policy_version').notNull().default(1),
  primarySite: text('primary_site').$type<'glass' | 'soft' | 'safi'>().notNull().default('glass'),
  summaryEnabled: boolean('summary_enabled').notNull().default(true),
  setupCompleted: boolean('setup_completed').notNull().default(false),
  createdAt: createdAt(),
});

const venueId = () => uuid('venue_id').notNull().references(() => venues.id, { onDelete: 'cascade' });

export const users = pgTable('users', {
  id: id(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  displayName: text('display_name').notNull(),
  phone: text('phone'),
  createdAt: createdAt(),
});

export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: tstz('expires_at').notNull(),
  createdAt: createdAt(),
});

export const staff = pgTable('staff', {
  id: id(),
  venueId: venueId(),
  name: text('name').notNull(),
  title: text('title').notNull().default(''),
  active: boolean('active').notNull().default(true),
  sort: integer('sort').notNull().default(0),
}, (t) => [unique('staff_venue_uq').on(t.venueId, t.id)]);

export const memberships = pgTable('memberships', {
  id: id(),
  venueId: venueId(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: text('role').$type<Role>().notNull(),
  staffId: uuid('staff_id'),
}, (t) => [
  unique('memberships_user_uq').on(t.venueId, t.userId),
  foreignKey({ columns: [t.venueId, t.staffId], foreignColumns: [staff.venueId, staff.id], name: 'memberships_staff_fk' }),
]);

export const invites = pgTable('invites', {
  id: id(),
  venueId: venueId(),
  tokenHash: text('token_hash').notNull().unique(),
  role: text('role').$type<Role>().notNull(),
  staffId: uuid('staff_id'),
  displayName: text('display_name').notNull(),
  expiresAt: tstz('expires_at').notNull(),
  usedAt: tstz('used_at'),
  createdAt: createdAt(),
}, (t) => [foreignKey({ columns: [t.venueId, t.staffId], foreignColumns: [staff.venueId, staff.id], name: 'invites_staff_fk' })]);

export const resourceTypes = pgTable('resource_types', {
  id: id(),
  venueId: venueId(),
  name: text('name').notNull(),
}, (t) => [unique('resource_types_venue_uq').on(t.venueId, t.id)]);

export const resources = pgTable('resources', {
  id: id(),
  venueId: venueId(),
  typeId: uuid('type_id').notNull(),
  name: text('name').notNull(),
  active: boolean('active').notNull().default(true),
}, (t) => [
  unique('resources_venue_uq').on(t.venueId, t.id),
  foreignKey({ columns: [t.venueId, t.typeId], foreignColumns: [resourceTypes.venueId, resourceTypes.id], name: 'resources_type_fk' }),
]);

export const services = pgTable('services', {
  id: id(),
  venueId: venueId(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  price: integer('price').notNull(),
  deposit: integer('deposit').notNull().default(0),
  active: boolean('active').notNull().default(true),
  sort: integer('sort').notNull().default(0),
}, (t) => [unique('services_venue_uq').on(t.venueId, t.id)]);

export const serviceStages = pgTable('service_stages', {
  serviceId: uuid('service_id').notNull(),
  venueId: venueId(),
  position: integer('position').notNull(),
  kind: text('kind').$type<StageKind>().notNull(),
  minutes: integer('minutes').notNull(),
  needsStaff: boolean('needs_staff').notNull(),
}, (t) => [
  primaryKey({ columns: [t.serviceId, t.position] }),
  foreignKey({ columns: [t.venueId, t.serviceId], foreignColumns: [services.venueId, services.id], name: 'service_stages_service_fk' }).onDelete('cascade'),
]);

export const serviceResourceTypes = pgTable('service_resource_types', {
  venueId: venueId(),
  serviceId: uuid('service_id').notNull(),
  typeId: uuid('type_id').notNull(),
}, (t) => [
  primaryKey({ columns: [t.serviceId, t.typeId] }),
  foreignKey({ columns: [t.venueId, t.serviceId], foreignColumns: [services.venueId, services.id], name: 'srt_service_fk' }).onDelete('cascade'),
  foreignKey({ columns: [t.venueId, t.typeId], foreignColumns: [resourceTypes.venueId, resourceTypes.id], name: 'srt_type_fk' }).onDelete('cascade'),
]);

export const staffServices = pgTable('staff_services', {
  venueId: venueId(),
  staffId: uuid('staff_id').notNull(),
  serviceId: uuid('service_id').notNull(),
}, (t) => [
  primaryKey({ columns: [t.staffId, t.serviceId] }),
  foreignKey({ columns: [t.venueId, t.staffId], foreignColumns: [staff.venueId, staff.id], name: 'staff_services_staff_fk' }).onDelete('cascade'),
  foreignKey({ columns: [t.venueId, t.serviceId], foreignColumns: [services.venueId, services.id], name: 'staff_services_service_fk' }).onDelete('cascade'),
]);

/** staff_id = null يعني مواعيد المكان */
export const schedules = pgTable('schedules', {
  id: id(),
  venueId: venueId(),
  staffId: uuid('staff_id'),
  weekday: integer('weekday').notNull(),
  startMin: integer('start_min').notNull(),
  endMin: integer('end_min').notNull(),
}, (t) => [foreignKey({ columns: [t.venueId, t.staffId], foreignColumns: [staff.venueId, staff.id], name: 'schedules_staff_fk' }).onDelete('cascade')]);

export const scheduleOverrides = pgTable('schedule_overrides', {
  id: id(),
  venueId: venueId(),
  staffId: uuid('staff_id'),
  name: text('name').notNull(),
  dateFrom: date('date_from').notNull(),
  dateTo: date('date_to').notNull(),
  closed: boolean('closed').notNull().default(false),
  shifts: jsonb('shifts').$type<Shift[]>().notNull().default([]),
}, (t) => [foreignKey({ columns: [t.venueId, t.staffId], foreignColumns: [staff.venueId, staff.id], name: 'overrides_staff_fk' }).onDelete('cascade')]);

export const timeOff = pgTable('time_off', {
  id: id(),
  venueId: venueId(),
  staffId: uuid('staff_id').notNull(),
  startsAt: tstz('starts_at').notNull(),
  endsAt: tstz('ends_at').notNull(),
  reason: text('reason').notNull().default(''),
}, (t) => [foreignKey({ columns: [t.venueId, t.staffId], foreignColumns: [staff.venueId, staff.id], name: 'time_off_staff_fk' }).onDelete('cascade')]);

export const customers = pgTable('customers', {
  id: id(),
  venueId: venueId(),
  name: text('name').notNull(),
  phone: text('phone'),
  anonymizedAt: tstz('anonymized_at'),
  createdAt: createdAt(),
}, (t) => [unique('customers_venue_uq').on(t.venueId, t.id), unique('customers_phone_uq').on(t.venueId, t.phone)]);

export const blockedPhones = pgTable('blocked_phones', {
  venueId: venueId(),
  phone: text('phone').notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.venueId, t.phone] })]);

export const bookings = pgTable('bookings', {
  id: id(),
  venueId: venueId(),
  customerId: uuid('customer_id').notNull(),
  customerName: text('customer_name').notNull(),
  serviceId: uuid('service_id').notNull(),
  staffId: uuid('staff_id').notNull(),
  resourceIds: uuid('resource_ids').array().notNull().default(sql`'{}'::uuid[]`),
  status: text('status').$type<BookingStatus>().notNull(),
  source: text('source').$type<'online' | 'phone'>().notNull(),
  businessDate: date('business_date').notNull(),
  startsAt: tstz('starts_at').notNull(),
  endsAt: tstz('ends_at').notNull(),
  serviceName: text('service_name').notNull(),
  price: integer('price').notNull(),
  depositAmount: integer('deposit_amount').notNull(),
  stages: jsonb('stages').$type<Stage[]>().notNull(),
  code: text('code').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  holdExpiresAt: tstz('hold_expires_at'),
  holdExtended: boolean('hold_extended').notNull().default(false),
  policyText: text('policy_text').notNull(),
  policyVersion: integer('policy_version').notNull(),
  cancelWindowHours: integer('cancel_window_hours').notNull(),
  completedAt: tstz('completed_at'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [
  unique('bookings_venue_uq').on(t.venueId, t.id),
  unique('bookings_code_uq').on(t.venueId, t.code),
  index('bookings_day_idx').on(t.venueId, t.businessDate),
  foreignKey({ columns: [t.venueId, t.customerId], foreignColumns: [customers.venueId, customers.id], name: 'bookings_customer_fk' }),
  foreignKey({ columns: [t.venueId, t.serviceId], foreignColumns: [services.venueId, services.id], name: 'bookings_service_fk' }),
  foreignKey({ columns: [t.venueId, t.staffId], foreignColumns: [staff.venueId, staff.id], name: 'bookings_staff_fk' }),
]);

export const bookingBlocks = pgTable('booking_blocks', {
  id: id(),
  venueId: venueId(),
  bookingId: uuid('booking_id').notNull(),
  staffId: uuid('staff_id'),
  resourceId: uuid('resource_id'),
  during: tstzrange('during').notNull(),
  active: boolean('active').notNull().default(true),
}, (t) => [
  index('blocks_booking_idx').on(t.bookingId),
  foreignKey({ columns: [t.venueId, t.bookingId], foreignColumns: [bookings.venueId, bookings.id], name: 'blocks_booking_fk' }).onDelete('cascade'),
  foreignKey({ columns: [t.venueId, t.staffId], foreignColumns: [staff.venueId, staff.id], name: 'blocks_staff_fk' }),
  foreignKey({ columns: [t.venueId, t.resourceId], foreignColumns: [resources.venueId, resources.id], name: 'blocks_resource_fk' }),
]);

export const deposits = pgTable('deposits', {
  id: id(),
  venueId: venueId(),
  bookingId: uuid('booking_id').notNull().unique(),
  amount: integer('amount').notNull(),
  status: text('status').$type<DepositStatus>().notNull(),
  claimedAt: tstz('claimed_at'),
  receivedAt: tstz('received_at'),
  refundedAt: tstz('refunded_at'),
  waiveReason: text('waive_reason'),
  handledBy: uuid('handled_by').references(() => users.id, { onDelete: 'set null' }),
}, (t) => [foreignKey({ columns: [t.venueId, t.bookingId], foreignColumns: [bookings.venueId, bookings.id], name: 'deposits_booking_fk' }).onDelete('cascade')]);

export type MessageKind = 'hold' | 'confirmed' | 'reminder_24h' | 'reminder_3h' | 'rescheduled' | 'cancelled' | 'daily_summary';
export type MessageStatus = 'pending' | 'sending' | 'sent' | 'delivered' | 'read' | 'failed' | 'cancelled';

export const messages = pgTable('messages', {
  id: id(),
  venueId: venueId(),
  bookingId: uuid('booking_id'),
  kind: text('kind').$type<MessageKind>().notNull(),
  toPhone: text('to_phone'),
  params: jsonb('params').$type<Record<string, string>>().notNull().default({}),
  scheduledAt: tstz('scheduled_at').notNull(),
  expectedStartsAt: tstz('expected_starts_at'),
  status: text('status').$type<MessageStatus>().notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  providerId: text('provider_id'),
  error: text('error'),
  handledManually: boolean('handled_manually').notNull().default(false),
  dedupeKey: text('dedupe_key').notNull().unique(),
  sentAt: tstz('sent_at'),
  createdAt: createdAt(),
}, (t) => [
  index('messages_due_idx').on(t.status, t.scheduledAt),
  foreignKey({ columns: [t.venueId, t.bookingId], foreignColumns: [bookings.venueId, bookings.id], name: 'messages_booking_fk' }).onDelete('cascade'),
]);

/** إضافة بس (trigger في الـmigration)، ومن غير اسم أو رقم أي عميلة */
export const auditLog = pgTable('audit_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  venueId: uuid('venue_id').notNull(),
  userId: uuid('user_id'),
  actor: text('actor').notNull(),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  entityId: text('entity_id'),
  data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
  at: tstz('at').notNull().defaultNow(),
}, (t) => [index('audit_venue_idx').on(t.venueId, t.id)]);

export const idempotencyKeys = pgTable('idempotency_keys', {
  venueId: venueId(),
  key: text('key').notNull(),
  requestHash: text('request_hash').notNull(),
  bookingId: uuid('booking_id').notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.venueId, t.key] })]);
