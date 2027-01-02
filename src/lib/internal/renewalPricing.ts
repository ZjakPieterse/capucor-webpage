// What the staff renewal screen adds to the price engine (Zjak, 2026-12-28;
// screen approved the same day): one business, two sets of choices, and the
// difference from today's fee. Pure, and used in the browser. Website prices
// only; a discount goes on the invoice, never here (decision 9).

import type { PayFrequency, Processing, ReviewFrequency } from '@/config/packageParts';
import {
  priceBuiltPackage,
  yearlyReviewAllowed,
  type BuiltPackageResult,
  type PackageBracket,
} from '@/lib/packagePricing';
import { STAFF_PROPOSAL_TTL_DAYS } from '@/lib/proposalOptions';
import { addDays, saDay } from '@/lib/renewals';

/** undefined = not answered yet. */
export interface RenewalBusiness {
  service: 'accounting' | 'payroll';
  revenueOrdinal: number | undefined;
  transactionsOrdinal: number | undefined;
  vatRegistered: boolean | undefined;
  hasPayroll: boolean | undefined;
  employeesOrdinal: number | undefined;
  frequencies: PayFrequency[];
}

export interface RenewalChoices {
  processing: Processing;
  review: ReviewFrequency;
  /** Recorded for the schedule, never priced. null = not agreed with the client yet. */
  xeroInvoicing: boolean | null;
  supplierManagement: boolean;
  prioritySupport: boolean;
  kpiPulse: boolean;
  personalTaxPeople: number;
}

/** Every choice starts at the Basic level (decision 1). */
export const STARTING_CHOICES: RenewalChoices = {
  processing: 'monthly',
  review: 'quarterly',
  xeroInvoicing: null,
  supplierManagement: false,
  prioritySupport: false,
  kpiPulse: false,
  personalTaxPeople: 0,
};

export function mayReviewYearly(business: RenewalBusiness): boolean {
  return (
    business.revenueOrdinal !== undefined &&
    business.vatRegistered === false &&
    yearlyReviewAllowed(business.revenueOrdinal, false)
  );
}

/** The choices with anything this business cannot have put back to its starting level. */
export function settleChoices(choices: RenewalChoices, business: RenewalBusiness): RenewalChoices {
  return {
    ...choices,
    review: choices.review === 'yearly' && !mayReviewYearly(business) ? 'quarterly' : choices.review,
    kpiPulse: choices.kpiPulse && choices.processing !== 'monthly' && business.service === 'accounting',
  };
}

/** The price of one option, or null while a question about the business is open. */
export function priceRenewal(
  business: RenewalBusiness,
  choices: RenewalChoices,
  brackets: PackageBracket[],
): BuiltPackageResult | null {
  const settled = settleChoices(choices, business);
  const withAccounting = business.service === 'accounting';
  const { revenueOrdinal, transactionsOrdinal, vatRegistered, hasPayroll, employeesOrdinal, frequencies } = business;

  let accounting = null;
  if (withAccounting) {
    if (
      revenueOrdinal === undefined ||
      transactionsOrdinal === undefined ||
      vatRegistered === undefined ||
      hasPayroll === undefined
    ) {
      return null;
    }
    accounting = {
      revenueOrdinal,
      transactionsOrdinal,
      vatRegistered,
      processing: settled.processing,
      review: settled.review,
      supplierManagement: settled.supplierManagement,
    };
  }

  let payroll = null;
  if (!withAccounting || hasPayroll) {
    if (employeesOrdinal === undefined || frequencies.length === 0) return null;
    payroll = { employeesOrdinal, frequencies };
  }

  return priceBuiltPackage(
    {
      accounting,
      payroll,
      prioritySupport: settled.prioritySupport,
      kpiPulse: settled.kpiPulse,
      personalTaxPeople: settled.personalTaxPeople,
    },
    brackets,
  );
}

/** Renewals start on 1 March; from April to September, on the first month open. */
export function defaultStart(months: string[]): string {
  return months.slice(0, 6).find((d) => d.slice(5, 7) === '03') ?? months[0]!;
}

/** Next to today's fee, or null while there is no fee to compare with. */
export function feeChange(today: number, next: number): { amount: number; percent: number } | null {
  if (!(today > 0)) return null;
  const amount = next - today;
  return { amount, percent: Math.round((amount / today) * 100) };
}

/**
 * The dates of a renewal sent now (B6), on the South African calendar: the link
 * closes at the end of the 21st day, and the new fee starts on a 1st at least
 * 30 days away (which is always after the link closes).
 */
export function renewalDates(now: Date): { closes: string; expiresAt: string; earliestStart: string; latestStart: string } {
  const today = saDay(now.toISOString());
  const closes = addDays(today, STAFF_PROPOSAL_TTL_DAYS);
  const [y, m, d] = addDays(today, 30).split('-').map(Number) as [number, number, number];
  const first = (months: number) => new Date(Date.UTC(y, m - 1 + (d === 1 ? 0 : 1) + months, 1)).toISOString().slice(0, 10);
  return {
    closes,
    // 23:59:59.999 in South Africa (UTC+2 all year).
    expiresAt: `${closes}T21:59:59.999Z`,
    earliestStart: first(0),
    latestStart: first(14),
  };
}
