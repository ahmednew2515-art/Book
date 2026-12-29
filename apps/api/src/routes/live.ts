import { createHmac, timingSafeEqual } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { schema as s, type Database } from '@booking/db';
import type postgres from 'postgres';
import { HttpError } from '../errors';
import { member } from '../http';

/** جدول مباشر: LISTEN واحد، وبيتوزع على اتصالات SSE. الرسالة مجرد «اتغير»، والبيانات بتتجاب بالصلاحيات */
export async function liveRoutes(app: FastifyInstance, db: Database, sql: postgres.Sql, heartbeatMs = 15_000) {
  const clients = new Map<string, Set<ServerResponse>>();
  const listener = await sql.listen('venue_changed', (venueId) => {
    for (const res of clients.get(venueId) ?? []) res.write('event: changed\ndata: 1\n\n');
  });
  app.addHook('preClose', async () => {
    for (const set of clients.values()) for (const res of set) res.end();
    await listener.unlisten();
  });

  app.get('/venues/:venueId/events', async (req, reply) => {
    const m = await member(db, req, 'schedule.own');
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no',
    });
    res.write('retry: 3000\nevent: ready\ndata: 1\n\n');
    const set = clients.get(m.venueId) ?? new Set();
    clients.set(m.venueId, set.add(res));
    const beat = setInterval(() => {
      // لو اتشالت أو خرجت، الاتصال يتقفل
      member(db, req, 'schedule.own').then(() => res.write('event: ping\ndata: 1\n\n'), () => res.end());
    }, heartbeatMs);
    const done = () => {
      clearInterval(beat);
      set.delete(res);
    };
    res.on('close', done);
  });
}

export interface WebhookConfig { appSecret?: string; verifyToken?: string }

export function webhookRoutes(app: FastifyInstance, db: Database, config: WebhookConfig) {
  app.register(async (scope) => {
    scope.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));

    scope.get('/webhooks/whatsapp', async (req, reply) => {
      const q = req.query as Record<string, string>;
      if (!config.verifyToken || q['hub.mode'] !== 'subscribe' || q['hub.verify_token'] !== config.verifyToken) throw new HttpError(403, 'forbidden', 'رفض');
      return reply.type('text/plain').send(q['hub.challenge']);
    });

    scope.post('/webhooks/whatsapp', async (req) => {
      const raw = req.body as Buffer;
      const given = String(req.headers['x-hub-signature-256'] ?? '');
      const expected = config.appSecret ? `sha256=${createHmac('sha256', config.appSecret).update(raw).digest('hex')}` : '';
      if (!expected || given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
        throw new HttpError(401, 'bad_signature', 'توقيع غلط');
      }
      interface Status { id?: string; status?: string; errors?: { title?: string; code?: number }[] }
      let payload: { entry?: { changes?: { value?: { statuses?: Status[] } }[] }[] };
      try {
        payload = JSON.parse(raw.toString());
      } catch {
        throw new HttpError(400, 'invalid', 'JSON غلط');
      }
      const rank = { pending: 0, sending: 0, sent: 1, delivered: 2, read: 3 } as Record<string, number>;
      for (const st of payload.entry?.flatMap((e) => e.changes ?? []).flatMap((c) => c.value?.statuses ?? []) ?? []) {
        if (!st.id || !st.status) continue;
        const [m] = await db.select().from(s.messages).where(eq(s.messages.providerId, st.id));
        if (!m) continue;
        if (st.status === 'failed') {
          await db.update(s.messages).set({ status: 'failed', error: `${st.errors?.[0]?.code ?? ''} ${st.errors?.[0]?.title ?? 'فشل التسليم'}`.trim() }).where(eq(s.messages.id, m.id));
        } else if ((st.status === 'sent' || st.status === 'delivered' || st.status === 'read') && rank[st.status]! > (rank[m.status] ?? 9)) {
          await db.update(s.messages).set({ status: st.status }).where(eq(s.messages.id, m.id));
        }
      }
      return { ok: true };
    });
  });
}
