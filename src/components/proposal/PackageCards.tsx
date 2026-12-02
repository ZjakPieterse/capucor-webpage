'use client';

import { Check } from 'lucide-react';
import { TIER_CARD_LEAD, tierCardLines, tierDisplayName } from '@/config/tiers';
import { normaliseChosenAddons, optionMonthly, type ProposalOption } from '@/lib/proposalOptions';
import { tickedTokens } from '@/lib/proposalThread';
import { cn, formatZAR } from '@/lib/utils';
import { feeChangeText } from '@/lib/renewals';

// The packages on offer, as a radio group. Labels come from the option flags
// (never hard-coded); each price is the option's own snapshot with the
// client's ticks.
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
  onChoose: (slug: string) => void;
}) {
  return (
    <div role="radiogroup" aria-labelledby="h-choose" className="grid gap-3 md:grid-cols-3">
      {options.map((o, index) => {
        const selected = o.tier_slug === chosenSlug;
        const lead = TIER_CARD_LEAD[o.tier_slug];
        const cardLines = tierCardLines(o.tier_slug)
          .filter((l) => l.services.some((s) => services.includes(s)))
          .map((l) => l.text);
        const price = optionMonthly(o, normaliseChosenAddons(o, tickedTokens(ticks)));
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
              onChoose(options[(index + step + options.length) % options.length]!.tier_slug);
              const group = e.currentTarget.parentElement;
              requestAnimationFrame(() => group?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus());
            }}
            className={cn(
              'flex flex-col rounded-xl border bg-card p-4 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50',
              selected ? 'border-2 border-primary' : 'border-border',
            )}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-base font-semibold">{tierDisplayName(o.tier_slug)}</span>
              <span className="flex flex-wrap justify-end gap-1">
                {o.current && (
                  <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-foreground">
                    Your current package
                  </span>
                )}
                {o.recommended && (
                  <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">Recommended</span>
                )}
                {o.preselected && !staffIssued && (
                  <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">Your choice</span>
                )}
              </span>
            </span>
            <span className="mt-1 text-xl font-bold tabular-nums">{formatZAR(price)}</span>
            <span className="text-xs text-muted-foreground">a month</span>
            {previousMonthly !== null && (
              <span className="mt-1 text-xs text-muted-foreground">
                Now {formatZAR(previousMonthly)} · {feeChangeText(price, previousMonthly, formatZAR)}
              </span>
            )}
            <span className="mt-3 border-t border-border pt-3 text-sm">
              {lead && <span className="mb-1.5 block text-xs text-muted-foreground">{lead}</span>}
              <span className="block space-y-1">
                {cardLines.map((line) => (
                  <span key={line} className="flex items-start gap-1.5">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                    <span>{line}</span>
                  </span>
                ))}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
