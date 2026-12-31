// The public calculator's answers, and the package they make (Zjak,
// 2026-12-31: the whole package on one page). Pure, no React. The price itself
// comes from packagePricing.ts, the same rules the server uses.

import type { ReviewFrequency } from '@/config/packageParts';
import { yearlyReviewAllowed, type BuiltPackage } from '@/lib/packagePricing';
import type { CalculatorPlan } from '@/types';

/** null or undefined = not answered yet. */
export interface CalculatorState {
  plan: CalculatorPlan | null;
  revenueOrdinal?: number;
  transactionsOrdinal?: number;
  employeesOrdinal?: number;
  vat: boolean | null;
  invoicing: boolean | null;
  payroll: boolean | null;
  review: ReviewFrequency;
  /** Weekly books are not offered here (Zjak, 2026-12-31). */
  processing: 'monthly' | 'daily';
  kpiPulse: boolean;
  supplierBills: boolean;
  prioritySupport: boolean;
  personalTaxPeople: number;
}

/** Every choice starts at the basic level; nothing about the business is assumed. */
export const EMPTY_STATE: CalculatorState = {
  plan: null,
  vat: null,
  invoicing: null,
  payroll: null,
  review: 'quarterly',
  processing: 'monthly',
  kpiPulse: false,
  supplierBills: false,
  prioritySupport: false,
  personalTaxPeople: 0,
};

/** The questions about the business, in the order they are asked. */
export type BusinessField = 'revenue' | 'transactions' | 'vat' | 'invoicing' | 'payroll' | 'employees';

export const hasPayroll = (s: CalculatorState) => s.plan === 'payroll' || s.payroll === true;

export const mayReviewYearly = (s: CalculatorState) =>
  s.revenueOrdinal !== undefined && s.vat === false && yearlyReviewAllowed(s.revenueOrdinal, false);

/** Puts back what the other answers rule out, for good: it never returns by itself. */
export function settle(s: CalculatorState): CalculatorState {
  return {
    ...s,
    review: s.review === 'yearly' && !mayReviewYearly(s) ? 'quarterly' : s.review,
    kpiPulse: s.kpiPulse && s.processing === 'daily',
  };
}

export function missingAnswers(s: CalculatorState): BusinessField[] {
  const missing: BusinessField[] = [];
  if (s.plan === 'accounting') {
    if (s.revenueOrdinal === undefined) missing.push('revenue');
    if (s.transactionsOrdinal === undefined) missing.push('transactions');
    if (s.vat === null) missing.push('vat');
    if (s.invoicing === null) missing.push('invoicing');
    if (s.payroll === null) missing.push('payroll');
  }
  if (hasPayroll(s) && s.employeesOrdinal === undefined) missing.push('employees');
  return missing;
}

/** What is priced here and sent to the server: answers, never a price. Null while a question is open. */
export function buildPackage(s: CalculatorState): BuiltPackage | null {
  if (s.plan === null || missingAnswers(s).length > 0) return null;
  const full = s.plan === 'accounting';
  return {
    accounting: full
      ? {
          revenueOrdinal: s.revenueOrdinal!,
          transactionsOrdinal: s.transactionsOrdinal!,
          vatRegistered: s.vat!,
          processing: s.processing,
          review: s.review,
          xeroInvoicing: s.invoicing!,
          supplierManagement: s.supplierBills,
        }
      : null,
    // Not asked how often staff are paid: it never changes the fee, and
    // onboarding asks the pay days (Zjak, 2026-12-31).
    payroll: hasPayroll(s) ? { employeesOrdinal: s.employeesOrdinal!, frequencies: [] } : null,
    prioritySupport: s.prioritySupport,
    kpiPulse: full && s.kpiPulse,
    personalTaxPeople: s.personalTaxPeople,
  };
}
