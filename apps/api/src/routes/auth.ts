import type { FastifyInstance, FastifyReply } from 'fastify';
import { and, eq, gt, isNull, lt } from 'drizzle-orm';
import { MINUTE } from '@booking/core';
import { schema as s, audit, hashPassword, randomToken, sha256, verifyPassword, type Database } from '@booking/db';
import { requests as q, type Me } from '@booking/contracts';
import { HttpError, conflict, notFound, pgCode } from '../errors';
import { COOKIE, parse, requireUser } from '../http';

const SESSION_DAYS = 30;

export function authRoutes(app: FastifyInstance, db: Database, opts: { productName: string; secureCookie: boolean; authLimit: number }) {
  const limited = { config: { rateLimit: { max: opts.authLimit, timeWindow: '1 minute' } } };
  // قفل مؤقت لكل اسم مستخدم ضد التخمين (بالإضافة لحد الطلبات لكل IP)
  const failures = new Map<string, { n: number; until: number }>();
  const dummy = hashPassword(randomToken());

  async function startSession(reply: FastifyReply, userId: string) {
    const token = randomToken();
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * MINUTE);
    await db.delete(s.sessions).where(lt(s.sessions.expiresAt, new Date()));
    await db.insert(s.sessions).values({ tokenHash: sha256(token), userId, expiresAt });
    reply.setCookie(COOKIE, token, { path: '/', httpOnly: true, secure: opts.secureCookie, sameSite: 'lax', expires: expiresAt });
  }

  async function me(userId: string): Promise<Me> {
    const [u] = await db.select().from(s.users).where(eq(s.users.id, userId));
    const rows = await db.select({ m: s.memberships, v: s.venues }).from(s.memberships).innerJoin(s.venues, eq(s.venues.id, s.memberships.venueId))
      .where(eq(s.memberships.userId, userId));
    return {
      user: { id: u!.id, username: u!.username, displayName: u!.displayName, phone: u!.phone },
      memberships: rows.map(({ m, v }) => ({ venueId: v.id, slug: v.slug, venueName: v.name, role: m.role, staffId: m.staffId, setupCompleted: v.setupCompleted })),
      productName: opts.productName,
    };
  }

  app.post('/auth/login', limited, async (req, reply) => {
    const body = parse(q.login, req.body);
    const f = failures.get(body.username);
    if (f && f.n >= 10 && f.until > Date.now()) throw new HttpError(429, 'locked', 'محاولات كتير. استني شوية وجربي تاني.');
    const [u] = await db.select().from(s.users).where(eq(s.users.username, body.username));
    // نفس وقت التحقق سواء الاسم موجود أو لأ
    const good = await verifyPassword(u?.passwordHash ?? (await dummy), body.password);
    if (!u || !good) {
      failures.set(body.username, { n: (f && f.until > Date.now() ? f.n : 0) + 1, until: Date.now() + 15 * MINUTE });
      throw new HttpError(401, 'bad_credentials', 'اسم المستخدم أو كلمة السر غلط');
    }
    failures.delete(body.username);
    await startSession(reply, u.id);
    return me(u.id);
  });

  app.post('/auth/logout', async (req, reply) => {
    const token = req.cookies[COOKIE];
    if (token) await db.delete(s.sessions).where(eq(s.sessions.tokenHash, sha256(token)));
    reply.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/auth/me', async (req) => me((await requireUser(db, req)).id));
  app.put('/auth/me', async (req) => {
    const user = await requireUser(db, req);
    const body = parse(q.myProfileInput, req.body);
    await db.update(s.users).set({ phone: body.phone }).where(eq(s.users.id, user.id));
    return { ok: true };
  });

  const invite = async (token: string) => {
    if (!/^[\w-]{20,100}$/.test(token)) throw notFound('لينك الدعوة غلط أو منتهي');
    const [row] = await db.select({ i: s.invites, v: s.venues }).from(s.invites).innerJoin(s.venues, eq(s.venues.id, s.invites.venueId))
      .where(and(eq(s.invites.tokenHash, sha256(token)), isNull(s.invites.usedAt), gt(s.invites.expiresAt, new Date())));
    if (!row) throw notFound('لينك الدعوة غلط أو منتهي أو اتستخدم');
    return row;
  };

  app.get<{ Params: { token: string } }>('/auth/invite/:token', limited, async (req) => {
    const { i, v } = await invite(req.params.token);
    return { venueName: v.name, displayName: i.displayName, role: i.role };
  });

  app.post<{ Params: { token: string } }>('/auth/invite/:token', limited, async (req, reply) => {
    const body = parse(q.acceptInvite, req.body);
    const { i } = await invite(req.params.token);
    const passwordHash = await hashPassword(body.password);
    let userId: string;
    try {
      userId = await db.transaction(async (tx) => {
        const used = await tx.update(s.invites).set({ usedAt: new Date() }).where(and(eq(s.invites.id, i.id), isNull(s.invites.usedAt))).returning();
        if (!used.length) throw notFound('لينك الدعوة اتستخدم');
        const [u] = await tx.insert(s.users).values({ username: body.username, passwordHash, displayName: i.displayName }).returning();
        await tx.insert(s.memberships).values({ venueId: i.venueId, userId: u!.id, role: i.role, staffId: i.staffId });
        await audit(tx, { venueId: i.venueId, userId: u!.id, actor: i.displayName, action: 'member.joined', entity: 'user', entityId: u!.id, data: { role: i.role } });
        return u!.id;
      });
    } catch (e) {
      if (pgCode(e) === '23505') throw conflict('username_taken', 'اسم المستخدم ده متاخد');
      throw e;
    }
    await startSession(reply, userId);
    return me(userId);
  });
}
