'use client';

import { useId, useState, type ReactNode } from 'react';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { cn, formatZAR } from '@/lib/utils';
import { mayReviewYearly, type CalculatorState } from '@/lib/calculatorPackage';
import type { PackageField } from '@/lib/packageSelections';
import { PRIORITY_SUPPORT_FOR_NEW_CLIENTS, type ReviewFrequency } from '@/config/packageParts';
import { BUILDER_COPY, QUESTION_COPY } from '@/config/packageBuilderCopy';
import { OptionSelect } from './BandSelect';
import { Segmented, Switch } from './Choices';
import { FeeCard } from './Fee';

const MAX_PERSONAL_TAX = 10;
const TAX_OPTIONS = Array.from({ length: MAX_PERSONAL_TAX + 1 }, (_, n) => ({
  value: String(n),
  label: n === 0 ? QUESTION_COPY.tax.none : `${n} ${n === 1 ? 'person' : 'people'}`,
}));

/**
 * One question, what it means behind its info icon, and the answer beside it.
 * `wide` answers go below the question on a phone.
 */
function Question({
  title,
  info,
  note,
  wide = false,
  children,
}: {
  title: string;
  info: readonly string[];
  /** Why the answer can't be given now. */
  note?: string;
  wide?: boolean;
  children: (ids: { title: string; note?: string }) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={cn('calc-question', wide && 'is-wide', note && 'is-locked')}>
      <div>
        <div className="flex items-center gap-2.5">
          <h2 id={`${id}-title`} className="calc-question-title">
            {title}
          </h2>
          <InfoTooltip label={`About: ${title}`} content={info.map((line) => <p key={line}>{line}</p>)} />
        </div>
        {note && (
          <p className="calc-question-note" id={`${id}-note`}>
            {note}
          </p>
        )}
      </div>
      <div className="calc-question-answer">{children({ title: `${id}-title`, note: note && `${id}-note` })}</div>
    </div>
  );
}

/** One question for each choice that changes the fee. `only` keeps the ones named (the overview's pop-up). */
export function PackageQuestions({
  state,
  only,
  onChange,
}: {
  state: CalculatorState;
  only?: readonly string[];
  /** `say`: read out before the new fee, when one answer changes what another can be. */
  onChange: (change: Partial<CalculatorState>, say?: string) => void;
}) {
  const asked = (name: PackageField) => !only || only.includes(name);
  const full = state.plan === 'accounting';
  const daily = state.processing === 'daily';
  const q = QUESTION_COPY;
  const reviews: ReviewFrequency[] = mayReviewYearly(state) ? ['yearly', 'quarterly', 'monthly'] : ['quarterly', 'monthly'];
  const taxTitle = q.tax.title[full ? 'accounting' : 'payroll'];

  return (
    <>
      {full && (
        <>
          {asked('review') && <Question title={q.review.title} info={q.review.info} wide>
            {(ids) => (
              <Segmented
                aria-labelledby={ids.title}
                options={reviews.map((value) => ({ value, label: q.review.options[value] }))}
                value={state.review}
                onChoose={(review) => onChange({ review })}
              />
            )}
          </Question>}
          {asked('bills') && <Question title={q.bills.title} info={q.bills.info}>
            {(ids) => (
              <Switch
                aria-labelledby={ids.title}
                on={state.supplierBills}
                onChange={(supplierBills) => onChange({ supplierBills })}
              />
            )}
          </Question>}
          {asked('books') && <Question title={q.books.title} info={q.books.info} wide>
            {(ids) => (
              <Segmented
                aria-labelledby={ids.title}
                options={[
                  { value: 'monthly', label: q.books.options.monthly },
                  { value: 'daily', label: q.books.options.daily },
                ]}
                value={state.processing}
                onChoose={(processing) => {
                  if (processing === state.processing) return;
                  onChange(
                    { processing },
                    processing === 'daily' ? q.pulse.available : state.kpiPulse ? q.pulse.removed : '',
                  );
                }}
              />
            )}
          </Question>}
          {asked('pulse') && <Question title={q.pulse.title} info={q.pulse.info} note={daily ? undefined : q.pulse.locked}>
            {(ids) => (
              <Switch
                aria-labelledby={ids.title}
                aria-describedby={ids.note}
                on={state.kpiPulse}
                locked={!daily}
                onChange={(kpiPulse) => onChange({ kpiPulse })}
              />
            )}
          </Question>}
        </>
      )}
      {PRIORITY_SUPPORT_FOR_NEW_CLIENTS && asked('priority') && (
        <Question title={q.priority.title} info={q.priority.info}>
          {(ids) => (
            <Switch
              aria-labelledby={ids.title}
              on={state.prioritySupport}
              onChange={(prioritySupport) => onChange({ prioritySupport })}
            />
          )}
        </Question>
      )}
      {asked('tax') && <Question title={taxTitle} info={q.tax.info(full)}>
        {(ids) => (
          <div className="w-32 sm:w-56">
            <OptionSelect
              aria-labelledby={ids.title}
              inDialog={!!only}
              options={TAX_OPTIONS}
              value={String(state.personalTaxPeople)}
              onChange={(n) => onChange({ personalTaxPeople: Number(n) })}
            />
          </div>
        )}
      </Question>}
    </>
  );
}

/** Page 3: the questions, and the fee itself. */
export function PackageStep({
  state,
  total,
  onChange,
  onBack,
  onNext,
}: {
  state: CalculatorState;
  total: number;
  onChange: (change: Partial<CalculatorState>) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const [note, setNote] = useState('');
  return (
    <div className="calc-layout">
      <div className="calc-panel">
        <PackageQuestions
          state={state}
          onChange={(part, say = '') => {
            setNote(say);
            onChange(part);
          }}
        />
      </div>
      <FeeCard total={total} onBack={onBack} onNext={onNext} />
      <p aria-live="polite" aria-atomic className="sr-only">
        {`${note} ${formatZAR(total)} ${BUILDER_COPY.perMonth}`.trim()}
      </p>
    </div>
  );
}
