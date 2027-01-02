// Packages built from parts (Zjak, 2026-12-28; decisions 1-7). Expected figures
// are worked out by hand from the decisions, not from the code. The base fees
// are the 2027-01-02 ladder (Xero included), which migration-012-xero-included.test.ts
// proves the migration writes.

import { describe, expect, it } from 'vitest';
import {
  priceBuiltPackage,
  yearlyReviewAllowed,
  type BuiltPackage,
  type PackageBracket,
} from '@/lib/packagePricing';
import { ladder } from './helpers/built-package';

const brackets: PackageBracket[] = ladder;

/** R1m-2.5m, up to 125 transactions, everything at the starting level. */
const accounting = (over: Partial<NonNullable<BuiltPackage['accounting']>> = {}) => ({
  revenueOrdinal: 3002,
  transactionsOrdinal: 3004,
  vatRegistered: false,
  processing: 'monthly' as const,
  review: 'quarterly' as const,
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

describe('base ladder (R850 + R250 a revenue band, R850 + R200 a transaction band)', () => {
  it('reads all 187 rows of the live list', () => expect(brackets).toHaveLength(187));
  it.each([
    // The table of the decision (Zjak, 2027-01-02).
    [3001, 3001, 1700],
    [3001, 3002, 1900],
    [3001, 3003, 2100],
    [3002, 3001, 1950],
    [3003, 3001, 2200],
    [3004, 3001, 2450],
    [3004, 3003, 2850],
    [3005, 3003, 3100],
    [3006, 3003, 3350],
    [3025, 3059, 19300],
  ])('revenue %i with transactions %i is R%i', (revenueOrdinal, transactionsOrdinal, want) =>
    expect(total(pkg({ accounting: accounting({ revenueOrdinal, transactionsOrdinal }) }))).toBe(want));
});

describe('VAT (decision 3: R250 + 20% of the accounting fee)', () => {
  it.each([
    [3001, 420],
    [3002, 470],
    [3004, 570],
    [3009, 820],
  ])('revenue %i adds R%i', (revenueOrdinal, want) =>
    expect(
      total(pkg({ accounting: accounting({ revenueOrdinal, vatRegistered: true }) })) -
        total(pkg({ accounting: accounting({ revenueOrdinal }) })),
    ).toBe(want));
  it('does not move with the review frequency', () =>
    expect(price(pkg({ accounting: accounting({ vatRegistered: true, review: 'monthly' }) })).parts.vat).toBe(470));
});

describe('business reviews (decision 4)', () => {
  it.each([
    [3001, 510],
    [3002, 660],
    [3004, 960],
  ])('monthly at revenue %i adds R%i', (revenueOrdinal, want) =>
    expect(price(pkg({ accounting: accounting({ revenueOrdinal, review: 'monthly' }) })).parts.review).toBe(want));
  it.each([
    [3001, 1960],
    [3002, 2110],
  ])('yearly at revenue %i takes 40%% off accounting only: R%i', (revenueOrdinal, want) =>
    expect(total(pkg({ accounting: accounting({ revenueOrdinal, review: 'yearly' }) }))).toBe(want));
  it('offers yearly up to R2.5m and only when not VAT registered', () => {
    expect([3001, 3002, 3003].map((o) => yearlyReviewAllowed(o, false))).toEqual([true, true, false]);
    expect([3001, 3002].map((o) => yearlyReviewAllowed(o, true))).toEqual([false, false]);
    expect(refused(pkg({ accounting: accounting({ review: 'yearly', vatRegistered: true }) }))).toBe(true);
    expect(refused(pkg({ accounting: accounting({ review: 'yearly', revenueOrdinal: 3003 }) }))).toBe(true);
  });
});

describe('processing and suppliers (decision 5, rounded up to the next R10)', () => {
  it.each([
    [3001, 260, 1200],
    [3004, 440, 1200],
    [3008, 680, 1800],
  ])('transactions %i: weekly R%i, daily R%i', (transactionsOrdinal, weekly, daily) => {
    const at = (processing: 'monthly' | 'weekly' | 'daily') =>
      total(pkg({ accounting: accounting({ transactionsOrdinal, processing }) }));
    expect(at('weekly') - at('monthly')).toBe(weekly);
    expect(at('daily') - at('monthly')).toBe(daily);
  });
  it.each([
    [3001, 650],
    [3004, 650],
    [3005, 680],
    [3008, 800],
  ])('transactions %i: suppliers add R%i, and no Xero charge', (transactionsOrdinal, want) => {
    const at = (supplierManagement: boolean) => price(pkg({ accounting: accounting({ transactionsOrdinal, supplierManagement }) }));
    expect(at(true).totalMonthlyZAR - at(false).totalMonthlyZAR).toBe(want);
    expect(at(true).lines.map((l) => l.slug)).toEqual(['accounting', 'bookkeeping', 'suppliers']);
  });
  it('the smallest packages of the decision: yearly review, VAT, supplier bills', () => {
    const small = (over: Parameters<typeof accounting>[0]) =>
      total(pkg({ accounting: accounting({ revenueOrdinal: 3001, transactionsOrdinal: 3001, ...over }) }));
    expect(small({ review: 'yearly' })).toBe(1360);
    expect(small({ vatRegistered: true })).toBe(2120);
    expect(small({ supplierManagement: true })).toBe(2350);
  });
  it('an invoicing answer, from an older page or stored choices, never changes the fee', () => {
    for (const xeroInvoicing of [true, false, null]) {
      for (const supplierManagement of [true, false]) {
        const a = accounting({ supplierManagement });
        expect(total(pkg({ accounting: { ...a, xeroInvoicing } as typeof a }))).toBe(total(pkg({ accounting: a })));
      }
    }
  });
});

describe('payroll (decision 6, no fee for pay cycles since 2026-12-31)', () => {
  it.each([1, 10, 25, 50])('%i employees cost the same however often they are paid, asked or not', (n) => {
    const monthly = total(pkg({ payroll: staff(n) }));
    expect(monthly - total(pkg())).toBe(370 + 80 * n);
    for (const frequencies of [['fortnightly'], ['weekly'], ['monthly', 'fortnightly', 'weekly'], []] as const) {
      expect(total(pkg({ payroll: { ...staff(n), frequencies: [...frequencies] } }))).toBe(monthly);
    }
  });
  it.each([
    [1, 'monthly', 750],
    [4, 'monthly', 750],
    [5, 'monthly', 770],
    [2, 'weekly', 750],
    [4, 'weekly', 750],
  ] as const)('on its own, %i employees paid %s is R%i', (n, f, want) =>
    expect(total(pkg({ accounting: null, payroll: staff(n, f) }))).toBe(want));
  it('has no minimum alongside accounting', () => expect(total(pkg({ payroll: staff(1) }))).toBe(2550 + 450));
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
  const everyday = { processing: 'weekly', review: 'monthly', supplierManagement: true } as const;
  it.each([
    [pkg({ accounting: accounting({ revenueOrdinal: 3001, transactionsOrdinal: 3001, ...everyday }) }), 3120],
    [pkg({ accounting: accounting({ vatRegistered: true }), payroll: staff(10) }), 4190],
    [pkg({ accounting: accounting({ vatRegistered: true, ...everyday }), payroll: staff(10) }), 5940],
    [pkg({ accounting: accounting({ revenueOrdinal: 3004, transactionsOrdinal: 3008, vatRegistered: true, ...everyday }), payroll: staff(10) }), 8030],
  ])('example %#', (p, want) => expect(total(p)).toBe(want));
});

describe('what it refuses, rather than guessing a price', () => {
  it.each([
    ['nothing chosen', pkg({ accounting: null })],
    ['an unknown band', pkg({ accounting: accounting({ revenueOrdinal: 3999 }) })],
    ['a dormant band (not decided yet)', pkg({ accounting: accounting({ revenueOrdinal: 3000 }) })],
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
    const bad = brackets.map((b) => (b.ordinal === 3002 ? { ...b, basic_price: basic_price as number } : b));
    expect(priceBuiltPackage(pkg(), bad).ok).toBe(false);
  });
  it('price rows loaded without saying whether they are current', () => {
    const unknown = brackets.map(({ active: _active, ...b }) => b) as PackageBracket[];
    expect(priceBuiltPackage(pkg(), unknown).ok).toBe(false);
  });
  it('a price list from before Xero was included, even while it is still active', () => {
    const v2 = brackets.map((b) => ({ ...b, ordinal: 2000 + (b.ordinal % 1000) }));
    const on = (slug: 'revenueOrdinal' | 'transactionsOrdinal') => pkg({ accounting: accounting({ [slug]: 2002 }) });
    expect(priceBuiltPackage(on('revenueOrdinal'), [...brackets, ...v2]).ok).toBe(false);
    expect(priceBuiltPackage(on('transactionsOrdinal'), [...brackets, ...v2]).ok).toBe(false);
    expect(priceBuiltPackage(pkg({ accounting: null, payroll: staff(5) }), v2).ok).toBe(true);
  });
  it('a retired price list', () => {
    const old = brackets.map((b) => ({ ...b, active: false }));
    expect(priceBuiltPackage(pkg(), old).ok).toBe(false);
  });
});
