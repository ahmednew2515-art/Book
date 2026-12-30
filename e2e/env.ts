// بيئة معزولة للاختبار: قاعدة وبورتات منفصلة عن التطوير
export const DATABASE_URL = process.env.E2E_DATABASE_URL ?? 'postgres://booking:booking@localhost:5432/booking_e2e_test';
export const PASSWORD = 'e2e-local-only-password';
export const GLASS = 'http://localhost:3101';
export const SOFT = 'http://localhost:3102';
export const SAFI = 'http://localhost:3103';
export const SERVER_ENV = {
  DATABASE_URL,
  LINK_SECRET: 'e2e-only-link-secret-not-used-anywhere-else',
  API_PORT: '4100',
  API_INTERNAL_URL: 'http://127.0.0.1:4100',
  GLASS_URL: GLASS,
  SOFT_URL: SOFT,
  SAFI_URL: SAFI,
  COOKIE_SECURE: 'false',
  TRUST_PROXY: 'true',
  WHATSAPP_PROVIDER: 'log',
  RATE_LIMIT_GLOBAL: '100000',
  RATE_LIMIT_WRITE: '1000',
  RATE_LIMIT_AUTH: '1000',
};
