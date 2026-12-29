'use client';

import { Minus, Plus } from 'lucide-react';
import type { ProposalOption } from '@/lib/proposalOptions';
import { extraToken, type ExtraOffer } from '@/lib/proposalThread';
import { CountUpZAR } from '@/components/proposal/CountUpZAR';
import { cn, formatZAR } from '@/lib/utils';

// The optional extras for the chosen package (redesign slice 3, Zjak
// 2026-12-02): one row each with a switch, a people stepper where the extra is
// per person, and the running total that counts to the new figure. Names and
// descriptions are the add-ons' own (tiers.ts, the scope wording); every price
// is the chosen package's snapshot price.
export function ProposalExtras({
  option,
  extras,
  fixedSlugs,
  tierName,
  ticks,
  monthly,
  onTicks,
  built = false,
}: {
  option: ProposalOption;
  extras: ExtraOffer[];
  /** Add-ons the package includes at no charge. */
  fixedSlugs: Set<string>;
  tierName: string;
  ticks: Record<string, number>;
  monthly: number;
  onTicks: (update: (t: Record<string, number>) => Record<string, number>) => void;
  /** A package built from parts: its own intro, and the price for one person shown beside the total. */
  built?: boolean;
}) {
  // The running total's label (copy approved by Zjak 2026-12-12): the package
  // and how many paid extras are on, "Pro + 1 extra".
  const paid = extras.filter((a) => (ticks[a.slug] ?? 0) > 0 && !fixedSlugs.has(a.slug)).length;
  const planLabel = paid ? `${tierName} + ${paid} extra${paid > 1 ? 's' : ''}` : tierName;
  const toggle = (slug: string) => onTicks((t) => ({ ...t, [slug]: (t[slug] ?? 0) > 0 ? 0 : 1 }));

  return (
    <div>
      <p className="mb-5 mt-1.5 text-base text-muted-foreground">
        {built
          ? 'Extras already switched on are in your price. Switch any on or off and your total changes. Prices are per month.'
          : 'Tick any you’d like. Prices are for the package you’ve chosen.'}
      </p>
      <ul className="overflow-hidden rounded-[18px] border border-border bg-card shadow-[var(--card-shadow)]">
        {extras.map((addon) => {
          const included = fixedSlugs.has(addon.slug);
          const count = ticks[addon.slug] ?? 0;
          const on = included || count > 0;
          const qty = Math.max(1, count);
          const price = option.addon_prices[extraToken(addon.slug, qty)] ?? 0;
          const nameId = `extra-${addon.slug}`;
          return (
            <li
              key={addon.slug}
              // The whole row toggles, except its stepper.
              onClick={(e) => {
                if (included || (e.target as HTMLElement).closest('[data-stop]')) return;
                toggle(addon.slug);
              }}
              className={cn(
                'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 border-t border-[var(--line)] px-4 py-4 transition-colors first:border-t-0 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:px-[18px]',
                included ? 'cursor-default' : 'cursor-pointer',
                on && !included && 'bg-primary/[0.04]',
              )}
            >
              <div className="min-w-0">
                <p id={nameId} className="text-[15.5px] font-semibold">
                  {addon.name}
                </p>
                <p className="mt-0.5 text-[13.5px] leading-relaxed text-muted-foreground">{addon.description}</p>
                {addon.unit && on && !included && (
                  <div
                    data-stop
                    className="mt-2.5 inline-flex items-center gap-0.5 rounded-[10px] border border-input bg-background"
                  >
                    <button
                      type="button"
                      aria-label={`Fewer ${addon.unit.plural}`}
                      disabled={qty <= 1}
                      onClick={() => onTicks((t) => ({ ...t, [addon.slug]: Math.max(1, qty - 1) }))}
                      className="grid h-[30px] w-[30px] cursor-pointer place-items-center rounded-[9px] outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-35"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[4.5rem] text-center text-[13.5px] tabular-nums" aria-live="polite">
                      {qty} {qty === 1 ? addon.unit.singular : addon.unit.plural}
                    </span>
                    <button
                      type="button"
                      aria-label={`More ${addon.unit.plural}`}
                      disabled={qty >= addon.unit.max}
                      onClick={() => onTicks((t) => ({ ...t, [addon.slug]: Math.min(addon.unit!.max, qty + 1) }))}
                      className="grid h-[30px] w-[30px] cursor-pointer place-items-center rounded-[9px] outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-35"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
              <span
                className={cn(
                  'col-start-1 row-start-2 whitespace-nowrap text-sm tabular-nums sm:col-start-auto sm:row-start-auto sm:text-[14.5px]',
                  included ? 'font-medium text-muted-foreground' : 'font-semibold',
                )}
              >
                {included
                  ? `Included in ${tierName}`
                  : built && addon.unit && !on
                    ? `${formatZAR(price)} a month for each person`
                    : formatZAR(price)}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-labelledby={nameId}
                disabled={included}
                onClick={(e) => {
                  e.stopPropagation();
                  toggle(addon.slug);
                }}
                className="proposal-switch col-start-2 row-span-2 row-start-1 sm:col-start-auto sm:row-span-1 sm:row-start-auto"
              />
            </li>
          );
        })}
      </ul>
      <div className="mt-3.5 flex items-baseline justify-between gap-3 px-1">
        <span className="text-[15px] text-muted-foreground">{planLabel}</span>
        <span>
          <CountUpZAR amount={monthly} className="text-xl font-bold tabular-nums" />
          <span className="text-[13px] font-medium text-muted-foreground"> a month</span>
        </span>
      </div>
    </div>
  );
}
