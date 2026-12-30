import { z } from 'zod';
import { normalizeEgPhone, ROLES } from '@booking/core';

export const uuid = z.uuid();
export const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاريخ غير صحيح');
export const instant = z.iso.datetime({ offset: true });
const text = (max: number) => z.string().trim().max(max);
export const name = text(60).min(2, 'اكتبي الاسم');
export const phone = z.string().max(30).transform((v, ctx) => {
  const p = normalizeEgPhone(v);
  if (!p) {
    ctx.addIssue({ code: 'custom', message: 'الرقم 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015' });
    return z.NEVER;
  }
  return p;
});
export const password = z.string().min(10, 'كلمة السر 10 حروف على الأقل').max(200);
export const username = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,32}$/, 'اسم المستخدم حروف إنجليزي وأرقام (3 على الأقل)');
const money = z.number().int().min(0).max(100_000_000);

export const createBooking = z.object({
  serviceId: uuid,
  staffId: z.union([uuid, z.literal('any')]),
  start: instant,
  name,
  phone,
  policyVersion: z.number().int(),
});
export const phoneBooking = z.object({
  serviceId: uuid,
  staffId: z.union([uuid, z.literal('any')]),
  start: instant,
  name,
  phone,
  waiveReason: text(200).min(3, 'اكتبي سبب الإعفاء').optional(),
  depositReceived: z.boolean().optional(),
});
export const reschedule = z.object({ start: instant, staffId: z.union([uuid, z.literal('any')]).optional() });
export const bookingAction = z.object({ action: z.enum(['arrive', 'complete', 'no_show', 'cancel', 'undo']) });
export const extendBooking = z.object({ minutes: z.number().int().min(5).max(240) });
export const depositAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('received') }),
  z.object({ action: z.literal('refunded') }),
  z.object({ action: z.literal('kept') }),
  z.object({ action: z.literal('waive'), reason: text(200).min(3, 'اكتبي سبب الإعفاء') }),
]);
export const timeOffInput = z.object({ staffId: uuid, start: instant, end: instant, reason: text(200).default('') })
  .refine((v) => Date.parse(v.end) > Date.parse(v.start), { message: 'نهاية الإجازة لازم تبقى بعد بدايتها', path: ['end'] });

export const login = z.object({ username: z.string().trim().toLowerCase().max(32), password: z.string().max(200) });
export const acceptInvite = z.object({ username, password });

export const stage = z.object({ kind: z.enum(['work', 'wait', 'finish']), minutes: z.number().int().min(5).max(480), needsStaff: z.boolean() });
export const serviceInput = z.object({
  name: text(60).min(2), description: text(200).default(''), price: money, deposit: money, active: z.boolean().default(true),
  stages: z.array(stage).min(1).max(8).refine((s) => s.some((x) => x.needsStaff), 'لازم مرحلة واحدة على الأقل محتاجة الموظفة'),
  resourceTypeIds: z.array(uuid).max(5),
  staffIds: z.array(uuid).max(100),
}).refine((v) => v.deposit <= v.price, { message: 'العربون أكبر من السعر', path: ['deposit'] });
export const staffInput = z.object({ name, title: text(60).default(''), active: z.boolean().default(true) });
export const resourceTypeInput = z.object({ name: text(40).min(2) });
export const resourceInput = z.object({ name: text(40).min(1), typeId: uuid, active: z.boolean().default(true) });
const shift = z.object({ start: z.number().int().min(0).max(1439), end: z.number().int().min(1).max(2160) })
  .refine((s) => s.end > s.start, 'نهاية الشيفت لازم تبقى بعد بدايته');
const noOverlap = (shifts: { start: number; end: number }[]) => {
  const s = [...shifts].sort((a, b) => a.start - b.start);
  return s.every((x, i) => !i || s[i - 1]!.end <= x.start);
};
export const scheduleInput = z.object({
  staffId: uuid.nullable(),
  days: z.array(z.object({ weekday: z.number().int().min(0).max(6), shifts: z.array(shift).max(4).refine(noOverlap, 'الشيفتات متداخلة') })).max(7),
});
export const overrideInput = z.object({
  staffId: uuid.nullable().default(null), name: text(60).min(2), dateFrom: localDate, dateTo: localDate,
  closed: z.boolean(), shifts: z.array(shift).max(4).refine(noOverlap, 'الشيفتات متداخلة').default([]),
}).refine((v) => v.dateFrom <= v.dateTo, { message: 'تاريخ النهاية قبل البداية', path: ['dateTo'] })
  .refine((v) => v.closed || v.shifts.length > 0, { message: 'ضيفي شيفت أو اختاري مقفول', path: ['shifts'] });
export const settingsInput = z.object({
  name: text(60).min(2), area: text(60), phone: text(30), instapayAddress: text(80),
  slotMinutes: z.number().int().min(5).max(120), holdMinutes: z.number().int().min(5).max(1440),
  holdExtendMinutes: z.number().int().min(5).max(1440), cancelWindowHours: z.number().int().min(0).max(336),
  bookingWindowDays: z.number().int().min(1).max(90), maxPendingPerPhone: z.number().int().min(1).max(10),
  policyText: text(1000).min(10), primarySite: z.enum(['glass', 'soft', 'safi']), summaryEnabled: z.boolean(),
}).partial();
export const inviteInput = z.object({ displayName: name, role: z.enum(ROLES), staffId: uuid.nullable().default(null) })
  .refine((v) => v.role !== 'staff' || v.staffId, { message: 'اختاري الموظفة', path: ['staffId'] });
export const blockPhoneInput = z.object({ phone });
export const myProfileInput = z.object({ phone: phone.nullable() });
