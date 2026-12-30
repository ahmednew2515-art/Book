import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { manageView } from '../src/services/views';
import { responses } from '@booking/contracts';
import { at, book, call, countBookings, day, makeVenue, s, setup, type Ctx } from './helpers';

let ctx: Ctx;
beforeAll(async () => { ctx = await setup(); });
afterAll(async () => { await ctx.app.close(); });

const expire = (id: string) => ctx.db.update(s.bookings).set({ holdExpiresAt: new Date(Date.now() - 1000) }).where(eq(s.bookings.code, id));
const phone = (i: number) => `010${String(20000000 + i)}`;

describe('التزامن', () => {
  it('50 طلب على نفس المعاد والموظفة: واحد بس ينجح', async () => {
    const v = await makeVenue(ctx);
    const start = at(5, 15);
    const results = await Promise.all(Array.from({ length: 50 }, (_, i) => book(ctx, v, { start, phone: phone(i) })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(49);
    expect(await countBookings(ctx, v.venueId, start)).toBe(1);
    const lost = results.find((r) => r.status === 409)!.body;
    expect(lost.error).toBe('slot_taken');
    expect(lost.alternatives.length).toBeGreaterThan(0);
  });

  it('نفس الـIdempotency-Key مرتين في نفس اللحظة: حجز واحد', async () => {
    const v = await makeVenue(ctx);
    const key = crypto.randomUUID();
    const [a, b] = await Promise.all([book(ctx, v, {}, key), book(ctx, v, {}, key)]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(a.body.token).toBe(b.body.token);
    expect(await countBookings(ctx, v.venueId, at(5, 15))).toBe(1);
    const other = await book(ctx, v, { start: at(5, 17) }, key);
    expect(other.status).toBe(422);
  });

  it('الـexclusion constraint بيمنع التعارض حتى لو الكود اتخطى', async () => {
    const v = await makeVenue(ctx);
    const r = await book(ctx, v);
    const [b] = await ctx.db.select().from(s.bookings).where(eq(s.bookings.code, r.body.booking.code));
    const [block] = (await ctx.db.select().from(s.bookingBlocks).where(eq(s.bookingBlocks.bookingId, b!.id))).filter((x) => x.staffId);
    await expect(ctx.db.insert(s.bookingBlocks).values({ venueId: v.venueId, bookingId: b!.id, staffId: block!.staffId, during: block!.during })).rejects.toMatchObject({ cause: { code: '23P01' } });
  });

  it('تأكيد العربون في نفس لحظة انتهاء الحفظ: نتيجة واحدة متسقة', async () => {
    const v = await makeVenue(ctx);
    const r = await book(ctx, v, { serviceId: v.svc('بروتين').id });
    const code = r.body.booking.code;
    const [b] = await ctx.db.select().from(s.bookings).where(eq(s.bookings.code, code));
    await ctx.db.update(s.bookings).set({ holdExpiresAt: new Date(Date.now() + 30) }).where(eq(s.bookings.id, b!.id));
    await new Promise((res) => setTimeout(res, 25));
    const [confirm, rival] = await Promise.all([
      call(ctx, 'POST', `${v.api}/bookings/${b!.id}/deposit`, { action: 'received' }, v.reception),
      book(ctx, v, { serviceId: v.svc('بروتين').id, phone: phone(1) }),
    ]);
    expect(confirm.status).toBe(200);
    const [after] = await ctx.db.select().from(s.bookings).where(eq(s.bookings.id, b!.id));
    const [dep] = await ctx.db.select().from(s.deposits).where(eq(s.deposits.bookingId, b!.id));
    if (after!.status === 'confirmed') {
      expect(dep!.status).toBe('received');
      expect(rival.status).toBe(409);
    } else {
      expect(after!.status).toBe('expired');
      expect(dep!.status).toBe('refund_due');
      expect(rival.status).toBe(201);
      expect(confirm.body.alternatives.length).toBeGreaterThan(0);
    }
    expect(await countBookings(ctx, v.venueId, at(5, 15))).toBeGreaterThanOrEqual(1);
  });

  it('إجازة وحجز في نفس اللحظة: يا الحجز يترفض يا الإجازة تعرضه', async () => {
    const v = await makeVenue(ctx);
    const [off, made] = await Promise.all([
      call(ctx, 'POST', `${v.api}/time-off`, { staffId: v.person('منى').id, start: at(5, 0), end: at(6, 0), reason: 'ظرف' }, v.reception),
      book(ctx, v),
    ]);
    expect(off.status).toBe(201);
    if (made.status === 201) expect(off.body.affected.map((x: { code: string }) => x.code)).toEqual([made.body.booking.code]);
    else {
      expect(made.status).toBe(409);
      expect(off.body.affected).toEqual([]);
    }
  });

  it('تبديل معادين في نفس اللحظة: من غير deadlock ولا ضياع', async () => {
    const v = await makeVenue(ctx);
    const a = await book(ctx, v, { start: at(5, 15) });
    const b = await book(ctx, v, { start: at(5, 17), phone: phone(2) });
    const [ra, rb] = await Promise.all([
      call(ctx, 'POST', `/public/manage/${a.body.token}/reschedule`, { start: at(5, 17) }),
      call(ctx, 'POST', `/public/manage/${b.body.token}/reschedule`, { start: at(5, 15) }),
    ]);
    expect([ra.status, rb.status]).toEqual([409, 409]);
    expect((await call(ctx, 'GET', `/public/manage/${a.body.token}`)).body).toMatchObject({ status: 'confirmed', startsAt: at(5, 15) });
    expect((await call(ctx, 'GET', `/public/manage/${b.body.token}`)).body).toMatchObject({ status: 'confirmed', startsAt: at(5, 17) });
    const moved = await call(ctx, 'POST', `/public/manage/${a.body.token}/reschedule`, { start: at(5, 19) });
    expect(moved.status).toBe(200);
    expect((await book(ctx, v, { start: at(5, 15), phone: phone(3) })).status).toBe(201);
  });
});

describe('رحلة الحجز والعربون', () => {
  it('المراحل: الموظفة تاخد عميلة وقت الانتظار على كرسي تاني', async () => {
    const v = await makeVenue(ctx);
    expect((await book(ctx, v, { serviceId: v.svc('صبغة كاملة').id, start: at(5, 14) })).status).toBe(201);
    expect((await book(ctx, v, { start: at(5, 14, 30), phone: phone(4) })).status).toBe(201);
    expect((await book(ctx, v, { start: at(5, 15, 15), phone: phone(5) })).status).toBe(409);
  });

  it('«أي حد» يروح للأقل شغلًا', async () => {
    const v = await makeVenue(ctx);
    const cut = v.svc('قص وسشوار').id;
    await book(ctx, v, { staffId: v.person('منى').id, start: at(6, 12) });
    const r = await book(ctx, v, { staffId: 'any', serviceId: cut, start: at(6, 15), phone: phone(6) });
    expect(r.body.booking.staffName).toBe('هبة');
  });

  it('«حوّلت» بيمد مرة واحدة، والتأكيد من الاستقبال بس', async () => {
    const v = await makeVenue(ctx);
    const r = await book(ctx, v, { serviceId: v.svc('بروتين').id });
    responses.createdBooking.parse(r.body);
    const before = Date.parse(r.body.booking.holdExpiresAt);
    const one = await call(ctx, 'POST', `/public/manage/${r.body.token}/claim`);
    expect(Date.parse(one.body.holdExpiresAt) - before).toBe(60 * 60_000);
    const two = await call(ctx, 'POST', `/public/manage/${r.body.token}/claim`);
    expect(two.body.holdExpiresAt).toBe(one.body.holdExpiresAt);
    expect(two.body.status).toBe('pending_deposit');
    const queue = await call(ctx, 'GET', `${v.api}/deposits`, undefined, v.reception);
    const item = queue.body.items.find((x: { code: string }) => x.code === r.body.booking.code);
    expect(item.deposit.claimedAt).toBeTruthy();
    const done = await call(ctx, 'POST', `${v.api}/bookings/${item.id}/deposit`, { action: 'received' }, v.reception);
    expect(done.body.status).toBe('confirmed');
    const messages = await ctx.db.select().from(s.messages).where(eq(s.messages.bookingId, item.id));
    expect(messages.filter((m) => m.status === 'pending').map((m) => m.kind).sort()).toEqual(['confirmed', 'reminder_24h', 'reminder_3h']);
  });

  it('الحفظ المنتهي بيتفضى وقت الحجز من غير worker', async () => {
    const v = await makeVenue(ctx);
    const r = await book(ctx, v, { serviceId: v.svc('بروتين').id });
    expect((await book(ctx, v, { serviceId: v.svc('بروتين').id, phone: phone(7) })).status).toBe(409);
    await expire(r.body.booking.code);
    expect((await call(ctx, 'GET', `/public/manage/${r.body.token}`)).body.status).toBe('expired');
    expect((await book(ctx, v, { serviceId: v.svc('بروتين').id, phone: phone(7) })).status).toBe(201);
    expect((await call(ctx, 'POST', `/public/manage/${r.body.token}/claim`)).body.error).toBe('hold_ended');
  });

  it('حد الحجوزات المنتظرة وقايمة المنع', async () => {
    const v = await makeVenue(ctx);
    const dye = v.svc('صبغة كاملة').id;
    expect((await book(ctx, v, { serviceId: dye, start: at(5, 12) })).status).toBe(201);
    expect((await book(ctx, v, { serviceId: dye, start: at(5, 15) })).status).toBe(201);
    expect((await book(ctx, v, { serviceId: dye, start: at(5, 18) })).body.error).toBe('too_many_pending');
    await call(ctx, 'POST', `${v.api}/blocked-phones`, { phone: '٠١٠٩٩٩٩٩٩٩٩' }, v.owner);
    expect((await book(ctx, v, { phone: '01099999999', start: at(5, 20) })).body.error).toBe('blocked');
  });

  it('الإلغاء بعد المهلة ممنوع من اللينك، وإلغاء المكان رد كامل', async () => {
    const v = await makeVenue(ctx);
    const r = await book(ctx, v, { serviceId: v.svc('بروتين').id });
    const [b] = await ctx.db.select().from(s.bookings).where(eq(s.bookings.code, r.body.booking.code));
    await call(ctx, 'POST', `${v.api}/bookings/${b!.id}/deposit`, { action: 'received' }, v.reception);
    await ctx.db.update(s.bookings).set({ cancelWindowHours: 336 }).where(eq(s.bookings.id, b!.id));
    expect((await call(ctx, 'POST', `/public/manage/${r.body.token}/cancel`)).body.error).toBe('window_closed');
    const c = await call(ctx, 'POST', `${v.api}/bookings/${b!.id}/status`, { action: 'cancel' }, v.reception);
    expect(c.body.deposit.status).toBe('refund_due');
    expect((await manageView(ctx.db, (await ctx.db.select().from(s.bookings).where(eq(s.bookings.id, b!.id)))[0]!)).status).toBe('cancelled');
  });

  it('وصلت، خلصت بدري تفضي الوقت، والتراجع ممنوع لو اتحجز', async () => {
    const v = await makeVenue(ctx);
    const r = await book(ctx, v);
    const [b] = await ctx.db.select().from(s.bookings).where(eq(s.bookings.code, r.body.booking.code));
    const act = (action: string) => call(ctx, 'POST', `${v.api}/bookings/${b!.id}/status`, { action }, v.reception);
    // المعاد بعد 5 أيام: ما ينفعش «وصلت» ولا «خلصت»
    expect((await act('arrive')).body.error).toBe('too_early');
    await ctx.db.update(s.bookings).set({ businessDate: day(0) }).where(eq(s.bookings.id, b!.id));
    expect((await act('complete')).status).toBe(409);
    expect((await act('arrive')).body.status).toBe('arrived');
    expect((await act('complete')).body.status).toBe('completed');
    expect((await book(ctx, v, { phone: phone(8) })).status).toBe(201);
    expect((await act('undo')).body.error).toBe('slot_taken');
  });

  it('اللينك ما يغيرش اسم عميلة مسجلة، والنقل لوقت عدى ممنوع', async () => {
    const v = await makeVenue(ctx);
    const first = await book(ctx, v, { name: 'سارة', phone: phone(7) });
    await book(ctx, v, { name: 'حد تاني', phone: phone(7), staffId: v.person('هبة').id });
    const rows = await ctx.db.select().from(s.customers).where(eq(s.customers.venueId, v.venueId));
    expect(rows.filter((c) => c.phone?.endsWith(phone(7).slice(1))).map((c) => c.name)).toEqual(['سارة']);
    const [b] = await ctx.db.select().from(s.bookings).where(eq(s.bookings.code, first.body.booking.code));
    const r = await call(ctx, 'POST', `${v.api}/bookings/${b!.id}/reschedule`, { start: at(-2, 15) }, v.reception);
    expect(r.body.error).toBe('past');
  });

  it('المد اللي هيخبط يرجّع الحجوزات المتأثرة', async () => {
    const v = await makeVenue(ctx);
    const a = await book(ctx, v, { start: at(5, 15) });
    const b = await book(ctx, v, { start: at(5, 15, 45), phone: phone(9) });
    const [row] = await ctx.db.select().from(s.bookings).where(eq(s.bookings.code, a.body.booking.code));
    const r = await call(ctx, 'POST', `${v.api}/bookings/${row!.id}/extend`, { minutes: 15 }, v.reception);
    expect(r.status).toBe(409);
    expect(r.body.affected.map((x: { code: string }) => x.code)).toEqual([b.body.booking.code]);
  });

  it('حجز تليفون مع إعفاء مكتوب', async () => {
    const v = await makeVenue(ctx);
    const r = await call(ctx, 'POST', `${v.api}/bookings`, {
      serviceId: v.svc('بروتين').id, staffId: 'any', start: at(5, 13), name: 'هند', phone: '01012121212', waiveReason: 'عميلة قديمة',
    }, { ...v.reception, 'idempotency-key': crypto.randomUUID() });
    expect(r.body).toMatchObject({ status: 'confirmed', source: 'phone', deposit: { status: 'waived', waiveReason: 'عميلة قديمة' } });
  });

  it('webhook: التوقيع لازم يبقى صح', async () => {
    const body = JSON.stringify({ entry: [] });
    const bad = await ctx.app.inject({ method: 'POST', url: '/webhooks/whatsapp', payload: body, headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=00' } });
    expect(bad.statusCode).toBe(401);
    const { createHmac } = await import('node:crypto');
    const good = await ctx.app.inject({ method: 'POST', url: '/webhooks/whatsapp', payload: body, headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', 'hook-secret').update(body).digest('hex')}` } });
    expect(good.statusCode).toBe(200);
  });

  it('صورة المعاينة PNG', async () => {
    const v = await makeVenue(ctx);
    const r = await ctx.app.inject({ url: `/public/venues/${v.slug}/og.png` });
    expect(r.headers['content-type']).toBe('image/png');
    expect(r.rawPayload.length).toBeGreaterThan(5000);
    expect(day(0)).toBeTruthy();
  });
});
