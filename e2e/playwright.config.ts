import { defineConfig } from '@playwright/test';
import { GLASS, SAFI, SERVER_ENV, SOFT } from './env';

const project = (site: 'glass' | 'soft' | 'safi', width: number) => ({
  name: `${site}-${width}`,
  use: { baseURL: { glass: GLASS, soft: SOFT, safi: SAFI }[site], viewport: { width, height: width < 500 ? 844 : 900 } },
});

export default defineConfig({
  testDir: 'tests',
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: { locale: 'ar-EG', timezoneId: 'Africa/Cairo', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [project('glass', 390), project('glass', 1440), project('soft', 390), project('soft', 1440), project('safi', 390), project('safi', 1440)],
  // لازم pnpm build قبلها: المواقع بتشتغل بنسخة الإنتاج (عشان الـservice worker والـCSP)
  webServer: [
    { command: 'tsx prepare.ts && tsx ../apps/api/src/server.ts', url: 'http://127.0.0.1:4100/health', env: SERVER_ENV, reuseExistingServer: false, timeout: 120_000 },
    { command: 'pnpm --filter @booking/glass exec next start -p 3101', url: `${GLASS}/team/login`, env: SERVER_ENV, reuseExistingServer: false, timeout: 120_000 },
    { command: 'pnpm --filter @booking/safi exec next start -p 3103', url: `${SAFI}/team/login`, env: SERVER_ENV, reuseExistingServer: false, timeout: 120_000 },
    { command: 'pnpm --filter @booking/soft exec next start -p 3102', url: `${SOFT}/team/login`, env: SERVER_ENV, reuseExistingServer: false, timeout: 120_000 },
  ],
});
