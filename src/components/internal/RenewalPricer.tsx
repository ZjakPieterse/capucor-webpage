'use client';

import { useState } from 'react';
import { BuiltRenewalSend, type RenewalAnswers } from '@/components/internal/BuiltRenewalSend';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Field, Section, monthFmt, selectClass, startMonths } from '@/components/internal/formParts';
import { PAY_FREQUENCIES, PRIORITY_SUPPORT_FOR_NEW_CLIENTS, type PayFrequency } from '@/config/packageParts';
import { PRICING_ADDONS } from '@/config/tiers';
import {
  STARTING_CHOICES,
  defaultStart,
  feeChange,
  mayReviewYearly,
  priceRenewal,
  settleChoices,
  type RenewalBusiness,
  type RenewalChoices,
} from '@/lib/internal/renewalPricing';
import type { PackageLineSlug } from '@/lib/packagePricing';
import { formatBandLabel } from '@/lib/pricing';
import { cn, formatZAR } from '@/lib/utils';
import type { Bracket } from '@/types';

const OPTIONS = ['Full option', 'Lighter option'] as const;
const MAX_TAX = PRICING_ADDONS.find((a) => a.slug === 'personal-tax')!.unit!.max;

const PAID: Record<PayFrequency, string> = { monthly: 'Monthly', fortnightly: 'Every two weeks', weekly: 'Weekly' };

const LINES: [PackageLineSlug, string][] = [
  ['accounting', 'Accounting and reviews'],
  ['bookkeeping', 'Bookkeeping'],
  ['vat', 'VAT returns'],
  ['suppliers', 'Supplier bills'],
  ['payroll', 'Payroll'],
  ['priority-support', 'Priority support'],
  ['kpi-pulse', 'Weekly KPI pulse'],
  ['personal-tax', 'Personal tax returns'],
];

type Choice = [value: string, label: string];
const YES_NO: Choice[] = [
  ['no', 'No'],
  ['yes', 'Yes'],
];
const yes = (v: boolean) => (v ? 'yes' : 'no');

interface Row {
  key: string;
  label: string;
  accountingOnly: boolean;
  choices: (c: RenewalChoices, b: RenewalBusiness) => Choice[];
  value: (c: RenewalChoices) => string;
  pick: (v: string) => Partial<RenewalChoices>;
}

const ROWS: Row[] = [
  {
    key: 'processing',
    label: 'Books brought up to date',
    accountingOnly: true,
    choices: () => [['monthly', 'Monthly'], ['weekly', 'Weekly'], ['daily', 'Daily']],
    value: (c) => c.processing,
    pick: (v) => ({ processing: v as RenewalChoices['processing'] }),
  },
  {
    key: 'review',
    label: 'Business review',
    accountingOnly: true,
    choices: (_, b) => [
      ...(mayReviewYearly(b) ? [['yearly', 'Yearly'] as Choice] : []),
      ['quarterly', 'Quarterly'],
      ['monthly', 'Monthly'],
    ],
    value: (c) => c.review,
    pick: (v) => ({ review: v as RenewalChoices['review'] }),
  },
  {
    // Goes on the schedule at no charge: the Xero plan is in the accounting fee.
    key: 'invoicing',
    label: 'Match customer payments to Xero invoices',
    accountingOnly: true,
    choices: () => [['ask', 'Still to agree'], ...YES_NO],
    value: (c) => (c.xeroInvoicing === null ? 'ask' : yes(c.xeroInvoicing)),
    pick: (v) => ({ xeroInvoicing: v === 'ask' ? null : v === 'yes' }),
  },
  {
    key: 'suppliers',
    label: 'Supplier bills',
    accountingOnly: true,
    choices: () => YES_NO,
    value: (c) => yes(c.supplierManagement),
    pick: (v) => ({ supplierManagement: v === 'yes' }),
  },
  {
    key: 'support',
    label: 'Support',
    accountingOnly: false,
    choices: () => [['no', 'Email'], ['yes', 'Priority']],
    value: (c) => yes(c.prioritySupport),
    pick: (v) => ({ prioritySupport: v === 'yes' }),
  },
  {
    key: 'pulse',
    label: 'Weekly KPI pulse',
    accountingOnly: true,
    choices: (c) => (c.processing === 'monthly' ? [['no', 'Needs weekly books']] : YES_NO),
    value: (c) => yes(c.kpiPulse),
    pick: (v) => ({ kpiPulse: v === 'yes' }),
  },
  {
    key: 'tax',
    label: 'Personal tax returns',
    accountingOnly: false,
    choices: () =>
      Array.from({ length: MAX_TAX + 1 }, (_, i): Choice => [String(i), i === 0 ? 'None' : i === 1 ? '1 person' : `${i} people`]),
    value: (c) => String(c.personalTaxPeople),
    pick: (v) => ({ personalTaxPeople: Number(v) }),
  },
];

function changeText(today: number, next: number): string {
  const change = feeChange(today, next);
  if (!change) return 'a month';
  if (change.amount === 0) return 'Same as today';
  const up = change.amount > 0;
  return `${formatZAR(Math.abs(change.amount))} ${up ? 'more' : 'less'} (${up ? '+' : '−'}${Math.abs(change.percent)}%)`;
}

// The staff renewal screen (layout approved by Zjak as a sketch, 2026-12-28),
// and "New proposal" after a call (newClient): the same questions without
// today's fee, a start date or an engagement letter.
// Prices come from the shared engine; this component only collects answers.
export function RenewalPricer({
  brackets,
  earliestStart,
  newClient = false,
}: {
  brackets: Bracket[];
  earliestStart: string;
  newClient?: boolean;
}) {
  const choiceRows = ROWS.filter((row) => !newClient || PRIORITY_SUPPORT_FOR_NEW_CLIENTS || row.key !== 'support');
  const months = startMonths(earliestStart);
  const [name, setName] = useState('');
  const [today, setToday] = useState('');
  const [start, setStart] = useState(defaultStart(months));
  const [business, setBusiness] = useState<RenewalBusiness>({
    service: 'accounting',
    revenueOrdinal: undefined,
    transactionsOrdinal: undefined,
    vatRegistered: undefined,
    hasPayroll: undefined,
    employeesOrdinal: undefined,
    frequencies: [],
  });
  const [options, setOptions] = useState<RenewalChoices[]>([STARTING_CHOICES, STARTING_CHOICES]);
  // The one that is previewed and sent.
  const [used, setUsed] = useState(0);
  // Asked here, not by the price engine: an unclear VAT answer stops the send (B10).
  const [vatDuty, setVatDuty] = useState<{ mustRegisterVat?: boolean; submitsVat?: boolean }>({});

  // A choice that an answer rules out is cleared for good, so it can't come back unnoticed.
  function answer(over: Partial<RenewalBusiness>) {
    const next = { ...business, ...over };
    setBusiness(next);
    setOptions((all) => all.map((c) => settleChoices(c, next)));
    if ('vatRegistered' in over) setVatDuty({});
  }
  function choose(option: number, picked: Partial<RenewalChoices>) {
    setOptions((all) => all.map((c, i) => (i === option ? settleChoices({ ...c, ...picked }, business) : c)));
  }
  const payrollOnly = business.service === 'payroll';
  const asksStaff = payrollOnly || business.hasPayroll === true;
  const prices = options.map((c) => priceRenewal(business, c, brackets));
  const totals = prices.map((p) => (p?.ok ? p.totalMonthlyZAR : null));
  const fee = Number(today);
  const [full, lighter] = totals;
  const refusal = prices.find((p) => p && !p.ok);

  const message =
    refusal && !refusal.ok
      ? refusal.error
      : full == null || lighter == null
        ? 'Answer every question about the business to see the fees.'
        : full === lighter
          ? 'Both options cost the same for now. Add to the full one, or make the other lighter.'
          : lighter > full
            ? 'The lighter option costs more than the full one.'
            : '';

  const lineRows = LINES.map(([slug, label]) => ({
    slug,
    label,
    figures: prices.map((p) => (p?.ok ? (p.lines.find((l) => l.slug === slug)?.price ?? null) : null)),
  })).filter((r) => r.figures.some((f) => f !== null));

  const chosen = options[used]!;
  const answers: RenewalAnswers = {
    kind: newClient ? 'new' : 'review',
    businessName: name,
    ...(!newClient && { currentMonthlyZar: fee, effectiveFrom: start }),
    accounting: payrollOnly
      ? null
      : {
          revenueOrdinal: business.revenueOrdinal,
          transactionsOrdinal: business.transactionsOrdinal,
          vatRegistered: business.vatRegistered,
          ...(business.vatRegistered ? { submitsVat: vatDuty.submitsVat } : { mustRegisterVat: vatDuty.mustRegisterVat }),
          processing: chosen.processing,
          review: chosen.review,
          xeroInvoicing: chosen.xeroInvoicing,
          supplierManagement: chosen.supplierManagement,
        },
    payroll: asksStaff ? { employeesOrdinal: business.employeesOrdinal, frequencies: business.frequencies } : null,
    prioritySupport: chosen.prioritySupport,
    kpiPulse: chosen.kpiPulse,
    personalTaxPeople: chosen.personalTaxPeople,
  };

  const yesNoAnswer = (v: string) => (v === '' ? undefined : v === 'yes');
  const yesNoValue = (v: boolean | undefined) => (v === undefined ? '' : yes(v));

  return (
    <div className="space-y-6">
      <Section n={1} title="The client">
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <Field label="Business" htmlFor="r-name">
              <Input id="r-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="off" />
            </Field>
          </div>
          {!newClient && (<>
          <Field label="Fee today, a month (R)" htmlFor="r-today">
            <Input
              id="r-today"
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              value={today}
              onChange={(e) => setToday(e.target.value)}
            />
          </Field>
          <Field label="New fee starts" htmlFor="r-start">
            <select id="r-start" className={selectClass} value={start} onChange={(e) => setStart(e.target.value)}>
              {months.map((d) => (
                <option key={d} value={d}>
                  {monthFmt.format(new Date(`${d}T00:00:00Z`))}
                </option>
              ))}
            </select>
          </Field>
          </>)}
        </div>
      </Section>

      <Section n={2} title="The business">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Field label="Service" htmlFor="r-service">
            <select
              id="r-service"
              className={selectClass}
              value={business.service}
              onChange={(e) => answer({ service: e.target.value as RenewalBusiness['service'] })}
            >
              <option value="accounting">Accounting and tax</option>
              <option value="payroll">Payroll only</option>
            </select>
          </Field>
          {!payrollOnly && (
            <>
              <Band label="Sales in a year" slug="accounting" brackets={brackets} value={business.revenueOrdinal} onChange={(v) => answer({ revenueOrdinal: v })} />
              <Band label="Monthly bank transactions" slug="bookkeeping" brackets={brackets} value={business.transactionsOrdinal} onChange={(v) => answer({ transactionsOrdinal: v })} />
              <Field label="VAT registered" htmlFor="r-vat">
                <select id="r-vat" className={selectClass} value={yesNoValue(business.vatRegistered)} onChange={(e) => answer({ vatRegistered: yesNoAnswer(e.target.value) })}>
                  <option value="">Choose…</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </Field>
              {!newClient && business.vatRegistered !== undefined && (
                <Field
                  label={business.vatRegistered ? 'Do we submit their VAT returns?' : 'Must they register for VAT?'}
                  htmlFor="r-vat-duty"
                >
                  <select
                    id="r-vat-duty"
                    className={selectClass}
                    value={yesNoValue(business.vatRegistered ? vatDuty.submitsVat : vatDuty.mustRegisterVat)}
                    onChange={(e) =>
                      setVatDuty(
                        business.vatRegistered
                          ? { submitsVat: yesNoAnswer(e.target.value) }
                          : { mustRegisterVat: yesNoAnswer(e.target.value) },
                      )
                    }
                  >
                    <option value="">Choose…</option>
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                </Field>
              )}
              <Field label="Payroll" htmlFor="r-payroll">
                <select id="r-payroll" className={selectClass} value={yesNoValue(business.hasPayroll)} onChange={(e) => answer({ hasPayroll: yesNoAnswer(e.target.value) })}>
                  <option value="">Choose…</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </Field>
            </>
          )}
          {asksStaff && (
            <>
              <Band label="Employees" slug="payroll" brackets={brackets} value={business.employeesOrdinal} onChange={(v) => answer({ employeesOrdinal: v })} />
              <fieldset className="col-span-2 text-sm">
                <legend className="mb-1 font-medium">How staff are paid</legend>
                <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-2">
                  {PAY_FREQUENCIES.map((f) => (
                    <label key={f} className="flex items-center gap-2">
                      <Checkbox
                        checked={business.frequencies.includes(f)}
                        onCheckedChange={(v) =>
                          answer({ frequencies: PAY_FREQUENCIES.filter((x) => (x === f ? v === true : business.frequencies.includes(x))) })
                        }
                      />
                      {PAID[f]}
                    </label>
                  ))}
                </div>
              </fieldset>
            </>
          )}
        </div>
      </Section>

      <div className="sticky top-0 z-10 grid grid-flow-col auto-cols-fr gap-2 bg-background py-3 sm:gap-4" aria-live="polite">
        {!newClient && <Tile label="Today" amount={fee > 0 ? fee : null} note="a month" />}
        {OPTIONS.map((label, i) => (
          <Tile
            key={label}
            label={label}
            amount={totals[i] ?? null}
            note={totals[i] == null ? 'a month' : changeText(fee, totals[i])}
            picked={used === i}
          />
        ))}
      </div>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {message}
      </p>

      <Section n={3} title="What each option includes">
        <table className="w-full table-fixed text-sm">
          <thead className="text-left">
            <tr>
              <th scope="col" className="pb-2 font-medium">Choice</th>
              {OPTIONS.map((o) => (
                <th key={o} scope="col" className="pb-2 pl-2 font-medium sm:pl-4">{o}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {choiceRows.filter((r) => !payrollOnly || !r.accountingOnly).map((row) => (
              <tr key={row.key} className="border-t border-border">
                <th scope="row" className="py-2 text-left font-normal">{row.label}</th>
                {options.map((c, i) => {
                  const list = row.choices(c, business);
                  return (
                    <td key={OPTIONS[i]} className="py-2 pl-2 sm:pl-4">
                      <select
                        aria-label={`${row.label}, ${OPTIONS[i]!.toLowerCase()}`}
                        className={cn(selectClass, 'disabled:opacity-60')}
                        disabled={list.length === 1}
                        value={row.value(c)}
                        onChange={(e) => choose(i, row.pick(e.target.value))}
                      >
                        {list.map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="border-t border-border">
              <th scope="row" className="py-3 text-left font-normal">Use this option</th>
              {OPTIONS.map((o, i) => (
                <td key={o} className="py-3 pl-2 sm:pl-4">
                  <input
                    type="radio"
                    name="r-used"
                    aria-label={`Use the ${o.toLowerCase()}`}
                    checked={used === i}
                    onChange={() => setUsed(i)}
                  />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </Section>

      {full != null && lighter != null && (
        <Section n={4} title={name.trim() ? `How the fee is made up: ${name.trim()}` : 'How the fee is made up'}>
          <table className="w-full table-fixed text-sm">
            <thead className="text-left">
              <tr>
                <th scope="col" className="pb-2 font-medium">A month{!newClient && `, from ${monthFmt.format(new Date(`${start}T00:00:00Z`))}`}</th>
                {OPTIONS.map((o) => (
                  <th key={o} scope="col" className="pb-2 pl-2 text-right font-medium sm:pl-4">{o}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lineRows.map((r) => (
                <tr key={r.slug} className="border-t border-border">
                  <th scope="row" className="py-2 text-left font-normal">{r.label}</th>
                  {r.figures.map((f, i) => (
                    <td key={OPTIONS[i]} className={cn('py-2 pl-2 text-right tabular-nums sm:pl-4', f === null && 'text-muted-foreground')}>
                      {f === null ? 'Not included' : formatZAR(f)}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="border-t border-border font-semibold">
                <th scope="row" className="py-2 text-left">Total</th>
                {[full, lighter].map((t, i) => (
                  <td key={OPTIONS[i]} className="py-2 pl-2 text-right tabular-nums sm:pl-4">{formatZAR(t)}</td>
                ))}
              </tr>
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground">Website prices. If you agree on a discount, it goes on the invoice. Category tracking and
            dormant companies are not priced here.</p>
        </Section>
      )}

      {totals[used] != null && <BuiltRenewalSend answers={answers} optionLabel={OPTIONS[used]!} />}
    </div>
  );
}

function Tile({ label, amount, note, picked = false }: { label: string; amount: number | null; note: string; picked?: boolean }) {
  return (
    <div className={cn('rounded-xl border border-border bg-background px-3 py-3 sm:px-5', picked && 'border-primary')}>
      <p className="text-xs text-muted-foreground sm:text-sm">{label}</p>
      <p className="text-lg font-semibold whitespace-nowrap tabular-nums sm:text-2xl">{amount === null ? '—' : formatZAR(amount)}</p>
      <p className="text-xs text-muted-foreground sm:text-sm">{note}</p>
    </div>
  );
}

function Band({
  label,
  slug,
  brackets,
  value,
  onChange,
}: {
  label: string;
  slug: 'accounting' | 'bookkeeping' | 'payroll';
  brackets: Bracket[];
  value: number | undefined;
  onChange: (v: number | undefined) => void;
}) {
  // Band 0 is Dormant (parked, Zjak 2026-12-28); a band without a price is quoted by hand.
  const rows = brackets.filter((b) => b.service_slug === slug && b.ordinal % 1000 !== 0 && b.basic_price > 0);
  return (
    <Field label={label} htmlFor={`r-band-${slug}`}>
      <select
        id={`r-band-${slug}`}
        className={selectClass}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
      >
        <option value="">Choose…</option>
        {rows.map((b) => {
          const text = formatBandLabel(slug, b.label) ?? b.label;
          return (
            <option key={b.id} value={b.ordinal}>
              {text.charAt(0).toUpperCase() + text.slice(1)}
            </option>
          );
        })}
      </select>
    </Field>
  );
}
