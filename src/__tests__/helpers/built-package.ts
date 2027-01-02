// Made-up clients on packages built from parts, priced on the ladder with Xero
// included: accounting and bookkeeping of migration 012 (worked out here from
// the decision, 2027-01-02), payroll of 010. Shared by the built-package tests.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildOption, type BuiltExtrasChosen } from '@/lib/builtOption';
import type { BuiltChoices } from '@/lib/builtPackageWording';

const sql = readFileSync(join(process.cwd(), 'supabase/migrations/010_pricing_ladder_reset.sql'), 'utf8');
const REVENUE = ['Dormant', '0 – 1 Mil', '1 Mil – 2.5 Mil', '2.5 Mil – 5 Mil', '5 Mil – 10 Mil'];
const TRANSACTIONS = ['Dormant', 'Up to 50', 'Up to 75', 'Up to 100', 'Up to 125', 'Up to 150'];

export const ladder = [...sql.matchAll(/^\s+\('(\w+)', (\d+), (\d+), \d+, \d+\)/gm)].map((m) => {
  const n = Number(m[2]);
  const step = { accounting: 250, bookkeeping: 200 }[m[1]!];
  return {
    service_slug: m[1]!,
    ordinal: (step ? 3000 : 2000) + n,
    basic_price: step && n > 0 ? 850 + step * (n - 1) : Number(m[3]),
    active: true,
    label:
      m[1] === 'payroll' ? `Employees: ${n}` : m[1] === 'accounting' ? (REVENUE[n] ?? `Band ${n}`) : (TRANSACTIONS[n] ?? `Up to ${n}`),
  };
});

type Accounting = NonNullable<BuiltChoices['accounting']>;

export const accounting = (over: Partial<Accounting> = {}): Accounting => ({
  revenueOrdinal: 3004,
  transactionsOrdinal: 3005,
  vatRegistered: true,
  processing: 'weekly',
  review: 'monthly',
  xeroInvoicing: true,
  supplierManagement: true,
  ...over,
});

/** The contractor of the approved wording: R7 280 with two personal tax returns. */
export const contractor = (over: Partial<BuiltChoices> = {}): BuiltChoices => ({
  v: 2,
  accounting: accounting(),
  payroll: { employeesOrdinal: 2010, frequencies: ['monthly', 'weekly'] },
  party: { legalForm: 'company', legalName: 'Example Trading (Pty) Ltd' },
  ...over,
});

export const NO_EXTRAS: BuiltExtrasChosen = { prioritySupport: false, kpiPulse: false, personalTaxPeople: 0 };

export function option(choices = contractor(), extras: Partial<BuiltExtrasChosen> = {}, startDay = '2027-03-01') {
  const r = buildOption(choices, { ...NO_EXTRAS, ...extras }, ladder, startDay);
  if (!r.ok) throw new Error(r.error);
  return r.option;
}
