'use client';

import { useRef, useState } from 'react';
import { Calculator, Check, Users, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PLAN_CHOICE_COPY } from '@/config/calculatorCopy';
import type { CalculatorPlan } from '@/types';
import { CalculatorProgress } from './CalculatorProgress';

// The first page of /pricing keeps this look (Zjak, 2026-12-31), from
// build-a-plan E4 (2026-12-02): a centred heading, a progress bar and large title-only tiles, no body text. A soft light follows the pointer; a
// tap ticks the tile, dims the other and moves on. Annual only will be a
// third tile (not built yet): the grid takes `is-three`.

const PLANS: { plan: CalculatorPlan; Icon: LucideIcon }[] = [
  { plan: 'accounting', Icon: Calculator },
  { plan: 'payroll', Icon: Users },
];

// Long enough to see the tick land before the screen changes (the mock-up).
const MOVE_ON_MS = 420;

export function PlanChoice({
  value,
  progress,
  onChoose,
}: {
  value: CalculatorPlan | null;
  /** 0 to 1: how far this page is through the calculator. */
  progress: number;
  onChoose: (plan: CalculatorPlan) => void;
}) {
  const copy = PLAN_CHOICE_COPY;
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  // The tile just tapped, ticked while the screen waits to move on.
  const [picked, setPicked] = useState<CalculatorPlan | null>(null);
  // The entrance animation's fill would pin transform and opacity, so it is
  // dropped once played and the dim and lift can run.
  const [entered, setEntered] = useState(false);
  const shown = picked ?? value;
  // Radiogroup pattern: one tab stop, arrows move focus.
  const tabStop = Math.max(0, PLANS.findIndex((p) => p.plan === shown));

  function choose(plan: CalculatorPlan) {
    if (picked) return;
    setPicked(plan);
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => onChoose(plan), reduced ? 0 : MOVE_ON_MS);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    buttons.current[(index + step + PLANS.length) % PLANS.length]?.focus();
  }

  return (
    <div className={cn('mx-auto', PLANS.length > 2 ? 'max-w-3xl' : 'max-w-2xl')}>
      <div className="mb-6 text-center">
        <h1 tabIndex={-1} data-step-heading className="text-2xl font-semibold tracking-tight outline-none sm:text-3xl">
          {copy.heading}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">{copy.intro}</p>
      </div>
      <CalculatorProgress value={progress} />

      <div role="radiogroup" aria-label={copy.title} className={cn('plan-grid', PLANS.length > 2 && 'is-three')}>
        {PLANS.map(({ plan, Icon }, index) => {
          const checked = shown === plan;
          return (
            <button
              key={plan}
              ref={(el) => {
                buttons.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={index === tabStop ? 0 : -1}
              onKeyDown={(e) => onKeyDown(e, index)}
              onClick={() => choose(plan)}
              onPointerMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
                e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
              }}
              onAnimationEnd={() => index === PLANS.length - 1 && setEntered(true)}
              style={entered ? undefined : { animationDelay: `${60 + index * 90}ms` }}
              className={cn('plan-tile premium-glass', !entered && 'tier-in', picked && !checked && 'is-dimmed')}
            >
              <span aria-hidden className="plan-glow" />
              <span aria-hidden className="svc-icon tier-icon plan-icon">
                <Icon className="h-6 w-6" strokeWidth={1.75} />
              </span>
              <span className="plan-title">{copy.plans[plan].title}</span>
              <span aria-hidden className="plan-tick">
                <Check className="h-3.5 w-3.5" strokeWidth={3} />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
