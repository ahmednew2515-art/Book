import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MINUTE, addDays, localToUtc, utcToLocal } from '@booking/core';
import { schema as s, createDb, enqueueBookingMessage, enqueueReminders, loadEnv, requireEnv } from '@booking/db';
import { resetTestDb } from '@booking/db/testing';
import { seedDemo } from '../../../packages/db/src/seed';
import { dailySummaries, expireAll, markStuck, sendMessage } from '../src/jobs';
import { SendError, cloudProvider, type Outgoing, type Provider } from '../src/providers';

loadEnv();
process.env.LINK_SECRET ||= 'test-link-secret-test-link-secret-123';
let h: ReturnType<typeof createDb>;
let venueId: string;
let venue: typeof s.venues.$inferSelect;

beforeAll(async () => {
  const url = requireEnv('TEST_DATABASE_URL');
  await resetTestDb(url);
  h = createDb(url, 4);
  ({ venueId } = await seedDemo(h.db, { password: 'x'.repeat(12), slug: 'w-salon' }));
  [venue] = (await h.db.select().from(s.venues).where(eq(s.venues.id, venueId))) as [typeof s.venues.$inferSelect];
});
afterAll(() => h.close());

const sent: Outgoing[] = [];
const recorder: Provider = { async send(m) { sent.push(m); return `id-${m.id}`; } };
const booking = async (status: 'confirmed' | 'pending_deposit') =>
  (await h.db.select().from(s.bookings).where(and(eq(s.bookings.venueId, venueId), eq(s.bookings.status, status))).orderBy(s.bookings.startsAt)).at(-1)!;
const byKind = async (bookingId: string) => h.db.select().from(s.messages).where(eq(s.messages.bookingId, bookingId));

describe('الرسايل', () => {
  it('التذكير اللي وقته عدى بيتساب', async () => {
    const b = await booking('confirmed');
    await enqueueReminders(h.db, venue, b, '01000000001', b.startsAt.getTime() - 5 * 60 * MINUTE);
    expect((await byKind(b.id)).map((m) => m.kind)).toEqual(['reminder_3h']);
  });

  it('بتتبعت مرة واحدة حتى مع محاولتين في نفس اللحظة، ومعاها اللينك', async () => {
    const b = await booking('confirmed');
    await enqueueBookingMessage(h.db, venue, b, '01000000001', 'confirmed');
    await enqueueBookingMessage(h.db, venue, b, '01000000001', 'confirmed');
    const rows = (await byKind(b.id)).filter((m) => m.kind === 'confirmed');
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows[0]!.params)).not.toContain('http');
    const results = await Promise.all([sendMessage(h.db, recorder, rows[0]!.id), sendMessage(h.db, recorder, rows[0]!.id)]);
    expect(results.sort()).toEqual(['sent', 'skipped']);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.params.link).toMatch(/^http.+\/m\/[\w-]{43}$/);
  });

  it('المعاد اتغير: الرسالة القديمة ما تتبعتش', async () => {
    const b = await booking('confirmed');
    await enqueueBookingMessage(h.db, venue, { ...b, startsAt: new Date(b.startsAt.getTime() + MINUTE) }, '01000000001', 'rescheduled');
    const m = (await byKind(b.id)).find((x) => x.kind === 'rescheduled')!;
    expect(await sendMessage(h.db, recorder, m.id)).toBe('cancelled');
  });

  it('إعادة المحاولة للفشل المؤكد بس', async () => {
    const b = await booking('pending_deposit');
    await enqueueBookingMessage(h.db, venue, b, '01000000002', 'hold');
    const m = (await byKind(b.id)).find((x) => x.kind === 'hold')!;
    const busy: Provider = { async send() { throw new SendError('429', true); } };
    await expect(sendMessage(h.db, busy, m.id)).rejects.toThrow('429');
    const lost: Provider = { async send() { throw new SendError('انقطع', false); } };
    expect(await sendMessage(h.db, lost, m.id)).toBe('failed');
    expect(await sendMessage(h.db, recorder, m.id)).toBe('skipped');
  });

  it('رسالة معلقة على sending بتتعلم فاشلة', async () => {
    const [m] = await h.db.select().from(s.messages).limit(1);
    await h.db.update(s.messages).set({ status: 'sending', sentAt: new Date(Date.now() - 20 * MINUTE) }).where(eq(s.messages.id, m!.id));
    await markStuck(h.db);
    expect((await h.db.select().from(s.messages).where(eq(s.messages.id, m!.id)))[0]!.status).toBe('failed');
  });

  it('انتهاء الحفظ', async () => {
    const b = await booking('pending_deposit');
    expect(await expireAll(h.db, new Date(b.holdExpiresAt!.getTime() + 1))).toBe(1);
    expect((await h.db.select().from(s.bookings).where(eq(s.bookings.id, b.id)))[0]!.status).toBe('expired');
    const blocks = await h.db.select().from(s.bookingBlocks).where(eq(s.bookingBlocks.bookingId, b.id));
    expect(blocks.every((x) => !x.active)).toBe(true);
  });

  it('الملخص اليومي بعد القفل، مرة واحدة', async () => {
    await h.db.update(s.users).set({ phone: '01000000009' }).where(eq(s.users.username, 'owner'));
    const yesterday = addDays(utcToLocal(Date.now()).date, -1);
    const afterClose = localToUtc(yesterday, 23 * 60 + 30);
    await dailySummaries(h.db, afterClose);
    await dailySummaries(h.db, afterClose + MINUTE);
    const rows = await h.db.select().from(s.messages).where(eq(s.messages.kind, 'daily_summary'));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.params.value).toContain('جنيه');
  });

  it('شكل طلب Cloud API (من غير إرسال حقيقي)', async () => {
    let seen: { url: string; body: { to: string; template: { name: string; components: { parameters: unknown[] }[] } } } | undefined;
    const fake = (async (url: string, init: RequestInit) => {
      seen = { url, body: JSON.parse(String(init.body)) };
      return new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const p = cloudProvider({ token: 't', phoneNumberId: '123', version: 'v26.0', language: 'ar_EG' }, fake);
    await expect(p.send({ id: '1', to: '01012345678', kind: 'cancelled', params: { name: 'س', venue: 'ص', service: 'ق', when: 'غدًا' } })).resolves.toBe('wamid.1');
    expect(seen!.url).toBe('https://graph.facebook.com/v26.0/123/messages');
    expect(seen!.body.to).toBe('201012345678');
    expect(seen!.body.template.components[0]!.parameters).toHaveLength(4);
  });
});
