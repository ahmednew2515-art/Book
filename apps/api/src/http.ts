import type { FastifyRequest } from 'fastify';
import { and, eq, gt } from 'drizzle-orm';
import type { z } from 'zod';
import { can, type Permission, type Role } from '@booking/core';
import { schema as s, sha256, type Database } from '@booking/db';
import { HttpError, forbidden, notFound } from './errors';

export const COOKIE = 'sid';

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const r = schema.safeParse(value ?? {});
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const i of r.error.issues) fields[i.path.join('.')] ??= i.message;
  throw new HttpError(400, 'invalid', Object.values(fields)[0] ?? 'البيانات مش صحيحة', { fields });
}

export async function sessionUser(db: Database, req: FastifyRequest) {
  const token = req.cookies[COOKIE];
  if (!token) return null;
  const [row] = await db.select({ user: s.users }).from(s.sessions).innerJoin(s.users, eq(s.users.id, s.sessions.userId))
    .where(and(eq(s.sessions.tokenHash, sha256(token)), gt(s.sessions.expiresAt, new Date())));
  return row?.user ?? null;
}

export async function requireUser(db: Database, req: FastifyRequest) {
  const user = await sessionUser(db, req);
  if (!user) throw new HttpError(401, 'unauthenticated', 'ادخلي بحسابك الأول');
  return user;
}

export interface Member {
  userId: string; name: string; role: Role; staffId: string | null; venueId: string;
  actor: { userId: string; name: string };
}

/** كل مسارات الفريق بتعدي من هنا: العضوية الأول (404 عشان ما نكشفش المكان)، وبعدين الصلاحية */
export async function member(db: Database, req: FastifyRequest, permission: Permission): Promise<Member> {
  const user = await requireUser(db, req);
  const { venueId } = req.params as { venueId: string };
  if (!/^[0-9a-f-]{36}$/i.test(venueId)) throw notFound();
  const [m] = await db.select().from(s.memberships).where(and(eq(s.memberships.venueId, venueId), eq(s.memberships.userId, user.id)));
  if (!m) throw notFound();
  if (!can(m.role, permission)) throw forbidden();
  return { userId: user.id, name: user.displayName, role: m.role, staffId: m.staffId, venueId, actor: { userId: user.id, name: user.displayName } };
}

export function idParam(req: FastifyRequest, key = 'id') {
  const v = (req.params as Record<string, string>)[key]!;
  if (!/^[0-9a-f-]{36}$/i.test(v)) throw notFound();
  return v;
}
