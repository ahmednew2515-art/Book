import { test, type Page } from '@playwright/test';
import { GLASS, PASSWORD, SAFI, SOFT } from '../env';
import { book, customer, pickDay, pickSlot } from '../tests/helpers';

const TEAM = ['', '/deposits', '/timeoff', '/print', '/owner', '/services', '/staff', '/resources', '/hours', '/settings', '/log', '/export', '/setup'];

for (const [site, base] of [['glass', GLASS], ['soft', SOFT], ['safi', SAFI]] as const) {
  test(`صور ${site}`, async ({ browser }, info) => {
    for (const width of [390, 1440]) {
      for (const theme of ['d', 'n']) {
        const ctx = await browser.newContext({ baseURL: base, viewport: { width, height: width < 500 ? 844 : 900 }, locale: 'ar-EG', timezoneId: 'Africa/Cairo' });
        await ctx.addInitScript((m) => localStorage.setItem('theme', m), theme);
        const page = await ctx.newPage();
        const shot = async (name: string, p: Page = page) => {
          await p.waitForTimeout(700);
          await p.screenshot({ path: `shots/out/${site}-${width}-${theme}-${name}.png`, fullPage: true });
        };
        await page.goto('/beit-nour');
        await pickDay(page, 3);
        await pickSlot(page);
        await shot('booking');
        const who = customer(info);
        await book(page, { service: 'بروتين', from: 3, who });
        await shot('waiting');
        await book(page, { service: 'قص وسشوار', from: 5, who: customer(info) });
        await shot('confirmed');
        await page.goto('/m/bad-token-000000000000000000000000000');
        await page.getByRole('heading').first().waitFor();
        await shot('badlink');
        await page.goto('/team/login');
        await shot('login');
        await page.getByLabel('اسم المستخدم').fill('owner');
        await page.getByLabel('كلمة السر').fill(PASSWORD);
        await page.getByRole('button', { name: 'دخول' }).click();
        await page.waitForURL(/\/team$/);
        for (const path of TEAM) {
          await page.goto(`/team${path}`);
          await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
          await shot(`team${path.replace('/', '-')}`);
        }
        await page.goto('/team');
        await page.getByRole('button', { name: /سارة م\./ }).click();
        await shot('details');
        const back = page.getByRole('button', { name: 'رجوع للقايمة' });
        if (await back.isVisible()) await back.click();
        await page.getByRole('button', { name: 'حجز تليفون' }).click();
        await shot('phone');
        await page.goto('/team/staff');
        const form = page.getByRole('form', { name: 'دعوة' });
        await form.getByLabel('الاسم').fill('استقبال تانية');
        const role = form.getByLabel('الصلاحية');
        if (await role.evaluate((e) => e.tagName === 'SELECT')) await role.selectOption('reception');
        else await role.getByRole('button', { name: 'استقبال', exact: true }).click();
        await form.getByRole('button', { name: 'اعملي لينك دعوة' }).click();
        const url = new URL(await form.getByLabel('لينك الدعوة (ابعتيه لها)').inputValue());
        await ctx.clearCookies();
        await page.goto(url.pathname);
        await page.getByRole('button', { name: 'إنشاء الحساب' }).waitFor();
        await shot('invite');
        await ctx.close();
      }
    }
  });
}
