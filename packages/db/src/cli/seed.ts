import { randomBytes } from 'node:crypto';
import { createDb } from '../client';
import { loadEnv, requireEnv } from '../env';
import { seedDemo } from '../seed';

loadEnv();
if (process.env.NODE_ENV === 'production') throw new Error('الـseed بيانات تجريبية للتطوير بس');
const password = process.env.DEMO_PASSWORD || randomBytes(9).toString('base64url');
const { db, close } = createDb(requireEnv('DATABASE_URL'), 1);
try {
  const r = await seedDemo(db, { password, slug: 'beit-nour' });
  if (!r.created) console.log('المكان التجريبي beit-nour موجود بالفعل. امسحي القاعدة لو عايزة تعيدي الـseed.');
  else console.log(`تم. المكان التجريبي: /beit-nour\nالحسابات (محلي بس): owner · reception · mona\nكلمة السر: ${password}`);
} finally {
  await close();
}
