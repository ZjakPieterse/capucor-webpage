'use client';

import { useEffect, useRef, useState } from 'react';
import { jumpToTop } from '@/lib/pageScroll';
import { focusStepHeading } from '@/lib/stepFocus';
import { parsePlan } from '@/lib/calculatorFlow';
import { priceBuiltPackage } from '@/lib/packagePricing';
import { buildPackage, EMPTY_STATE, missingAnswers, settle, type CalculatorState } from '@/lib/calculatorPackage';
import { INTRO_COPY, stepAnnouncement } from '@/config/calculatorCopy';
import { CHECK_COPY, PACKAGE_COPY } from '@/config/packageBuilderCopy';
import type { Bracket, Testimonial } from '@/types';
import { BusinessStep } from '../BusinessStep';
import { IntroHeading } from '../IntroHeading';
import { PlanChoice } from '../PlanChoice';
import { BottomCTA, TrustBar } from '../PricingFooter';
import { ProposalSent, type Contact, type ProposalDelivery } from '../ProposalForm';
import { bandLabel } from './BandSelect';
import { CheckStep } from './CheckStep';
import { PackageStep } from './PackageStep';
import { useScreenHistory, type Screen } from './useScreenHistory';

const SCREENS: Screen[] = ['plan', 'business', 'package', 'check'];
const HEADINGS: Record<Screen, { heading: string; intro: string }> = {
  ...INTRO_COPY,
  package: { heading: PACKAGE_COPY.title, intro: PACKAGE_COPY.intro },
  check: { heading: CHECK_COPY.title, intro: CHECK_COPY.intro },
};
const NO_CONTACT: Contact = { firstName: '', lastName: '', businessName: '', email: '', website: '' };

/**
 * The /pricing calculator (Zjak, 2026-12-31): what they need, their business,
 * the whole package with its full price on one page, and a check before their
 * details. One monthly fee shows; no choice carries a price of its own.
 */
export function PackageBuilder({ brackets, testimonial = null }: { brackets: Bracket[]; testimonial?: Testimonial | null }) {
  const root = useRef<HTMLDivElement>(null);
  const { place, open, swap } = useScreenHistory('plan');
  const [state, setState] = useState<CalculatorState>(EMPTY_STATE);
  const [contact, setContact] = useState<Contact>(NO_CONTACT);
  // Kept until an answer changes, so Back and Forward can't send the same proposal twice.
  const [sent, setSent] = useState<ProposalDelivery | null>(null);
  const change = (part: Partial<CalculatorState>) => {
    setState((s) => settle({ ...s, ...part }));
    setSent(null);
  };

  // The browser prices with the server's own rules; the server prices again.
  const request = buildPackage(state);
  const result = request && priceBuiltPackage(request, brackets);
  const priced = result?.ok ? result : null;

  // The browser's Forward can ask for a screen whose answers have since
  // changed; show the last one that can still be answered.
  const answered = state.plan !== null && missingAnswers(state).length === 0 && priced !== null;
  const screen: Screen =
    state.plan === null ? 'plan' : answered || place.screen === 'plan' ? place.screen : 'business';
  const index = SCREENS.indexOf(screen);
  const done = screen === 'check' ? sent : null;

  // The site's links /pricing?plan=accounting|payroll open that plan's form.
  // Read once on mount from the URL, not through useSearchParams, so the page
  // stays statically rendered (ISR).
  const planRead = useRef(false);
  useEffect(() => {
    if (planRead.current) return;
    planRead.current = true;
    const fromUrl = parsePlan(new URLSearchParams(window.location.search).get('plan'));
    if (!fromUrl) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the server HTML has no query, so the plan can only be read after mount
    setState((s) => ({ ...s, plan: fromUrl }));
    swap('business');
  }, [swap]);

  // Every move, the browser's own Back and Forward included.
  const shown = useRef(place);
  useEffect(() => {
    if (shown.current === place) return;
    shown.current = place;
    jumpToTop();
    focusStepHeading(root.current);
  }, [place]);

  function back() {
    // The same step as the browser's Back, so the two never disagree. When an
    // earlier screen stands in for the one asked for, Back would only show it again.
    if (place.depth > 0 && place.screen === screen) window.history.back();
    else swap(SCREENS[index - 1]!);
  }

  return (
    <>
      <div ref={root} className="mx-auto max-w-[1090px] px-6 pb-4 pt-16 sm:pt-20 lg:pb-6">
        {!done && <IntroHeading {...HEADINGS[screen]} progress={(index + 1) / SCREENS.length} />}
        <p role="status" aria-live="polite" className="sr-only">
          {place.depth > 0 ? stepAnnouncement(index + 1, SCREENS.length) : ''}
        </p>

        {screen === 'plan' && (
          <PlanChoice
            value={state.plan}
            onChoose={(plan) => {
              change({ plan });
              open('business');
            }}
          />
        )}
        {screen === 'business' && (
          <BusinessStep
            key={state.plan}
            state={state}
            brackets={brackets}
            onChange={change}
            onBack={back}
            onNext={() => open('package')}
          />
        )}
        {screen === 'package' && priced && (
          <PackageStep
            state={state}
            brackets={brackets}
            total={priced.totalMonthlyZAR}
            onChange={change}
            onBack={back}
            onNext={() => open('check')}
          />
        )}
        {done && (
          <div className="mx-auto max-w-2xl">
            <ProposalSent delivery={done} />
          </div>
        )}
        {screen === 'check' && priced && !done && (
          <CheckStep
            state={state}
            employees={bandLabel(brackets, 'payroll', state.employeesOrdinal)}
            total={priced.totalMonthlyZAR}
            lines={priced.lines}
            request={request!}
            contact={contact}
            onContact={setContact}
            onSent={(delivery) => {
              setSent(delivery);
              jumpToTop();
            }}
            testimonial={testimonial}
            onBack={back}
          />
        )}
        <TrustBar />
      </div>
      <BottomCTA />
    </>
  );
}
