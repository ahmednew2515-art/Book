import { eq } from 'drizzle-orm';
import {
  addDays, assign, localToUtc, shiftsFor, staffIntervals, totalMinutes, utcToLocal, visitInterval, MINUTE,
  type BookingStatus, type DepositStatus, type Occupied, type Stage,
} from '@booking/core';
import type { Database } from './client';
import { hashPassword } from './password';
import * as s from './schema';
import { bookingToken, sha256 } from './token';
import { DEFAULT_POLICY } from './venue';

const work = (minutes: number): Stage => ({ kind: 'work', minutes, needsStaff: true });
const wait = (minutes: number): Stage => ({ kind: 'wait', minutes, needsStaff: false });
const finish = (minutes: number): Stage => ({ kind: 'finish', minutes, needsStaff: true });

const SERVICES = [
  { key: 'pro', name: 'بروتين', description: 'فرد وترميم للشعر كله', price: 175000, deposit: 30000, stages: [work(30), wait(60), finish(60)], res: 'chair', by: ['mona', 'heba'] },
  { key: 'dye', name: 'صبغة كاملة', description: 'لون واحد مع سشوار', price: 120000, deposit: 25000, stages: [work(30), wait(45), finish(45)], res: 'chair', by: ['mona', 'heba'] },
  { key: 'cut', name: 'قص وسشوار', description: 'قص أطراف وتصفيف', price: 35000, deposit: 0, stages: [work(45)], res: 'chair', by: ['mona', 'heba', 'yas'] },
  { key: 'nail', name: 'مانيكير جيل', description: 'تنضيف ولون جيل', price: 30000, deposit: 0, stages: [work(60)], res: 'nail', by: ['dina'] },
  { key: 'mk', name: 'مكياج سهرة', description: 'مع تثبيت ورموش', price: 90000, deposit: 20000, stages: [work(75)], res: 'mirror', by: ['yas'] },
];
const STAFF = [
  { key: 'mona', name: 'منى', title: 'صبغة وبروتين' },
  { key: 'heba', name: 'هبة', title: 'صبغة وبروتين' },
  { key: 'yas', name: 'ياسمين', title: 'مكياج وقص' },
  { key: 'dina', name: 'دينا', title: 'أظافر' },
];
/** [يوم بالنسبة للنهارده، دقيقة، موظفة، خدمة، عميلة، حالة] */
const BOOKINGS: [number, number, string, string, string, BookingStatus][] = [
  [0, 720, 'mona', 'pro', 'سارة م.', 'confirmed'], [0, 750, 'mona', 'cut', 'نهى ع.', 'confirmed'],
  [0, 780, 'heba', 'dye', 'ريم أ.', 'confirmed'], [0, 900, 'yas', 'mk', 'فرح ك.', 'pending_deposit'],
  [0, 960, 'dina', 'nail', 'لينا ف.', 'confirmed'], [0, 930, 'mona', 'dye', 'هنا ر.', 'confirmed'],
  [1, 840, 'mona', 'pro', 'جنى ب.', 'confirmed'], [1, 780, 'dina', 'nail', 'رنا ج.', 'confirmed'],
  [2, 780, 'heba', 'pro', 'ملك و.', 'confirmed'],
  [-1, 780, 'mona', 'cut', 'آية س.', 'no_show'], [-2, 900, 'heba', 'dye', 'دعاء ن.', 'completed'],
  [-3, 840, 'yas', 'mk', 'سلمى ط.', 'no_show'], [-4, 960, 'dina', 'nail', 'مي ح.', 'completed'],
];

export async function seedDemo(db: Database, opts: { password: string; slug: string; usernamePrefix?: string }) {
  const [existing] = await db.select().from(s.venues).where(eq(s.venues.slug, opts.slug));
  if (existing) return { created: false as const, venueId: existing.id };
  const passwordHash = await hashPassword(opts.password);
  const prefix = opts.usernamePrefix ?? '';
  const now = Date.now();
  const today = utcToLocal(now).date;

  return db.transaction(async (tx) => {
    const [venue] = await tx.insert(s.venues).values({
      slug: opts.slug, name: 'بيت نور', area: 'المعادي', phone: '01000000000', instapayAddress: 'demo@instapay',
      policyText: DEFAULT_POLICY, setupCompleted: true,
    }).returning();
    const venueId = venue!.id;

    const staffIds = new Map<string, string>();
    for (const [sort, p] of STAFF.entries()) {
      const [row] = await tx.insert(s.staff).values({ venueId, name: p.name, title: p.title, sort }).returning();
      staffIds.set(p.key, row!.id);
    }
    const typeIds = new Map<string, string>();
    const units: { id: string; typeId: string }[] = [];
    for (const [key, name, unit, count] of [['chair', 'كراسي الشعر', 'كرسي', 3], ['nail', 'ترابيزة المانيكير', 'ترابيزة', 1], ['mirror', 'مراية المكياج', 'مراية', 1]] as const) {
      const [t] = await tx.insert(s.resourceTypes).values({ venueId, name }).returning();
      typeIds.set(key, t!.id);
      for (let i = 1; i <= count; i++) {
        const [r] = await tx.insert(s.resources).values({ venueId, typeId: t!.id, name: `${unit} ${i}` }).returning();
        units.push({ id: r!.id, typeId: t!.id });
      }
    }
    const serviceIds = new Map<string, string>();
    for (const [sort, svc] of SERVICES.entries()) {
      const [row] = await tx.insert(s.services).values({ venueId, name: svc.name, description: svc.description, price: svc.price, deposit: svc.deposit, sort }).returning();
      const serviceId = row!.id;
      serviceIds.set(svc.key, serviceId);
      await tx.insert(s.serviceStages).values(svc.stages.map((st, position) => ({ venueId, serviceId, position, ...st })));
      await tx.insert(s.serviceResourceTypes).values({ venueId, serviceId, typeId: typeIds.get(svc.res)! });
      await tx.insert(s.staffServices).values(svc.by.map((k) => ({ venueId, serviceId, staffId: staffIds.get(k)! })));
    }
    // مواعيد مختلفة: الخميس لحد 11 بالليل، والجمعة من 2 لـ10
    const weekly = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      venueId, weekday, startMin: weekday === 5 ? 14 * 60 : 12 * 60, endMin: weekday === 4 ? 23 * 60 : weekday === 5 ? 22 * 60 : 21 * 60,
    }));
    await tx.insert(s.schedules).values(weekly);

    for (const [username, displayName, role, staffKey] of [
      ['owner', 'نور', 'owner', null], ['reception', 'أمل', 'reception', null], ['mona', 'منى', 'staff', 'mona'],
    ] as const) {
      const [u] = await tx.insert(s.users).values({ username: prefix + username, passwordHash, displayName }).returning();
      await tx.insert(s.memberships).values({ venueId, userId: u!.id, role, staffId: staffKey ? staffIds.get(staffKey)! : null });
    }

    const calendar = { weekly: weekly.map((w) => ({ staffId: null, weekday: w.weekday, start: w.startMin, end: w.endMin })), overrides: [] };
    const occupied = new Map<string, Occupied>();
    let n = 0;
    for (const [offset, minute, staffKey, serviceKey, name, wanted] of BOOKINGS) {
      const date = addDays(today, offset);
      const svc = SERVICES.find((x) => x.key === serviceKey)!;
      const staffId = staffIds.get(staffKey)!;
      const occ = occupied.get(date) ?? { staff: new Map(), resources: new Map() };
      occupied.set(date, occ);
      // لو النهارده جمعة والميعاد قبل الفتح، ابدأ من الفتح
      const open = shiftsFor(calendar, staffId, date)[0]!.start;
      const plan = {
        calendar, occupied: occ, timeOff: [], staffIds: [staffId], stages: svc.stages, resourceTypeIds: [typeIds.get(svc.res)!],
        resources: units, load: new Map<string, number>(), date,
      };
      let found = null;
      for (let m = Math.max(minute, open); !found && m < 22 * 60; m += 15) found = assign(plan, localToUtc(date, m));
      if (!found) continue;
      const { start, resourceIds } = found;
      let status = wanted;
      if (offset === 0 && status === 'confirmed' && start + totalMinutes(svc.stages) * MINUTE < now) status = 'completed';
      else if (offset === 0 && status === 'confirmed' && start < now) status = 'arrived';
      const [customer] = await tx.insert(s.customers).values({ venueId, name, phone: `010000000${String(++n).padStart(2, '0')}` }).returning();
      const id = crypto.randomUUID();
      await tx.insert(s.bookings).values({
        id, venueId, customerId: customer!.id, customerName: name, serviceId: serviceIds.get(serviceKey)!, staffId, resourceIds,
        status, source: 'online', businessDate: date, startsAt: new Date(start), endsAt: new Date(start + totalMinutes(svc.stages) * MINUTE),
        serviceName: svc.name, price: svc.price, depositAmount: svc.deposit, stages: svc.stages, code: `D${1000 + n}`,
        tokenHash: sha256(bookingToken(id)),
        holdExpiresAt: status === 'pending_deposit' ? new Date(now + 30 * MINUTE) : null,
        policyText: DEFAULT_POLICY, policyVersion: 1, cancelWindowHours: 24,
      });
      if (svc.deposit) {
        const dep: DepositStatus = status === 'pending_deposit' ? 'waiting' : status === 'no_show' ? 'kept' : 'received';
        await tx.insert(s.deposits).values({ venueId, bookingId: id, amount: svc.deposit, status: dep, receivedAt: dep === 'waiting' ? null : new Date(now) });
      }
      if (status === 'no_show') continue;
      const blocks = [
        ...staffIntervals(start, svc.stages).map((i) => ({ staffId, resourceId: null, i })),
        ...resourceIds.map((resourceId) => ({ staffId: null, resourceId, i: visitInterval(start, svc.stages) })),
      ];
      await tx.insert(s.bookingBlocks).values(blocks.map((b) => ({ venueId, bookingId: id, staffId: b.staffId, resourceId: b.resourceId, during: s.range(b.i.start, b.i.end) })));
      for (const b of blocks) {
        const map = b.staffId ? occ.staff : occ.resources;
        const key = (b.staffId ?? b.resourceId)!;
        map.set(key, [...(map.get(key) ?? []), b.i]);
      }
    }
    return { created: true as const, venueId, staffIds, serviceIds };
  });
}
