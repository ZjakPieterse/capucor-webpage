// Every answer behind the package, as the overview shows them: each opens its
// own question (SelectionEditor.tsx). An extra that was not chosen is listed
// too, so it can still be added from there.

import { hasPayroll, type BusinessField, type CalculatorState } from '@/lib/calculatorPackage';
import type { PackageBands } from '@/lib/packagePlain';
import { PRIORITY_SUPPORT_FOR_NEW_CLIENTS } from '@/config/packageParts';
import { SELECTION_COPY } from '@/config/packageBuilderCopy';

export type PackageField = 'review' | 'bills' | 'books' | 'pulse' | 'priority' | 'tax';
export type SelectionField = BusinessField | PackageField;

export interface Selection {
  field: SelectionField;
  label: string;
  /** Not part of the package now. */
  off?: boolean;
}

/** The questions that open together, because one answer decides what the other can be. */
export const QUESTIONS_OPENED: Record<SelectionField, SelectionField[]> = {
  revenue: ['revenue'],
  transactions: ['transactions'],
  vat: ['vat'],
  payroll: ['payroll', 'employees'],
  employees: ['payroll', 'employees'],
  review: ['review'],
  bills: ['bills'],
  books: ['books', 'pulse'],
  pulse: ['books', 'pulse'],
  priority: ['priority'],
  tax: ['tax'],
};

export function packageSelections(s: CalculatorState, bands: PackageBands): { title: string; items: Selection[] }[] {
  const full = s.plan === 'accounting';
  const copy = SELECTION_COPY.labels;
  const extra = (field: PackageField, on: boolean, [yes, no]: readonly [string, string]): Selection => ({
    field,
    label: on ? yes : no,
    off: !on,
  });
  const business: Selection[] = [
    ...(full
      ? [
          { field: 'revenue' as const, label: bands.revenue },
          { field: 'transactions' as const, label: bands.transactions },
          { field: 'vat' as const, label: s.vat ? copy.vat : copy.noVat },
        ]
      : []),
    hasPayroll(s) ? { field: 'employees', label: bands.employees } : { field: 'payroll', label: copy.noPayroll, off: true },
  ];
  const chosen: Selection[] = [
    ...(full
      ? [
          { field: 'review' as const, label: copy.review[s.review] },
          extra('bills', s.supplierBills, copy.bills),
          { field: 'books' as const, label: copy.books[s.processing] },
          extra('pulse', s.kpiPulse, copy.pulse),
        ]
      : []),
    ...(PRIORITY_SUPPORT_FOR_NEW_CLIENTS ? [extra('priority', s.prioritySupport, copy.priority)] : []),
    extra('tax', s.personalTaxPeople > 0, [copy.tax(s.personalTaxPeople), copy.noTax]),
  ];
  return [
    { title: SELECTION_COPY.business, items: business },
    { title: SELECTION_COPY.package, items: chosen },
  ];
}
