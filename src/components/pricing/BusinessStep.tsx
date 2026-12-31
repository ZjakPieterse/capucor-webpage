'use client';

import { useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BUSINESS_FIELD_COPY, PLAN_CHOICE_COPY } from '@/config/calculatorCopy';
import { BUILDER_COPY } from '@/config/packageBuilderCopy';
import { hasPayroll, missingAnswers, type BusinessField, type CalculatorState } from '@/lib/calculatorPackage';
import type { Bracket } from '@/types';
import { BandSelect } from './builder/BandSelect';
import { YesNo } from './builder/ChoiceTiles';
import { StepHeading } from './builder/StepHeading';

const BANDS = {
  revenue: { slug: 'accounting', key: 'revenueOrdinal' },
  transactions: { slug: 'bookkeeping', key: 'transactionsOrdinal' },
  employees: { slug: 'payroll', key: 'employeesOrdinal' },
} as const;

/** Page 2: the questions the price needs, and nothing else. Payroll only asks the headcount alone. */
export function BusinessStep({
  state,
  brackets,
  onChange,
  onBack,
  onNext,
}: {
  state: CalculatorState;
  brackets: Bracket[];
  onChange: (change: Partial<CalculatorState>) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  // Nothing turns red before the visitor has tried to go on.
  const [tried, setTried] = useState(false);
  const missing = missingAnswers(state);
  const bad = (field: BusinessField) => tried && missing.includes(field);

  function next() {
    if (missing.length === 0) return onNext();
    setTried(true);
    const first = root.current?.querySelector<HTMLElement>(`[data-field="${missing[0]}"]`);
    first?.focus();
  }

  const band = (field: keyof typeof BANDS) => {
    const { slug, key } = BANDS[field];
    return (
      <div>
        <span id={`${field}-label`} className="mb-2 block font-medium">
          {BUSINESS_FIELD_COPY[field]}
        </span>
        <BandSelect
          slug={slug}
          brackets={brackets}
          value={state[key]}
          error={bad(field)}
          onChange={(ordinal) => onChange({ [key]: ordinal })}
          data-field={field}
          aria-labelledby={`${field}-label`}
          aria-describedby={bad(field) ? `${field}-error` : undefined}
        />
        {bad(field) && (
          <p id={`${field}-error`} className="mt-1.5 text-sm text-destructive">
            {BUSINESS_FIELD_COPY.chooseOne}
          </p>
        )}
      </div>
    );
  };
  const yesNo = (field: 'vat' | 'invoicing' | 'payroll') => (
    <YesNo
      id={field}
      question={BUSINESS_FIELD_COPY[field]}
      value={state[field]}
      error={bad(field) ? BUSINESS_FIELD_COPY.chooseYesNo : undefined}
      onChoose={(answer) => onChange({ [field]: answer })}
    />
  );

  return (
    <div ref={root} className="mx-auto max-w-2xl">
      <StepHeading title={BUSINESS_FIELD_COPY.title} intro={BUSINESS_FIELD_COPY.intro} />
      <p className="calc-recap">
        <span>{PLAN_CHOICE_COPY.plans[state.plan ?? 'accounting'].title}</span>
        <button type="button" onClick={onBack} className="calc-link">
          {BUILDER_COPY.change}
        </button>
      </p>
      <div className="mt-6 space-y-7">
        {state.plan === 'accounting' && (
          <>
            {band('revenue')}
            {band('transactions')}
            {yesNo('vat')}
            {yesNo('invoicing')}
            {yesNo('payroll')}
          </>
        )}
        {hasPayroll(state) && band('employees')}
      </div>
      <Button size="lg" onClick={next} className="gradient-cta mt-8 w-full gap-2">
        <span className="relative z-[2] inline-flex items-center gap-2">
          {BUILDER_COPY.seePrice} <ArrowRight aria-hidden />
        </span>
      </Button>
    </div>
  );
}
