import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { book, cairoDate, customer, goToDay, login, openBooking, pickDay, pickSlot } from './helpers';

const PROJECTS = ['glass-390', 'glass-1440', 'soft-390', 'soft-1440', 'safi-390', 'safi-1440'];
/** كل مشروع على أيام لوحده، عشان المشاريع الأربعة على نفس القاعدة */
const slot = (info: TestInfo, base: number) => base + PROJECTS.indexOf(info.project.name);

test('الاستقبال يمد المعاد وينقله من تفاصيل الحجز', async ({ page, browser }, info) => {
  const who = customer(info);
  const { date } = await book(page, { service: 'قص وسشوار', staff: 'منى', from: slot(info, 12), who });
  const desk = await login(browser, info, 'reception');
  await goToDay(desk.page, date);
  const panel = await openBooking(desk.page, who.name, 'منى');

  await panel.getByRole('button', { name: 'مد 15 دقيقة' }).click();
  await expect(panel.getByText('المعاد اتمد 15 دقيقة')).toBeVisible();

  await panel.getByRole('button', { name: 'تغيير المعاد' }).click();
  await pickSlot(panel, 3);
  await panel.getByRole('button', { name: 'انقلي المعاد' }).click();
  await expect(panel.getByText('المعاد اتنقل')).toBeVisible();
  await desk.context.close();
});

test('رد العربون والاحتفاظ بيه بعد إلغاء من المكان', async ({ page, browser }, info) => {
  const desk = await login(browser, info, 'reception');
  for (const [button, customerSees] of [['اترد العربون', 'العربون اترد.'], ['محتفظين بيه', 'الحجز ده اتلغى']] as const) {
    const who = customer(info);
    const { date, url } = await book(page, { service: 'بروتين', from: slot(info, 16), who });
    await desk.page.goto('/team');
    await goToDay(desk.page, date);
    // «أي حد» ممكن يروح لأي موظفة
    for (const staff of ['منى', 'هبة']) {
      const pick = desk.page.getByRole('group', { name: 'الموظفة' }).getByRole('button', { name: staff });
      if (await pick.isVisible()) await pick.click();
      if (await desk.page.getByRole('button', { name: new RegExp(who.name) }).isVisible()) break;
    }
    const panel = await openBooking(desk.page, who.name);
    await panel.getByRole('button', { name: 'العربون وصل' }).click();
    await panel.getByRole('button', { name: 'إلغاء الحجز' }).click();
    await panel.getByRole('button', { name: 'أيوه، إلغاء الحجز' }).click();
    await expect(panel.getByText('مستحق الرد').first()).toBeVisible();

    await desk.page.goto('/team/deposits');
    const row = desk.page.getByRole('listitem').filter({ hasText: who.name });
    await row.getByRole('button', { name: button }).click();
    await expect(row.getByRole('button', { name: button })).toHaveCount(0);
    await page.goto(url);
    await expect(page.getByText(customerSees)).toBeVisible();
  }
  await desk.context.close();
});

test('المعاد اتاخد وهي بتكتب: أقرب مواعيد، وبياناتها تفضل', async ({ page, browser }, info) => {
  const fill = async (p: Page, who: { name: string; phone: string }) => {
    await p.goto('/beit-nour');
    await p.getByRole('button', { name: /قص وسشوار/ }).first().click();
    await p.getByRole('button', { name: /منى/ }).last().click();
    await pickDay(p, slot(info, 20));
    await p.getByLabel('اسمك').fill(who.name);
    await p.getByLabel('رقم الموبايل').fill(who.phone);
    await pickSlot(p);
  };
  const submit = (p: Page) => p.getByRole('button', { name: /أكدي الحجز/ }).click();
  const late = customer(info);
  const other = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport, locale: 'ar-EG', timezoneId: 'Africa/Cairo' });
  const first = await other.newPage();
  await fill(page, late);
  await fill(first, customer(info));
  await submit(first);
  await first.waitForURL(/\/m\//);
  await submit(page);
  await expect(page.getByText('دي أقرب مواعيد فاضية').first()).toBeVisible();
  await expect(page.getByLabel('اسمك')).toHaveValue(late.name);
  await expect(page.getByLabel('رقم الموبايل')).toHaveValue(late.phone);
  await other.close();
});

test('مواعيد خاصة (رمضان) من شاشة المواعيد توصل لصفحة الحجز', async ({ page, browser }, info) => {
  const offset = slot(info, 25);
  const date = cairoDate(offset);
  const owner = await login(browser, info, 'owner');
  await owner.page.goto('/team/hours');
  const form = owner.page.getByRole('form', { name: 'مواعيد خاصة' });
  const name = `رمضان ${info.project.name}`;
  await form.getByLabel('الاسم').fill(name);
  await form.getByLabel('من يوم').fill(date);
  await form.getByLabel('لـ يوم').fill(date);
  await form.getByLabel('من الساعة').fill('20:00');
  await form.getByLabel('لحد الساعة').fill('02:00');
  await form.getByRole('button', { name: 'ضيفي الفترة' }).click();
  const row = owner.page.getByRole('listitem').filter({ hasText: name });
  await expect(row).toBeVisible();

  const show = async () => {
    await page.goto('/beit-nour');
    await page.getByRole('button', { name: /قص وسشوار/ }).first().click();
    await page.locator(`button[data-date="${date}"]`).click();
    const list = page.getByRole('button', { name: 'اختاري من قايمة' });
    await expect(page.locator('button.slot').first().or(list).first()).toBeVisible();
    if (await list.isVisible()) await list.click();
  };
  await show();
  await expect(page.locator('button.slot').first()).toContainText('8:00 م');
  await expect(page.locator('button.slot', { hasText: '12:00 م' })).toHaveCount(0);

  await row.getByRole('button', { name: 'شيلي' }).click();
  await expect(row).toHaveCount(0);
  await show();
  await expect(page.locator('button.slot', { hasText: '8:00 م' })).not.toHaveCount(0);
  await expect(page.locator('button.slot').first()).not.toContainText('8:00 م');
  await owner.context.close();
});

test('إخفاء هوية عميلة، وقايمة المنع', async ({ page, browser }, info) => {
  const who = customer(info);
  await book(page, { service: 'قص وسشوار', from: slot(info, 8), who });
  await page.getByRole('button', { name: 'إلغاء الحجز' }).click();
  await page.getByRole('button', { name: 'أيوه، الغي المعاد' }).click();
  await expect(page.getByRole('heading', { name: 'الحجز ده اتلغى' })).toBeVisible();

  const owner = await login(browser, info, 'owner');
  await owner.page.goto('/team/export');
  await owner.page.getByLabel('دوري بالاسم أو الرقم').fill(who.phone.slice(1));
  const row = owner.page.getByRole('listitem').filter({ hasText: who.name });
  await row.getByRole('button', { name: 'إخفاء الهوية' }).click();
  await row.getByRole('button', { name: 'أيوه، امسحي' }).click();
  await expect(owner.page.getByText('مفيش نتايج')).toBeVisible();

  const blocked = customer(info);
  await owner.page.getByLabel('رقم', { exact: true }).fill(blocked.phone);
  await owner.page.getByRole('button', { name: 'امنعي الحجز من اللينك' }).click();
  const entry = owner.page.getByRole('listitem').filter({ hasText: blocked.phone.slice(1) });
  await expect(entry).toBeVisible();

  await page.goto('/beit-nour');
  await page.getByRole('button', { name: /قص وسشوار/ }).first().click();
  await pickDay(page, slot(info, 8));
  await page.getByLabel('اسمك').fill(blocked.name);
  await page.getByLabel('رقم الموبايل').fill(blocked.phone);
  await pickSlot(page);
  await page.getByRole('button', { name: /أكدي الحجز/ }).click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  expect(page.url()).not.toContain('/m/');

  await entry.getByRole('button', { name: 'شيلي' }).click();
  await expect(entry).toHaveCount(0);
  await owner.context.close();
});

test('الكراسي والأجهزة: نوع جديد ووحدة وإيقافها', async ({ browser }, info) => {
  const owner = await login(browser, info, 'owner');
  const page = owner.page;
  await page.goto('/team/resources');
  const type = `جهاز ${info.project.name}`;
  await page.getByLabel('نوع جديد').fill(type);
  await page.getByRole('button', { name: 'ضيفي النوع' }).click();
  const section = page.locator('section').filter({ has: page.getByRole('heading', { name: type }) });
  await section.getByLabel('وحدة جديدة').fill('وحدة 1');
  await section.getByRole('button', { name: 'ضيفي', exact: true }).click();
  const stop = section.getByRole('button', { name: /وقفيه|^وحدة 1$/ });
  await stop.click();
  await expect(section.getByText('(متوقف)')).toBeVisible();
  await owner.context.close();
});

test('نافذة حجز التليفون: التركيز جواها وEscape يقفلها ويرجّعه', async ({ browser }, info) => {
  const { context, page } = await login(browser, info, 'reception');
  const open = page.getByRole('button', { name: 'حجز تليفون' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'حجز تليفون' });
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press(i % 7 === 6 ? 'Shift+Tab' : 'Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  await context.close();
});
