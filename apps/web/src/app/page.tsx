import type { Metadata, Viewport } from 'next';
import { ProductPage } from '@/features/site/product-page';

const title = 'PRUVISION: Attendance without the roll call';
const description =
  'A small classroom device sends a Bluetooth signal. Students’ phones hear it, and the system records who is there.';

export const metadata: Metadata = {
  metadataBase: new URL('https://pruvision.kilicov.dev'),
  title: { absolute: title },
  description,
  alternates: { canonical: '/' },
  openGraph: {
    title,
    description,
    url: '/',
    siteName: 'PRUVISION',
    type: 'website',
    images: [{ url: '/site/og.jpg', width: 1200, height: 630, alt: 'The PRUVISION device rising over mountains at night' }],
  },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = { themeColor: '#0a1e2d', colorScheme: 'dark' };

/** The public product page. The panel starts at /sign-in. */
export default function Home() {
  return <ProductPage />;
}
