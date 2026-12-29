import type { Metadata } from 'next';
import { ServiceBuilder } from '@/components/pricing/by-service/ServiceBuilder';
import { PricingUnavailable } from '@/components/pricing/PricingErrorBoundary';
import { getPricingData } from '@/lib/pricing/getPricingData';

// Example only, to compare with /pricing (Zjak, 2026-12-29). Not for release.
export const metadata: Metadata = { title: 'Calculator by service (example)', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function CalculatorByServicePage() {
  const data = await getPricingData();
  if (!data) return <PricingUnavailable />;
  return <ServiceBuilder brackets={data.pricing.brackets.filter((b) => !b.is_enterprise && b.ordinal % 1000 !== 0 && b.basic_price > 0)} />;
}
