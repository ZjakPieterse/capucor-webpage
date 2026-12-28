// Packages built from parts (Zjak, 2026-12-28; decisions 1-7). Expected figures
// are worked out by hand from the decisions, not from the code. The base fees
// come from migration 010, the live ladder.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  priceBuiltPackage,
  yearlyReviewAllowed,
  type BuiltPackage,
  type PackageBracket,
} from '@/lib/packagePricing';

const sql = readFileSync(join(process.cwd(), 'supabase/migrations/010_pricing_ladder_reset.sql'), 'utf8');
const brackets: PackageBracket[] = [...sql.matchAll(/^\s+\('(\w+)', (\d+), (\d+), \d+, \d+\)/gm)].map((m) => ({
  service_slug: m[1]!,
  ordinal: 2000 + Number(m[2]),
  basic_price: Number(m[3]),
  active: true,
}));

/** R1m-2.5m, up to 125 transactions, everything at the starting level. */
const accounting = (over: Partial<NonNullable<BuiltPackage['accounting']>> = {}) => ({
  revenueOrdinal: 2002,
  transactionsOrdinal: 2004,
  vatRegistered: false,
  processing: 'monthly' as const,
  review: 'quarterly' as const,
  xeroInvoicing: false,
  supplierManagement: false,
  ...over,
});
const pkg = (over: Partial<BuiltPackage> = {}): BuiltPackage => ({
  accounting: accounting(),
  payroll: null,
  prioritySupport: false,
  kpiPulse: false,
  personalTaxPeople: 0,
  ...over,
});
const staff = (n: number, ...frequencies: ('monthly' | 'fortnightly' | 'weekly')[]) => ({
  employeesOrdinal: 2000 + n,
  frequencies: frequencies.length ? frequencies : ['monthly' as const],
});

function price(p: BuiltPackage) {
  const r = priceBuiltPackage(p, brackets);
  if (!r.ok) throw new Error(r.error);
  // Whatever the package, the parts and the shown lines both make the total.
  const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
  expect(sum(r.parts)).toBe(r.baseMonthlyZAR);
  expect(r.baseMonthlyZAR + sum(r.addonPrices)).toBe(r.totalMonthlyZAR);
  expect(r.lines.reduce((a, l) => a + l.price, 0)).toBe(r.totalMonthlyZAR);
  return r;
}
const total = (p: BuiltPackage) => price(p).totalMonthlyZAR;
const refused = (p: BuiltPackage) => priceBuiltPackage(p, brackets).ok === false;

describe('base ladder (decision 2: live bands and Basic fees stay)', () => {
  it('reads all 187 rows of the live list', () => expect(brackets).toHaveLength(187));
  it.each([
    [2001, 2001, 1500],
    [2002, 2004, 2350],
    [2004, 2008, 3650],
    [2025, 2059, 19100],
  ])('revenue %i with transactions %i is R%i', (revenueOrdinal, transactionsOrdinal, want) =>
    expect(total(pkg({ accounting: accounting({ revenueOrdinal, transactionsOrdinal }) }))).toBe(want));
});

describe('VAT (decision 3: R250 + 20% of the accounting fee)', () => {
  it.each([
    [2001, 400],
    [2002, 450],
    [2004, 550],
    [2009, 800],
  ])('revenue %i adds R%i', (revenueOrdinal, want) =>
    expect(
      total(pkg({ accounting: accounting({ revenueOrdinal, vatRegistered: true }) })) -
        total(pkg({ accounting: accounting({ revenueOrdinal }) })),
    ).toBe(want));
  it('does not move with the review frequency', () =>
    expect(price(pkg({ accounting: accounting({ vatRegistered: true, review: 'monthly' }) })).parts.vat).toBe(450));
});

describe('business reviews (decision 4)', () => {
  it.each([
    [2001, 450],
    [2002, 600],
    [2004, 900],
  ])('monthly at revenue %i adds R%i', (revenueOrdinal, want) =>
    expect(price(pkg({ accounting: accounting({ revenueOrdinal, review: 'monthly' }) })).parts.review).toBe(want));
  it.each([
    [2001, 1800],
    [2002, 1950],
  ])('yearly at revenue %i takes 40%% off accounting only: R%i', (revenueOrdinal, want) =>
    expect(total(pkg({ accounting: accounting({ revenueOrdinal, review: 'yearly' }) }))).toBe(want));
  it('offers yearly up to R2.5m and only when not VAT registered', () => {
    expect([2001, 2002, 2003].map((o) => yearlyReviewAllowed(o, false))).toEqual([true, true, false]);
    expect([2001, 2002].map((o) => yearlyReviewAllowed(o, true))).toEqual([false, false]);
    expect(refused(pkg({ accounting: accounting({ review: 'yearly', vatRegistered: true }) }))).toBe(true);
    expect(refused(pkg({ accounting: accounting({ review: 'yearly', revenueOrdinal: 2003 }) }))).toBe(true);
  });
});

describe('processing, Xero and suppliers (decision 5, rounded up to the next R10)', () => {
  it.each([
    [2001, 250, 1200],
    [2004, 410, 1200],
    [2008, 650, 1720],
  ])('transactions %i: weekly R%i, daily R%i', (transactionsOrdinal, weekly, daily) => {
    const at = (processing: 'monthly' | 'weekly' | 'daily') =>
      total(pkg({ accounting: accounting({ transactionsOrdinal, processing }) }));
    expect(at('weekly') - at('monthly')).toBe(weekly);
    expect(at('daily') - at('monthly')).toBe(daily);
  });
  it.each([
    [2001, 1100],
    [2004, 1100],
    [2008, 1230],
  ])('transactions %i: suppliers add R%i, with or without invoicing', (transactionsOrdinal, want) => {
    const at = (supplierManagement: boolean, xeroInvoicing: boolean) =>
      total(pkg({ accounting: accounting({ transactionsOrdinal, supplierManagement, xeroInvoicing }) }));
    expect(at(true, false) - at(false, false)).toBe(want);
    expect(at(true, true) - at(false, false)).toBe(want);
    expect(at(false, true) - at(false, false)).toBe(450);
  });
});

describe('payroll (decision 6)', () => {
  it.each([
    [1, 100, 200],
    [10, 100, 200],
    [25, 130, 250],
    [50, 250, 500],
  ])('%i employees: fortnightly R%i, weekly R%i', (n, fortnightly, weekly) => {
    const at = (f: 'monthly' | 'fortnightly' | 'weekly') => total(pkg({ payroll: staff(n, f) }));
    expect(at('fortnightly') - at('monthly')).toBe(fortnightly);
    expect(at('weekly') - at('monthly')).toBe(weekly);
  });
  it('charges only the most frequent cycle, on every employee', () =>
    expect(total(pkg({ payroll: staff(50, 'monthly', 'fortnightly', 'weekly') }))).toBe(total(pkg({ payroll: staff(50, 'weekly') }))));
  it.each([
    [1, 'monthly', 750],
    [4, 'monthly', 750],
    [5, 'monthly', 770],
    [2, 'weekly', 750],
    [4, 'weekly', 890],
  ] as const)('on its own, %i employees paid %s is R%i', (n, f, want) =>
    expect(total(pkg({ accounting: null, payroll: staff(n, f) }))).toBe(want));
  it('has no minimum alongside accounting', () => expect(total(pkg({ payroll: staff(1) }))).toBe(2350 + 450));
  it('keeps add-ons on top of the minimum', () =>
    expect(total(pkg({ accounting: null, payroll: staff(1), prioritySupport: true, personalTaxPeople: 2 }))).toBe(750 + 950 + 150));
});

describe('add-ons (decision 7)', () => {
  it('prices priority support, the KPI pulse and personal tax', () => {
    const base = pkg({ accounting: accounting({ processing: 'weekly' }) });
    expect(total({ ...base, prioritySupport: true }) - total(base)).toBe(950);
    expect(total({ ...base, kpiPulse: true }) - total(base)).toBe(950);
    expect(total({ ...base, personalTaxPeople: 3 }) - total(base)).toBe(225);
  });
  it('sells the pulse only with weekly or daily processing', () => {
    expect(refused(pkg({ kpiPulse: true }))).toBe(true);
    expect(refused(pkg({ accounting: null, payroll: staff(5), kpiPulse: true }))).toBe(true);
    expect(refused(pkg({ accounting: accounting({ processing: 'daily' }), kpiPulse: true }))).toBe(false);
  });
});

describe('worked examples from the decision page', () => {
  const everyday = { processing: 'weekly', review: 'monthly', supplierManagement: true, xeroInvoicing: true } as const;
  it.each([
    [pkg({ accounting: accounting({ revenueOrdinal: 2001, transactionsOrdinal: 2001, ...everyday }) }), 3300],
    [pkg({ accounting: accounting({ vatRegistered: true }), payroll: staff(10) }), 3970],
    [pkg({ accounting: accounting({ vatRegistered: true, ...everyday }), payroll: staff(10) }), 6080],
    [pkg({ accounting: accounting({ revenueOrdinal: 2004, transactionsOrdinal: 2008, vatRegistered: true, ...everyday }), payroll: staff(10) }), 8150],
  ])('example %#', (p, want) => expect(total(p)).toBe(want));
});

describe('what it refuses, rather than guessing a price', () => {
  it.each([
    ['nothing chosen', pkg({ accounting: null })],
    ['an unknown band', pkg({ accounting: accounting({ revenueOrdinal: 2999 }) })],
    ['a dormant band (not decided yet)', pkg({ accounting: accounting({ revenueOrdinal: 2000 }) })],
    ['no pay frequency', pkg({ payroll: { employeesOrdinal: 2005, frequencies: [] } })],
    ['eleven personal tax returns', pkg({ personalTaxPeople: 11 })],
    ['half a personal tax return', pkg({ personalTaxPeople: 1.5 })],
  ])('%s', (_, p) => expect(refused(p)).toBe(true));
  // From a form or stored JSON, past the types.
  it.each([
    ['review', { accounting: { ...accounting(), review: 'annual' } }],
    ['missing review', { accounting: { ...accounting(), review: undefined } }],
    ['processing', { accounting: { ...accounting(), processing: 'hourly' } }],
    ['missing processing', { accounting: { ...accounting(), processing: undefined } }],
    ['missing VAT answer', { accounting: { ...accounting({ review: 'yearly' }), vatRegistered: undefined } }],
    ['VAT answer as text', { accounting: { ...accounting(), vatRegistered: 'yes' } }],
    ['missing supplier answer', { accounting: { ...accounting(), supplierManagement: undefined } }],
    ['pay cycle', { payroll: { employeesOrdinal: 2050, frequencies: ['Weekly'] } }],
    ['one unknown pay cycle among known ones', { payroll: { employeesOrdinal: 2050, frequencies: ['monthly', 'daily'] } }],
    ['missing pay cycles', { payroll: { employeesOrdinal: 2050 } }],
    ['missing accounting section', { accounting: undefined, payroll: staff(5) }],
    ['missing payroll section', { payroll: undefined }],
    ['missing priority support answer', { prioritySupport: undefined }],
  ])('an unknown or missing answer: %s', (_, over) => expect(refused({ ...pkg(), ...over } as BuiltPackage)).toBe(true));
  it.each([[0], [-1], [NaN], ['1000']])('a base price of %s', (basic_price) => {
    const bad = brackets.map((b) => (b.ordinal === 2002 ? { ...b, basic_price: basic_price as number } : b));
    expect(priceBuiltPackage(pkg(), bad).ok).toBe(false);
  });
  it('price rows loaded without saying whether they are current', () => {
    const unknown = brackets.map(({ active: _active, ...b }) => b) as PackageBracket[];
    expect(priceBuiltPackage(pkg(), unknown).ok).toBe(false);
  });
  it('a retired price list', () => {
    const old = brackets.map((b) => ({ ...b, active: false }));
    expect(priceBuiltPackage(pkg(), old).ok).toBe(false);
  });
});
