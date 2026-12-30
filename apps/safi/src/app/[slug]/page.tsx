import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { fetchVenue, productName } from '@booking/features/server';
import { Booking } from '../../components/Booking';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const venue = await fetchVenue(slug);
  if (!venue) return { title: 'اللينك غلط' };
  const h = await headers();
  const origin = process.env.SITE_URL ?? `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('host')}`;
  const title = `${venue.name} — احجزي معادك`;
  const description = [venue.area, 'احجزي من الموبايل من غير تطبيق ولا كلمة سر'].filter(Boolean).join('. ');
  const image = `${origin}/api/public/venues/${venue.slug}/og.png`;
  return {
    title, description,
    openGraph: { title, description, type: 'website', locale: 'ar_EG', siteName: productName(), url: `${origin}/${venue.slug}`, images: [{ url: image, width: 1200, height: 630, alt: venue.name }] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const venue = await fetchVenue(slug);
  if (!venue) notFound();
  return <Booking venue={venue} />;
}
