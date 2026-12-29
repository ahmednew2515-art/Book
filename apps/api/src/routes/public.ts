import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { Resvg } from '@resvg/resvg-js';
import { eq } from 'drizzle-orm';
import { addDays, totalMinutes, utcToLocal } from '@booking/core';
import { schema as s, bookingToken, type Database } from '@booking/db';
import { requests as q, type PublicVenue } from '@booking/contracts';
import { HttpError, notFound } from '../errors';
import { parse } from '../http';
import { claimDeposit, createBooking, customerCancel, findByToken, reschedule, CUSTOMER } from '../services/booking';
import { getService, loadServices, slotsFor, slotView, type Venue } from '../services/plan';
import { manageView } from '../services/views';

export async function venueBySlug(db: Database, slug: string): Promise<Venue> {
  const [v] = await db.select().from(s.venues).where(eq(s.venues.slug, slug.toLowerCase()));
  if (!v) throw notFound('اللينك ده غلط. اتأكدي من العنوان.');
  return v;
}

function checkDate(venue: Venue, date: string) {
  const today = utcToLocal(Date.now(), venue.timezone).date;
  return date >= addDays(today, -1) && date <= addDays(today, venue.bookingWindowDays);
}

const require = createRequire(import.meta.url);
const fontDir = dirname(require.resolve('@expo-google-fonts/noto-sans-arabic/package.json'));
const fontFiles = [join(fontDir, '600SemiBold/NotoSansArabic_600SemiBold.ttf')];
const xml = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** صورة معاينة اللينك على واتساب، بالخط اللي جوه المشروع */
export function ogImage(name: string, area: string) {
  const size = name.length > 22 ? 64 : 92;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" direction="rtl">
  <rect width="1200" height="630" fill="#2b1a10"/><circle cx="160" cy="80" r="260" fill="#6d4a37" opacity=".5"/><circle cx="1100" cy="620" r="320" fill="#9c3b4c" opacity=".35"/>
  <g font-family="Noto Sans Arabic" fill="#fff6ee" text-anchor="middle" font-weight="600">
    <text x="600" y="290" font-size="${size}">${xml(name)}</text>
    <text x="600" y="380" font-size="40" fill="#dcc9bb">${xml(area)}</text>
    <text x="600" y="500" font-size="44">احجزي معادك من هنا</text>
  </g></svg>`;
  return new Resvg(svg, { font: { fontFiles, loadSystemFonts: false, defaultFontFamily: 'Noto Sans Arabic' } }).render().asPng();
}

export function publicRoutes(app: FastifyInstance, db: Database, opts: { productName: string; writeLimit: number }) {
  const limited = { config: { rateLimit: { max: opts.writeLimit, timeWindow: '1 minute' } } };

  app.get<{ Params: { slug: string } }>('/public/venues/:slug', async (req): Promise<PublicVenue> => {
    const v = await venueBySlug(db, req.params.slug);
    const [services, team] = await Promise.all([loadServices(db, v.id), db.select().from(s.staff).where(eq(s.staff.venueId, v.id)).orderBy(s.staff.sort, s.staff.name)]);
    const bookable = services.filter((x) => x.active && x.staffIds.length);
    return {
      slug: v.slug, name: v.name, area: v.area, phone: v.phone, timezone: v.timezone, ready: v.setupCompleted && bookable.length > 0,
      today: utcToLocal(Date.now(), v.timezone).date, bookingWindowDays: v.bookingWindowDays, policyText: v.policyText,
      policyVersion: v.policyVersion, cancelWindowHours: v.cancelWindowHours, holdMinutes: v.holdMinutes, productName: opts.productName,
      services: bookable.map((x) => ({ id: x.id, name: x.name, description: x.description, price: x.price, deposit: x.deposit, minutes: totalMinutes(x.stages), staffIds: x.staffIds })),
      staff: team.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name, title: p.title })),
    };
  });

  app.get<{ Params: { slug: string } }>('/public/venues/:slug/og.png', async (req, reply) => {
    const v = await venueBySlug(db, req.params.slug);
    return reply.type('image/png').header('cache-control', 'public, max-age=3600').send(ogImage(v.name, v.area));
  });

  app.get<{ Params: { slug: string } }>('/public/venues/:slug/availability', async (req) => {
    const v = await venueBySlug(db, req.params.slug);
    const { serviceId, staffId, date } = req.query as Record<string, string>;
    const d = parse(q.localDate, date);
    const svc = await getService(db, v.id, parse(q.uuid, serviceId));
    const who = !staffId || staffId === 'any' ? svc.staffIds : svc.staffIds.filter((x) => x === staffId);
    if (!v.setupCompleted || !svc.active || !checkDate(v, d)) return { date: d, slots: [] };
    return { date: d, slots: slotView(v, await slotsFor(db, v, { stages: svc.stages, resourceTypeIds: svc.resourceTypeIds, staffIds: who }, d)) };
  });

  app.post<{ Params: { slug: string } }>('/public/venues/:slug/bookings', limited, async (req, reply) => {
    const v = await venueBySlug(db, req.params.slug);
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !/^[\w-]{8,100}$/.test(key)) throw new HttpError(400, 'idempotency_required', 'طلب ناقص. حدّثي الصفحة وجربي تاني.');
    const body = parse(q.createBooking, req.body);
    const { booking, replayed } = await createBooking(db, v.id, body, { source: 'online', actor: CUSTOMER, key });
    return reply.status(replayed ? 200 : 201).send({ token: bookingToken(booking.id), booking: await manageView(db, booking) });
  });

  const byToken = (token: string) => {
    if (!/^[\w-]{20,100}$/.test(token)) throw notFound('اللينك ده غلط أو منتهي');
    return findByToken(db, token);
  };
  type T = { Params: { token: string } };

  app.get<T>('/public/manage/:token', async (req) => manageView(db, await byToken(req.params.token)));

  app.get<T>('/public/manage/:token/availability', async (req) => {
    const b = await byToken(req.params.token);
    const [v] = await db.select().from(s.venues).where(eq(s.venues.id, b.venueId));
    const { date, staffId } = req.query as Record<string, string>;
    const d = parse(q.localDate, date);
    const svc = await getService(db, b.venueId, b.serviceId);
    const who = staffId === 'any' ? svc.staffIds : svc.staffIds.filter((x) => x === (staffId ?? b.staffId));
    if (!checkDate(v!, d)) return { date: d, slots: [] };
    return { date: d, slots: slotView(v!, await slotsFor(db, v!, { stages: b.stages, resourceTypeIds: svc.resourceTypeIds, staffIds: who }, d, Date.now(), b.id)) };
  });

  app.post<T>('/public/manage/:token/claim', limited, async (req) => manageView(db, await claimDeposit(db, await byToken(req.params.token))));
  app.post<T>('/public/manage/:token/cancel', limited, async (req) => manageView(db, await customerCancel(db, await byToken(req.params.token))));
  app.post<T>('/public/manage/:token/reschedule', limited, async (req) => {
    const b = await byToken(req.params.token);
    const body = parse(q.reschedule, req.body);
    return manageView(db, await reschedule(db, b.venueId, b.id, body, 'customer', CUSTOMER));
  });
}
