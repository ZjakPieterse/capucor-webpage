import type { Metadata } from 'next';
import { siteConfig } from '@/config/site';

import { HeroSection } from '@/components/landing/HeroSection';
import { PartnersAndTech } from '@/components/landing/PartnersAndTech';
import { ProblemCards } from '@/components/landing/ProblemCards';
import { ServicePillars } from '@/components/landing/ServicePillars';
import { HowItWorks } from '@/components/landing/HowItWorks';
import { FirstNinetyDays } from '@/components/landing/FirstNinetyDays';
import { FounderTeam } from '@/components/landing/FounderTeam';
import { WhySection } from '@/components/landing/WhySection';
import { FinalCTA } from '@/components/landing/FinalCTA';
import { PageCursorGlow } from '@/components/landing/PageCursorGlow';
import { ScrollToTopOnMount } from '@/components/landing/ScrollToTopOnMount';
import { RevealObserver } from '@/components/ui/RevealObserver';

export function generateMetadata(): Metadata {
  return {
    title: { absolute: 'Capucor Business Solutions | Monthly accounting and payroll for employers' },
    description: siteConfig.description,
    alternates: { canonical: siteConfig.marketingUrl },
    openGraph: {
      type: 'website',
      locale: 'en_ZA',
      url: siteConfig.marketingUrl,
      title: { absolute: 'Capucor Business Solutions | Monthly accounting and payroll for employers' },
      description: siteConfig.description,
      siteName: siteConfig.name,
      images: [{ url: `${siteConfig.marketingUrl}/api/og`, width: 1200, height: 630 }],
    },
  };
}

export default function HomePage() {
  return (
    <>
      <ScrollToTopOnMount />
      <RevealObserver />
      {/* Structured data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'AccountingService',
            '@id': `${siteConfig.marketingUrl}/#organization`,
            name: 'Capucor Business Solutions',
            url: siteConfig.marketingUrl,
            // The light-background mark: search results render logos on white.
            logo: `${siteConfig.marketingUrl}/brand/capucor-logo-on-light.png`,
            image: `${siteConfig.marketingUrl}/api/og`,
            email: siteConfig.email.contact,
            description: siteConfig.description,
            areaServed: { '@type': 'Country', name: 'South Africa' },
            sameAs: [
              siteConfig.links.facebook,
              siteConfig.links.instagram,
              siteConfig.links.linkedin,
            ],
          }),
        }}
      />

        {/* 1. Hero — the only place with the cursor glow; the story below stays calm */}
        <PageCursorGlow>
          <HeroSection />
        </PageCursorGlow>
        {/* 2. Partners & tech logo strip (real brand marks, monochrome via .logo-mark) */}
        <PartnersAndTech />
        {/* 3. Problem */}
        <ProblemCards />
        {/* 4. How the monthly finance system works (now carries the outcome line per step) */}
        <HowItWorks />
        {/* The turn (owner decision, 7 Dec 2026): dark above, light from the WHY
            section down; the footer stays dark as the frame. */}
        <div className="home-light light-tokens">
          {/* The dawn spacer; its gradient reaches up under the rhythm's end
              and down behind the top of WHY (globals.css .home-dawn). */}
          <div aria-hidden className="home-dawn" />
          {/* The nav turns light only past the dawn, where the page is light. */}
          <div data-nav-tone="light">
          {/* 5. WHY: the belief and the four HOWs */}
          <WhySection />
          {/* 6. Services */}
          <ServicePillars />
          {/* 7. Testimonials / social proof — placeholder between Services and Your first 90 days. Hidden until real client quotes are collected. See AGENTS.md → Pending Content. */}
          {/* 8. Your first 90 days (rhythm from month one, catch-up alongside, 90-day review) */}
          <FirstNinetyDays />
          {/* 9. Meet the founder (audit decision 4, 2026-10-13; copy and photo confirmed 2026-10-18) */}
          <FounderTeam />
          {/* 10. Final CTA */}
          <FinalCTA />
          </div>
        </div>
    </>
  );
}
