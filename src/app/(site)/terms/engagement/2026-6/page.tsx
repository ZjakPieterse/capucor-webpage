import type { Metadata } from 'next';
import { EngagementTerms } from '@/components/terms/EngagementTerms';
import { EARLIER_TERMS_VERSION } from '@/config/proposalTerms';
import { siteConfig } from '@/config/site';

// The terms of every proposal sent before 2027.1. Linked from those proposals
// only (termsPath), so it is kept out of search and the sitemap.
export const metadata: Metadata = {
  title: 'Engagement terms, version 2026.6',
  robots: { index: false, follow: true },
  alternates: { canonical: `${siteConfig.marketingUrl}/terms/engagement/2026-6` },
  openGraph: {
    type: 'website',
    locale: 'en_ZA',
    siteName: siteConfig.name,
    url: `${siteConfig.marketingUrl}/terms/engagement/2026-6`,
    images: [{ url: `${siteConfig.marketingUrl}/api/og`, width: 1200, height: 630 }],
  },
};

export default function EarlierEngagementTermsPage() {
  return <EngagementTerms version={EARLIER_TERMS_VERSION} />;
}
