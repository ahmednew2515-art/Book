import { expect, test } from '@playwright/test';
import { GLASS, SOFT } from '../env';
import { book, customer, goToDay, login } from './helpers';

test('حجز من موقع يظهر مباشرة في التاني', async ({ browser }, info) => {
  test.skip(!info.project.name.endsWith('1440'), 'مرة لكل اتجاه كفاية');
  const [from, to] = info.project.name.startsWith('glass') ? [GLASS, SOFT] : [SOFT, GLASS];
  const desk = await login(browser, info, 'reception', to);
  const who = customer(info);
  const guest = await browser.newContext({ baseURL: from, viewport: info.project.use.viewport, locale: 'ar-EG', timezoneId: 'Africa/Cairo' });
  const g = await guest.newPage();

  // نعرف اليوم الأول بحجز، ونقف عليه، والحجز التاني لازم يظهر من غير تحديث
  const first = await book(g, { service: 'قص وسشوار', from: 10, who });
  await goToDay(desk.page, first.date);
  await expect(desk.page.getByRole('button', { name: new RegExp(who.name) })).toBeAttached();
  const second = customer(info);
  await book(g, { service: 'قص وسشوار', from: 10, who: second });
  await expect(desk.page.getByRole('button', { name: new RegExp(second.name) })).toBeAttached();
  await guest.close();
  await desk.context.close();
});
