import { and, eq } from 'drizzle-orm';
import { addDays, localToUtc, utcToLocal } from '@booking/core';
import { schema as s, hashPassword, loadEnv, requireEnv } from '@booking/db';
import { seedDemo } from '../../../packages/db/src/seed';
import { buildApp } from '../src/app';

loadEnv();
process.env.LINK_SECRET ||= 'test-link-secret-test-link-secret-123';
export const PASSWORD = 'test-password-123';

export async function setup() {
  const ctx = await buildApp({
    databaseUrl: requireEnv('TEST_DATABASE_URL'), secureCookie: false, trustProxy: false,
    limits: { global: 100_000, write: 100_000, auth: 100_000 }, webhook: { appSecret: 'hook-secret', verifyToken: 'verify-me' },
  });
  await ctx.app.ready();
  return ctx;
}
export type Ctx = Awaited<ReturnType<typeof setup>>;
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

export async function call(ctx: Ctx, method: Method, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await ctx.app.inject({ method, url, payload: body as object | undefined, headers: { 'x-requested-with': 'booking', ...headers } });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json: any = r.headers['content-type']?.includes('json') ? r.json() : r.body;
  return { status: r.statusCode, body: json, headers: r.headers };
}

export async function login(ctx: Ctx, username: string) {
  const r = await call(ctx, 'POST', '/auth/login', { username, password: PASSWORD });
  if (r.status !== 200) throw new Error(`login ${username}: ${r.status}`);
  return { cookie: String(r.headers['set-cookie']).split(';')[0]! };
}

let counter = 0;
/** مكان تجريبي مستقل لكل اختبار: ٤ موظفات و٥ خدمات */
export async function makeVenue(ctx: Ctx) {
  const n = ++counter;
  const slug = `t${process.pid}-${n}-${Date.now() % 100000}`;
  await seedDemo(ctx.db, { password: PASSWORD, slug, usernamePrefix: `${slug}.` });
  const [venue] = await ctx.db.select().from(s.venues).where(eq(s.venues.slug, slug));
  const venueId = venue!.id;
  const [services, team] = await Promise.all([
    ctx.db.select().from(s.services).where(eq(s.services.venueId, venueId)),
    ctx.db.select().from(s.staff).where(eq(s.staff.venueId, venueId)),
  ]);
  const svc = (name: string) => services.find((x) => x.name === name)!;
  const person = (name: string) => team.find((x) => x.name === name)!;
  const owner = await login(ctx, `${slug}.owner`);
  const reception = await login(ctx, `${slug}.reception`);
  const staff = await login(ctx, `${slug}.mona`);
  return { slug, venueId, venue: venue!, svc, person, owner, reception, staff, api: `/venues/${venueId}` };
}
export type TestVenue = Awaited<ReturnType<typeof makeVenue>>;

/** ميعاد بعد كام يوم (بعيد عن حجوزات الـseed) بتوقيت المكان */
export const day = (offset: number) => addDays(utcToLocal(Date.now()).date, offset);
export const at = (offset: number, hour: number, minute = 0) => new Date(localToUtc(day(offset), hour * 60 + minute)).toISOString();

export function book(ctx: Ctx, v: TestVenue, over: Record<string, unknown> = {}, key: string = crypto.randomUUID()) {
  return call(ctx, 'POST', `/public/venues/${v.slug}/bookings`, {
    serviceId: v.svc('قص وسشوار').id, staffId: v.person('منى').id, start: at(5, 15), name: 'سارة', phone: '01011111111', policyVersion: 1, ...over,
  }, { 'idempotency-key': key });
}

export const countBookings = async (ctx: Ctx, venueId: string, start: string) =>
  (await ctx.db.select().from(s.bookings).where(and(eq(s.bookings.venueId, venueId), eq(s.bookings.startsAt, new Date(start))))).length;

export { hashPassword, s };
