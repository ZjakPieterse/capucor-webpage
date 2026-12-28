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
  xeroInvoicing: boolean;
  supplierManagement: boolean;
  prioritySupport: boolean;
  kpiPulse: boolean;
  personalTaxPeople: number;
}

/** Every choice starts at the Basic level (decision 1). */
export const STARTING_CHOICES: RenewalChoices = {
  processing: 'monthly',
  review: 'quarterly',
  xeroInvoicing: false,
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
      xeroInvoicing: settled.xeroInvoicing,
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
