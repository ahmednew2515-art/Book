import type { z } from 'zod';
import type * as res from './responses';
export * as requests from './requests';
export * as responses from './responses';
export * from './client';

export type PublicVenue = z.infer<typeof res.publicVenue>;
export type Slot = z.infer<typeof res.slots>['slots'][number];
export type ManageBooking = z.infer<typeof res.manageBooking>;
export type Me = z.infer<typeof res.me>;
export type Membership = Me['memberships'][number];
export type TeamBooking = z.infer<typeof res.teamBooking>;
export type BookingDetails = z.infer<typeof res.bookingDetails>;
export type DaySchedule = z.infer<typeof res.daySchedule>;
export type Dashboard = z.infer<typeof res.dashboard>;
export type Setup = z.infer<typeof res.setup>;
export type AdminService = z.infer<typeof res.adminService>;
export type AuditPage = z.infer<typeof res.audit>;
export type Customers = z.infer<typeof res.customers>;
