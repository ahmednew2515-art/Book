import { loadEnv, requireEnv, bookingToken } from '@booking/db';
import { buildApp } from './app';

loadEnv();
bookingToken('check'); // يفشل بدري لو LINK_SECRET ناقص
const env = process.env;
const num = (v: string | undefined, d: number) => (v ? Number(v) : d);
const { app } = await buildApp({
  databaseUrl: requireEnv('DATABASE_URL'),
  productName: env.PRODUCT_NAME,
  secureCookie: env.COOKIE_SECURE !== 'false',
  trustProxy: env.TRUST_PROXY === 'true',
  logger: true,
  limits: { global: num(env.RATE_LIMIT_GLOBAL, 600), write: num(env.RATE_LIMIT_WRITE, 20), auth: num(env.RATE_LIMIT_AUTH, 20) },
  webhook: { appSecret: env.WHATSAPP_APP_SECRET, verifyToken: env.WHATSAPP_VERIFY_TOKEN },
});
await app.listen({ port: num(env.API_PORT, 4000), host: env.API_HOST ?? '0.0.0.0' });
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => void app.close().then(() => process.exit(0)));
