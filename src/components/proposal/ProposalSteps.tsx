'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, Loader2, PenLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ProposalNavbar } from '@/components/proposal/ProposalNavbar';
import { ProposalLetter, type LetterData } from '@/components/proposal/ProposalLetter';
import { ProposalSignForm, SIGN_INTRO } from '@/components/proposal/ProposalSignForm';
import { PackageCards, cardPrice } from '@/components/proposal/PackageCards';
import { PackageCompare } from '@/components/proposal/PackageCompare';
import { ProposalExtras } from '@/components/proposal/ProposalExtras';
import { ProposalDocument, type DocumentHeaderData } from '@/components/proposal/ProposalDocument';
import { PACKAGES_COPY } from '@/config/calculatorCopy';
import { tierDisplayName } from '@/config/tiers';
import type { FairUsageLine } from '@/lib/schedule';
import { proposalContent } from '@/lib/proposalContent';
import { fixedAddonTokens, isBuiltOption, optionLineItems, optionMonthly, type ProposalOption } from '@/lib/proposalOptions';
import {
  STEP_LABELS,
  STEP_ORDER,
  extrasOffered,
  readStepState,
  signSelection,
  stepQuery,
  stepsFor,
  type ProposalStep,
  type StepState,
} from '@/lib/proposalThread';
import { parseAddonToken } from '@/lib/pricing';
import { cn } from '@/lib/utils';

/** One package as the page shows it: the frozen snapshot plus its display data. */
export interface ChooserOption {
  option: ProposalOption;
  /** A row sent before options: its stored package and fee, no choice of extras. */
  locked?: boolean;
  fairUsage: FairUsageLine[];
}

export interface ProposalStepsProps {
  options: ChooserOption[];
  header: DocumentHeaderData;
  services: string[];
  outOfScope: string[];
  /** "First payment due" line pieces, worked out on the server (SA time). */
  firstPayment: { date: string; note: string | null };
  token: string;
  defaultName: string;
  /** Issued on internal.capucor.com (PR 4): no "Your choice" badge. */
  staffIssued?: boolean;
  /** A renewal (PR 5): today's fee on each card; the new fee's start date. */
  renewal?: { previousMonthly: number | null; startDate: string | null } | null;
  /** "Priced for" chips from the stored answers (decision 4, Zjak 2026-12-02). */
  pricedFor?: string[];
  /** The welcome letter: who it is for, and staff's note. */
  letter: LetterData;
  /** "19 December 2026", for the navbar. */
  validUntil: string | null;
}

/** Screen titles (copy approved by Zjak 2026-12-12). */
const TITLES: Record<Exclude<ProposalStep, 'welcome'>, string> = {
  package: 'Choose your package',
  extras: 'Add any extras',
  review: 'Your proposal',
  sign: 'Accept and sign',
};

const SIGN_FORM_ID = 'proposal-sign';
/** A package pick moves on after this pause, so "Selected" shows (decision item 4). */
const AUTO_ADVANCE_MS = 500;

/** The history entry a step was pushed from, so Back can go back to it. */
type StepHistory = { capFrom?: ProposalStep };

// The proposal steps (separate screens, decision 2026-12-12, Zjak): Welcome ·
// Package · Extras · Review · Accept and sign, each its own screen and its own
// browser-history entry (?step=, with the package and extras in ?pkg= and
// ?x=), so the phone's Back goes back one step and a reload keeps the step and
// the choices. A navbar on top; Back and the main action at the bottom, and
// nothing else there. Every fee comes from the frozen snapshot, so the page
// shows exactly what signing commits (sign_proposal prices the same snapshot).
export function ProposalSteps({
  options,
  header,
  services,
  outOfScope,
  firstPayment,
  token,
  defaultName,
  staffIssued = false,
  renewal = null,
  pricedFor = [],
  letter,
  validUntil,
}: ProposalStepsProps) {
  const searchParams = useSearchParams();
  const [nav, setNav] = useState<StepState>(() => readStepState(searchParams, options));
  const [dir, setDir] = useState<'forward' | 'back'>('forward');
  const [signStatus, setSignStatus] = useState<'idle' | 'submitting' | 'done'>('idle');

  // The latest state for the history listener and the auto-advance timer.
  const navRef = useRef(nav);
  useEffect(() => {
    navRef.current = nav;
  }, [nav]);

  // The phone's Back and Forward: read the step and choices back from the URL.
  useEffect(() => {
    const onPop = () => {
      const next = readStepState(new URLSearchParams(window.location.search), options);
      setDir(STEP_ORDER.indexOf(next.step) < STEP_ORDER.indexOf(navRef.current.step) ? 'back' : 'forward');
      setNav(next);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [options]);

  // On every change of screen: to the top, and focus on the screen's heading.
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const shownStep = useRef(nav.step);
  useEffect(() => {
    if (shownStep.current === nav.step) return;
    shownStep.current = nav.step;
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [nav.step]);

  // Signing: bring the one honest status line into view (decision 2 Dec, item 2).
  useEffect(() => {
    if (signStatus !== 'submitting') return;
    document.querySelector(`#${SIGN_FORM_ID} [role="status"]`)?.scrollIntoView({ block: 'nearest' });
  }, [signStatus]);

  const autoRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(autoRef.current), []);

  const chosen = nav.tierSlug === null ? null : (options.find((o) => o.option.tier_slug === nav.tierSlug) ?? null);
  // Before a choice, the derived values are worked out on the first package
  // but nothing that shows them is rendered.
  const current = chosen ?? options[0]!;
  const option = current.option;
  const tierName = tierDisplayName(option.tier_slug);
  const selection = chosen ? signSelection(chosen, nav.ticks) : null;
  const chosenAddons = selection?.addons ?? [];
  const monthly = optionMonthly(option, chosenAddons);
  const lines = optionLineItems(option, chosenAddons);
  const extras = extrasOffered(option, current.locked);
  const fixed = new Set(fixedAddonTokens(option).map((t) => parseAddonToken(t).slug));
  const content = proposalContent({
    option,
    addons: chosenAddons,
    services,
    fairUsage: current.fairUsage,
    outOfScope,
  });
  // The party a package built from parts binds, which may differ from the trading name.
  const legalName = isBuiltOption(option) ? option.built.party.legalName : null;
  const paidExtras = chosenAddons.some((t) => !fixed.has(parseAddonToken(t).slug));

  const steps = stepsFor(options, chosen);
  const index = Math.max(0, steps.indexOf(nav.step));
  const step = steps[index]!;

  function commit(next: StepState, mode: 'push' | 'replace') {
    const url = stepQuery(window.location.search, next);
    if (mode === 'push') {
      const entry: StepHistory = { capFrom: navRef.current.step };
      window.history.pushState(entry, '', url);
    } else {
      const entry: StepHistory = { capFrom: (window.history.state as StepHistory | null)?.capFrom };
      window.history.replaceState(entry, '', url);
    }
    navRef.current = next;
    setNav(next);
  }

  function goTo(target: ProposalStep) {
    window.clearTimeout(autoRef.current);
    setDir(STEP_ORDER.indexOf(target) < STEP_ORDER.indexOf(navRef.current.step) ? 'back' : 'forward');
    commit({ ...navRef.current, step: target }, 'push');
  }

  // Back: the browser's own Back when the entry before is the step before, so
  // the history stays one entry per step; else a new entry for it.
  function goBack() {
    const prev = steps[index - 1];
    if (!prev) return;
    if ((window.history.state as StepHistory | null)?.capFrom === prev) {
      window.history.back();
    } else {
      goTo(prev);
    }
  }

  function goNext() {
    const next = steps[index + 1];
    if (next) goTo(next);
  }

  // A pick (card or compare column) moves on after a short pause so
  // "Selected" shows; the arrow keys only move the selection (decision item 4).
  function choose(slug: string, keyboard = false) {
    window.clearTimeout(autoRef.current);
    commit({ ...navRef.current, tierSlug: slug }, 'replace');
    if (keyboard) return;
    autoRef.current = window.setTimeout(() => {
      const now = navRef.current;
      if (now.step !== 'package' || now.tierSlug !== slug) return;
      const picked = options.find((o) => o.option.tier_slug === slug) ?? null;
      const after = stepsFor(options, picked);
      const next = after[after.indexOf('package') + 1];
      if (next) goTo(next);
    }, AUTO_ADVANCE_MS);
  }

  function setTicks(update: (t: Record<string, number>) => Record<string, number>) {
    commit({ ...navRef.current, ticks: update(navRef.current.ticks) }, 'replace');
  }

  const signing = signStatus === 'submitting';
  const nextStep = steps[index + 1];
  const main: { label: string; disabled?: boolean } =
    step === 'welcome'
      ? {
          label:
            nextStep === 'package' ? 'Choose your package' : nextStep === 'extras' ? 'Add any extras' : 'Review your proposal',
        }
      : step === 'package'
        ? { label: 'Continue', disabled: chosen === null }
        : step === 'extras'
          ? { label: paidExtras ? 'Review my proposal' : 'No extras, continue' }
          : step === 'review'
            ? { label: 'Continue to sign' }
            : { label: 'Accept and sign', disabled: signing };

  // One centred column per screen, shared by the content and the bottom bar,
  // so Back's left edge and the main button's right edge are the content's
  // edges (Zjak 2026-12-12). Packages need three cards across; every other
  // screen reads as one centred paper.
  const column = cn('mx-auto w-full px-4 sm:px-6', step === 'package' ? 'max-w-[1072px]' : 'max-w-[808px]');

  const businessLine = renewal ? `Your updated plan for ${header.businessName}` : `Proposal for ${header.businessName}`;

  return (
    <>
      <ProposalNavbar
        labels={steps.map((s) => STEP_LABELS[s])}
        current={index}
        validUntil={validUntil}
        onGo={signing ? undefined : (i) => goTo(steps[i]!)}
      />

      <div className={cn(column, 'pb-36 pt-7 sm:pt-11')}>
        <section key={step} className="proposal-screen" data-dir={dir} aria-labelledby="proposal-screen-title">
          {step === 'welcome' ? (
            <>
              <h1
                id="proposal-screen-title"
                ref={headingRef}
                tabIndex={-1}
                className="mb-4 text-sm font-semibold text-muted-foreground outline-none"
              >
                {businessLine}
              </h1>
              <ProposalLetter {...letter} />
            </>
          ) : (
            <div>
              <p className="text-[13px] font-semibold text-muted-foreground">
                Step {index + 1} of {steps.length}
              </p>
              <h1
                id="proposal-screen-title"
                ref={headingRef}
                tabIndex={-1}
                className="mt-1.5 text-[28px] font-semibold leading-tight tracking-tight outline-none sm:text-4xl"
              >
                {TITLES[step]}
              </h1>

              {step === 'package' && (
                <>
                  <p className="mt-2 max-w-[56ch] text-base leading-relaxed text-muted-foreground">{PACKAGES_COPY.why}</p>
                  {pricedFor.length > 0 && (
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <span className="mr-1 text-sm text-muted-foreground">Priced for</span>
                      {pricedFor.map((chip) => (
                        <span key={chip} className="rounded-full border border-border bg-card px-3 py-1.5 text-sm font-medium">
                          {chip}
                        </span>
                      ))}
                    </div>
                  )}
                  <PackageCards
                    options={options.map((o) => o.option)}
                    chosenSlug={nav.tierSlug}
                    ticks={nav.ticks}
                    services={services}
                    staffIssued={staffIssued}
                    previousMonthly={renewal?.previousMonthly ?? null}
                    onChoose={choose}
                  />
                  <PackageCompare
                    tiers={options.map((o) => o.option.tier_slug)}
                    prices={Object.fromEntries(options.map((o) => [o.option.tier_slug, cardPrice(o.option, nav.ticks)]))}
                    services={services}
                    chosenSlug={nav.tierSlug}
                    onChoose={choose}
                  />
                </>
              )}

              {step === 'extras' && (
                <div className="mt-2">
                  <ProposalExtras
                    option={option}
                    extras={extras}
                    fixedSlugs={fixed}
                    tierName={tierName}
                    ticks={nav.ticks}
                    monthly={monthly}
                    onTicks={setTicks}
                    built={content.built !== null}
                  />
                </div>
              )}

              {step === 'review' && (
                <>
                  <p className="mb-5 mt-2 text-base text-muted-foreground">This is what you&rsquo;ll sign.</p>
                  <ProposalDocument
                    header={header}
                    tierName={tierName}
                    lines={lines}
                    monthly={monthly}
                    content={content}
                    legalName={legalName}
                    firstPayment={firstPayment}
                    renewalStart={renewal?.startDate ?? null}
                  />
                </>
              )}

              {step === 'sign' && selection && (
                <>
                  {signStatus !== 'done' && (
                    <>
                      <p className="mb-5 mt-2 text-base text-muted-foreground">{SIGN_INTRO}</p>
                      <ProposalDocument
                        summary
                        header={header}
                        tierName={tierName}
                        lines={lines}
                        monthly={monthly}
                        content={content}
                        legalName={legalName}
                        firstPayment={firstPayment}
                        renewalStart={renewal?.startDate ?? null}
                      />
                      {/* Review stays one tap away, so the terms (liability
                          included) are drawn to attention before signing
                          (build condition, CPA s49). */}
                      <button
                        type="button"
                        onClick={() => goTo('review')}
                        disabled={signing}
                        className="proposal-see-all mb-7 mt-3.5"
                      >
                        See the full proposal and terms
                      </button>
                    </>
                  )}
                  <ProposalSignForm
                    token={token}
                    defaultName={defaultName}
                    businessName={legalName ?? header.businessName}
                    tierSlug={selection.tierSlug}
                    addons={selection.addons}
                    tierName={tierName}
                    monthly={monthly}
                    formId={SIGN_FORM_ID}
                    inBar
                    onStatus={setSignStatus}
                    renewal={renewal !== null}
                  />
                </>
              )}
            </div>
          )}

          <p className="mt-10 text-xs text-muted-foreground">
            Questions? Reply to your proposal email or{' '}
            <Link href="/contact" className="text-primary underline underline-offset-2">
              get in touch
            </Link>
            .
          </p>
        </section>
      </div>

      {signStatus !== 'done' && (
        <div className="proposal-actionbar">
          <div className={cn(column, 'flex items-center gap-2.5 py-2.5 sm:gap-3.5 sm:py-3')}>
            {index > 0 && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={goBack}
                disabled={signing}
                className="h-12 shrink-0 gap-2 rounded-[14px] pl-3 pr-4 text-[15px] sm:h-[50px] sm:pl-4 sm:pr-5"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Back
              </Button>
            )}
            {/* Separate keys: React must never turn the "Continue to sign" button
                into the submit button inside the same click, or that click
                would submit the sign form. */}
            {step === 'sign' ? (
              <Button
                key="sign-submit"
                type="submit"
                form={SIGN_FORM_ID}
                size="lg"
                disabled={main.disabled}
                className="gradient-cta ml-auto h-12 flex-1 gap-2 rounded-[14px] px-4 text-[15px] sm:h-[50px] sm:flex-none sm:px-[26px]"
              >
                <span className="relative z-[2] inline-flex items-center gap-2">
                  {signing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <PenLine className="h-4 w-4" aria-hidden />}
                  {signing ? 'Signing...' : main.label}
                </span>
              </Button>
            ) : (
              <Button
                key={`next-${step}`}
                type="button"
                size="lg"
                onClick={goNext}
                disabled={main.disabled}
                className="gradient-cta ml-auto h-12 flex-1 gap-2 rounded-[14px] px-4 text-[15px] sm:h-[50px] sm:flex-none sm:px-[26px]"
              >
                <span className="relative z-[2] inline-flex items-center gap-2">
                  {main.label}
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </span>
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
