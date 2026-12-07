'use client';

import { ArrowLeft, ArrowRight, Check, CornerDownRight, Layers, TrendingUp, Users, Zap, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AnimatedPrice } from '@/components/ui/AnimatedPrice';
import { TestimonialSpotlight } from './TestimonialSpotlight';
import { TierComparison } from './TierComparison';
import { AnswerRecap } from './AnswerRecap';
import type { BusinessField } from './BusinessStep';
import { cn, formatZAR } from '@/lib/utils';
import { addonTotal, monthlyTotal } from '@/lib/pricing';
import { PAYROLL_ONLY_TIER, TIER_BUYER_FIT, TIER_CARD_LEAD, tierCardLines } from '@/config/tiers';
import { FEATURED_BADGE, FEATURED_TIER, PACKAGES_COPY } from '@/config/calculatorCopy';
import type { Bracket, BracketValue, CalculatorAnswers, Tier, Testimonial } from '@/types';

// Step 2 of /pricing, your packages (build-a-plan E4, Zjak 2026-12-02): the
// package cards, answer chips and side-by-side table. The main action is
// "Send my proposal" with no package chosen; each card also has a quiet
// "Choose <package>" button (back by Zjak, 2026-12-06) that opens the same
// form and sends the same three-package proposal with that package
// pre-selected, so the client confirms it, ticks extras and signs from the
// email. Payroll only shows its one Payroll card. Prices count up as the
// cards arrive.

// One icon per package for the card's icon-and-name lockup.
const TIER_ICONS: Record<string, LucideIcon> = {
  basic: Layers,
  pro: TrendingUp,
  premium: Zap,
};

interface PackagesStepProps {
  brackets: Bracket[];
  tiers: Tier[];
  selectedServices: Set<string>;
  selectedBrackets: Record<string, BracketValue>;
  /** The answer-driven add-on tokens (the not-VAT-registered flag, or the R 150 VAT admin fee). */
  answerAddons: string[];
  answers: CalculatorAnswers;
  payrollOnly: boolean;
  onEditAnswer: (field: BusinessField) => void;
  onBack: () => void;
  /** Opens the details form; a package slug when a card's Choose button was used. */
  onEmail: (tierSlug?: string) => void;
  testimonial?: Testimonial | null;
}

/** The monthly price a package card shows: the brackets plus the answer-driven add-ons. */
export function packagePrice(
  selectedServices: Set<string>,
  selectedBrackets: Record<string, BracketValue>,
  tierSlug: string,
  brackets: Bracket[],
  answerAddons: string[],
): number {
  return monthlyTotal([...selectedServices], selectedBrackets, tierSlug, brackets) + addonTotal(answerAddons, tierSlug);
}

export function PackagesStep(props: PackagesStepProps) {
  const { brackets, tiers, selectedServices, selectedBrackets, answerAddons, answers, payrollOnly } = props;
  const sortedTiers = [...tiers].sort((a, b) => a.display_order - b.display_order);

  return (
    // Slightly tighter on phones so the first price lands on the first screen.
    <div className={cn('space-y-5 sm:space-y-6', payrollOnly && 'mx-auto max-w-2xl')}>
      <div>
        <h2 tabIndex={-1} data-step-heading className="text-xl sm:text-2xl font-semibold mb-1 outline-none">
          {payrollOnly ? PACKAGES_COPY.payrollTitle : PACKAGES_COPY.title}
        </h2>
        <p className="text-sm text-muted-foreground">{payrollOnly ? PACKAGES_COPY.payrollWhy : PACKAGES_COPY.why}</p>
      </div>

      <AnswerRecap
        brackets={brackets}
        selectedBrackets={selectedBrackets}
        answers={answers}
        onEdit={props.onEditAnswer}
      />

      {payrollOnly ? (
        <PayrollCard price={packagePrice(selectedServices, selectedBrackets, PAYROLL_ONLY_TIER, brackets, [])} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:gap-6 sm:pt-5 pricing-grid-container">
          {sortedTiers.map((tier, index) => {
            const price = packagePrice(selectedServices, selectedBrackets, tier.slug, brackets, answerAddons);
            const lead = TIER_CARD_LEAD[tier.slug];
            const lines = tierCardLines(tier.slug).filter((item) => item.services.some((s) => selectedServices.has(s)));
            const featured = tier.slug === FEATURED_TIER;
            const Icon = TIER_ICONS[tier.slug] ?? Layers;
            return (
              <article
                key={tier.slug}
                aria-labelledby={`tier-name-${tier.slug}`}
                style={{ animationDelay: `${80 + index * 90}ms` }}
                className={cn(
                  'tier-in service-card pricing-card-item tier-card relative min-w-0 rounded-2xl border-2 p-5 lg:p-6 text-left w-full h-full flex flex-col premium-glass border-white/10',
                  // The recommended package keeps its lit border, glow and badge.
                  featured && 'popular-card',
                )}
              >
                <span aria-hidden className="tier-card-edge" />
                {/* The badge sits on the top edge, out of the grid flow, so the
                    subgrid rows still align (design review, 2026-10-13). */}
                {featured && (
                  <span className="pointer-events-none absolute -top-3 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground shadow-md shadow-primary/30">
                    {FEATURED_BADGE}
                  </span>
                )}

                {/* Row 1: icon-and-name lockup, then who the package suits */}
                <div className="pricing-card-header mb-4 lg:mb-5 flex flex-col justify-start">
                  <div className="flex items-center gap-3.5">
                    <span aria-hidden className="svc-icon tier-icon">
                      <Icon className="h-5 w-5" />
                    </span>
                    <h3
                      id={`tier-name-${tier.slug}`}
                      className="text-xl font-semibold leading-tight tracking-tight text-foreground"
                    >
                      {tier.name}
                    </h3>
                  </div>
                  {(TIER_BUYER_FIT[tier.slug] ?? tier.tagline) && (
                    <div className="mt-3 lg:mt-4 text-sm leading-relaxed text-muted-foreground">
                      {TIER_BUYER_FIT[tier.slug] ?? tier.tagline}
                    </div>
                  )}
                </div>

                {/* Row 2: the price, counting up as the card arrives */}
                <div className="pricing-card-price mb-4 lg:mb-5 flex flex-col">
                  <div aria-hidden className="flex items-baseline gap-1.5">
                    <AnimatedPrice amount={price} size="lg" countFrom={0} duration={0.9} />
                    <span className="text-xs text-muted-foreground whitespace-nowrap">/month</span>
                  </div>
                  {/* The animated figure is not reliable for screen readers. */}
                  <span className="sr-only">{`${formatZAR(price)} a month`}</span>
                </div>

                {/* Row 3: what the package adds, below a hairline */}
                <div className="pricing-card-features flex flex-grow flex-col border-t border-white/10 pt-4 lg:pt-5">
                  {lead && (
                    <p
                      id={`tier-lead-${tier.slug}`}
                      className="mb-3 inline-flex w-fit items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-foreground"
                    >
                      <CornerDownRight aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      {lead}
                    </p>
                  )}
                  {lines.length > 0 && (
                    <ul aria-labelledby={lead ? `tier-lead-${tier.slug}` : undefined} className="space-y-3">
                      {lines.map((item) => (
                        <li key={item.text} className="flex items-start gap-2.5 text-[13px] leading-snug">
                          <span className="svc-check" aria-hidden>
                            <Check className="h-3 w-3" strokeWidth={3} />
                          </span>
                          <span className="text-foreground/85">{item.text}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Row 4: the quiet per-package action (the subgrid's last row) */}
                <div className="pricing-card-cta pt-5 lg:pt-6">
                  <Button variant="outline" size="lg" onClick={() => props.onEmail(tier.slug)} className="w-full">
                    {PACKAGES_COPY.choose(tier.name)}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="outline" size="lg" onClick={props.onBack} className="w-fit">
          <ArrowLeft aria-hidden /> Back
        </Button>
        {/* Phones get the same button in a bar at the bottom of the screen
            (one gradient per screen-height). */}
        <div className="packages-inline-cta">
          <EmailButton onClick={() => props.onEmail()} />
        </div>
      </div>

      {!payrollOnly && <TierComparison tiers={tiers} selectedServices={selectedServices} defaultOpen />}

      {props.testimonial && (
        <div className="pt-4">
          <p className="text-xs font-semibold text-muted-foreground mb-3">From a Capucor client</p>
          <TestimonialSpotlight testimonial={props.testimonial} />
        </div>
      )}

      <div className="packages-mobile-cta">
        <EmailButton onClick={() => props.onEmail()} className="w-full" />
      </div>
    </div>
  );
}

function EmailButton({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <Button size="lg" onClick={onClick} className={cn('gradient-cta cta-armed gap-2 px-6', className)}>
      <span className="relative z-[2] inline-flex items-center gap-2">
        {PACKAGES_COPY.action} <ArrowRight aria-hidden />
      </span>
    </Button>
  );
}

// Payroll only: one card, the payroll-only package (payroll bracket, flat
// across packages), no comparison table.
function PayrollCard({ price }: { price: number }) {
  return (
    <article
      aria-labelledby="tier-name-payroll"
      className="tier-in service-card tier-card popular-card relative min-w-0 rounded-2xl border-2 border-white/10 p-5 lg:p-6 text-left w-full flex flex-col premium-glass"
      style={{ animationDelay: '80ms' }}
    >
      <span aria-hidden className="tier-card-edge" />
      <div className="mb-4 lg:mb-5 flex items-center gap-3.5">
        <span aria-hidden className="svc-icon tier-icon">
          <Users className="h-5 w-5" />
        </span>
        <h3 id="tier-name-payroll" className="text-xl font-semibold leading-tight tracking-tight text-foreground">
          Payroll
        </h3>
      </div>
      <div className="mb-4 lg:mb-5">
        <div aria-hidden className="flex items-baseline gap-1.5">
          <AnimatedPrice amount={price} size="lg" countFrom={0} duration={0.9} />
          <span className="text-xs text-muted-foreground whitespace-nowrap">/month</span>
        </div>
        <span className="sr-only">{`${formatZAR(price)} a month`}</span>
      </div>
      <ul className="space-y-3 border-t border-white/10 pt-4 lg:pt-5">
        {PACKAGES_COPY.payrollLines.map((line) => (
          <li key={line} className="flex items-start gap-2.5 text-[13px] leading-snug">
            <span className="svc-check" aria-hidden>
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
            <span className="text-foreground/85">{line}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}
