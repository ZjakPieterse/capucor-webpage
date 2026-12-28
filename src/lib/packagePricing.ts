// Prices a package built from parts (config/packageParts.ts). Pure: brackets
// in, figures out. Anything it cannot price is refused, never guessed.
//
// The service parts all sit inside baseMonthlyZAR, not in addon prices: a
// proposal's base is what sign_proposal always charges, so a client can only
// leave off the add-ons, never a part of the service they chose.

import { PRICING_ADDONS } from '../config/tiers.ts';
import {
  PART_RATES,
  PAY_FREQUENCIES,
  PROCESSING,
  REVIEW_FREQUENCIES,
  YEARLY_REVIEW_MAX_BAND,
  type PayFrequency,
  type Processing,
  type ReviewFrequency,
} from '../config/packageParts.ts';

export interface PackageBracket {
  service_slug: string;
  ordinal: number;
  basic_price: number;
  active: boolean;
}

export interface BuiltPackage {
  /** Accounting and bookkeeping together, or null for payroll on its own. */
  accounting: {
    revenueOrdinal: number;
    transactionsOrdinal: number;
    vatRegistered: boolean;
    processing: Processing;
    review: ReviewFrequency;
    xeroInvoicing: boolean;
    supplierManagement: boolean;
  } | null;
  /** Every cycle the client pays staff on. */
  payroll: { employeesOrdinal: number; frequencies: PayFrequency[] } | null;
  prioritySupport: boolean;
  kpiPulse: boolean;
  personalTaxPeople: number;
}

export type PackagePart =
  | 'accounting'
  | 'review'
  | 'bookkeeping'
  | 'processing'
  | 'vat'
  | 'xero'
  | 'suppliers'
  | 'payroll'
  | 'payFrequency'
  | 'payrollMinimum';

export type PackageLineSlug =
  | 'accounting'
  | 'bookkeeping'
  | 'vat'
  | 'xero'
  | 'suppliers'
  | 'payroll'
  | 'priority-support'
  | 'kpi-pulse'
  | 'personal-tax';

export type BuiltPackageResult =
  | {
      ok: true;
      /** Every service part; add-ons excluded. */
      baseMonthlyZAR: number;
      /** What each service part contributes to the base. */
      parts: Partial<Record<PackagePart, number>>;
      /** Add-on token to monthly price, as proposals.options stores it. */
      addonPrices: Record<string, number>;
      /** What a client sees: one line per service or add-on, summing to the total. */
      lines: { slug: PackageLineSlug; price: number }[];
      totalMonthlyZAR: number;
    }
  | { ok: false; error: string };

/** Up to the next R10, from cents, so no fraction can creep in. */
const upToTen = (cents: number) => Math.ceil(cents / 1000) * 10;
/** A percentage of a whole-rand fee, in cents. */
const pctCents = (fee: number, pct: number) => fee * pct;
const band = (ordinal: number) => ordinal % 1000;
const addon = (slug: string) => PRICING_ADDONS.find((a) => a.slug === slug)!;
const oneOf = (list: readonly string[], value: unknown) => typeof value === 'string' && list.includes(value);

export function yearlyReviewAllowed(revenueOrdinal: number, vatRegistered: boolean): boolean {
  const b = band(revenueOrdinal);
  return !vatRegistered && b >= 1 && b <= YEARLY_REVIEW_MAX_BAND;
}

export function priceBuiltPackage(pkg: BuiltPackage, brackets: PackageBracket[]): BuiltPackageResult {
  const refuse = (error: string): BuiltPackageResult => ({ ok: false, error });
  const { accounting, payroll } = pkg;
  // null means "not wanted"; a section left out altogether is a missing answer.
  if (accounting === undefined || payroll === undefined) return refuse('Please answer every question.');
  if (!accounting && !payroll) return refuse('Choose accounting, payroll or both.');

  // Answers can come from a form or stored JSON, so the types alone are no
  // guard: a missing or unknown answer is refused, never read as the cheapest.
  const yesNo = [
    pkg.prioritySupport,
    pkg.kpiPulse,
    ...(accounting ? [accounting.vatRegistered, accounting.xeroInvoicing, accounting.supplierManagement] : []),
  ];
  if (
    yesNo.some((answer) => typeof answer !== 'boolean') ||
    (accounting && (!oneOf(PROCESSING, accounting.processing) || !oneOf(REVIEW_FREQUENCIES, accounting.review))) ||
    (payroll && (!Array.isArray(payroll.frequencies) || !payroll.frequencies.every((f) => oneOf(PAY_FREQUENCIES, f))))
  ) {
    return refuse('Please answer every question.');
  }

  // Current price list only. Band 0 is Dormant, which has no place in the new
  // model until Zjak decides it.
  const baseFee = (slug: string, ordinal: number): number | null => {
    if (band(ordinal) === 0) return null;
    const fee = brackets.find((b) => b.service_slug === slug && b.ordinal === ordinal && b.active === true)?.basic_price;
    return typeof fee === 'number' && Number.isFinite(fee) && fee > 0 ? fee : null;
  };

  const parts: Partial<Record<PackagePart, number>> = {};

  if (accounting) {
    const core = baseFee('accounting', accounting.revenueOrdinal);
    const books = baseFee('bookkeeping', accounting.transactionsOrdinal);
    if (core === null || books === null) return refuse('We have no price for that revenue or number of transactions.');
    parts.accounting = core;
    parts.bookkeeping = books;

    if (accounting.review === 'yearly') {
      if (!yearlyReviewAllowed(accounting.revenueOrdinal, accounting.vatRegistered)) {
        return refuse('A yearly review is available up to R2.5m revenue, for businesses that are not VAT registered.');
      }
      parts.review = -upToTen(pctCents(core, -PART_RATES.review.yearly));
    } else if (accounting.review === 'monthly') {
      parts.review = upToTen(pctCents(core, PART_RATES.review.monthly));
    }
    if (accounting.vatRegistered) {
      parts.vat = upToTen(PART_RATES.vat.fixed * 100 + pctCents(core, PART_RATES.vat.pct));
    }
    if (accounting.processing !== 'monthly') {
      const rate = PART_RATES.processing[accounting.processing];
      parts.processing = upToTen(Math.max(rate.min * 100, pctCents(books, rate.pct)));
    }
    if (accounting.xeroInvoicing || accounting.supplierManagement) parts.xero = PART_RATES.xeroUpgrade;
    if (accounting.supplierManagement) {
      const { fixed, pct, min } = PART_RATES.suppliers;
      parts.suppliers = upToTen(fixed * 100 + Math.max(min * 100, pctCents(books, pct)));
    }
  }

  if (payroll) {
    const fee = baseFee('payroll', payroll.employeesOrdinal);
    if (fee === null) return refuse('We have no price for that number of employees.');
    if (payroll.frequencies.length === 0) return refuse('Choose how often you pay your staff.');
    parts.payroll = fee;
    const cycle = (['weekly', 'fortnightly'] as const).find((f) => payroll.frequencies.includes(f));
    if (cycle) {
      const { each, min } = PART_RATES.payFrequency[cycle];
      parts.payFrequency = upToTen(Math.max(min, each * band(payroll.employeesOrdinal)) * 100);
    }
    const shortfall = PART_RATES.payrollOnlyMinimum - fee - (parts.payFrequency ?? 0);
    if (!accounting && shortfall > 0) parts.payrollMinimum = shortfall;
  }

  const addonPrices: Record<string, number> = {};
  if (pkg.prioritySupport) addonPrices['priority-support'] = addon('priority-support').priceZAR;
  if (pkg.kpiPulse) {
    if (!accounting || accounting.processing === 'monthly') {
      return refuse('The weekly KPI pulse needs weekly or daily processing.');
    }
    addonPrices['kpi-pulse'] = addon('kpi-pulse').priceZAR;
  }
  const personalTax = addon('personal-tax');
  const people = pkg.personalTaxPeople;
  if (!Number.isInteger(people) || people < 0 || people > personalTax.unit!.max) {
    return refuse(`Choose up to ${personalTax.unit!.max} personal tax returns.`);
  }
  if (people > 0) addonPrices[`personal-tax:${people}`] = personalTax.priceZAR * people;

  const sum = (...names: PackagePart[]) => names.reduce((total, n) => total + (parts[n] ?? 0), 0);
  const lines: { slug: PackageLineSlug; price: number }[] = [];
  if (accounting) {
    lines.push({ slug: 'accounting', price: sum('accounting', 'review') });
    lines.push({ slug: 'bookkeeping', price: sum('bookkeeping', 'processing') });
    if (parts.vat) lines.push({ slug: 'vat', price: parts.vat });
    if (parts.xero) lines.push({ slug: 'xero', price: parts.xero });
    if (parts.suppliers) lines.push({ slug: 'suppliers', price: parts.suppliers });
  }
  if (payroll) lines.push({ slug: 'payroll', price: sum('payroll', 'payFrequency', 'payrollMinimum') });
  const baseMonthlyZAR = lines.reduce((total, l) => total + l.price, 0);
  for (const [token, price] of Object.entries(addonPrices)) {
    lines.push({ slug: token.split(':')[0] as PackageLineSlug, price });
  }
  return {
    ok: true,
    baseMonthlyZAR,
    parts,
    addonPrices,
    lines,
    totalMonthlyZAR: lines.reduce((total, l) => total + l.price, 0),
  };
}
