'use client';

import { useId } from 'react';
import { Check, Layers, Users } from 'lucide-react';
import { AnimatedPrice } from '@/components/ui/AnimatedPrice';
import { cn, formatZAR } from '@/lib/utils';
import { BUILDER_COPY, CORE_LINES } from '@/config/packageBuilderCopy';

export interface PackageLine {
  id: string;
  text: string;
  /** Belongs to the question on screen. */
  current: boolean;
}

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

/** The live package card, holding one package: the visitor's own, as they shape it. */
export function PackagePanel({
  price,
  delta,
  lines,
  payrollOnly,
  countFrom = 0,
}: {
  price: number;
  delta: number;
  lines: PackageLine[];
  payrollOnly: boolean;
  /** Null: show the price at once, without counting up. */
  countFrom?: number | null;
}) {
  const Icon = payrollOnly ? Users : Layers;
  const titleId = useId();
  return (
    <aside
      aria-labelledby={titleId}
      className="tier-in tier-card popular-card premium-glass relative rounded-2xl border-2 border-white/10 p-6"
    >
      <span aria-hidden className="tier-card-edge" />
      <div className="flex items-center gap-3.5">
        <span aria-hidden className="svc-icon tier-icon">
          <Icon className="h-5 w-5" />
        </span>
        <h3 id={titleId} className="text-xl font-semibold leading-tight tracking-tight">
          {BUILDER_COPY.panelTitle}
        </h3>
      </div>
      <div className="mt-5">
        <PriceFigure amount={price} countFrom={countFrom ?? undefined} />
        <p className="mt-2 text-sm text-muted-foreground">{BUILDER_COPY.noVat}</p>
        <p aria-live="polite" className="mt-1 min-h-5 text-sm text-foreground/85">
          <span key={delta} className="switch-state">
            {deltaText(delta)}
          </span>
        </p>
      </div>
      <div className="mt-4 border-t border-white/10 pt-5">
        <p className="mb-3 text-sm font-medium text-muted-foreground">{BUILDER_COPY.shaped}</p>
        <ul className="space-y-3">
          {lines.map((line) => (
            <li key={line.id + line.text} className={cn('package-line', line.current && 'is-current')}>
              <span className="svc-check" aria-hidden>
                <Check className="h-3 w-3" strokeWidth={3} />
              </span>
              <span>{line.text}</span>
            </li>
          ))}
        </ul>
        <p className="mb-3 mt-5 border-t border-white/10 pt-5 text-sm font-medium text-muted-foreground">
          {BUILDER_COPY.core}
        </p>
        <CoreList payrollOnly={payrollOnly} />
      </div>
    </aside>
  );
}

export function CoreList({ payrollOnly, className }: { payrollOnly: boolean; className?: string }) {
  return (
    <ul className={cn('space-y-3', className)}>
      {(CORE_LINES[payrollOnly ? 'payroll' : 'accounting'] as { text: string; detail?: string }[]).map(({ text, detail }) => (
        <li key={text} className="package-line">
          <span className="svc-check" aria-hidden>
            <Check className="h-3 w-3" strokeWidth={3} />
          </span>
          <span>
            {text}
            {detail && <span className="mt-0.5 block text-[0.8125rem] text-muted-foreground">{detail}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
