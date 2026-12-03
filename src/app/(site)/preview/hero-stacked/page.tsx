import type { Metadata } from 'next';

import { HeroStacked } from '@/components/landing/HeroStacked';
import { PartnersAndTech } from '@/components/landing/PartnersAndTech';
import { ProblemCards } from '@/components/landing/ProblemCards';
import { ServicePillars } from '@/components/landing/ServicePillars';
import { HowItWorks } from '@/components/landing/HowItWorks';
import { FirstNinetyDays } from '@/components/landing/FirstNinetyDays';
import { FounderTeam } from '@/components/landing/FounderTeam';
import { FinalCTA } from '@/components/landing/FinalCTA';
import { PageCursorGlow } from '@/components/landing/PageCursorGlow';
import { ScrollToTopOnMount } from '@/components/landing/ScrollToTopOnMount';
import { RevealObserver } from '@/components/ui/RevealObserver';

// Proof of concept (poc/stacked-hero, 2026-12-03): the real homepage with the
// stacked hero swapped in. Not linked, not indexed, not for merge. The live
// homepage ('/') is untouched.
export const metadata: Metadata = {
  title: { absolute: 'Stacked hero preview | Capucor' },
  robots: { index: false, follow: false },
};

export default function HeroStackedPreview() {
  return (
    <>
      <ScrollToTopOnMount />
      <RevealObserver />
      <PageCursorGlow>
        <HeroStacked />
      </PageCursorGlow>
      <PartnersAndTech />
      <ProblemCards />
      <HowItWorks />
      <ServicePillars />
      <FirstNinetyDays />
      <FounderTeam />
      <FinalCTA />
    </>
  );
}
