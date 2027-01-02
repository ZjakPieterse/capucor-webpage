'use client';

import { useEffect, useRef, useState } from 'react';
import { jumpToTop } from '@/lib/pageScroll';
import { focusStepHeading } from '@/lib/stepFocus';
import type { PackageBands } from '@/lib/packagePlain';
import { cn } from '@/lib/utils';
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
import { FeeBar } from './Fee';
import { PackageStep } from './PackageStep';
import { useScreenHistory, type Screen } from './useScreenHistory';

const SCREENS: Screen[] = ['plan', 'business', 'package', 'check'];
/** Each page's heading, and the width its heading, bar and panel share. */
const PAGES: Record<Screen, { heading: string; intro?: string; width: string }> = {
  plan: { ...INTRO_COPY.plan, width: 'max-w-2xl' },
  business: { heading: INTRO_COPY.business.heading, intro: INTRO_COPY.business.intro, width: 'max-w-[50rem]' },
  package: { heading: PACKAGE_COPY.title, width: 'max-w-[50rem] min-[1120px]:max-w-[72rem]' },
  check: { heading: CHECK_COPY.title, width: 'max-w-[55rem]' },
};
const NO_CONTACT: Contact = { firstName: '', lastName: '', businessName: '', email: '', website: '' };

/**
 * The /pricing calculator (Zjak, 2026-12-31): what they need, their business,
 * the fee with one question per choice, and the whole package on paper before
 * their details. One monthly fee shows; no choice carries a price of its own.
 */
export function PackageBuilder({ brackets, testimonial = null }: { brackets: Bracket[]; testimonial?: Testimonial | null }) {
  const root = useRef<HTMLDivElement>(null);
  const { place, open, swap } = useScreenHistory('plan');
  const [state, setState] = useState<CalculatorState>(EMPTY_STATE);
  const [contact, setContact] = useState<Contact>(NO_CONTACT);
  // Kept until an answer changes, so Back and Forward can't send the same proposal twice. `of` is the
  // package that went: one that lands after the answers changed is never shown as the one on screen.
  const [sent, setSent] = useState<{ delivery: ProposalDelivery; of: string } | null>(null);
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
  const done = screen === 'check' && sent?.of === JSON.stringify(request) ? sent.delivery : null;
  const { width, ...top } = PAGES[screen];
  if (screen === 'business' && state.plan === 'payroll') top.intro = INTRO_COPY.business.payrollIntro;
  const bands: PackageBands = {
    revenue: bandLabel(brackets, 'accounting', state.revenueOrdinal),
    transactions: bandLabel(brackets, 'bookkeeping', state.transactionsOrdinal),
    employees: bandLabel(brackets, 'payroll', state.employeesOrdinal),
  };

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
      <div ref={root} className={cn('mx-auto box-content px-4 pb-4 pt-12 sm:px-6 sm:pt-16 lg:pb-6', done ? 'max-w-2xl' : width)}>
        {!done && <IntroHeading {...top} progress={(index + 1) / SCREENS.length} />}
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
            total={priced.totalMonthlyZAR}
            onChange={change}
            onBack={back}
            onNext={() => open('check')}
          />
        )}
        {done && <ProposalSent delivery={done} />}
        {screen === 'check' && priced && !done && (
          <CheckStep
            state={state}
            brackets={brackets}
            onChange={change}
            bands={bands}
            total={priced.totalMonthlyZAR}
            lines={priced.lines}
            request={request!}
            contact={contact}
            onContact={setContact}
            onSent={(delivery) => {
              setSent({ delivery, of: JSON.stringify(request) });
              jumpToTop();
            }}
            testimonial={testimonial}
            onBack={back}
          />
        )}
        {screen === 'plan' && <TrustBar />}
      </div>
      {screen === 'package' && priced && (
        <FeeBar total={priced.totalMonthlyZAR} width={width} onBack={back} onNext={() => open('check')} />
      )}
      {/* Not after the proposal is on its way: there is nothing left to commit to. */}
      {!done && <BottomCTA />}
    </>
  );
}
