import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { createDb, createVenue } from '@booking/db';
import { PASSWORD, SERVER_ENV } from '../env';
import { cairoDate, customer, goToDay, login, openBooking, pickSlot } from './helpers';

test('حجز تليفون من الجدول', async ({ browser }, info) => {
  const who = customer(info);
  const { context, page } = await login(browser, info, 'reception');
  await page.getByRole('button', { name: 'حجز تليفون' }).click();
  const dialog = page.getByRole('dialog', { name: 'حجز تليفون' });
  const date = cairoDate(5);
  const select = dialog.getByLabel('الخدمة');
  if (await select.count()) {
    await select.selectOption({ label: (await select.locator('option', { hasText: 'قص وسشوار' }).textContent())! });
    await dialog.getByLabel('اليوم').fill(date);
  } else {
    await dialog.getByRole('button', { name: 'قص وسشوار' }).click();
    await dialog.locator(`button[data-date="${date}"]`).click();
  }
  await pickSlot(dialog);
  await dialog.getByLabel('اسم العميلة').fill(who.name);
  await dialog.getByLabel('موبايل العميلة').fill(who.phone);
  await dialog.getByRole('button', { name: 'احجزي', exact: true }).click();
  await expect(dialog).toBeHidden();
  const panel = page.getByRole('complementary', { name: 'تفاصيل الحجز' });
  await expect(panel.getByRole('heading', { name: who.name })).toBeVisible();
  await expect(panel.getByText('حجز تليفون')).toBeVisible();

  await test.step('إلغاء من المكان بتأكيد', async () => {
    await panel.getByRole('button', { name: 'إلغاء الحجز' }).click();
    await panel.getByRole('button', { name: 'أيوه، إلغاء الحجز' }).click();
    await expect(page.getByRole('button', { name: new RegExp(who.name) })).toHaveCount(0);
  });
  await context.close();
});

test('إجازة موظفة تتسجل وتتشال', async ({ browser }, info) => {
  const { context, page } = await login(browser, info, 'reception');
  await page.goto('/team/timeoff');
  const date = cairoDate(20 + ['glass-390', 'glass-1440', 'soft-390', 'soft-1440', 'safi-390', 'safi-1440'].indexOf(info.project.name));
  const reason = `سبب ${info.project.name}`;
  const button = page.getByRole('group', { name: 'الموظفة' }).getByRole('button', { name: 'دينا' });
  const option = page.locator('select option', { hasText: 'دينا' });
  await expect(button.or(option).first()).toBeAttached();
  if (await button.count()) await button.click();
  else await page.locator('select').selectOption({ label: 'دينا' });
  await page.getByLabel('من', { exact: true }).fill(`${date}T12:00`);
  await page.getByLabel('لـ', { exact: true }).fill(`${date}T18:00`);
  await page.getByLabel('السبب (اختياري)').fill(reason);
  await page.getByRole('button', { name: 'سجلي الإجازة' }).click();
  const row = page.getByRole('listitem').filter({ hasText: reason });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'شيلي' }).click();
  await expect(row).toHaveCount(0);
  await context.close();
});

test('من غير نت: الجدول يفضل مقروء والتعديل واقف، والخروج يمسح', async ({ browser }, info) => {
  const { context, page } = await login(browser, info, 'reception');
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('bk:day:')))).toBe(true);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect.poll(() => page.evaluate(async () => !!(await caches.match('/team')))).toBe(true);

  await context.setOffline(true);
  await expect(page.getByText('من غير نت').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'حجز تليفون' })).toBeDisabled();
  await page.reload();
  await expect(page.getByText('نسخة محفوظة على الجهاز')).toBeVisible();
  await expect(page.getByRole('button', { name: /سارة م\./ }).first()).toBeAttached();

  await context.setOffline(false);
  await page.reload();
  await page.getByRole('button', { name: 'خروج' }).click();
  await page.waitForURL(/login/);
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('bk:')))).toEqual([]);
  await context.close();
});

test('التصدير CSV عربي سليم', async ({ browser }, info) => {
  const { context, page } = await login(browser, info, 'owner');
  await page.goto('/team/export');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'الحجوزات' }).click()]);
  const text = await readFile(await download.path(), 'utf8');
  expect(text.charCodeAt(0)).toBe(0xfeff);
  expect(text).toContain('سارة م.');
  await context.close();
});

test('الطباعة فيها جدول اليوم', async ({ browser }, info) => {
  const { context, page } = await login(browser, info, 'reception');
  await page.goto(`/team/print?date=${cairoDate(0)}`);
  await expect(page.getByRole('cell', { name: 'سارة م.' })).toBeVisible();
  await context.close();
});

test('الموظفة تشوف جدولها بس من غير أرقام ولا لوحة', async ({ browser }, info) => {
  const { context, page } = await login(browser, info, 'mona');
  await goToDay(page, cairoDate(0));
  await expect(page.getByRole('button', { name: /ريم أ\./ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'حجز تليفون' })).toHaveCount(0);
  const panel = await openBooking(page, 'سارة م\\.');
  await expect(panel.getByRole('heading', { name: 'سارة م.' })).toBeVisible();
  await expect(panel.locator('a[href^="tel:"]')).toHaveCount(0);
  await page.goto('/team/owner');
  await expect(page.getByText('الصفحة دي مش متاحة')).toBeVisible();
  await context.close();
});

test('دعوة بلينك لمرة واحدة', async ({ browser }, info) => {
  const { context, page } = await login(browser, info, 'owner');
  await page.goto('/team/staff');
  const form = page.getByRole('form', { name: 'دعوة' });
  await form.getByLabel('الاسم').fill('استقبال جديدة');
  const role = form.getByLabel('الصلاحية');
  if (await role.evaluate((e) => e.tagName === 'SELECT')) await role.selectOption('reception');
  else await role.getByRole('button', { name: 'استقبال', exact: true }).click();
  await form.getByRole('button', { name: 'اعملي لينك دعوة' }).click();
  const url = new URL(await form.getByLabel('لينك الدعوة (ابعتيه لها)').inputValue());

  const guest = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport });
  const g = await guest.newPage();
  await g.goto(url.pathname);
  const username = `u${Date.now().toString().slice(-8)}`;
  await g.getByLabel('اسم المستخدم (إنجليزي)').fill(username);
  await g.getByLabel('كلمة السر (10 حروف على الأقل)').fill('a-long-enough-password');
  await g.getByRole('button', { name: 'إنشاء الحساب' }).click();
  await g.waitForURL(/\/team$/);
  await g.goto(url.pathname);
  await expect(g.getByRole('button', { name: 'إنشاء الحساب' })).toHaveCount(0);
  await guest.close();
  await context.close();
});

test('مكان جديد: أمر الإنشاء، دعوة صاحبة المكان، معالج الإعداد، وصفحة الحجز تفتح', async ({ browser }, info) => {
  Object.assign(process.env, SERVER_ENV);
  const slug = `new-${info.project.name}-${Date.now().toString().slice(-6)}`;
  const { db, close } = createDb(SERVER_ENV.DATABASE_URL, 1);
  const { inviteUrl } = await createVenue(db, { slug, name: 'مكان جديد', ownerName: 'صاحبة' });
  await close();

  const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport });
  const page = await context.newPage();
  await page.goto(new URL(inviteUrl).pathname);
  await page.getByLabel('اسم المستخدم (إنجليزي)').fill(slug);
  await page.getByLabel('كلمة السر (10 حروف على الأقل)').fill(PASSWORD);
  await page.getByRole('button', { name: 'إنشاء الحساب' }).click();
  await page.waitForURL(/\/team\/setup$/);
  const saved = page.getByText('اتحفظ').first();
  const next = page.getByRole('button', { name: 'التالي', exact: true });

  await page.getByLabel('رقم المكان').fill('01000000009');
  await page.getByRole('button', { name: 'احفظي الإعدادات' }).click();
  await expect(saved).toBeVisible();
  await next.click();

  const sunday = page.locator('details > summary', { hasText: 'الأحد' });
  if (await sunday.count()) await sunday.click();
  await page.getByRole('group', { name: 'الأحد' }).getByRole('button', { name: 'ضيفي شيفت' }).click();
  await page.getByRole('button', { name: 'احفظي المواعيد' }).click();
  await expect(saved).toBeVisible();
  await next.click();

  const staffForm = page.getByRole('form', { name: 'موظفة جديدة' });
  await staffForm.getByLabel('اسم الموظفة الجديدة').fill('نادية');
  await staffForm.getByRole('button', { name: 'ضيفي' }).click();
  await expect(staffForm.getByLabel('اسم الموظفة الجديدة')).toHaveValue('');
  await next.click();
  await next.click();

  await page.getByRole('button', { name: 'خدمة جديدة' }).click();
  await page.getByLabel('اسم الخدمة').fill('سشوار');
  await page.getByLabel('السعر (جنيه)').fill('200');
  await page.getByRole('checkbox', { name: 'نادية' }).or(page.getByRole('button', { name: 'نادية', exact: true })).click();
  await page.getByRole('button', { name: 'احفظي الخدمة' }).click();
  await expect(page.getByRole('button', { name: 'تعديل سشوار' })).toBeVisible();
  await next.click();

  await page.getByRole('button', { name: 'افتحي صفحة الحجز' }).click();
  await page.waitForURL(/\/team$/);
  await page.goto(`/${slug}`);
  await expect(page.getByRole('button', { name: /سشوار/ }).first()).toBeVisible();
  await context.close();
});
