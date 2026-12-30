import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { responses } from '@booking/contracts';
import { at, book, call, day, makeVenue, s, setup, type Ctx, type TestVenue } from './helpers';

let ctx: Ctx;
let a: TestVenue;
let b: TestVenue;
let bBooking: string;
let ownBooking: string;
let otherBooking: string;

beforeAll(async () => {
  ctx = await setup();
  a = await makeVenue(ctx);
  b = await makeVenue(ctx);
  const find = async (code: string) => (await ctx.db.select().from(s.bookings).where(eq(s.bookings.code, code)))[0]!.id;
  bBooking = await find((await book(ctx, b)).body.booking.code);
  ownBooking = await find((await book(ctx, a, { start: at(7, 13) })).body.booking.code);
  otherBooking = await find((await book(ctx, a, { start: at(7, 13), staffId: a.person('هبة').id, phone: '01033333333' })).body.booking.code);
});
afterAll(async () => { await ctx.app.close(); });

describe('عزل الأماكن', () => {
  it('عضو مكان أ ما يشوفش مكان ب خالص', async () => {
    for (const path of ['day', 'deposits', 'setup', 'dashboard', 'audit', 'customers', 'time-off', 'export/bookings.csv', `bookings/${bBooking}`, 'events']) {
      const r = await call(ctx, 'GET', `${b.api}/${path}`, undefined, a.owner);
      expect(r.status, path).toBe(404);
    }
  });
  it('ID من مكان تاني تحت مسار مكاني: 404 ومن غير تعديل', async () => {
    const tries: ['GET' | 'POST' | 'PUT' | 'DELETE', string, unknown?][] = [
      ['GET', `bookings/${bBooking}`],
      ['POST', `bookings/${bBooking}/status`, { action: 'cancel' }],
      ['POST', `bookings/${bBooking}/reschedule`, { start: at(8, 15) }],
      ['POST', `bookings/${bBooking}/extend`, { minutes: 15 }],
      ['POST', `bookings/${bBooking}/deposit`, { action: 'received' }],
      ['PUT', `staff/${b.person('منى').id}`, { name: 'مخترقة', title: '' }],
      ['PUT', `services/${b.svc('بروتين').id}`, { name: 'مخترقة', price: 1, deposit: 0, stages: [{ kind: 'work', minutes: 30, needsStaff: true }], resourceTypeIds: [], staffIds: [] }],
      ['POST', 'time-off', { staffId: b.person('منى').id, start: at(8, 0), end: at(9, 0) }],
    ];
    for (const [method, path, body] of tries) {
      const r = await call(ctx, method, `${a.api}/${path}`, body, a.owner);
      expect(r.status, path).toBe(404);
    }
    const mix = await call(ctx, 'POST', `${a.api}/services`, { name: 'خلط', price: 100, deposit: 0, stages: [{ kind: 'work', minutes: 30, needsStaff: true }], resourceTypeIds: [], staffIds: [b.person('منى').id] }, a.owner);
    expect(mix.status).toBe(400);
    const phoneMix = await call(ctx, 'POST', `${a.api}/bookings`, { serviceId: b.svc('قص وسشوار').id, staffId: 'any', start: at(8, 15), name: 'سهى', phone: '01044444444' }, { ...a.owner, 'idempotency-key': crypto.randomUUID() });
    expect(phoneMix.status).toBe(404);
    const [still] = await ctx.db.select().from(s.bookings).where(eq(s.bookings.id, bBooking));
    expect(still!.status).toBe('confirmed');
  });
});

/** جدول الصلاحيات خانة خانة: [العملية، صاحبة المكان، الاستقبال، الموظفة] — true يعني مسموح */
describe('الصلاحيات', () => {
  type Row = [string, 'GET' | 'POST' | 'PUT' | 'DELETE', () => string, (() => unknown) | null, boolean, boolean, boolean];
  const rows: Row[] = [
    ['الجدول', 'GET', () => 'day', null, true, true, true],
    ['إنشاء حجز', 'POST', () => 'bookings', () => ({}), true, true, false],
    ['تعديل معاد', 'POST', () => `bookings/${ownBooking}/reschedule`, () => ({}), true, true, false],
    ['مد معاد', 'POST', () => `bookings/${ownBooking}/extend`, () => ({}), true, true, false],
    ['إلغاء', 'POST', () => `bookings/${ownBooking}/status`, () => ({ action: 'bad' }), true, true, true],
    ['تأكيد عربون ورده', 'POST', () => `bookings/${ownBooking}/deposit`, () => ({}), true, true, false],
    ['قايمة العربون', 'GET', () => 'deposits', null, true, true, false],
    ['إضافة إجازة', 'POST', () => 'time-off', () => ({}), true, true, false],
    ['مشاهدة الإجازات', 'GET', () => 'time-off', null, true, true, true],
    ['الخدمات والأسعار', 'POST', () => 'services', () => ({}), true, false, false],
    ['الإعدادات', 'PUT', () => 'settings', () => ({}), true, false, false],
    ['الفريق', 'POST', () => 'staff', () => ({}), true, false, false],
    ['الدعوات', 'POST', () => 'invites', () => ({}), true, false, false],
    ['المواعيد', 'PUT', () => 'schedules', () => ({}), true, false, false],
    ['الملخص', 'GET', () => 'dashboard', null, true, false, false],
    ['التصدير', 'GET', () => 'export/customers.csv', null, true, false, false],
    ['السجل', 'GET', () => 'audit', null, true, false, false],
  ];
  it.each(rows)('%s', async (_name, method, path, body, owner, reception, staff) => {
    for (const [who, allowed] of [[a.owner, owner], [a.reception, reception], [a.staff, staff]] as const) {
      const r = await call(ctx, method, `${a.api}/${path()}`, body?.(), who);
      if (allowed) expect([200, 201, 400, 409]).toContain(r.status);
      else expect(r.status).toBe(403);
    }
    expect((await call(ctx, method, `${a.api}/${path()}`, body?.())).status).toBe(401);
  });

  it('الموظفة: جدولها بس، من غير موبايل، ووصلت/خلصت لحجوزاتها', async () => {
    const view = await call(ctx, 'GET', `${a.api}/day?date=${day(7)}`, undefined, a.staff);
    responses.daySchedule.parse(view.body);
    expect(view.body.staff.map((x: { name: string }) => x.name)).toEqual(['منى']);
    expect(view.body.bookings.map((x: { id: string }) => x.id)).toEqual([ownBooking]);
    expect(view.body.bookings[0]).toMatchObject({ phone: null, deposit: null });
    expect(JSON.stringify(view.body)).not.toContain('01011111111');
    expect((await call(ctx, 'GET', `${a.api}/bookings/${otherBooking}`, undefined, a.staff)).status).toBe(404);
    expect((await call(ctx, 'POST', `${a.api}/bookings/${otherBooking}/status`, { action: 'arrive' }, a.staff)).status).toBe(404);
    expect((await call(ctx, 'POST', `${a.api}/bookings/${ownBooking}/status`, { action: 'cancel' }, a.staff)).status).toBe(403);
    await ctx.db.update(s.bookings).set({ businessDate: day(0) }).where(eq(s.bookings.id, ownBooking));
    expect((await call(ctx, 'POST', `${a.api}/bookings/${ownBooking}/status`, { action: 'arrive' }, a.staff)).body.status).toBe('arrived');
    expect((await call(ctx, 'POST', `${a.api}/bookings/${ownBooking}/status`, { action: 'complete' }, a.staff)).body.status).toBe('completed');
  });
});

describe('الأمان', () => {
  it('CSRF: من غير الهيدر أو من Origin غريب', async () => {
    const r = await ctx.app.inject({ method: 'POST', url: '/auth/logout', headers: a.owner });
    expect(r.statusCode).toBe(403);
    expect((await call(ctx, 'POST', '/auth/logout', {}, { ...a.owner, origin: 'https://evil.example' })).status).toBe(403);
  });
  it('الدعوة مرة واحدة، وشيل العضوة بيقفل جلساتها', async () => {
    const inv = await call(ctx, 'POST', `${a.api}/invites`, { displayName: 'دنيا', role: 'reception' }, a.owner);
    const token = inv.body.url.split('/invite/')[1];
    const username = `donia.${a.venueId.slice(0, 6)}`;
    const joined = await call(ctx, 'POST', `/auth/invite/${token}`, { username, password: 'a-long-password' });
    expect(joined.status).toBe(200);
    const cookie = { cookie: String(joined.headers['set-cookie']).split(';')[0]! };
    expect(String(joined.headers['set-cookie'])).toMatch(/HttpOnly.*SameSite=Lax/);
    expect((await call(ctx, 'POST', `/auth/invite/${token}`, { username: `${username}x`, password: 'a-long-password' })).status).toBe(404);
    const setupView = await call(ctx, 'GET', `${a.api}/setup`, undefined, a.owner);
    responses.setup.parse(setupView.body);
    const member = setupView.body.members.find((x: { username: string }) => x.username === username);
    expect((await call(ctx, 'DELETE', `${a.api}/members/${member.id}`, undefined, a.owner)).status).toBe(200);
    expect((await call(ctx, 'GET', '/auth/me', undefined, cookie)).status).toBe(401);
  });
  it('السجل إضافة بس ومن غير اسم أو رقم عميلة، وإخفاء الهوية', async () => {
    const rows = await ctx.db.select().from(s.auditLog).where(eq(s.auditLog.venueId, a.venueId));
    expect(rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(rows)).not.toMatch(/سارة|01011111111|01033333333/);
    await expect(ctx.db.delete(s.auditLog).where(eq(s.auditLog.venueId, a.venueId))).rejects.toThrow();
    const list = await call(ctx, 'GET', `${a.api}/customers?search=1033333333`, undefined, a.owner);
    const id = list.body.items[0].id;
    expect((await call(ctx, 'POST', `${a.api}/customers/${id}/anonymize`, {}, a.owner)).status).toBe(409);
    await call(ctx, 'POST', `${a.api}/bookings/${otherBooking}/status`, { action: 'cancel' }, a.owner);
    expect((await call(ctx, 'POST', `${a.api}/customers/${id}/anonymize`, {}, a.owner)).status).toBe(200);
    const csv = await call(ctx, 'GET', `${a.api}/export/bookings.csv`, undefined, a.owner);
    expect(csv.body.charCodeAt(0)).toBe(0xfeff);
    expect(csv.body).not.toContain('01033333333');
    expect((await ctx.db.select().from(s.messages).where(eq(s.messages.bookingId, otherBooking))).every((m) => m.toPhone === null)).toBe(true);
  });
  it('حد محاولات الدخول لكل اسم', async () => {
    const tries = [];
    for (let i = 0; i < 11; i++) tries.push((await call(ctx, 'POST', '/auth/login', { username: `${a.slug}.owner`, password: 'wrong' })).status);
    expect(tries.slice(0, 10).every((x) => x === 401)).toBe(true);
    expect(tries[10]).toBe(429);
  });
  it('قايمة العميلات فيها عدد حجوزات كل واحدة', async () => {
    expect((await book(ctx, a, { start: at(9, 15), phone: '01077777777' })).status).toBe(201);
    expect((await book(ctx, a, { start: at(9, 15), staffId: a.person('هبة').id, phone: '01077777777' })).status).toBe(201);
    const r = await call(ctx, 'GET', `${a.api}/customers?search=1077777777`, undefined, a.owner);
    expect(r.status).toBe(200);
    expect(r.body.items.map((c: { bookings: number }) => c.bookings)).toEqual([2]);
  });

  it('ملخص اللوحة والإعدادات', async () => {
    const d = await call(ctx, 'GET', `${b.api}/dashboard`, undefined, b.owner);
    responses.dashboard.parse(d.body);
    await call(ctx, 'PUT', `${b.api}/settings`, { cancelWindowHours: 12 }, b.owner);
    const v = await call(ctx, 'GET', `/public/venues/${b.slug}`);
    responses.publicVenue.parse(v.body);
    expect(v.body.policyVersion).toBe(2);
    expect((await book(ctx, b, { start: at(9, 15) })).body.error).toBe('policy_changed');
  });
});
