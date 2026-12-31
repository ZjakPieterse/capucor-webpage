import { ChevronRight } from 'lucide-react';
import { PLAN_CHOICE_COPY } from '@/config/calculatorCopy';
import type { IconName } from '@/lib/packagePlain';
import type { CalculatorPlan } from '@/types';
import { CalcIcon } from './builder/CalcIcon';
import { StepHeading } from './builder/StepHeading';

const PLANS: { plan: CalculatorPlan; icon: IconName }[] = [
  { plan: 'accounting', icon: 'calculator' },
  { plan: 'payroll', icon: 'people' },
];

/** Page 1: what the visitor needs. A tap goes straight on (Zjak, 2026-12-31). */
export function PlanChoice({
  value,
  onChoose,
}: {
  value: CalculatorPlan | null;
  onChoose: (plan: CalculatorPlan) => void;
}) {
  return (
    <div className="mx-auto max-w-2xl">
      <StepHeading title={PLAN_CHOICE_COPY.title} intro={PLAN_CHOICE_COPY.intro} />
      <div className="mt-6 grid gap-3">
        {PLANS.map(({ plan, icon }) => (
          <button
            key={plan}
            type="button"
            aria-current={value === plan || undefined}
            onClick={() => onChoose(plan)}
            className="calc-tile is-link"
          >
            <CalcIcon name={icon} />
            <span className="min-w-0 flex-1">
              <span className="block text-h4 font-semibold">{PLAN_CHOICE_COPY.plans[plan].title}</span>
              <span className="calc-tile-body">{PLAN_CHOICE_COPY.plans[plan].body}</span>
            </span>
            <ChevronRight aria-hidden className="h-5 w-5 shrink-0 self-center text-primary" />
          </button>
        ))}
      </div>
    </div>
  );
}
