import postgres from 'postgres';
import { runMigrations } from './migrate';

/** يمسح قاعدة الاختبار ويبنيها من الـmigrations. بيرفض أي قاعدة اسمها ما ينتهيش بـ_test */
export async function resetTestDb(url: string) {
  if (!/_test(\?|$)/.test(url)) throw new Error('resetTestDb: قاعدة اختبار بس (_test)');
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  await sql`drop schema if exists public cascade`;
  await sql`drop schema if exists drizzle cascade`;
  await sql`drop schema if exists pgboss cascade`;
  await sql`create schema public`;
  await sql.end();
  await runMigrations(url);
}
