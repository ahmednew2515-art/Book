import type { PublicVenue } from '@booking/contracts';

/** لصفحة الحجز اللي بتتعمل على السيرفر. null = اللينك غلط */
export async function fetchVenue(slug: string): Promise<PublicVenue | null> {
  if (!/^[a-zA-Z0-9-]{2,40}$/.test(slug)) return null;
  const r = await fetch(`${process.env.API_INTERNAL_URL ?? 'http://localhost:4000'}/public/venues/${slug}`, { cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`venue ${r.status}`);
  return (await r.json()) as PublicVenue;
}

export const productName = () => process.env.PRODUCT_NAME || 'لينك الحجز';

export const securityHeaders = [
  { key: 'x-content-type-options', value: 'nosniff' },
  { key: 'x-frame-options', value: 'DENY' },
  // لينك الإدارة فيه رمز خاص: ما يتبعتش لأي موقع تاني
  { key: 'referrer-policy', value: 'no-referrer' },
  { key: 'permissions-policy', value: 'camera=(), microphone=(), geolocation=()' },
  {
    key: 'content-security-policy',
    value: "default-src 'self'; script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === 'production' ? '' : " 'unsafe-eval'") +
      "; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  },
];
