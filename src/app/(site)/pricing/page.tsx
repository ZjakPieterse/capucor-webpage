import type { Metadata } from 'next';
import { getPricingData } from '@/lib/pricing/getPricingData';
import { isBuildPrerender } from '@/lib/pricing/isBuildPrerender';
import { onSale } from '@/lib/packagePricing';
import { PackageBuilder } from '@/components/pricing/builder/PackageBuilder';
import { PricingErrorBoundary, PricingUnavailable } from '@/components/pricing/PricingErrorBoundary';
import { siteConfig } from '@/config/site';

export const metadata: Metadata = {
  title: 'See your price',
  description:
    'Build your own package: a few quick questions, then your monthly fee for accounting, bookkeeping and payroll. Xero is included with accounting.',
  alternates: { canonical: `${siteConfig.marketingUrl}/pricing` },
  openGraph: {
    type: 'website',
    locale: 'en_ZA',
    siteName: siteConfig.name,
    url: `${siteConfig.marketingUrl}/pricing`,
    description:
      'Build your own package: a few quick questions, then your monthly fee for accounting, bookkeeping and payroll. No sign-up needed.',
    images: [{ url: `${siteConfig.marketingUrl}/api/og?page=pricing`, width: 1200, height: 630 }],
  },
};

// ISR: cache for an hour via the OpenNext KV incremental cache. Pricing edits
// in Supabase show up after POST /api/revalidate?secret=... (or within the hour).
export const revalidate = 3600;

export default async function PricingPage() {
  const data = await getPricingData();
  // Dormant (band 0) is not offered (parked, Zjak 2026-12-28).
  const brackets = (data?.pricing.brackets ?? []).filter(
    (b) => !b.is_enterprise && b.ordinal % 1000 !== 0 && b.basic_price > 0 && onSale(b.service_slug, b.ordinal),
  );

  // No accounting bands on sale: the code is live before its price list
  // (migration 012). "Unavailable" for that minute, never a wrong price.
  if (!data || !brackets.some((b) => b.service_slug === 'accounting')) {
    // At runtime, throw: an ISR regeneration that throws keeps serving the
    // last good page, where rendering the fallback would cache "unavailable"
    // for the whole hour after one Supabase blip (Zjak, 2026-10-13, option a).
    // With nothing cached, error.tsx shows the fallback with a retry. The
    // build prerenders this page (and the offline build has no database), so
    // the build keeps rendering the fallback; ISR replaces it on first revalidate.
    if (isBuildPrerender()) return <PricingUnavailable />;
    throw new Error('pricing data unavailable after retries');
  }

  return (
    <PricingErrorBoundary>
      <PackageBuilder brackets={brackets} testimonial={data.testimonials[0] ?? null} />
    </PricingErrorBoundary>
  );
}
