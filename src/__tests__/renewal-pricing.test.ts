// The staff renewal screen (Zjak, 2026-12-28): one business, a full and a
// lighter option, beside today's fee. The prices themselves are proven by
// package-pricing.test.ts; this covers what the screen adds on top.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { startMonths } from '@/components/internal/formParts';
import type { PackageBracket } from '@/lib/packagePricing';
import {
  STARTING_CHOICES,
  defaultStart,
  feeChange,
  priceRenewal,
  settleChoices,
  type RenewalBusiness,
  type RenewalChoices,
} from '@/lib/internal/renewalPricing';

const sql = readFileSync(join(process.cwd(), 'supabase/migrations/010_pricing_ladder_reset.sql'), 'utf8');
const brackets: PackageBracket[] = [...sql.matchAll(/^\s+\('(\w+)', (\d+), (\d+), \d+, \d+\)/gm)].map((m) => ({
  service_slug: m[1]!,
  ordinal: 2000 + Number(m[2]),
  basic_price: Number(m[3]),
  active: true,
}));

/** R5m-10m, up to 225 transactions, VAT, 10 staff paid monthly. */
const business = (over: Partial<RenewalBusiness> = {}): RenewalBusiness => ({
  service: 'accounting',
  revenueOrdinal: 2004,
  transactionsOrdinal: 2008,
  vatRegistered: true,
  hasPayroll: true,
  employeesOrdinal: 2010,
  frequencies: ['monthly'],
  ...over,
});
const choices = (over: Partial<RenewalChoices> = {}): RenewalChoices => ({ ...STARTING_CHOICES, ...over });
const total = (b: RenewalBusiness, c: RenewalChoices) => {
  const r = priceRenewal(b, c, brackets);
  return r?.ok ? r.totalMonthlyZAR : r;
};

describe('the approved example', () => {
  it('prices the full and the lighter option', () => {
    // 1 500 + 900 review, 2 150 + 650 weekly, 550 VAT, 450 Xero, 1 170 payroll, 950 priority
    expect(
      total(business(), choices({ processing: 'weekly', review: 'monthly', xeroInvoicing: true, prioritySupport: true })),
    ).toBe(8320);
    expect(total(business(), choices({ xeroInvoicing: true }))).toBe(5820);
  });

  it('starts at the Basic level, with nothing added', () => {
    expect(total(business(), choices())).toBe(5370);
  });
});

describe('no price until every question is answered', () => {
  it.each([
    ['revenue', { revenueOrdinal: undefined }],
    ['transactions', { transactionsOrdinal: undefined }],
    ['VAT', { vatRegistered: undefined }],
    ['payroll or not', { hasPayroll: undefined }],
    ['employees', { employeesOrdinal: undefined }],
    ['pay frequency', { frequencies: [] }],
  ])('waits for %s', (_, over) => {
    expect(priceRenewal(business(over), choices(), brackets)).toBeNull();
  });

  it('does not ask for staff when there is no payroll', () => {
    expect(total(business({ hasPayroll: false, employeesOrdinal: undefined, frequencies: [] }), choices())).toBe(4200);
  });

  it('payroll only needs just the staff answers, and ignores the accounting choices', () => {
    const b = business({
      service: 'payroll',
      revenueOrdinal: undefined,
      transactionsOrdinal: undefined,
      vatRegistered: undefined,
      hasPayroll: undefined,
      employeesOrdinal: 2002,
    });
    const c = choices({ processing: 'daily', review: 'monthly', supplierManagement: true, kpiPulse: true });
    expect(total(b, c)).toBe(750); // the payroll-only minimum
  });

  it('refuses Dormant, which is parked', () => {
    expect(priceRenewal(business({ revenueOrdinal: 2000 }), choices(), brackets)).toMatchObject({ ok: false });
  });
});

describe('choices the business cannot have', () => {
  it('a yearly review falls back to quarterly once VAT registered or above R2.5m', () => {
    const yearly = choices({ review: 'yearly' });
    const small = business({ revenueOrdinal: 2002, vatRegistered: false });
    expect(settleChoices(yearly, small).review).toBe('yearly');
    expect(settleChoices(yearly, { ...small, vatRegistered: true }).review).toBe('quarterly');
    expect(settleChoices(yearly, { ...small, revenueOrdinal: 2003 }).review).toBe('quarterly');
    expect(settleChoices(yearly, { ...small, vatRegistered: undefined }).review).toBe('quarterly');
  });

  it('the KPI pulse needs weekly or daily books', () => {
    expect(settleChoices(choices({ kpiPulse: true }), business()).kpiPulse).toBe(false);
    expect(settleChoices(choices({ kpiPulse: true, processing: 'weekly' }), business()).kpiPulse).toBe(true);
  });

  it('is priced as settled, never refused', () => {
    expect(total(business(), choices({ review: 'yearly', kpiPulse: true }))).toBe(5370);
  });
});

describe('when the new fee starts', () => {
  it.each([
    ['2027-01-01', '2027-03-01'],
    ['2027-03-01', '2027-03-01'],
    ['2027-04-01', '2027-04-01'], // a late renewal is not pushed out a year
    ['2027-10-01', '2028-03-01'],
  ])('from %s it opens on %s', (earliest, expected) => {
    expect(defaultStart(startMonths(earliest))).toBe(expected);
  });
});

describe('the difference from today', () => {
  it('in rand and percent, up or down', () => {
    expect(feeChange(4500, 5820)).toEqual({ amount: 1320, percent: 29 });
    expect(feeChange(5350, 4450)).toEqual({ amount: -900, percent: -17 });
    expect(feeChange(1500, 1500)).toEqual({ amount: 0, percent: 0 });
  });
  it("is left out while today's fee is empty, zero or not a number", () => {
    for (const today of [0, -5, Number.NaN]) expect(feeChange(today, 1500)).toBeNull();
  });
});
