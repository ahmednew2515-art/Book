import type { FastifyInstance } from 'fastify';
import { and, desc, eq, gt, gte, ilike, inArray, lt, lte, or, sql } from 'drizzle-orm';
import {
  DEPOSIT_LABEL, MINUTE, STATUS_LABEL, addDays, formatTime, toCsv, utcToLocal, countsInValue, workMinutes,
} from '@booking/core';
import { schema as s, audit, dayReport, lockVenue, notifyVenue, randomToken, sha256, siteUrl, type Database, type Tx } from '@booking/db';
import { requests as q, type Dashboard, type Setup } from '@booking/contracts';
import { HttpError, conflict, notFound, pgCode } from '../errors';
import { idParam, member, parse, type Member } from '../http';
import { mutate } from '../services/booking';
import { loadServices, outsideHours, type Booking } from '../services/plan';
import { teamBookings } from '../services/views';
import { businessToday, venueById } from './team';

const live = ['pending_deposit', 'confirmed', 'arrived'] as const;

export function ownerRoutes(app: FastifyInstance, db: Database) {
  const base = '/venues/:venueId';
  const log = (tx: Tx | Database, m: Member, action: string, entity: string, entityId?: string, data?: Record<string, unknown>) =>
    audit(tx, { venueId: m.venueId, userId: m.userId, actor: m.name, action, entity, entityId, data });
  /** تعديل إعدادات بيأثر على الإتاحة: تحت قفل المكان + سجل */
  const change = async <T>(m: Member, fn: (tx: Tx) => Promise<T>) => {
    try {
      return await db.transaction(async (tx) => {
        await lockVenue(tx, m.venueId);
        const out = await fn(tx);
        await notifyVenue(tx, m.venueId);
        return out;
      });
    } catch (e) {
      if (pgCode(e) === '23503') throw new HttpError(400, 'invalid_ref', 'فيه اختيار مش تابع للمكان');
      throw e;
    }
  };
  const mine = (table: typeof s.staff | typeof s.services | typeof s.resources, m: Member, id: string) => and(eq(table.venueId, m.venueId), eq(table.id, id));
  const futureBookings = (tx: Tx, m: Member, cond: Parameters<typeof and>[number]) =>
    tx.select().from(s.bookings).where(and(eq(s.bookings.venueId, m.venueId), inArray(s.bookings.status, [...live]), gt(s.bookings.endsAt, new Date()), cond));

  app.get(`${base}/dashboard`, async (req): Promise<Dashboard> => {
    const m = await member(db, req, 'reports.view');
    const venue = await venueById(db, m.venueId);
    const { date: wanted } = req.query as { date?: string };
    const date = wanted ? parse(q.localDate, wanted) : await businessToday(db, venue, Date.now());
    const report = await dayReport(db, m.venueId, date, venue.timezone);
    const recent = await db.select({ date: s.bookings.businessDate, status: s.bookings.status, price: s.bookings.price, stages: s.bookings.stages, hold: s.bookings.holdExpiresAt })
      .from(s.bookings).where(and(eq(s.bookings.venueId, m.venueId), gte(s.bookings.businessDate, addDays(date, -6)), lte(s.bookings.businessDate, date)));
    const now = Date.now();
    const held = (x: { status: string; hold: Date | null }) => x.status !== 'pending_deposit' || !x.hold || x.hold.getTime() > now;
    const week = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(date, i - 6);
      const day = recent.filter((x) => x.date === d);
      return {
        date: d,
        lostMinutes: day.filter((x) => x.status === 'no_show').reduce((a, x) => a + workMinutes(x.stages), 0),
        value: day.filter((x) => countsInValue(x.status) && held(x)).reduce((a, x) => a + x.price, 0),
      };
    });
    const [needs] = await db.select({
      claimed: sql<number>`count(*) filter (where d.status = 'waiting' and b.status = 'pending_deposit' and b.hold_expires_at > now() and d.claimed_at is not null)::int`,
      waiting: sql<number>`count(*) filter (where d.status = 'waiting' and b.status = 'pending_deposit' and b.hold_expires_at > now())::int`,
      refunds: sql<number>`count(*) filter (where d.status = 'refund_due')::int`,
    }).from(sql`deposits d join bookings b on b.id = d.booking_id`).where(sql`d.venue_id = ${m.venueId}`);
    const [failed] = await db.select({ n: sql<number>`count(*)::int` }).from(sql`messages x join bookings b on b.id = x.booking_id`)
      .where(sql`x.venue_id = ${m.venueId} and x.status = 'failed' and b.ends_at > now()`);
    const attention = { claimed: needs!.claimed, waiting: needs!.waiting, refunds: needs!.refunds, failedMessages: failed!.n };
    return { date, ...report, week, attention };
  });

  app.get(`${base}/setup`, async (req): Promise<Setup> => {
    const m = await member(db, req, 'venue.manage');
    const v = await venueById(db, m.venueId);
    const [services, team, types, units, weekly, overrides, members, blocked] = await Promise.all([
      loadServices(db, m.venueId),
      db.select().from(s.staff).where(eq(s.staff.venueId, m.venueId)).orderBy(s.staff.sort, s.staff.name),
      db.select().from(s.resourceTypes).where(eq(s.resourceTypes.venueId, m.venueId)).orderBy(s.resourceTypes.name),
      db.select().from(s.resources).where(eq(s.resources.venueId, m.venueId)).orderBy(s.resources.name),
      db.select().from(s.schedules).where(eq(s.schedules.venueId, m.venueId)).orderBy(s.schedules.weekday, s.schedules.startMin),
      db.select().from(s.scheduleOverrides).where(eq(s.scheduleOverrides.venueId, m.venueId)).orderBy(s.scheduleOverrides.dateFrom),
      db.select({ m: s.memberships, u: s.users }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId)).where(eq(s.memberships.venueId, m.venueId)),
      db.select().from(s.blockedPhones).where(eq(s.blockedPhones.venueId, m.venueId)),
    ]);
    return {
      settings: v,
      services,
      staff: team.map(({ id, name, title, active }) => ({ id, name, title, active })),
      resourceTypes: types.map(({ id, name }) => ({ id, name })),
      resources: units.map(({ id, typeId, name, active }) => ({ id, typeId, name, active })),
      schedules: weekly.map((w) => ({ staffId: w.staffId, weekday: w.weekday, start: w.startMin, end: w.endMin })),
      overrides: overrides.map(({ id, staffId, name, dateFrom, dateTo, closed, shifts }) => ({ id, staffId, name, dateFrom, dateTo, closed, shifts })),
      members: members.map(({ m: mm, u }) => ({ id: mm.id, userId: u.id, displayName: u.displayName, username: u.username, role: mm.role, staffId: mm.staffId })),
      blockedPhones: blocked.map((b) => b.phone),
    };
  });

  app.put(`${base}/settings`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    const body = parse(q.settingsInput, req.body);
    if (!Object.keys(body).length) return { ok: true };
    await change(m, async (tx) => {
      const [v] = await tx.select().from(s.venues).where(eq(s.venues.id, m.venueId));
      const policyChanged = (body.policyText !== undefined && body.policyText !== v!.policyText) || (body.cancelWindowHours !== undefined && body.cancelWindowHours !== v!.cancelWindowHours);
      await tx.update(s.venues).set({ ...body, ...(policyChanged ? { policyVersion: v!.policyVersion + 1 } : {}) }).where(eq(s.venues.id, m.venueId));
      await log(tx, m, 'settings.updated', 'venue', m.venueId, { changed: Object.keys(body).filter((k) => body[k as keyof typeof body] !== v![k as keyof typeof v]) });
    });
    return { ok: true };
  });

  app.post(`${base}/setup/complete`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    await change(m, async (tx) => {
      const v = await venueById(tx as unknown as Database, m.venueId);
      const services = (await loadServices(tx, m.venueId)).filter((x) => x.active && x.staffIds.length);
      const [hours] = await tx.select().from(s.schedules).where(eq(s.schedules.venueId, m.venueId)).limit(1);
      const missing = [
        !hours && 'مواعيد العمل', !services.length && 'خدمة ليها موظفة', !v.phone && 'رقم المكان',
        services.some((x) => x.deposit > 0) && !v.instapayAddress && 'عنوان إنستاباي',
      ].filter(Boolean);
      if (missing.length) throw conflict('incomplete', `ناقص: ${missing.join('، ')}`);
      await tx.update(s.venues).set({ setupCompleted: true }).where(eq(s.venues.id, m.venueId));
      await log(tx, m, 'setup.completed', 'venue', m.venueId);
    });
    return { ok: true };
  });

  async function saveService(m: Member, body: ReturnType<typeof q.serviceInput.parse>, id?: string) {
    await change(m, async (tx) => {
      const { stages, resourceTypeIds, staffIds, ...values } = body;
      let serviceId = id;
      if (serviceId) {
        const done = await tx.update(s.services).set(values).where(mine(s.services, m, serviceId)).returning();
        if (!done.length) throw notFound();
      } else {
        const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(s.services).where(eq(s.services.venueId, m.venueId));
        serviceId = (await tx.insert(s.services).values({ ...values, venueId: m.venueId, sort: n }).returning())[0]!.id;
      }
      await tx.delete(s.serviceStages).where(eq(s.serviceStages.serviceId, serviceId));
      await tx.delete(s.serviceResourceTypes).where(eq(s.serviceResourceTypes.serviceId, serviceId));
      await tx.delete(s.staffServices).where(eq(s.staffServices.serviceId, serviceId));
      await tx.insert(s.serviceStages).values(stages.map((x, position) => ({ ...x, position, serviceId: serviceId!, venueId: m.venueId })));
      if (resourceTypeIds.length) await tx.insert(s.serviceResourceTypes).values(resourceTypeIds.map((typeId) => ({ venueId: m.venueId, serviceId: serviceId!, typeId })));
      if (staffIds.length) await tx.insert(s.staffServices).values(staffIds.map((staffId) => ({ venueId: m.venueId, serviceId: serviceId!, staffId })));
      await log(tx, m, id ? 'service.updated' : 'service.created', 'service', serviceId, { name: values.name, price: values.price, deposit: values.deposit, active: values.active });
    });
  }
  app.post(`${base}/services`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    await saveService(m, parse(q.serviceInput, req.body));
    return { ok: true };
  });
  app.put(`${base}/services/:id`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    await saveService(m, parse(q.serviceInput, req.body), idParam(req));
    return { ok: true };
  });

  const blockedBy = async (m: Member, rows: Booking[], message: string) => {
    if (rows.length) throw conflict('has_bookings', message, { affected: await teamBookings(db, m.venueId, rows, m.role) });
  };

  app.post(`${base}/staff`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    const body = parse(q.staffInput, req.body);
    await change(m, async (tx) => {
      const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(s.staff).where(eq(s.staff.venueId, m.venueId));
      const [row] = await tx.insert(s.staff).values({ ...body, venueId: m.venueId, sort: n }).returning();
      await log(tx, m, 'staff.created', 'staff', row!.id, { name: body.name });
    });
    return { ok: true };
  });
  app.put(`${base}/staff/:id`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    const id = idParam(req);
    const body = parse(q.staffInput, req.body);
    await change(m, async (tx) => {
      const done = await tx.update(s.staff).set(body).where(mine(s.staff, m, id)).returning();
      if (!done.length) throw notFound();
      if (!body.active) await blockedBy(m, await futureBookings(tx, m, eq(s.bookings.staffId, id)), 'عندها حجوزات جاية. انقليها الأول.');
      await log(tx, m, 'staff.updated', 'staff', id, body);
    });
    return { ok: true };
  });

  app.post(`${base}/resource-types`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    const body = parse(q.resourceTypeInput, req.body);
    await change(m, async (tx) => {
      const [row] = await tx.insert(s.resourceTypes).values({ ...body, venueId: m.venueId }).returning();
      await log(tx, m, 'resource_type.created', 'resource_type', row!.id, body);
    });
    return { ok: true };
  });
  app.post(`${base}/resources`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    const body = parse(q.resourceInput, req.body);
    await change(m, async (tx) => {
      const [row] = await tx.insert(s.resources).values({ ...body, venueId: m.venueId }).returning();
      await log(tx, m, 'resource.created', 'resource', row!.id, body);
    });
    return { ok: true };
  });
  app.put(`${base}/resources/:id`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    const id = idParam(req);
    const body = parse(q.resourceInput, req.body);
    await change(m, async (tx) => {
      const done = await tx.update(s.resources).set(body).where(mine(s.resources, m, id)).returning();
      if (!done.length) throw notFound();
      if (!body.active) await blockedBy(m, await futureBookings(tx, m, sql`${id} = any(${s.bookings.resourceIds})`), 'محجوز في مواعيد جاية. انقليها الأول.');
      await log(tx, m, 'resource.updated', 'resource', id, body);
    });
    return { ok: true };
  });

  app.put(`${base}/schedules`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    const { staffId, days } = parse(q.scheduleInput, req.body);
    await change(m, async (tx) => {
      await tx.delete(s.schedules).where(and(eq(s.schedules.venueId, m.venueId), staffId ? eq(s.schedules.staffId, staffId) : sql`${s.schedules.staffId} is null`));
      const rows = days.flatMap((d) => d.shifts.map((x) => ({ venueId: m.venueId, staffId, weekday: d.weekday, startMin: x.start, endMin: x.end })));
      if (rows.length) await tx.insert(s.schedules).values(rows);
      await log(tx, m, 'schedule.updated', staffId ? 'staff' : 'venue', staffId ?? m.venueId, { days });
    });
    return { ok: true };
  });

  app.post(`${base}/overrides`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    const body = parse(q.overrideInput, req.body);
    const affected = await mutate(db, m.venueId, async (tx, venue) => {
      const [row] = await tx.insert(s.scheduleOverrides).values({ ...body, venueId: m.venueId }).returning();
      await log(tx, m, 'override.created', 'override', row!.id, { name: body.name, from: body.dateFrom, to: body.dateTo, closed: body.closed });
      const rows = await tx.select().from(s.bookings).where(and(
        eq(s.bookings.venueId, m.venueId), inArray(s.bookings.status, [...live]), gt(s.bookings.endsAt, new Date()),
        gte(s.bookings.businessDate, body.dateFrom), lte(s.bookings.businessDate, body.dateTo),
        body.staffId ? eq(s.bookings.staffId, body.staffId) : undefined,
      ));
      const out: Booking[] = [];
      for (const b of rows) if (await outsideHours(tx, venue, b)) out.push(b);
      return out;
    });
    return { ok: true, affected: await teamBookings(db, m.venueId, affected, m.role) };
  });
  app.delete(`${base}/overrides/:id`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    const id = idParam(req);
    await change(m, async (tx) => {
      const gone = await tx.delete(s.scheduleOverrides).where(and(eq(s.scheduleOverrides.venueId, m.venueId), eq(s.scheduleOverrides.id, id))).returning();
      if (!gone.length) throw notFound();
      await log(tx, m, 'override.removed', 'override', id, { name: gone[0]!.name });
    });
    return { ok: true };
  });

  app.post(`${base}/invites`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    const body = parse(q.inviteInput, req.body);
    const token = randomToken();
    await change(m, async (tx) => {
      const [row] = await tx.insert(s.invites).values({
        venueId: m.venueId, tokenHash: sha256(token), role: body.role, staffId: body.role === 'staff' ? body.staffId : null,
        displayName: body.displayName, expiresAt: new Date(Date.now() + 7 * 24 * 60 * MINUTE),
      }).returning();
      await log(tx, m, 'member.invited', 'invite', row!.id, { role: body.role });
    });
    const venue = await venueById(db, m.venueId);
    return { url: `${siteUrl(venue.primarySite)}/invite/${token}` };
  });

  app.delete(`${base}/members/:id`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    const id = idParam(req);
    await change(m, async (tx) => {
      const [row] = await tx.select().from(s.memberships).where(and(eq(s.memberships.venueId, m.venueId), eq(s.memberships.id, id)));
      if (!row) throw notFound();
      if (row.userId === m.userId) throw conflict('self', 'مينفعش تشيلي نفسك');
      await tx.delete(s.memberships).where(eq(s.memberships.id, id));
      await tx.delete(s.sessions).where(eq(s.sessions.userId, row.userId));
      await log(tx, m, 'member.removed', 'user', row.userId, { role: row.role });
    });
    return { ok: true };
  });

  app.get(`${base}/audit`, async (req) => {
    const m = await member(db, req, 'reports.view');
    const before = Number((req.query as { before?: string }).before) || undefined;
    const rows = await db.select().from(s.auditLog).where(and(eq(s.auditLog.venueId, m.venueId), before ? lt(s.auditLog.id, before) : undefined))
      .orderBy(desc(s.auditLog.id)).limit(51);
    const items = rows.slice(0, 50).map((r) => ({ id: r.id, at: r.at.toISOString(), actor: r.actor, action: r.action, entity: r.entity, entityId: r.entityId, data: r.data }));
    return { items, next: rows.length > 50 ? items.at(-1)!.id : null };
  });

  app.get(`${base}/customers`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    const search = String((req.query as { search?: string }).search ?? '').slice(0, 60).replace(/[%_\\]/g, '\\$&');
    const rows = await db.select({ c: s.customers, n: sql<number>`(select count(*)::int from bookings b where b.customer_id = customers.id)` }).from(s.customers)
      .where(and(eq(s.customers.venueId, m.venueId), search ? or(ilike(s.customers.name, `%${search}%`), ilike(s.customers.phone, `%${search}%`)) : undefined))
      .orderBy(desc(s.customers.createdAt)).limit(50);
    return { items: rows.map(({ c, n }) => ({ id: c.id, name: c.name, phone: c.phone, bookings: n, anonymized: !!c.anonymizedAt })) };
  });

  app.post(`${base}/customers/:id/anonymize`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    const id = idParam(req);
    await change(m, async (tx) => {
      const [c] = await tx.select().from(s.customers).where(and(eq(s.customers.venueId, m.venueId), eq(s.customers.id, id)));
      if (!c) throw notFound();
      await blockedBy(m, await futureBookings(tx, m, eq(s.bookings.customerId, id)), 'عندها حجز جاي. الغيه الأول.');
      await tx.update(s.customers).set({ name: 'عميلة', phone: null, anonymizedAt: new Date() }).where(eq(s.customers.id, id));
      const theirs = await tx.update(s.bookings).set({ customerName: 'عميلة' }).where(and(eq(s.bookings.venueId, m.venueId), eq(s.bookings.customerId, id))).returning({ id: s.bookings.id });
      if (theirs.length) {
        const ids = theirs.map((b) => b.id);
        await tx.update(s.messages).set({ status: 'cancelled' }).where(and(inArray(s.messages.bookingId, ids), eq(s.messages.status, 'pending')));
        await tx.update(s.messages).set({ toPhone: null, params: {} }).where(inArray(s.messages.bookingId, ids));
      }
      await log(tx, m, 'customer.anonymized', 'customer', id);
    });
    return { ok: true };
  });

  app.post(`${base}/blocked-phones`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    const { phone } = parse(q.blockPhoneInput, req.body);
    await change(m, async (tx) => {
      await tx.insert(s.blockedPhones).values({ venueId: m.venueId, phone }).onConflictDoNothing();
      await log(tx, m, 'blocklist.added', 'venue', m.venueId);
    });
    return { ok: true };
  });
  app.delete<{ Params: { venueId: string; phone: string } }>(`${base}/blocked-phones/:phone`, async (req) => {
    const m = await member(db, req, 'venue.manage');
    await change(m, async (tx) => {
      await tx.delete(s.blockedPhones).where(and(eq(s.blockedPhones.venueId, m.venueId), eq(s.blockedPhones.phone, req.params.phone)));
      await log(tx, m, 'blocklist.removed', 'venue', m.venueId);
    });
    return { ok: true };
  });

  app.get<{ Params: { venueId: string; kind: string } }>(`${base}/export/:kind.csv`, async (req, reply) => {
    const m = await member(db, req, 'reports.view');
    const venue = await venueById(db, m.venueId);
    const when = (d: Date | null) => (d ? `${utcToLocal(d.getTime(), venue.timezone).date} ${formatTime(d.getTime(), venue.timezone)}` : '');
    const pounds = (p: number) => p / 100;
    const { kind } = req.params;
    let csv: string;
    if (kind === 'bookings' || kind === 'deposits') {
      const rows = await db.select({ b: s.bookings, d: s.deposits, p: s.staff.name, phone: s.customers.phone }).from(s.bookings)
        .innerJoin(s.staff, eq(s.staff.id, s.bookings.staffId)).innerJoin(s.customers, eq(s.customers.id, s.bookings.customerId))
        .leftJoin(s.deposits, eq(s.deposits.bookingId, s.bookings.id)).where(eq(s.bookings.venueId, m.venueId)).orderBy(s.bookings.startsAt);
      csv = kind === 'bookings'
        ? toCsv(['الكود', 'المعاد', 'العميلة', 'الموبايل', 'الخدمة', 'الموظفة', 'الحالة', 'السعر', 'العربون', 'المصدر'],
          rows.map(({ b, d, p, phone }) => [b.code, when(b.startsAt), b.customerName, phone, b.serviceName, p, STATUS_LABEL[b.status], pounds(b.price), d ? DEPOSIT_LABEL[d.status] : '', b.source === 'online' ? 'اللينك' : 'تليفون']))
        : toCsv(['الكود', 'العميلة', 'المبلغ', 'الحالة', 'قالت حوّلت', 'وصل', 'اترد', 'سبب الإعفاء'],
          rows.filter((r) => r.d).map(({ b, d }) => [b.code, b.customerName, pounds(d!.amount), DEPOSIT_LABEL[d!.status], when(d!.claimedAt), when(d!.receivedAt), when(d!.refundedAt), d!.waiveReason]));
    } else if (kind === 'customers') {
      const rows = await db.select().from(s.customers).where(eq(s.customers.venueId, m.venueId)).orderBy(s.customers.createdAt);
      csv = toCsv(['الاسم', 'الموبايل', 'أول حجز'], rows.map((c) => [c.name, c.phone, when(c.createdAt)]));
    } else if (kind === 'services') {
      const rows = await loadServices(db, m.venueId);
      csv = toCsv(['الخدمة', 'السعر', 'العربون', 'المدة بالدقايق', 'متاحة'], rows.map((x) => [x.name, pounds(x.price), pounds(x.deposit), x.stages.reduce((a, b) => a + b.minutes, 0), x.active ? 'أيوه' : 'لأ']));
    } else throw notFound();
    await log(db, m, 'export', 'venue', m.venueId, { kind });
    return reply.type('text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${venue.slug}-${kind}.csv"`).header('cache-control', 'no-store').send(csv);
  });

}
