'use client';

import { Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import type { PricingAddon } from '@/config/tiers';
import type { ProposalOption } from '@/lib/proposalOptions';
import { extraToken } from '@/lib/proposalThread';
import { formatZAR } from '@/lib/utils';

// The optional extras for the chosen package, with the running total. Every
// price is the chosen package's snapshot price.
export function ProposalExtras({
  option,
  extras,
  fixedSlugs,
  tierName,
  ticks,
  monthly,
  onTicks,
}: {
  option: ProposalOption;
  extras: PricingAddon[];
  /** Add-ons the package includes at no charge. */
  fixedSlugs: Set<string>;
  tierName: string;
  ticks: Record<string, number>;
  monthly: number;
  onTicks: (update: (t: Record<string, number>) => Record<string, number>) => void;
}) {
  return (
    <div>
      <p className="mb-4 mt-1 text-base text-muted-foreground">
        Tick any you&rsquo;d like. Prices are for the package you&rsquo;ve chosen.
      </p>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {extras.map((addon) => {
          const included = fixedSlugs.has(addon.slug);
          const count = ticks[addon.slug] ?? 0;
          const on = included || count > 0;
          const qty = Math.max(1, count);
          const price = option.addon_prices[extraToken(addon.slug, qty)] ?? 0;
          const id = `extra-${addon.slug}`;
          return (
            <li key={addon.slug} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-4">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <Checkbox
                  id={id}
                  checked={on}
                  disabled={included}
                  onCheckedChange={(v) =>
                    onTicks((t) => ({ ...t, [addon.slug]: v === true ? Math.max(1, t[addon.slug] ?? 0) : 0 }))
                  }
                  className="mt-0.5"
                />
                <label htmlFor={id} className="min-w-0 cursor-pointer text-sm">
                  <span className="font-medium text-foreground">{addon.name}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{addon.description}</span>
                </label>
              </div>
              <div className="flex shrink-0 items-center justify-end gap-3 pl-7 sm:pl-0">
                {addon.unit && on && !included && (
                  <span className="inline-flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label={`Fewer ${addon.unit.plural}`}
                      disabled={qty <= 1}
                      onClick={() => onTicks((t) => ({ ...t, [addon.slug]: Math.max(1, qty - 1) }))}
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </Button>
                    <span className="min-w-[4.5rem] text-center text-sm tabular-nums" aria-live="polite">
                      {qty} {qty === 1 ? addon.unit.singular : addon.unit.plural}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label={`More ${addon.unit.plural}`}
                      disabled={qty >= addon.unit.max}
                      onClick={() => onTicks((t) => ({ ...t, [addon.slug]: Math.min(addon.unit!.max, qty + 1) }))}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </Button>
                  </span>
                )}
                <span className="whitespace-nowrap text-sm font-medium tabular-nums">
                  {included ? `Included in ${tierName}` : formatZAR(price)}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex items-baseline justify-between gap-3 px-1">
        <span className="font-semibold">Your monthly total</span>
        <span className="text-xl font-bold tabular-nums">{formatZAR(monthly)}</span>
      </div>
    </div>
  );
}
