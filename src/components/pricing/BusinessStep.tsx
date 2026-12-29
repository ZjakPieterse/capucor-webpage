'use client';

import { useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { formatBandLabel } from '@/lib/pricing';
import { glideToY } from '@/lib/pageScroll';
import { BUSINESS_FIELD_COPY } from '@/config/calculatorCopy';
import type { Bracket, BracketValue, CalculatorAnswers } from '@/types';

// Step 1 of /pricing, your business (build-a-plan E4, Zjak 2026-12-02): one
// calm panel, one field per line. Dropdowns, not sliders ("look nice" but not
// practical); VAT registered and Payroll as switches, both on until the visitor
// switches one off (Zjak, 2 Dec); Active employees stays in view, greyed, while
// Payroll is off. No prices here, so the dropdowns start empty. Payroll only
// asks the headcount alone.

/** A field the answer chips on the packages screen can send the visitor back to. */
export type BusinessField = 'revenue' | 'transactions' | 'vat' | 'payroll' | 'employees';

const SERVICE_OF = { revenue: 'accounting', transactions: 'bookkeeping', employees: 'payroll' } as const;

// The list always opens downwards; when it would run off the screen the page
// glides up only until the list's bottom edge is in view, never further
// (Zjak, 3 Dec: it used to bring the whole field to the top). The list's real
// height comes from its row count (SelectItem py-2.5 + text-base = 44 px,
// p-1.5 list padding, max-h-80), so the glide starts at once: the open list
// locks page scrolling, and a glide started a frame later stalls.
// EDGE_PX is the gap kept under the list.
const ITEM_PX = 44;
const LIST_PAD_PX = 12;
const LIST_MAX_PX = 320;
const LIST_GAP_PX = 6; // SelectContent sideOffset
const EDGE_PX = 12;

function revealList(row: HTMLElement, items: number) {
  const trigger = row.querySelector<HTMLElement>('[data-field]') ?? row;
  const height = Math.min(LIST_MAX_PX, items * ITEM_PX + LIST_PAD_PX);
  const over = trigger.getBoundingClientRect().bottom + LIST_GAP_PX + height + EDGE_PX - window.innerHeight;
  if (over > 0) glideToY(window.scrollY + over);
}

// Band labels in plain form (F17): "R10m to R15m", "Up to 200 transactions".
// The rows in brackets.label are unchanged.
function optionLabel(b: Pick<Bracket, 'service_slug' | 'label'>): string {
  const label = formatBandLabel(b.service_slug, b.label) ?? b.label;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

interface BusinessStepProps {
  brackets: Bracket[];
  selectedBrackets: Record<string, BracketValue>;
  answers: CalculatorAnswers;
  payrollOnly: boolean;
  canProceed: boolean;
  /** The field to focus on arrival (an answer chip was tapped). */
  focusField?: BusinessField | null;
  /** One line of help under a question's name. */
  hints?: Partial<Record<'revenue' | 'transactions' | 'employees', string>>;
  /** Replaces the live button wording. */
  nextLabel?: string;
  onBracket: (slug: string, value: number) => void;
  onSwitch: (key: 'vatRegistered' | 'needsPayroll', value: boolean) => void;
  onBack: () => void;
  onNext: () => void;
}

export function BusinessStep({
  brackets,
  selectedBrackets,
  answers,
  payrollOnly,
  canProceed,
  focusField,
  hints,
  nextLabel,
  onBracket,
  onSwitch,
  onBack,
  onNext,
}: BusinessStepProps) {
  const panel = useRef<HTMLDivElement>(null);
  const employeesOn = payrollOnly || answers.needsPayroll === true;

  useEffect(() => {
    if (!focusField) return;
    const el = panel.current?.querySelector<HTMLElement>(`[data-field="${focusField}"]`);
    // After the screen's own heading focus (focusStepHeading).
    const t = window.setTimeout(() => el?.focus(), 60);
    return () => window.clearTimeout(t);
  }, [focusField]);

  function dropdown(field: 'revenue' | 'transactions' | 'employees', disabled = false) {
    const slug = SERVICE_OF[field];
    const options = brackets
      .filter(
        (b) =>
          b.service_slug === slug &&
          !b.is_enterprise &&
          // Payroll starts at a headcount: no "Dormant" band (F18).
          !(field === 'employees' && b.label === 'Dormant'),
      )
      .sort((a, b) => a.display_order - b.display_order);
    const value = selectedBrackets[slug];
    const isSet = typeof value === 'number';
    const label = BUSINESS_FIELD_COPY[field];
    const id = `field-${field}`;
    const hint = hints?.[field];
    return (
      <div data-row={field} className={cn('field-row', disabled && 'is-disabled')}>
        <span id={`${id}-label`} className={cn('field-label block text-sm font-medium text-foreground', hint ? 'mb-0.5' : 'mb-2')}>
          {label}
        </span>
        {hint && (
          <span id={`${id}-hint`} className="mb-2 block text-sm text-muted-foreground">
            {hint}
          </span>
        )}
        <Select
          value={isSet ? String(value) : ''}
          onValueChange={(v) => onBracket(slug, Number(v))}
          onOpenChange={(open) => {
            if (!open) return;
            const row = panel.current?.querySelector<HTMLElement>(`[data-row="${field}"]`);
            if (row) revealList(row, options.length);
          }}
          disabled={disabled}
          items={Object.fromEntries(options.map((b) => [String(b.ordinal), optionLabel(b)]))}
        >
          <SelectTrigger
            size="default"
            data-field={field}
            aria-labelledby={`${id}-label`}
            aria-describedby={hint ? `${id}-hint` : undefined}
            // A 56 px tap target, base-size text and a bigger chevron.
            className={cn(
              'field-trigger w-full data-[size=default]:h-14 rounded-xl border-2 pl-4 pr-3.5 text-base shadow-sm [&_svg:not([class*=size-])]:size-5',
              isSet ? 'is-set font-medium' : 'border-border bg-background/60',
            )}
          >
            <SelectValue placeholder={BUSINESS_FIELD_COPY.placeholder} />
          </SelectTrigger>
          {/* The list renders in a portal below the field, so it sits above the
              buttons and the next section (the 2 Dec mock-up fix). */}
          <SelectContent
            align="start"
            alignItemWithTrigger={false}
            collisionAvoidance={{ side: 'none' }}
            sideOffset={6}
            className="max-h-80 rounded-xl p-1.5"
          >
            {options.map((b) => (
              <SelectItem key={b.id} value={String(b.ordinal)} className="rounded-lg py-2.5 pl-3 pr-9 text-base">
                {optionLabel(b)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }

  function toggle(field: 'vat' | 'payroll') {
    const key = field === 'vat' ? 'vatRegistered' : 'needsPayroll';
    const on = answers[key] === true;
    const state = field === 'vat' ? BUSINESS_FIELD_COPY.vatState : BUSINESS_FIELD_COPY.payrollState;
    return (
      <button
        type="button"
        role="switch"
        aria-checked={on}
        data-field={field}
        onClick={() => {
          onSwitch(key, !on);
          // Payroll on with no headcount yet: straight to Active employees.
          if (field === 'payroll' && !on && typeof selectedBrackets.payroll !== 'number') {
            window.setTimeout(
              () => panel.current?.querySelector<HTMLElement>('[data-field="employees"]')?.focus(),
              250,
            );
          }
        }}
        className="switch-row"
      >
        <span>{BUSINESS_FIELD_COPY[field]}</span>
        {/* The label stays put; a short word beside the switch confirms the
            answer (Zjak, 2026-12-02). Hidden from screen readers, which
            already hear the switch as on or off under one stable name. */}
        <span className="flex shrink-0 items-center gap-3">
          <span key={on ? 'on' : 'off'} aria-hidden className="switch-state">
            {state[on ? 'on' : 'off']}
          </span>
          <span aria-hidden className="switch-track" />
        </span>
      </button>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      {/* The page heading and its line sit above; this heading is for focus
          and screen readers. */}
      <h2 tabIndex={-1} data-step-heading className="sr-only">
        Your business
      </h2>
      <div ref={panel} className="space-y-5 rounded-2xl border border-white/10 premium-glass p-5 sm:p-7">
        {payrollOnly ? (
          dropdown('employees')
        ) : (
          <>
            {dropdown('revenue')}
            {dropdown('transactions')}
            {toggle('vat')}
            {toggle('payroll')}
            {dropdown('employees', !employeesOn)}
          </>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 pt-6">
        <Button variant="outline" size="lg" onClick={onBack}>
          <ArrowLeft aria-hidden /> Back
        </Button>
        {/* One gradient per screen: it lights only once the answers are complete. */}
        <Button
          size="lg"
          onClick={onNext}
          disabled={!canProceed}
          className={cn('gap-2', canProceed && 'gradient-cta cta-armed')}
        >
          <span className="relative z-[2] inline-flex items-center gap-2">
            {nextLabel ?? (payrollOnly ? BUSINESS_FIELD_COPY.nextPayroll : BUSINESS_FIELD_COPY.next)} <ArrowRight aria-hidden />
          </span>
        </Button>
      </div>
    </div>
  );
}
