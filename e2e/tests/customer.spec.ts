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

test('اختيار المعاد بطريقة الموقع: ساعة «طري» (صباحًا/مساءً) أو شبكة «زجاج»', async ({ page }, info) => {
  await page.goto('/beit-nour');
  await page.getByRole('button', { name: /قص وسشوار/ }).first().click();
  await pickDay(page, 3);
  if (info.project.name.startsWith('soft')) {
    await page.getByRole('button', { name: 'رجوع للساعة' }).click({ timeout: 2000 }).catch(() => {});
    const period = page.getByRole('group', { name: 'صباحًا أو مساءً' });
    const ten = (p: string) => page.getByRole('button', { name: `الساعة 10 ${p}`, exact: true });
    await period.getByRole('button', { name: 'صباحًا' }).click();
    await expect(ten('صباحًا')).toBeDisabled();
    await period.getByRole('button', { name: 'مساءً' }).click();
    await expect(ten('صباحًا')).toHaveCount(0);
    await page.getByRole('button', { name: 'الساعة 1 مساءً', exact: true }).click();
    await expect(page.locator('.hub')).toContainText('مساءً');
    await expect(page.locator('button.slot[aria-pressed=true]')).toContainText('1:00 م');
  } else {
    await pickSlot(page);
  }
  await expect(page.getByRole('button', { name: 'أكدي الحجز' })).toBeVisible();
});
