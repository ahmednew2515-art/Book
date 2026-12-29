import { expect, test } from '@playwright/test';
import { book, customer, goToDay, login, openBooking } from './helpers';

const count = async (text: Promise<string | null>) => Number(/(\d+) مواعيد/.exec((await text) ?? '')?.[1] ?? NaN);
const money = async (text: Promise<string | null>) => Number(((await text) ?? '').replace(/[^\d]/g, ''));

test('الرحلة الكاملة: حجز بعربون، يظهر مباشرة، تأكيد، وصول، خلاص، اللوحة', async ({ page, browser }, info) => {
  const who = customer(info);
  const owner = await login(browser, info, 'owner');
  const desk = await login(browser, info, 'reception');

  await test.step('العميلة تحجز وتعمل «حوّلت»', async () => {
    const { date } = await book(page, { service: 'بروتين', staff: 'منى', from: 3, who });
    await expect(page.getByRole('heading', { name: 'المعاد محفوظ ليكي' })).toBeVisible();
    await expect(page.getByRole('timer').or(page.getByLabel('الوقت الباقي')).first()).toBeVisible();
    await expect(page.getByTestId('code')).not.toBeEmpty();

    await owner.page.goto('/team/owner');
    await owner.page.getByLabel('يوم تاني').fill(date);
    await goToDay(desk.page, date);
    info.annotations.push({ type: 'date', description: date });
  });

  const date = info.annotations.find((a) => a.type === 'date')!.description!;
  const dayCount = owner.page.getByTestId('day-count');
  const received = owner.page.getByTestId('deposit-received');
  await expect(dayCount).toContainText('مواعيد');
  const before = await count(dayCount.textContent());
  const beforeMoney = await money(received.textContent());

  const panel = await openBooking(desk.page, who.name, 'منى');
  await expect(panel.getByText('مستني العربون').first()).toBeVisible();

  await test.step('«حوّلت» توصل للاستقبال من غير تحديث', async () => {
    await page.getByRole('button', { name: 'حوّلت', exact: true }).click();
    await expect(page.getByText('الاستقبال اتبلغ')).toBeVisible();
    await expect(panel.getByText('قالت حوّلت').first()).toBeVisible();
  });

  await test.step('تأكيد، وصول، خلاص', async () => {
    await panel.getByRole('button', { name: 'العربون وصل' }).click();
    await expect(panel.getByRole('button', { name: 'وصلت', exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'معادك اتأكد' })).toBeVisible();
    await panel.getByRole('button', { name: 'وصلت', exact: true }).click();
    await panel.getByRole('button', { name: 'خلصت', exact: true }).click();
    await expect(panel.getByRole('button', { name: 'تراجع' })).toBeVisible();
  });

  await test.step('يظهر في اللوحة', async () => {
    await owner.page.reload();
    await owner.page.getByLabel('يوم تاني').fill(date);
    await expect.poll(() => count(dayCount.textContent())).toBeGreaterThanOrEqual(before);
    await expect.poll(() => money(received.textContent())).toBe(beforeMoney + 300);
  });

  await owner.context.close();
  await desk.context.close();
});
