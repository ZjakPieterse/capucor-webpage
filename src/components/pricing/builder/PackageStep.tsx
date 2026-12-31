'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Check, ChevronDown, Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { glideToY } from '@/lib/pageScroll';
import { hasPayroll, mayReviewYearly, type CalculatorState } from '@/lib/calculatorPackage';
import { includedItems, type IconName, type ServiceCard } from '@/lib/packagePlain';
import { PRIORITY_SUPPORT_FOR_NEW_CLIENTS } from '@/config/packageParts';
import {
  BOOKS_COPY,
  BUILDER_COPY,
  PACKAGE_COPY,
  PAYROLL_COPY,
  PULSE_COPY,
  REVIEW_COPY,
  SUPPLIERS_COPY,
  SUPPORT_COPY,
} from '@/config/packageBuilderCopy';
import type { Bracket } from '@/types';
import { BandSelect, bandLabel } from './BandSelect';
import { CalcIcon, ICONS } from './CalcIcon';
import { ChoiceTiles, SwitchTile } from './ChoiceTiles';
import { Fold, PlainList } from './Fold';
import { PriceFigure } from './PriceFigure';
import { StepHeading } from './StepHeading';

const MAX_PERSONAL_TAX = 10;

const list = (parts: string[]) =>
  parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : (parts[0] ?? '');
const only = <T,>(items: (T | false)[]): T[] => items.filter((x): x is T => x !== false);

interface Invite {
  icon: IconName;
  benefit: string;
  name: string;
  /** Which question of the card it opens at. */
  question: number;
}
interface Card {
  id: ServiceCard;
  icon: IconName;
  title: string;
  now: string;
  /** Nothing to add to this service: the card offers a look inside instead. */
  extras: Invite[] | null;
  questions: ReactNode;
}
/** The one open card. A question number means it was opened from an invitation. */
interface Open {
  id: ServiceCard;
  question: number | null;
  showIncluded: boolean;
}

/** A question inside a card. It takes focus when its invitation is tapped. */
function Question({ title, intro, titleId, children }: { title: string; intro?: string; titleId?: string; children: ReactNode }) {
  return (
    <div tabIndex={-1} data-question className="calc-question">
      <h3 id={titleId} className="text-h4 font-semibold">
        {title}
      </h3>
      {intro && <p className="mt-1 text-[0.9375rem] leading-relaxed text-muted-foreground">{intro}</p>}
      {children}
    </div>
  );
}

/** Page 3: the full price, and one card per service with its choices inside (Zjak, 2026-12-31). */
export function PackageStep({
  state,
  brackets,
  total,
  onChange,
  onBack,
  onNext,
}: {
  state: CalculatorState;
  brackets: Bracket[];
  total: number;
  onChange: (change: Partial<CalculatorState>) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Open | null>(null);

  const full = state.plan === 'accounting';
  const pays = hasPayroll(state);
  const staff = bandLabel(brackets, 'payroll', state.employeesOrdinal);
  const daily = state.processing === 'daily';

  // Opening a card closes the one above it, so the page is put right once the
  // new layout is there.
  useEffect(() => {
    if (!open || !root.current) return;
    const card = root.current.querySelector<HTMLElement>(`[data-card="${open.id}"]`);
    if (!card) return;
    const bar = root.current.querySelector<HTMLElement>('.calc-price')!;
    const phone = window.matchMedia('(max-width: 1023px)').matches;
    // The site header (64 px), and on a phone the price under it.
    const clear = 64 + (phone ? bar.offsetHeight : 0) + 16;
    const toTop = (el: HTMLElement) => glideToY(window.scrollY + el.getBoundingClientRect().top - clear);
    if (open.question === null) {
      const { top } = card.getBoundingClientRect();
      if (top < clear || top > window.innerHeight / 2) toTop(card);
      return;
    }
    const question = card.querySelectorAll<HTMLElement>('[data-question]')[open.question];
    question?.focus({ preventScroll: true });
    toTop(open.question === 0 || !question ? card : question);
  }, [open]);

  const review = only<'yearly' | 'quarterly' | 'monthly'>([mayReviewYearly(state) && 'yearly', 'quarterly', 'monthly']);
  const reviewIcons = { yearly: 'flag', quarterly: 'compass', monthly: 'trend' } as const;
  const reviewed = { yearly: 'once a year', quarterly: 'every three months', monthly: 'every month' }[state.review];
  const people = state.personalTaxPeople;

  const cards: Card[] = only<Card>([
    full && {
      id: 'accounting',
      icon: 'calculator',
      title: 'Accounting and tax',
      now: `Your tax and yearly statements, and a business review ${reviewed}`,
      extras: only<Invite>([state.review !== 'monthly' && { icon: 'trend', ...REVIEW_COPY.invite, question: 0 }]),
      questions: (
        <Question title={REVIEW_COPY.title} intro={REVIEW_COPY.intro}>
          <ChoiceTiles
            label={REVIEW_COPY.title}
            value={state.review}
            onChoose={(value) => onChange({ review: value })}
            tiles={review.map((value) => ({ value, icon: reviewIcons[value], ...REVIEW_COPY.options[value] }))}
          />
        </Question>
      ),
    },
    full && {
      id: 'bookkeeping',
      icon: 'books',
      title: 'Bookkeeping',
      now: `Your books updated every ${daily ? 'working day' : 'month'}${[
        list(
          only<string>([
            state.invoicing === true && 'customer invoicing',
            state.supplierBills && 'supplier bills',
            state.kpiPulse && 'a weekly KPI pulse',
          ]),
        ),
      ]
        .filter(Boolean)
        .map((x) => `, with ${x}`)
        .join('')}`,
      extras: only<Invite>([
        !daily && { icon: 'sun', ...BOOKS_COPY.invite, question: 0 },
        daily && !state.kpiPulse && { icon: 'pulse', ...PULSE_COPY.invite, question: 0 },
        !state.supplierBills && { icon: 'bill', ...SUPPLIERS_COPY.invite, question: 1 },
      ]),
      questions: (
        <>
          <Question title={BOOKS_COPY.title} intro={BOOKS_COPY.intro}>
            <ChoiceTiles
              label={BOOKS_COPY.title}
              value={state.processing}
              onChoose={(value) => onChange({ processing: value })}
              tiles={[
                { value: 'monthly', icon: 'calendar', ...BOOKS_COPY.options.monthly },
                { value: 'daily', icon: 'sun', ...BOOKS_COPY.options.daily },
              ]}
            />
            <div className="calc-nested">
              <SwitchTile
                title={PULSE_COPY.title}
                body={daily ? PULSE_COPY.body : PULSE_COPY.locked}
                icon="pulse"
                on={state.kpiPulse}
                locked={!daily}
                onChange={(kpiPulse) => onChange({ kpiPulse })}
              />
            </div>
          </Question>
          <Question title={SUPPLIERS_COPY.question}>
            <div className="mt-3.5">
              <SwitchTile
                title={SUPPLIERS_COPY.title}
                body={SUPPLIERS_COPY.body}
                icon="bill"
                on={state.supplierBills}
                onChange={(supplierBills) => onChange({ supplierBills })}
              />
            </div>
          </Question>
        </>
      ),
    },
    {
      id: 'payroll',
      icon: 'people',
      title: 'Payroll',
      now: pays ? `Payslips for ${staff}, however often you pay them` : PACKAGE_COPY.noPayroll,
      extras: pays ? null : [{ icon: 'people', ...PAYROLL_COPY.invite, question: 0 }],
      questions: (
        <Question
          title={PAYROLL_COPY.question}
          titleId="payroll-question"
          intro={pays ? PAYROLL_COPY.body : PAYROLL_COPY.add}
        >
          <div className="mt-3.5">
            <BandSelect
              slug="payroll"
              brackets={brackets}
              value={pays ? state.employeesOrdinal : undefined}
              none={full ? PAYROLL_COPY.none : undefined}
              aria-labelledby="payroll-question"
              onChange={(employeesOrdinal) =>
                onChange(full ? { employeesOrdinal, payroll: employeesOrdinal !== undefined } : { employeesOrdinal })
              }
            />
          </div>
        </Question>
      ),
    },
    {
      id: 'support',
      icon: 'help',
      title: 'Help when you need it',
      now: list(
        only<string>([
          state.prioritySupport ? 'Email support' : 'Email answers within 2 business days',
          state.prioritySupport && 'same-day replies on WhatsApp',
          people > 0 && `${people} personal tax ${people === 1 ? 'return' : 'returns'}`,
        ]),
      ),
      extras: only<Invite>([
        PRIORITY_SUPPORT_FOR_NEW_CLIENTS &&
          !state.prioritySupport && { icon: 'chat', ...SUPPORT_COPY.priority.invite, question: 0 },
        (state.prioritySupport || !PRIORITY_SUPPORT_FOR_NEW_CLIENTS) &&
          people === 0 && {
            icon: 'person',
            ...SUPPORT_COPY.tax.invite,
            question: PRIORITY_SUPPORT_FOR_NEW_CLIENTS ? 1 : 0,
          },
      ]),
      questions: (
        <>
          {PRIORITY_SUPPORT_FOR_NEW_CLIENTS && (
            <Question title={SUPPORT_COPY.priority.question} intro={SUPPORT_COPY.priority.intro}>
              <div className="mt-3.5">
                <SwitchTile
                  title={SUPPORT_COPY.priority.title}
                  body={SUPPORT_COPY.priority.body}
                  icon="chat"
                  on={state.prioritySupport}
                  onChange={(prioritySupport) => onChange({ prioritySupport })}
                />
              </div>
            </Question>
          )}
          <Question
            title={SUPPORT_COPY.tax.question}
            intro={full ? `${SUPPORT_COPY.tax.body} ${SUPPORT_COPY.tax.own}` : SUPPORT_COPY.tax.body}
          >
            <div className="mt-3.5 flex items-center gap-2.5">
              <Button
                variant="outline"
                size="icon-lg"
                aria-label="One person fewer"
                aria-disabled={people === 0 || undefined}
                onClick={() => onChange({ personalTaxPeople: Math.max(0, people - 1) })}
              >
                <Minus aria-hidden />
              </Button>
              <output className="min-w-28 text-center font-medium">
                {people === 0 ? 'None' : `${people} ${people === 1 ? 'person' : 'people'}`}
              </output>
              <Button
                variant="outline"
                size="icon-lg"
                aria-label="One person more"
                aria-disabled={people === MAX_PERSONAL_TAX || undefined}
                onClick={() => onChange({ personalTaxPeople: Math.min(MAX_PERSONAL_TAX, people + 1) })}
              >
                <Plus aria-hidden />
              </Button>
            </div>
          </Question>
        </>
      ),
    },
  ]);

  const answers = only<string>([
    full && bandLabel(brackets, 'accounting', state.revenueOrdinal),
    full && bandLabel(brackets, 'bookkeeping', state.transactionsOrdinal),
    full && (state.vat ? 'VAT registered' : 'Not VAT registered'),
    full && state.invoicing === true && 'Invoices from Xero',
    pays && staff,
  ]);

  return (
    <div ref={root}>
      <StepHeading title={PACKAGE_COPY.title} intro={PACKAGE_COPY.intro} />
      <p className="calc-recap">
        <span>{answers.join(' · ')}</span>
        <button type="button" onClick={onBack} className="calc-link">
          {BUILDER_COPY.changeAnswers}
        </button>
      </p>

      <div className="calc-columns">
        <aside aria-label="Your price" className="calc-price">
          <div>
            <p className="text-sm text-foreground/80">{BUILDER_COPY.fee}</p>
            <div aria-live="polite" aria-atomic className="calc-price-figure">
              <PriceFigure amount={total} />
            </div>
            <p className="text-sm text-foreground/80">{BUILDER_COPY.noVat}</p>
          </div>
          <ul className="calc-price-list">
            {cards
              .filter((c) => c.id !== 'payroll' || pays)
              .map((c) => (
                <li key={c.id}>
                  <Check aria-hidden className="mt-1 h-4 w-4 shrink-0" strokeWidth={2.5} />
                  {c.title}
                </li>
              ))}
          </ul>
          <Button size="lg" onClick={onNext} className="gradient-cta calc-price-next gap-2">
            <span className="relative z-[2] inline-flex items-center gap-2">
              {BUILDER_COPY.next} <ArrowRight aria-hidden />
            </span>
          </Button>
        </aside>

        <div className="space-y-3.5">
          {cards.map((card) => {
            const isOpen = open?.id === card.id;
            const show = (question: number, showIncluded = false) => setOpen({ id: card.id, question, showIncluded });
            return (
              <section key={card.id} data-card={card.id} className="calc-card">
                <h2>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`choices-${card.id}`}
                    onClick={() => setOpen(isOpen ? null : { id: card.id, question: null, showIncluded: false })}
                    className="calc-card-head"
                  >
                    <CalcIcon name={card.icon} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-lg font-semibold leading-snug">{card.title}</span>
                      <span className="mt-1 block text-[0.9375rem] leading-normal text-foreground/90">{card.now}</span>
                    </span>
                    <ChevronDown aria-hidden className="calc-chevron mt-2.5 h-5 w-5" />
                  </button>
                </h2>
                {!isOpen && (
                  <div className="grid gap-2 px-4 pb-4 sm:px-5 sm:pb-5">
                    {card.extras === null ? (
                      <button type="button" onClick={() => show(0, true)} className="calc-link calc-card-link">
                        {PACKAGE_COPY.included}
                      </button>
                    ) : card.extras.length === 0 ? (
                      <button type="button" onClick={() => show(0)} className="calc-link calc-card-link">
                        {PACKAGE_COPY.changeChoices}
                      </button>
                    ) : (
                      <>
                        <p className="text-[0.8125rem] font-medium text-muted-foreground">{PACKAGE_COPY.extras}</p>
                        {card.extras.map((x) => {
                          const Icon = ICONS[x.icon];
                          return (
                            <button key={x.name} type="button" onClick={() => show(x.question)} className="calc-invite">
                              <Icon aria-hidden className="h-5 w-5 shrink-0" strokeWidth={1.75} />
                              <span className="min-w-0">
                                <span className="block font-semibold leading-snug">{x.benefit}</span>
                                <span className="calc-invite-name">{x.name}</span>
                              </span>
                            </button>
                          );
                        })}
                      </>
                    )}
                  </div>
                )}
                <div id={`choices-${card.id}`} hidden={!isOpen} className={cn(isOpen && 'px-4 pb-2 sm:px-5')}>
                  {isOpen && (
                    <>
                      {card.questions}
                      <Fold title={PACKAGE_COPY.included} startOpen={open.showIncluded}>
                        <PlainList items={includedItems(card.id, state)} />
                        {card.id === 'accounting' && (
                          <p className="mt-3.5 text-sm text-muted-foreground">{PACKAGE_COPY.sarsQuoted}</p>
                        )}
                      </Fold>
                    </>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
