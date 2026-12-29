import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers';

async function scan(page: Page, where: string) {
  await page.waitForLoadState('load');
  const { violations } = await new AxeBuilder({ page }).analyze();
  const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect.soft(bad.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((x) => x.target.join(' ')).join(' | ')}`), where).toEqual([]);
}

for (const theme of ['d', 'n']) {
  test(`axe (${theme === 'd' ? 'نهار' : 'ليل'})`, async ({ browser, page }, info) => {
    test.setTimeout(180_000);
    await page.addInitScript((m) => localStorage.setItem('theme', m), theme);
    await page.goto('/beit-nour');
    await expect(page.locator('button.slot, .dial').first()).toBeVisible();
    await scan(page, 'الحجز');
    await page.goto('/team/login');
    await scan(page, 'الدخول');
    const team = await login(browser, info, 'owner');
    await team.context.addInitScript((m) => localStorage.setItem('theme', m), theme);
    for (const [path, ready] of [
      ['/team', 'سارة'], ['/team/owner', 'عربون وصل'], ['/team/deposits', 'العربونات'], ['/team/timeoff', 'الإجازات'],
      ['/team/services', 'بروتين'], ['/team/staff', 'حسابات الدخول'], ['/team/resources', 'نوع جديد'], ['/team/hours', 'المواعيد الأسبوعية'],
      ['/team/settings', 'اسم المكان'], ['/team/log', 'سجل التعديلات'], ['/team/export', 'قايمة المنع'],
    ] as const) {
      await team.page.goto(path);
      await expect(team.page.getByText(ready).filter({ visible: true }).first()).toBeVisible();
      await scan(team.page, path);
    }
    await team.context.close();
  });
}
