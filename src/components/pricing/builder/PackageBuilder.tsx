'use client';

import { useEffect, useRef, useState } from 'react';
import { jumpToTop } from '@/lib/pageScroll';
import { focusStepHeading } from '@/lib/stepFocus';
import { cn } from '@/lib/utils';
import { parsePlan } from '@/lib/calculatorFlow';
import { priceBuiltPackage } from '@/lib/packagePricing';
import { buildPackage, EMPTY_STATE, missingAnswers, settle, type CalculatorState } from '@/lib/calculatorPackage';
import { INTRO_COPY, stepAnnouncement } from '@/config/calculatorCopy';
import { STEP_NAMES } from '@/config/packageBuilderCopy';
import type { Bracket, Testimonial } from '@/types';
import { BusinessStep } from '../BusinessStep';
import { IntroHeading } from '../IntroHeading';
import { PlanChoice } from '../PlanChoice';
import { BottomCTA, TrustBar } from '../PricingFooter';
import type { Contact } from '../ProposalForm';
import { bandLabel } from './BandSelect';
import { CheckStep } from './CheckStep';
import { PackageStep } from './PackageStep';
import { useScreenHistory, type Screen } from './useScreenHistory';

const SCREENS: Screen[] = ['plan', 'business', 'package', 'check'];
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
  const change = (part: Partial<CalculatorState>) => setState((s) => settle({ ...s, ...part }));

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
  const intro = screen === 'plan' || screen === 'business' ? INTRO_COPY[screen] : null;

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
      <div
        ref={root}
        className={cn('mx-auto max-w-[1090px] px-6 pb-4 lg:pb-6', intro ? 'pt-16 sm:pt-20' : 'pt-8 sm:pt-10')}
      >
        {intro ? (
          <IntroHeading {...intro} progress={(index + 1) / SCREENS.length} />
        ) : (
          <ol aria-label="Steps" className={cn('calc-steps', screen !== 'package' && 'mx-auto max-w-2xl')}>
            {STEP_NAMES.map((name, i) => (
              <li key={name} aria-current={i === index ? 'step' : undefined} className={i < index ? 'is-done' : undefined}>
                {name}
              </li>
            ))}
          </ol>
        )}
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
        {screen === 'check' && priced && (
          <CheckStep
            state={state}
            employees={bandLabel(brackets, 'payroll', state.employeesOrdinal)}
            total={priced.totalMonthlyZAR}
            lines={priced.lines}
            request={request!}
            contact={contact}
            onContact={setContact}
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
