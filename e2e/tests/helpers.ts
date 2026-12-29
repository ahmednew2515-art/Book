import { expect, type Browser, type BrowserContext, type Locator, type Page, type TestInfo } from '@playwright/test';
import { PASSWORD } from '../env';

export const cairoDate = (offset = 0) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  return new Date(Date.parse(`${today}T12:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
};

let n = 0;
/** رقم واسم فريدين لكل حجز، عشان المشاريع الأربعة تشتغل على نفس القاعدة */
export function customer(info: TestInfo) {
  const id = `${info.project.name}-${Date.now().toString().slice(-5)}${n++}`;
  const digits = `${Date.now()}${Math.floor(Math.random() * 1000)}`.slice(-8);
  return { name: `اختبار ${id}`, phone: `010${digits}` };
}

export async function login(browser: Browser, info: TestInfo, username: string, base?: string): Promise<{ context: BrowserContext; page: Page }> {
  const use = info.project.use;
  const context = await browser.newContext({ baseURL: base ?? use.baseURL, viewport: use.viewport, locale: 'ar-EG', timezoneId: 'Africa/Cairo' });
  const page = await context.newPage();
  await page.goto('/team/login');
  await page.getByLabel('اسم المستخدم').fill(username);
  await page.getByLabel('كلمة السر').fill(PASSWORD);
  await page.getByRole('button', { name: 'دخول' }).click();
  await page.waitForURL(/\/team$/);
  return { context, page };
}

/** يختار أول معاد فاضي من مجموعة «المعاد»، سواء أزرار مباشرة أو ساعة طري */
export async function pickSlot(scope: Page | Locator, index = 0) {
  const slot = scope.locator('button.slot');
  const toList = scope.getByRole('button', { name: 'اختاري من قايمة' });
  await expect(slot.first().or(toList).first()).toBeVisible();
  if (await toList.isVisible()) await toList.click();
  const chosen = slot.nth(index);
  await chosen.click();
  await expect(chosen).toHaveAttribute('aria-pressed', 'true');
}

/** يدوس على أول يوم من offset فيه مواعيد */
export async function pickDay(scope: Page | Locator, from: number): Promise<string> {
  for (let offset = from; offset < from + 7; offset++) {
    const date = cairoDate(offset);
    await scope.locator(`button[data-date="${date}"]`).click();
    const found = scope.locator('button.slot').or(scope.getByRole('button', { name: 'اختاري من قايمة' }));
    try {
      await expect(found.first()).toBeVisible({ timeout: 4000 });
      return date;
    } catch {
      /* يوم إجازة: اللي بعده */
    }
  }
  throw new Error('مفيش يوم فيه مواعيد');
}

export async function book(page: Page, opts: { service: string; staff?: string; from: number; who: { name: string; phone: string } }) {
  await page.goto('/beit-nour');
  await page.getByRole('button', { name: new RegExp(`^${opts.service}|${opts.service}`) }).first().click();
  if (opts.staff) await page.getByRole('button', { name: new RegExp(opts.staff) }).last().click();
  const date = await pickDay(page, opts.from);
  await page.getByLabel('اسمك').fill(opts.who.name);
  await page.getByLabel('رقم الموبايل').fill(opts.who.phone);
  await pickSlot(page);
  await page.getByRole('button', { name: /احجزي بالعربون|أكدي الحجز/ }).click();
  await page.waitForURL(/\/m\//);
  return { date, url: page.url() };
}

/** يروح ليوم معين في جدول الاستقبال */
export async function goToDay(page: Page, date: string) {
  const days = Math.round((Date.parse(date) - Date.parse(cairoDate())) / 86_400_000);
  const next = page.getByRole('button', { name: 'التالي', exact: true });
  for (let i = 0; i < days; i++) await next.click();
}

/** زرار الحجز في الجدول. على موبايل «زجاج» بيبان موظفة واحدة بس */
export async function openBooking(page: Page, name: string, staff?: string) {
  if (staff) {
    const pick = page.getByRole('group', { name: 'الموظفة' }).getByRole('button', { name: staff });
    if (await pick.isVisible()) await pick.click();
  }
  const card = page.getByRole('button', { name: new RegExp(name) });
  await card.click();
  return page.getByRole('complementary', { name: 'تفاصيل الحجز' });
}
