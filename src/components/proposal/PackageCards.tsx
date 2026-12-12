'use client';

import { Check, CircleCheck, CornerDownRight, Layers, TrendingUp, Zap, type LucideIcon } from 'lucide-react';
import { TIER_BUYER_FIT, TIER_CARD_LEAD, tierCardLines, tierDisplayName } from '@/config/tiers';
import { normaliseChosenAddons, optionMonthly, type ProposalOption } from '@/lib/proposalOptions';
import { tickedTokens } from '@/lib/proposalThread';
import { cn, formatZAR } from '@/lib/utils';
import { feeChangeText } from '@/lib/renewals';

// One icon per package, as on the /pricing cards.
const TIER_ICONS: Record<string, LucideIcon> = { basic: Layers, pro: TrendingUp, premium: Zap };

/** The price a card shows: the option's own snapshot with the client's ticks. */
export function cardPrice(option: ProposalOption, ticks: Record<string, number>): number {
  return optionMonthly(option, normaliseChosenAddons(option, tickedTokens(ticks)));
}

// The packages on offer as the live site's cards (redesign, Zjak 2026-12-02),
// in a radio group. Labels come from the option flags, never hard-coded: a
// quiet "Recommended" beside the name, "Your current package" on a renewal,
// "Your choice" on a visitor's pick sent before 2 Dec. Card wording is the
// /pricing cards' (tiers.ts), filtered by the proposal's services.
export function PackageCards({
  options,
  chosenSlug,
  ticks,
  services,
  staffIssued,
  previousMonthly,
  onChoose,
}: {
  options: ProposalOption[];
  chosenSlug: string | null;
  ticks: Record<string, number>;
  services: string[];
  staffIssued: boolean;
  previousMonthly: number | null;
  /** `keyboard`: chosen with the arrow keys, so the page stays on the cards. */
  onChoose: (slug: string, keyboard?: boolean) => void;
}) {
  return (
    <div role="radiogroup" aria-labelledby="proposal-screen-title" className="proposal-cards">
      {options.map((o, index) => {
        const selected = o.tier_slug === chosenSlug;
        const name = tierDisplayName(o.tier_slug);
        const lead = TIER_CARD_LEAD[o.tier_slug];
        const Icon = TIER_ICONS[o.tier_slug] ?? Layers;
        const cardLines = tierCardLines(o.tier_slug)
          .filter((l) => l.services.some((s) => services.includes(s)))
          .map((l) => l.text);
        const price = cardPrice(o, ticks);
        return (
          <button
            key={o.tier_slug}
            type="button"
            role="radio"
            aria-checked={selected}
            // Radio-group keyboard pattern: one tab stop, arrows move the choice.
            tabIndex={selected || (chosenSlug === null && index === 0) ? 0 : -1}
            onClick={() => onChoose(o.tier_slug)}
            onKeyDown={(e) => {
              const step =
                e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
              if (!step) return;
              e.preventDefault();
              onChoose(options[(index + step + options.length) % options.length]!.tier_slug, true);
              const group = e.currentTarget.parentElement;
              requestAnimationFrame(() => group?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus());
            }}
            className={cn('proposal-card', o.recommended && 'is-rec')}
          >
            <span className="flex items-center gap-3">
              <span aria-hidden className="proposal-tile">
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <span className="text-xl font-semibold tracking-tight">{name}</span>
              <span className="flex flex-wrap gap-1.5">
                {o.recommended && <span className="proposal-label">Recommended</span>}
                {o.current && <span className="proposal-label is-plain">Your current package</span>}
                {o.preselected && !staffIssued && <span className="proposal-label">Your choice</span>}
              </span>
              <span aria-hidden className="proposal-tick ml-auto">
                <Check className="h-3.5 w-3.5" strokeWidth={3.2} />
              </span>
            </span>
            <span className="mb-5 mt-4 text-[14.5px] leading-relaxed text-muted-foreground">
              {TIER_BUYER_FIT[o.tier_slug] ?? ''}
            </span>
            <span className="block border-b border-border pb-5">
              <span aria-hidden className="flex items-baseline gap-1 whitespace-nowrap">
                <span className="text-4xl font-bold tracking-tight tabular-nums sm:text-[2.75rem] sm:leading-none">
                  {formatZAR(price)}
                </span>
                <span className="ml-0.5 text-[13px] text-muted-foreground">/month</span>
              </span>
              <span className="sr-only">{`${formatZAR(price)} a month`}</span>
              {previousMonthly !== null && (
                <span className="mt-1.5 block text-[12.5px] text-muted-foreground">
                  Now {formatZAR(previousMonthly)} · {feeChangeText(price, previousMonthly, formatZAR)}
                </span>
              )}
            </span>
            <span className="block pt-5">
              {lead && (
                <span className="mb-3 inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 text-[12.5px] font-semibold">
                  <CornerDownRight aria-hidden className="h-3.5 w-3.5 text-muted-foreground" />
                  {lead}
                </span>
              )}
              <span className="grid gap-2.5 text-[14.5px] leading-snug">
                {cardLines.map((line) => (
                  <span key={line} className="flex items-start gap-2.5">
                    <CircleCheck aria-hidden className="proposal-line-icon mt-px h-[18px] w-[18px] shrink-0" strokeWidth={1.6} />
                    <span>{line}</span>
                  </span>
                ))}
              </span>
            </span>
            <span aria-hidden className="proposal-pick">
              {selected ? (
                <>
                  <Check className="h-4 w-4" strokeWidth={3} />
                  Selected
                </>
              ) : (
                `Choose ${name}`
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
