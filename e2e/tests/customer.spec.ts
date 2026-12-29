import { expect, test } from '@playwright/test';
import { book, customer, pickDay, pickSlot } from './helpers';

test('العميلة تغير المعاد وبعدين تلغيه من اللينك', async ({ page }, info) => {
  await book(page, { service: 'قص وسشوار', from: 4, who: customer(info) });
  await expect(page.getByRole('heading', { name: 'معادك اتأكد' })).toBeVisible();

  await page.getByRole('button', { name: 'تغيير المعاد' }).click();
  await pickDay(page, 6);
  await pickSlot(page, 1);
  await page.getByRole('button', { name: 'أكدي المعاد الجديد' }).click();
  await expect(page.getByRole('button', { name: 'تغيير المعاد' })).toBeVisible();

  await page.getByRole('button', { name: 'إلغاء الحجز' }).click();
  await page.getByRole('button', { name: 'أيوه، الغي المعاد' }).click();
  await expect(page.getByRole('heading', { name: 'الحجز ده اتلغى' })).toBeVisible();
});

test('لينك غلط يوضح إنه غلط', async ({ page }) => {
  await page.goto('/m/not-a-real-token-000000000000000000000000');
  await expect(page.getByRole('heading', { name: 'اللينك ده غلط أو منتهي' })).toBeVisible();
  const res = await page.goto('/no-such-venue');
  expect(res?.status()).toBe(404);
});

test('بيانات ناقصة تتوضح ومكتوبها يفضل', async ({ page }) => {
  await page.goto('/beit-nour');
  await pickDay(page, 3);
  await pickSlot(page);
  await page.getByLabel('اسمك').fill('مريم');
  await page.getByLabel('رقم الموبايل').fill('123');
  await page.getByRole('button', { name: /احجزي بالعربون|أكدي الحجز/ }).click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  await expect(page.getByLabel('اسمك')).toHaveValue('مريم');
  expect(page.url()).not.toContain('/m/');
});

test('صفحة الحجز فيها عنوان وصورة معاينة باسم المكان', async ({ page }) => {
  await page.goto('/beit-nour');
  await expect(page).toHaveTitle(/بيت نور/);
  const image = await page.locator('meta[property="og:image"]').getAttribute('content');
  const res = await page.request.get(new URL(image!, page.url()).pathname);
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('image/png');
});

test('موبايل بأرقام عربي مقبول', async ({ page }, info) => {
  const who = customer(info);
  const arabic = who.phone.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]!);
  await book(page, { service: 'قص وسشوار', from: 8, who: { ...who, phone: arabic } });
  await expect(page.getByRole('heading', { name: 'معادك اتأكد' })).toBeVisible();
});
