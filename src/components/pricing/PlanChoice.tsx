'use client';

import { useRef } from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PLAN_CHOICE_COPY } from '@/config/calculatorCopy';
import type { CalculatorPlan } from '@/types';

// The first screen of /pricing: a choice of two calculators, not a question
// (proposal-journey §1, Zjak 2026-11-30). Choosing a card moves straight on,
// like the Yes / No cards; the line under both is the way out for anything
// the calculator does not price (it replaces the old "No to both" screen).

const PLANS: CalculatorPlan[] = ['accounting', 'payroll'];

export function PlanChoice({
  value,
  onChoose,
}: {
  value: CalculatorPlan | null;
  onChoose: (plan: CalculatorPlan) => void;
}) {
  const copy = PLAN_CHOICE_COPY;
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  // Radiogroup pattern, as the Yes / No cards: one tab stop, arrows move focus.
  const tabStop = value === 'payroll' ? 1 : 0;
  function onKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    buttons.current[index === 0 ? 1 : 0]?.focus();
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h2 tabIndex={-1} data-step-heading className="text-xl sm:text-2xl font-semibold mb-1.5 text-balance outline-none">
          {copy.title}
        </h2>
        <p className="text-sm text-muted-foreground text-pretty">{copy.why}</p>
      </div>

      <div role="radiogroup" aria-label={copy.title} className="grid gap-3 sm:grid-cols-2 sm:gap-4">
        {PLANS.map((plan, index) => {
          const card = copy.plans[plan];
          const isSelected = value === plan;
          return (
            <button
              key={plan}
              ref={(el) => {
                buttons.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={isSelected}
              tabIndex={index === tabStop ? 0 : -1}
              onKeyDown={(e) => onKeyDown(e, index)}
              onClick={() => onChoose(plan)}
              className={cn(
                'service-card relative flex items-start gap-3 rounded-2xl border-2 p-5 text-left outline-none',
                'focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-offset-2',
                isSelected
                  ? 'is-selected border-primary bg-primary/10 backdrop-blur-md shadow-lg shadow-primary/10'
                  : 'border-border bg-card/40 backdrop-blur-md'
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                  isSelected ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'
                )}
              >
                {isSelected && <Check className="h-4 w-4" strokeWidth={2.5} />}
              </span>
              <span>
                <span className="block font-semibold">{card.title}</span>
                <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">{card.body}</span>
              </span>
            </button>
          );
        })}
      </div>

      <p className="text-center text-sm text-muted-foreground">
        {copy.other.lead}{' '}
        <Link href={copy.other.href} className="font-medium text-primary underline underline-offset-2">
          {copy.other.action}
        </Link>
      </p>
    </div>
  );
}
