'use client';

import { useMemo, useState } from 'react';
import { Check, ChevronDown, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { comparisonRows, rowCovers, type MatrixRow } from '@/lib/tierComparison';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import type { Tier } from '@/types';

interface TierComparisonProps {
  tiers: Tier[];
  selectedServices: Set<string>;
  /** Start expanded (the package step opens it by default, tweaks round 1). */
  defaultOpen?: boolean;
}

// No price row: the cards above carry the prices, and the table says only
// what each package includes (Zjak, 2026-10-13).
export function TierComparison({
  tiers,
  selectedServices,
  defaultOpen = false,
}: TierComparisonProps) {
  const [open, setOpen] = useState(defaultOpen);

  const sortedTiers = useMemo(
    () => [...tiers].sort((a, b) => a.display_order - b.display_order),
    [tiers]
  );

  const rows = useMemo<MatrixRow[]>(() => comparisonRows(selectedServices), [selectedServices]);

  if (selectedServices.size === 0) return null;

  // A core service's parts and its "Not included" line sit under it, so they
  // share its stripe and indent (SARS & CIPC, Zjak 2026-12-06).
  const isChild = (row: MatrixRow) => row.kind === 'note' || (row.kind === 'tick' && row.sub === true);
  const stripes: number[] = [];
  rows.forEach((row, i) => stripes.push(i === 0 ? 0 : isChild(row) ? stripes[i - 1]! : stripes[i - 1]! + 1));

  // The row label: plain text with its tooltip.
  function label(row: MatrixRow) {
    return (
      <>
        {row.text}
        {row.tooltip.trim() !== '' && <InfoTooltip content={row.tooltip} />}
      </>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="tier-comparison-table"
        className="tier-compare-toggle w-full flex items-center justify-between gap-3 px-5 py-4 text-left focus:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        <div>
          <p className="font-semibold text-sm">See all packages side by side</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Compare what each package includes for your business.
          </p>
        </div>
        <ChevronDown
          className={cn(
            'h-4 w-4 shrink-0 text-muted-foreground transition-transform',
            open && 'rotate-180'
          )}
        />
      </button>

      {open && (
        <div id="tier-comparison-table" className="border-t border-border">
          {/* Phones: the same comparison as a real three-column grid (design
              review D6), not three stacked lists that repeat the cards. Each
              row's label sits above its three short cells (tick, dash or
              "Weekly"); every row is its own tbody so the label is a header
              for its cells. Fits 390 px without horizontal scroll. */}
          <table className="md:hidden w-full table-fixed text-xs">
            <thead className="bg-muted/30">
              <tr>
                {sortedTiers.map((t) => (
                  <th key={t.slug} scope="col" className="px-2 py-3 text-center font-semibold text-muted-foreground">
                    {t.name}
                  </th>
                ))}
              </tr>
            </thead>
            {rows.map((row) => (
              <tbody key={row.text} className={isChild(row) ? 'border-t border-border/30' : 'border-t border-border/60'}>
                <tr>
                  <th
                    scope="rowgroup"
                    colSpan={sortedTiers.length}
                    className={cn(
                      'px-5 text-left font-normal',
                      isChild(row) ? 'pl-9 pt-2 text-muted-foreground' : 'pt-3 pb-1 text-foreground',
                      row.kind === 'note' && 'pb-2.5 italic',
                    )}
                  >
                    {label(row)}
                  </th>
                </tr>
                {row.kind !== 'note' && (
                <tr>
                  {sortedTiers.map((t) => (
                    <td key={t.slug} className={cn('px-2 pt-1 text-center', isChild(row) ? 'pb-2' : 'pb-3')}>
                      {row.kind === 'value' ? (
                        <span className="font-medium">{row.values[t.slug] ?? '—'}</span>
                      ) : rowCovers(t.slug, row.lowestTier) ? (
                        <Check className="inline h-4 w-4 text-foreground/70" aria-label="Included" />
                      ) : (
                        <Minus className="inline h-3.5 w-3.5 text-muted-foreground/60" aria-label="Not included" />
                      )}
                    </td>
                  ))}
                </tr>
                )}
              </tbody>
            ))}
          </table>

          {/* Tablet/desktop: comparison table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/30">
                <tr>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-5 py-3">
                    What&apos;s included
                  </th>
                  {sortedTiers.map((t) => (
                    <th
                      key={t.slug}
                      className="text-center text-xs font-semibold px-3 py-3 text-muted-foreground"
                    >
                      {t.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr
                    key={row.text}
                    className={cn(
                      isChild(row) ? 'border-t border-border/30' : 'border-t border-border/60',
                      stripes[idx]! % 2 === 0 ? 'bg-transparent' : 'bg-muted/15'
                    )}
                  >
                    <td
                      colSpan={row.kind === 'note' ? sortedTiers.length + 1 : undefined}
                      className={cn(
                        'pr-5 text-xs sm:text-sm',
                        isChild(row) ? 'py-1.5 pl-10 text-muted-foreground' : 'py-2.5 pl-5',
                        row.kind === 'note' && 'pb-2.5 italic',
                      )}
                    >
                      {label(row)}
                    </td>
                    {row.kind !== 'note' && sortedTiers.map((t) => (
                      <td key={t.slug} className={cn('px-3 text-center', isChild(row) ? 'py-1.5' : 'py-2.5')}>
                        {row.kind === 'value' ? (
                          <span className="text-xs font-medium">{row.values[t.slug] ?? '—'}</span>
                        ) : rowCovers(t.slug, row.lowestTier) ? (
                          <Check className="inline h-4 w-4 text-foreground/70" aria-label="Included" />
                        ) : (
                          <Minus className="inline h-3.5 w-3.5 text-muted-foreground/60" aria-label="Not included" />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
