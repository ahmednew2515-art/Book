import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify from 'fastify';
import { createDb, siteUrl } from '@booking/db';
import { HttpError } from './errors';
import { authRoutes } from './routes/auth';
import { liveRoutes, webhookRoutes, type WebhookConfig } from './routes/live';
import { ownerRoutes } from './routes/owner';
import { publicRoutes } from './routes/public';
import { teamRoutes } from './routes/team';

export interface AppOptions {
  databaseUrl: string;
  productName?: string;
  secureCookie?: boolean;
  trustProxy?: boolean;
  logger?: boolean;
  /** حدود الطلبات في الدقيقة لكل IP */
  limits?: { global: number; write: number; auth: number };
  webhook?: WebhookConfig;
  heartbeatMs?: number;
}

const redact = (url: string) => url.replace(/\/(manage|invite|m)\/[\w-]{20,}/g, '/$1/***').replace(/search=[^&]*/g, 'search=***');

export async function buildApp(opts: AppOptions) {
  const { db, sql, close } = createDb(opts.databaseUrl, 12);
  const limits = opts.limits ?? { global: 600, write: 20, auth: 20 };
  const productName = opts.productName ?? 'لينك الحجز';
  const app = Fastify({
    // نثق في أول وسيط بس (الموقع اللي قدام الـAPI)
    trustProxy: opts.trustProxy ? (_address: string, hop: number) => hop === 0 : false,
    bodyLimit: 64 * 1024,
    logger: opts.logger
      ? { level: 'info', serializers: { req: (r: { method: string; url: string }) => ({ method: r.method, url: redact(r.url) }) }, redact: ['req.headers.cookie', '*.phone', '*.toPhone'] }
      : false,
  });

  await app.register(helmet, { contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } }, crossOriginResourcePolicy: { policy: 'same-site' } });
  await app.register(cookie);
  await app.register(rateLimit, {
    max: limits.global, timeWindow: '1 minute',
    errorResponseBuilder: () => new HttpError(429, 'rate_limited', 'طلبات كتير. استني دقيقة وجربي تاني.'),
  });

  const origins = new Set([siteUrl('glass'), siteUrl('soft'), siteUrl('safi')].map((u) => new URL(u).origin));
  // CSRF: الكوكي SameSite=Lax، وكمان لازم header مخصص (بيمنع الفورم من موقع تاني) وOrigin معروف
  app.addHook('onRequest', async (req, reply) => {
    reply.header('cache-control', 'no-store');
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS' || req.url.startsWith('/webhooks/')) return;
    const origin = req.headers.origin;
    if (req.headers['x-requested-with'] !== 'booking' || (origin && !origins.has(origin))) throw new HttpError(403, 'csrf', 'الطلب اترفض');
  });

  app.setErrorHandler((error: Error & { statusCode?: number }, req, reply) => {
    if (error instanceof HttpError) return reply.status(error.status).send({ error: error.code, message: error.message, ...error.extra });
    if (error.statusCode && error.statusCode < 500) return reply.status(error.statusCode).send({ error: 'bad_request', message: 'طلب غير صحيح' });
    req.log.error({ err: error.message, stack: error.stack });
    return reply.status(500).send({ error: 'server_error', message: 'حصلت مشكلة عندنا. جربي تاني.' });
  });
  app.setNotFoundHandler((_req, reply) => reply.status(404).send({ error: 'not_found', message: 'مش موجود' }));

  app.get('/health', async () => {
    await sql`select 1`;
    return { ok: true };
  });
  publicRoutes(app, db, { productName, writeLimit: limits.write });
  authRoutes(app, db, { productName, secureCookie: opts.secureCookie ?? true, authLimit: limits.auth });
  teamRoutes(app, db);
  ownerRoutes(app, db);
  webhookRoutes(app, db, opts.webhook ?? {});
  await liveRoutes(app, db, sql, opts.heartbeatMs);
  app.addHook('onClose', close);
  return { app, db, sql };
}
