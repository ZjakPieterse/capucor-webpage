'use client';

import { useRef, useState, type ReactNode } from 'react';
import { BUSINESS_FIELD_COPY } from '@/config/calculatorCopy';
import { BUILDER_COPY } from '@/config/packageBuilderCopy';
import { hasPayroll, missingAnswers, type BusinessField, type CalculatorState } from '@/lib/calculatorPackage';
import type { Bracket } from '@/types';
import { BandSelect } from './builder/BandSelect';
import { Segmented } from './builder/Choices';
import { StepActions } from './builder/StepActions';

const BANDS = {
  revenue: { slug: 'accounting', key: 'revenueOrdinal' },
  transactions: { slug: 'bookkeeping', key: 'transactionsOrdinal' },
  employees: { slug: 'payroll', key: 'employeesOrdinal' },
} as const;

const YES_NO = [
  { value: true, label: 'Yes' },
  { value: false, label: 'No' },
];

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

  /** The label left, its control right, and what is missing below. */
  const field = (
    name: BusinessField,
    control: (props: {
      error: boolean;
      'aria-labelledby': string;
      'aria-describedby'?: string;
    }) => ReactNode,
  ) => {
    const error = bad(name);
    return (
      <div key={name} className="calc-field">
        <span id={`${name}-label`} className="font-medium leading-snug">
          {BUSINESS_FIELD_COPY[name]}
        </span>
        <div>
          {control({
            error,
            'aria-labelledby': `${name}-label`,
            'aria-describedby': error ? `${name}-error` : undefined,
          })}
          {error && (
            <p id={`${name}-error`} className="mt-1.5 text-sm text-destructive">
              {name === 'vat' || name === 'payroll' ? BUSINESS_FIELD_COPY.chooseYesNo : BUSINESS_FIELD_COPY.chooseOne}
            </p>
          )}
        </div>
      </div>
    );
  };
  const band = (name: keyof typeof BANDS) => {
    const { slug, key } = BANDS[name];
    return field(name, (props) => (
      <BandSelect
        {...props}
        slug={slug}
        brackets={brackets}
        value={state[key]}
        onChange={(ordinal) => onChange({ [key]: ordinal })}
        data-field={name}
      />
    ));
  };
  const yesNo = (name: 'vat' | 'payroll') =>
    field(name, (props) => (
      <Segmented
        {...props}
        options={YES_NO}
        value={state[name]}
        onChoose={(answer) => onChange({ [name]: answer })}
        field={name}
      />
    ));

  return (
    <div ref={root}>
      <div className="calc-panel">
        {state.plan === 'accounting' && (
          <>
            {band('revenue')}
            {band('transactions')}
            {yesNo('vat')}
            {yesNo('payroll')}
          </>
        )}
        {hasPayroll(state) && band('employees')}
      </div>
      <StepActions back={BUILDER_COPY.back} onBack={onBack} next={BUILDER_COPY.seePrice} onNext={next} />
    </div>
  );
}
