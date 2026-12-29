'use client';

import { useId } from 'react';
import { Check, Layers } from 'lucide-react';
import { AnimatedPrice } from '@/components/ui/AnimatedPrice';
import { cn, formatZAR } from '@/lib/utils';
import { BUILDER_COPY } from '@/config/packageBuilderCopy';

export function PriceFigure({ amount, countFrom }: { amount: number; countFrom?: number }) {
  return (
    <>
      <span aria-hidden className="flex items-baseline gap-1.5">
        <AnimatedPrice amount={amount} size="lg" countFrom={countFrom ?? undefined} />
        <span className="whitespace-nowrap text-xs text-muted-foreground">/month</span>
      </span>
      <span className="sr-only">{`${formatZAR(amount)} a month`}</span>
    </>
  );
}

export function deltaText(delta: number): string {
  if (delta === 0) return '';
  return `${formatZAR(Math.abs(delta))} ${delta > 0 ? 'more' : 'less'} than before`;
}

export interface PanelSection {
  id: string;
  title: string;
  state: 'done' | 'current' | 'waiting';
  /** What this part adds a month; not shown while it waits. */
  amount: number;
  lines: string[];
}

/** The price block as the progress indicator: one section per page, filled as the visitor gets there. */
export function FillingPanel({
  sections,
  soFar,
  delta,
  countFrom = 0,
}: {
  sections: PanelSection[];
  soFar: number;
  delta: number;
  /** Null: show the price at once, without counting up. */
  countFrom?: number | null;
}) {
  const titleId = useId();
  const complete = sections.every((s) => s.state !== 'waiting');
  const started = sections.some((s) => s.state !== 'waiting');
  return (
    <aside
      aria-labelledby={titleId}
      className="tier-in tier-card popular-card premium-glass relative rounded-2xl border-2 border-white/10 p-6"
    >
      <span aria-hidden className="tier-card-edge" />
      <div className="flex items-center gap-3.5">
        <span aria-hidden className="svc-icon tier-icon">
          <Layers className="h-5 w-5" />
        </span>
        <h3 id={titleId} className="text-xl font-semibold leading-tight tracking-tight">
          {BUILDER_COPY.panelTitle}
        </h3>
      </div>
      {started ? (
        <div className="mt-5">
          <p className="mb-1 text-sm text-muted-foreground">{complete ? BUILDER_COPY.fee : BUILDER_COPY.feeSoFar}</p>
          <PriceFigure amount={soFar} countFrom={countFrom ?? undefined} />
          <p aria-live="polite" className="mt-2 min-h-5 text-sm text-muted-foreground">
            {delta === 0 ? BUILDER_COPY.noVat : <span key={delta} className="switch-state text-foreground/85">{deltaText(delta)}</span>}
          </p>
        </div>
      ) : (
        <p className="mt-5 text-sm leading-relaxed text-muted-foreground">
          {BUILDER_COPY.panelEmpty}
        </p>
      )}
      <ol className="mt-4 border-t border-white/10 pt-5">
        {sections.map((s, i) => (
          <li key={s.id} aria-current={s.state === 'current' ? 'step' : undefined} className={cn('fill-section', `is-${s.state}`)}>
            <span aria-hidden className="fill-dot">
              {s.state === 'done' ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline justify-between gap-3 text-sm font-semibold">
                <span>
                  {s.title}
                  {s.state !== 'current' && (
                    <span className="sr-only">{s.state === 'done' ? ' (done)' : ' (still to come)'}</span>
                  )}
                </span>
                {s.state !== 'waiting' && s.amount > 0 && (
                  <span className="whitespace-nowrap font-medium tabular-nums">{formatZAR(s.amount)}</span>
                )}
              </p>
              {s.state !== 'waiting' && (
                <ul className="mt-1.5 space-y-1.5">
                  {s.lines.map((line) => (
                    <li key={line} className="fill-line">
                      {line}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </li>
        ))}
      </ol>
    </aside>
  );
}
