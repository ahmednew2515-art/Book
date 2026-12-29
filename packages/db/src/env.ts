import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/** يقرا .env من جذر الريبو لو موجود (متغيرات البيئة الموجودة ليها الأولوية) */
export function loadEnv() {
  for (const dir of ['.', '..', '../..']) {
    const f = resolve(process.cwd(), dir, '.env');
    if (existsSync(f)) return process.loadEnvFile(f);
  }
}
export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`متغير البيئة ${name} ناقص`);
  return v;
}
