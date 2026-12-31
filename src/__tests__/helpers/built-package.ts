// Made-up clients on packages built from parts, priced on the live ladder
// (migration 010). Shared by the built-package tests.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildOption, type BuiltExtrasChosen } from '@/lib/builtOption';
import type { BuiltChoices } from '@/lib/builtPackageWording';

const sql = readFileSync(join(process.cwd(), 'supabase/migrations/010_pricing_ladder_reset.sql'), 'utf8');
const REVENUE = ['Dormant', '0 – 1 Mil', '1 Mil – 2.5 Mil', '2.5 Mil – 5 Mil', '5 Mil – 10 Mil'];
const TRANSACTIONS = ['Dormant', 'Up to 50', 'Up to 75', 'Up to 100', 'Up to 125', 'Up to 150'];

export const ladder = [...sql.matchAll(/^\s+\('(\w+)', (\d+), (\d+), \d+, \d+\)/gm)].map((m) => {
  const n = Number(m[2]);
  return {
    service_slug: m[1]!,
    ordinal: 2000 + n,
    basic_price: Number(m[3]),
    active: true,
    label:
      m[1] === 'payroll' ? `Employees: ${n}` : m[1] === 'accounting' ? (REVENUE[n] ?? `Band ${n}`) : (TRANSACTIONS[n] ?? `Up to ${n}`),
  };
});

type Accounting = NonNullable<BuiltChoices['accounting']>;

export const accounting = (over: Partial<Accounting> = {}): Accounting => ({
  revenueOrdinal: 2004,
  transactionsOrdinal: 2005,
  vatRegistered: true,
  processing: 'weekly',
  review: 'monthly',
  xeroInvoicing: true,
  supplierManagement: true,
  ...over,
});

/** The contractor of the approved wording: R7 400 with two personal tax returns. */
export const contractor = (over: Partial<BuiltChoices> = {}): BuiltChoices => ({
  v: 1,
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
