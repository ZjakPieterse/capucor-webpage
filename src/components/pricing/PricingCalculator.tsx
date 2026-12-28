'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { ArrowRight, BadgeCheck } from 'lucide-react';
import { usePricingState } from '@/hooks/usePricingState';
import { effectiveAddons, isPayrollOnly, parsePlan, planOf, progressFraction, stepPosition } from '@/lib/calculatorFlow';
import { focusStepHeading } from '@/lib/stepFocus';
import { jumpToTop } from '@/lib/pageScroll';
import { PRICING_PAGE_HEADING, PRICING_PAGE_INTROS, PRICING_TRUST_ITEMS, stepAnnouncement } from '@/config/calculatorCopy';
import { cn } from '@/lib/utils';
import { siteConfig } from '@/config/site';
import { SectionDivider } from '@/components/ui/SectionDivider';
import { CalculatorProgress } from './CalculatorProgress';
import { PlanChoice } from './PlanChoice';
import { BusinessStep, type BusinessField } from './BusinessStep';
import { PackagesStep } from './PackagesStep';
import { ActivateProposalModal } from './ActivateProposalModal';
import type { CalculatorPlan, PricingData, Testimonial } from '@/types';

// Build-a-plan E4 (Zjak, 2026-12-02): "How can we help?" → your business →
// your packages, then the details form. Public-only: no seed, no amend mode.
interface PricingCalculatorProps {
  data: PricingData;
  testimonials?: Testimonial[];
}

// One quiet line under the screen (design review C5): neutral marks, since
// cyan is for action, focus and selection only. Wraps on phones.
export function TrustBar() {
  return (
    <ul className="mx-auto mt-10 flex max-w-4xl flex-wrap justify-center gap-x-5 gap-y-2 lg:flex-nowrap">
      {PRICING_TRUST_ITEMS.map((item) => (
        <li key={item} className="flex items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground/80">
          <BadgeCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {item}
        </li>
      ))}
    </ul>
  );
}

export function BottomCTA() {
  return (
    <section className="premium-section relative py-14 lg:py-20 pb-24 lg:pb-20 text-center">
      <SectionDivider />
      <div className="max-w-4xl mx-auto px-6">
        <p className="text-lg font-semibold mb-1">Not ready to commit?</p>
        <p className="text-sm text-muted-foreground mb-6">
          Book a call and we&rsquo;ll walk you through which services fit your business.
        </p>
        <a
          href={siteConfig.links.fitCall}
          className="premium-button btn-quiet btn-outline-hover inline-flex items-center gap-2 rounded-lg border border-input bg-input/30 backdrop-blur-md h-11 px-5 text-sm font-medium transition-all"
        >
          Book a call <ArrowRight className="h-4 w-4" aria-hidden />
        </a>
      </div>
    </section>
  );
}

const SCREEN_TRANSITION = { duration: 0.4, ease: [0.16, 1, 0.3, 1] as const };

function PricingCalculatorInner({ data, testimonials = [] }: PricingCalculatorProps) {
  const { brackets, tiers } = data;
  const spotlightTestimonial = testimonials[0] ?? null;

  const { state, completed, markCompleted, goNext, goBack, setStep, choosePlan, setBracket, setAnswer, canProceedCurrent } =
    usePricingState();

  // The "Get your proposal" details form.
  const [modalOpen, setModalOpen] = useState(false);
  // The package a card's "Choose …" button pre-selects; none for "Send my proposal".
  const [chosenTier, setChosenTier] = useState<string | undefined>(undefined);

  // The business field an answer chip asked to change, focused on arrival.
  const [focusField, setFocusField] = useState<BusinessField | null>(null);

  // Keyboard and screen-reader users follow each move (audit A14): once the
  // visitor has moved, every new screen's heading takes focus as it mounts
  // and the live region under the progress bar names the step. The first
  // screen on page load leaves focus where the browser put it.
  const moved = useRef(false);
  const [hasMoved, setHasMoved] = useState(false);
  // Stable, so React calls it only when a new screen (keyed by step) mounts.
  const focusNewScreen = useCallback((el: HTMLDivElement | null) => {
    if (moved.current) focusStepHeading(el);
  }, []);

  // Deep links /pricing?plan=accounting|payroll open that plan's form. Read
  // once on mount from the URL, not through useSearchParams, so the page
  // stays statically rendered (ISR) with the tiles in its HTML.
  const planFromUrl = useRef(false);
  useEffect(() => {
    if (planFromUrl.current) return;
    planFromUrl.current = true;
    const plan = parsePlan(new URLSearchParams(window.location.search).get('plan'));
    if (plan) choosePlan(plan);
  }, [choosePlan]);

  // Every move: change screen, mark it for focus, and land at the top
  // (through Lenis, so a screen opened mid-scroll lands at the top).
  const move = (fn: () => void) => {
    fn();
    moved.current = true;
    setHasMoved(true);
    jumpToTop();
  };
  const pickPlan = (plan: CalculatorPlan) =>
    move(() => {
      setFocusField(null);
      choosePlan(plan);
    });
  const next = () => {
    if (canProceedCurrent) move(goNext);
  };
  const back = () =>
    move(() => {
      setFocusField(null);
      goBack();
    });
  const editAnswer = (field: BusinessField) =>
    move(() => {
      setFocusField(field);
      setStep('business');
    });

  const { step, selectedBrackets, answers } = state;
  const payrollOnly = isPayrollOnly(answers);
  // The answer-driven add-on (the not-VAT-registered flag or the VAT admin fee), priced into the
  // cards; the server applies the same rule. No chosen add-ons since E4.
  const answerAddons = effectiveAddons([], answers);
  const position = stepPosition(step);
  // The page heading and its one line lead the first two screens, each its
  // own (Zjak, 2026-12-03); the packages speak for themselves (E4 mock-up).
  const intro = step === 'packages' ? null : PRICING_PAGE_INTROS[step];

  function renderScreen() {
    switch (step) {
      case 'plan':
        return <PlanChoice value={planOf(answers)} onChoose={pickPlan} />;
      case 'business':
        return (
          <BusinessStep
            brackets={brackets}
            selectedBrackets={selectedBrackets}
            answers={answers}
            payrollOnly={payrollOnly}
            canProceed={canProceedCurrent}
            focusField={focusField}
            onBracket={setBracket}
            onSwitch={setAnswer}
            onBack={back}
            onNext={next}
          />
        );
      case 'packages':
        return (
          <PackagesStep
            brackets={brackets}
            tiers={tiers}
            selectedServices={state.selectedServices}
            selectedBrackets={selectedBrackets}
            answerAddons={answerAddons}
            answers={answers}
            payrollOnly={payrollOnly}
            onEditAnswer={editAnswer}
            onBack={back}
            onEmail={(tierSlug) => {
              setChosenTier(tierSlug);
              setModalOpen(true);
            }}
            testimonial={spotlightTestimonial}
          />
        );
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <>
        <section
          id="pricing-summary"
          className={cn('premium-section relative pb-4 lg:pb-6', intro ? 'pt-14 lg:pt-20' : 'pt-8 lg:pt-12')}
        >
          <div className="max-w-[1090px] mx-auto px-6">
            {intro ? (
              <div className="mb-6 text-center">
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-balance">{intro.heading}</h1>
                <p className="mt-1.5 text-sm text-muted-foreground text-balance">{intro.intro}</p>
              </div>
            ) : (
              <h1 className="sr-only">{PRICING_PAGE_HEADING}</h1>
            )}
            <CalculatorProgress
              value={completed ? 1 : progressFraction(step)}
              wide={step === 'packages' && !payrollOnly}
            />
            <p role="status" aria-live="polite" className="sr-only">
              {hasMoved ? stepAnnouncement(position.index, position.total) : ''}
            </p>
            <div className="relative">
              {/* initial={false}: the first screen is final in the server HTML
                  (no opacity:0 frame before hydration); later steps animate. */}
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={step}
                  ref={focusNewScreen}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={SCREEN_TRANSITION}
                >
                  {renderScreen()}
                </motion.div>
              </AnimatePresence>
            </div>
            {/* Trust signals pulled up under the screen as one unit with it. */}
            <TrustBar />
          </div>
        </section>

        <BottomCTA />
      </>

      <ActivateProposalModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        selectedServices={state.selectedServices}
        selectedBrackets={selectedBrackets}
        answers={answers}
        chosenTier={payrollOnly ? undefined : chosenTier}
        onSuccess={markCompleted}
      />
    </MotionConfig>
  );
}

// Wrapped in Suspense (kept from when the calculator read useSearchParams;
// ?plan= is now read from window.location on mount, so the page stays ISR).
export function PricingCalculator({ data, testimonials }: PricingCalculatorProps) {
  return (
    <Suspense
      fallback={
        <div className="max-w-[1090px] mx-auto px-6 py-16">
          <div className="h-8 w-64 rounded-md bg-muted animate-pulse mb-8 mx-auto" />
          <div className="space-y-4">
            <div className="h-4 w-40 rounded bg-muted animate-pulse" />
            <div className="grid sm:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-36 rounded-xl bg-muted animate-pulse" />
              ))}
            </div>
          </div>
        </div>
      }
    >
      <PricingCalculatorInner data={data} testimonials={testimonials} />
    </Suspense>
  );
}
