'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, CircleCheck, Minus } from 'lucide-react';
import { tierDisplayName } from '@/config/tiers';
import { comparisonRows, rowCovers } from '@/lib/tierComparison';
import { cn, formatZAR } from '@/lib/utils';

// "Compare every detail": the packages side by side, as wide as the cards
// (redesign, Zjak 2026-12-02). Rows come from tiers.ts (the same rows as
// /pricing); the chosen package's column is marked, and a column heading
// chooses that package.
export function PackageCompare({
  tiers,
  prices,
  services,
  chosenSlug,
  onChoose,
}: {
  tiers: string[];
  /** Each package's price as its card shows it. */
  prices: Record<string, number>;
  services: string[];
  chosenSlug: string | null;
  onChoose: (slug: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rows = useMemo(() => comparisonRows(new Set(services)), [services]);
  if (rows.length === 0) return null;

  return (
    <div className="mt-4">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="package-compare"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        Compare every detail
        <ChevronDown aria-hidden className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div
          id="package-compare"
          className="mt-4 overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--card-shadow)]"
        >
          <table className="w-full table-fixed border-collapse text-[12.5px] sm:text-[14.5px]">
            <colgroup>
              <col className="w-[30%] sm:w-[31%]" />
              {tiers.map((t) => (
                <col key={t} />
              ))}
            </colgroup>
            <thead>
              <tr className="border-b border-[var(--line)]">
                <th scope="col" className="sr-only">
                  What&apos;s included
                </th>
                {tiers.map((t) => (
                  <th
                    key={t}
                    scope="col"
                    className={cn(
                      'px-1.5 pb-3.5 pt-4 text-center font-semibold sm:px-5 sm:pb-4 sm:pt-5',
                      t === chosenSlug && 'bg-primary/[0.05] shadow-[inset_0_3px_0_var(--primary)]',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onChoose(t)}
                      aria-pressed={t === chosenSlug}
                      className="cursor-pointer rounded-md text-[13.5px] outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-base"
                    >
                      {tierDisplayName(t)}
                      <span className="mt-0.5 block text-[11.5px] font-medium text-muted-foreground tabular-nums sm:text-[13px]">
                        {formatZAR(prices[t] ?? 0)}
                      </span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => {
                // A core service's parts sit indented under it, with no line
                // between them; its "Not included" note spans the table
                // (SARS & CIPC, Zjak 2026-12-06).
                const sub = row.kind === 'tick' && row.sub === true;
                const next = rows[i + 1];
                const nextIsChild = next !== undefined && (next.kind === 'note' || (next.kind === 'tick' && next.sub === true));
                if (row.kind === 'note') {
                  // One cell across the table, so the chosen column's tint is
                  // painted as a band at that column's position (--c is the
                  // label column's width, as in the colgroup).
                  const k = chosenSlug ? tiers.indexOf(chosenSlug) : -1;
                  const n = tiers.length;
                  const edge = (j: number) => `calc(var(--c) + ${j} * (100% - var(--c)) / ${n})`;
                  const tint = 'color-mix(in oklab, var(--primary) 5%, transparent)';
                  return (
                    <tr key={row.text} className="border-b border-[var(--line)] last:border-b-0">
                      <td
                        colSpan={n + 1}
                        style={
                          k >= 0
                            ? {
                                backgroundImage: `linear-gradient(to right, transparent ${edge(k)}, ${tint} ${edge(k)}, ${tint} ${edge(k + 1)}, transparent ${edge(k + 1)})`,
                              }
                            : undefined
                        }
                        className="[--c:30%] sm:[--c:31%] pb-3 pl-7 pr-3.5 pt-1 text-left text-[11.5px] italic text-muted-foreground sm:pb-4 sm:pl-10 sm:pr-5 sm:text-[13px]"
                      >
                        {row.text}
                      </td>
                    </tr>
                  );
                }
                return (
                <tr key={row.text} className={cn(!nextIsChild && 'border-b border-[var(--line)] last:border-b-0')}>
                  <th
                    scope="row"
                    className={cn(
                      'text-left font-normal text-muted-foreground',
                      sub
                        ? 'py-1.5 pl-7 pr-1.5 text-[11.5px] sm:py-2 sm:pl-10 sm:pr-5 sm:text-[13px]'
                        : 'py-3 pl-3.5 pr-1.5 sm:px-5 sm:py-4',
                      !sub && nextIsChild && 'pb-1.5 sm:pb-2',
                    )}
                  >
                    {row.text}
                  </th>
                  {tiers.map((t) => (
                    <td
                      key={t}
                      className={cn(
                        'px-1.5 text-center sm:px-5',
                        sub ? 'py-1.5 sm:py-2' : 'py-3 sm:py-4',
                        !sub && nextIsChild && 'pb-1.5 sm:pb-2',
                        t === chosenSlug && 'bg-primary/[0.05] text-foreground',
                      )}
                    >
                      {row.kind === 'value' ? (
                        row.values[t] ?? '–'
                      ) : rowCovers(t, row.lowestTier) ? (
                        <CircleCheck
                          className={cn('inline text-primary', sub ? 'h-4 w-4 opacity-70' : 'h-[18px] w-[18px]')}
                          aria-label="Included"
                        />
                      ) : (
                        <Minus className="inline h-3.5 w-3.5 text-[var(--faint)]" aria-label="Not included" />
                      )}
                    </td>
                  ))}
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
