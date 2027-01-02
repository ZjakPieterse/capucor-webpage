'use client';

import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { mayReviewYearly, type CalculatorState } from '@/lib/calculatorPackage';
import { serviceGroups, type PackageBands } from '@/lib/packagePlain';
import { PRIORITY_SUPPORT_FOR_NEW_CLIENTS, type ReviewFrequency } from '@/config/packageParts';
import { BUILDER_COPY, PACKAGE_COPY, QUESTION_COPY } from '@/config/packageBuilderCopy';
import { OptionSelect } from './BandSelect';
import { Segmented, Switch } from './Choices';
import { PriceFigure } from './PriceFigure';
import { StepActions } from './StepActions';

const MAX_PERSONAL_TAX = 10;
const TAX_OPTIONS = Array.from({ length: MAX_PERSONAL_TAX + 1 }, (_, n) => ({
  value: String(n),
  label: n === 0 ? QUESTION_COPY.tax.none : `${n} ${n === 1 ? 'person' : 'people'}`,
}));

/**
 * One question: the answer beside it, and what it means behind "Read more",
 * which stays open while the answer changes. `wide` answers go below the
 * question on a phone.
 */
function Question({
  title,
  more,
  note,
  wide = false,
  children,
}: {
  title: string;
  more: readonly string[];
  /** Why the answer can't be given now. */
  note?: string;
  wide?: boolean;
  children: (ids: { title: string; note?: string }) => ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className={cn('calc-question', wide && 'is-wide', note && 'is-locked')}>
      <h2 id={`${id}-title`} className="calc-question-title">
        {title}
      </h2>
      <div className="calc-question-answer">{children({ title: `${id}-title`, note: note && `${id}-note` })}</div>
      <div className="calc-question-help">
        {note && <span id={`${id}-note`}>{note}</span>}
        <button
          type="button"
          id={`${id}-more`}
          aria-labelledby={`${id}-more ${id}-title`}
          aria-expanded={open}
          aria-controls={`${id}-text`}
          onClick={() => setOpen((v) => !v)}
          className="calc-more"
        >
          {open ? BUILDER_COPY.showLess : BUILDER_COPY.readMore}
          <ChevronDown aria-hidden className="calc-chevron h-3.5 w-3.5" />
        </button>
      </div>
      <div id={`${id}-text`} hidden={!open} className="calc-question-text">
        {more.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </div>
  );
}

/** Page 3: the fee, and one question for each choice that changes it. */
export function PackageStep({
  state,
  bands,
  total,
  onChange,
  onBack,
  onNext,
}: {
  state: CalculatorState;
  bands: PackageBands;
  total: number;
  onChange: (change: Partial<CalculatorState>) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  // Read out before the new fee when one answer changes what another can be.
  const [note, setNote] = useState('');
  const change = (part: Partial<CalculatorState>, say = '') => {
    setNote(say);
    onChange(part);
  };
  const full = state.plan === 'accounting';
  const daily = state.processing === 'daily';
  const q = QUESTION_COPY;
  const reviews: ReviewFrequency[] = mayReviewYearly(state) ? ['yearly', 'quarterly', 'monthly'] : ['quarterly', 'monthly'];
  const taxTitle = q.tax.title[full ? 'accounting' : 'payroll'];

  return (
    <div>
      <div className="calc-fee">
        <PriceFigure amount={total} note={note} />
      </div>
      <p className="calc-fee-note">
        {full && (
          <>
            {BUILDER_COPY.xero}
            <span aria-hidden className="mx-2.5">
              ·
            </span>
          </>
        )}
        {BUILDER_COPY.noVat}
      </p>

      <div className="calc-panel">
        {full && (
          <>
            <Question title={q.review.title} more={q.review.more(state.review)} wide>
              {(ids) => (
                <Segmented
                  aria-labelledby={ids.title}
                  options={reviews.map((value) => ({ value, label: q.review.options[value] }))}
                  value={state.review}
                  onChoose={(review) => change({ review })}
                />
              )}
            </Question>
            <Question title={q.books.title} more={q.books.more(daily, bands.transactions)} wide>
              {(ids) => (
                <Segmented
                  aria-labelledby={ids.title}
                  uneven
                  options={[
                    { value: 'monthly', label: q.books.options.monthly },
                    { value: 'daily', label: q.books.options.daily },
                  ]}
                  value={state.processing}
                  onChoose={(processing) => {
                    if (processing === state.processing) return;
                    change(
                      { processing },
                      processing === 'daily' ? q.pulse.available : state.kpiPulse ? q.pulse.removed : '',
                    );
                  }}
                />
              )}
            </Question>
            <Question title={q.pulse.title} more={q.pulse.more(daily)} note={daily ? undefined : q.pulse.locked}>
              {(ids) => (
                <Switch
                  aria-labelledby={ids.title}
                  aria-describedby={ids.note}
                  on={state.kpiPulse}
                  locked={!daily}
                  onChange={(kpiPulse) => change({ kpiPulse })}
                />
              )}
            </Question>
            <Question title={q.bills.title} more={q.bills.more}>
              {(ids) => (
                <Switch
                  aria-labelledby={ids.title}
                  on={state.supplierBills}
                  onChange={(supplierBills) => change({ supplierBills })}
                />
              )}
            </Question>
          </>
        )}
        {PRIORITY_SUPPORT_FOR_NEW_CLIENTS && (
          <Question title={q.priority.title} more={q.priority.more}>
            {(ids) => (
              <Switch
                aria-labelledby={ids.title}
                on={state.prioritySupport}
                onChange={(prioritySupport) => change({ prioritySupport })}
              />
            )}
          </Question>
        )}
        <Question title={taxTitle} more={q.tax.more(full)}>
          {(ids) => (
            <div className="w-32 sm:w-40">
              <OptionSelect
                aria-labelledby={ids.title}
                options={TAX_OPTIONS}
                value={String(state.personalTaxPeople)}
                onChange={(n) => change({ personalTaxPeople: Number(n) })}
              />
            </div>
          )}
        </Question>
      </div>

      <Included state={state} bands={bands} />
      <StepActions back={BUILDER_COPY.editBusiness} onBack={onBack} next={BUILDER_COPY.next} onNext={onNext} />
    </div>
  );
}

/** The same rows as the overview on the next page, by name and rhythm only. */
function Included({ state, bands }: { state: CalculatorState; bands: PackageBands }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)} className="calc-more is-centred">
        {PACKAGE_COPY.included}
        <ChevronDown aria-hidden className="calc-chevron h-4 w-4" />
      </button>
      <div id={id} hidden={!open} className="calc-panel calc-included">
        {serviceGroups(state, bands).map((group) => (
          <section key={group.id}>
            <h2>{group.title}</h2>
            <dl>
              {group.rows.map((row) => (
                <div key={row.title}>
                  <dt>{row.title}</dt>
                  <dd>{row.when}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <p>{PACKAGE_COPY.includedNext}</p>
      </div>
    </div>
  );
}
