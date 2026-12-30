import { createHash, createHmac, randomBytes } from 'node:crypto';

export const sha256 = (s: string) => createHash('sha256').update(s).digest('base64url');
export const randomToken = () => randomBytes(32).toString('base64url');
/**
 * رمز لينك إدارة الحجز: HMAC-SHA256 لمعرف الحجز بسر السيرفر (256 بت، غير قابل للتخمين).
 * المتخزن hash بس، والـworker يقدر يعيد تكوين اللينك وقت الإرسال من غير ما نخزنه.
 */
export function bookingToken(bookingId: string, secret = process.env.LINK_SECRET) {
  if (!secret || secret.length < 32) throw new Error('LINK_SECRET لازم يبقى 32 حرف على الأقل');
  return createHmac('sha256', secret).update(`booking:${bookingId}`).digest('base64url');
}
export type Site = 'glass' | 'soft' | 'safi';
export const siteUrl = (site: Site) =>
  ({
    glass: process.env.GLASS_URL ?? 'http://localhost:3001',
    soft: process.env.SOFT_URL ?? 'http://localhost:3002',
    safi: process.env.SAFI_URL ?? 'http://localhost:3003',
  })[site].replace(/\/$/, '');
export const manageUrl = (site: Site, bookingId: string) => `${siteUrl(site)}/m/${bookingToken(bookingId)}`;
