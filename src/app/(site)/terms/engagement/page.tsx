import type { Metadata } from 'next';
import { EngagementTerms } from '@/components/terms/EngagementTerms';
import { siteConfig } from '@/config/site';
import { TERMS_VERSION } from '@/config/proposalTerms';

export const metadata: Metadata = {
  title: 'Engagement terms',
  description:
    'The engagement terms that apply to a signed Capucor proposal: who the agreement is with, fees and payment, responsibilities, POPIA, records, and more.',
  robots: { index: true, follow: true },
  alternates: { canonical: `${siteConfig.marketingUrl}/terms/engagement` },
  openGraph: {
    type: 'website',
    locale: 'en_ZA',
    siteName: siteConfig.name,
    url: `${siteConfig.marketingUrl}/terms/engagement`,
    images: [{ url: `${siteConfig.marketingUrl}/api/og`, width: 1200, height: 630 }],
  },
};

export default function EngagementTermsPage() {
  return <EngagementTerms version={TERMS_VERSION} />;
}
