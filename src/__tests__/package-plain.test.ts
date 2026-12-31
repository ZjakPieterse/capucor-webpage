import { describe, expect, it } from 'vitest';
import { buildPackage, EMPTY_STATE, missingAnswers, settle, type CalculatorState } from '@/lib/calculatorPackage';
import { checkGroups, feeLineName, includedItems } from '@/lib/packagePlain';
import { buildOption } from '@/lib/builtOption';
import { priceBuiltPackage } from '@/lib/packagePricing';
import * as copy from '@/config/packageBuilderCopy';
import { ladder, NO_EXTRAS } from './helpers/built-package';

// The calculator says in plain words what the signed schedule says. It may
// never promise something else.

const state = (over: Partial<CalculatorState> = {}): CalculatorState => ({
  ...EMPTY_STATE,
  plan: 'accounting',
  revenueOrdinal: 2004,
  transactionsOrdinal: 2008,
  employeesOrdinal: 2013,
  vat: true,
  invoicing: false,
  payroll: true,
  ...over,
});
const everything = state({
  invoicing: true,
  processing: 'daily',
  kpiPulse: true,
  supplierBills: true,
  prioritySupport: true,
  personalTaxPeople: 2,
  review: 'monthly',
});
const total = (s: CalculatorState) => {
  const r = priceBuiltPackage(buildPackage(s)!, ladder);
  if (!r.ok) throw new Error(r.error);
  return r.totalMonthlyZAR;
};
const text = (s: CalculatorState) => JSON.stringify(checkGroups(s, '13 employees'));

describe('the answers', () => {
  it('assumes nothing about the business: every question must be answered', () => {
    expect(missingAnswers({ ...EMPTY_STATE, plan: 'accounting' })).toEqual([
      'revenue', 'transactions', 'vat', 'invoicing', 'payroll',
    ]);
    expect(missingAnswers({ ...EMPTY_STATE, plan: 'payroll' })).toEqual(['employees']);
    expect(missingAnswers(state({ employeesOrdinal: undefined }))).toEqual(['employees']);
    expect(missingAnswers(state({ payroll: false, employeesOrdinal: undefined }))).toEqual([]);
    expect(buildPackage(state({ vat: null }))).toBeNull();
  });
  it('sends answers only, and never a pay cycle or weekly books', () => {
    expect(buildPackage(state())).toEqual({
      accounting: {
        revenueOrdinal: 2004, transactionsOrdinal: 2008, vatRegistered: true, processing: 'monthly',
        review: 'quarterly', xeroInvoicing: false, supplierManagement: false,
      },
      payroll: { employeesOrdinal: 2013, frequencies: [] },
      prioritySupport: false, kpiPulse: false, personalTaxPeople: 0,
    });
  });
  it('payroll only leaves out everything about the books', () => {
    expect(buildPackage({ ...everything, plan: 'payroll' })).toMatchObject({ accounting: null, kpiPulse: false });
  });
  it('drops what another answer rules out, for good', () => {
    expect(settle({ ...everything, processing: 'monthly' }).kpiPulse).toBe(false);
    const small = state({ revenueOrdinal: 2001, vat: false, review: 'yearly' });
    expect(settle(small).review).toBe('yearly');
    expect(settle({ ...small, vat: true }).review).toBe('quarterly');
    expect(settle({ ...small, revenueOrdinal: 2004 }).review).toBe('quarterly');
  });
  it('prices the example business of the approved mock-up', () => {
    expect(total(state())).toBe(5610);
    expect(total(state({ invoicing: true }))).toBe(6060);
    expect(total(state({ supplierBills: true }))).toBe(6840);
    expect(total(state({ supplierBills: true, invoicing: true }))).toBe(6840);
  });
});

describe('what the package page and the check page say', () => {
  it('covers the same work as the signed schedule', () => {
    const p = buildPackage(everything)!;
    const built = buildOption(
      { v: 1, accounting: p.accounting, payroll: p.payroll, party: { legalForm: 'not-asked', legalName: 'Example' } },
      { ...NO_EXTRAS, prioritySupport: true, kpiPulse: true, personalTaxPeople: 2 },
      ladder,
      null,
    );
    if (!built.ok) throw new Error(built.error);
    const schedule = built.option.wording.schedule.join('\n');
    const plain =
      text(everything) +
      JSON.stringify((['accounting', 'bookkeeping', 'payroll', 'support'] as const).map((c) => includedItems(c, everything)));
    for (const [signed, said] of [
      ['finance team', 'finance team'],
      ['Annual financial statements', 'Annual financial statements'],
      ['Provisional tax', 'provisional tax'],
      ['CIPC annual return', 'CIPC annual return'],
      ['eneficial ownership', 'beneficial ownership'],
      ['Xero accounting software', 'Xero accounting software'],
      ['Books updated every working day', 'Every working day'],
      ['business review', 'written review of your business'],
      ['VAT201', 'VAT returns'],
      ['Customer invoicing from Xero', 'Your invoices, from Xero'],
      ['Supplier bills', 'supplier bills'],
      ['payslips for every pay run', 'Payslips for every pay run'],
      ['EMP201', 'PAYE and UIF'],
      ['IRP5', 'IRP5'],
      ['COIDA', 'COIDA'],
    ] as const) {
      expect(schedule).toMatch(new RegExp(signed, 'i'));
      expect(plain).toContain(said);
    }
  });
  // The signed schedule promises a reply, which may say when the answer comes.
  it('promises a same-day reply, never a same-day answer', () => {
    expect(text(everything)).toContain('Same-day replies on WhatsApp');
    expect(text(everything) + JSON.stringify(copy)).not.toMatch(/same-day answer|answer the same day/i);
  });
  it('names only what was chosen', () => {
    const basic = text(state({ vat: false, payroll: false }));
    expect(basic).not.toMatch(/VAT|KPI|supplier|payslips|staff|WhatsApp|Personal tax|invoices/i);
    expect(checkGroups(state(), '13 employees').map((g) => g.title)).toEqual([
      'Every month', 'Every three months', 'Every pay day', 'Through the year, on time', 'Whenever you need it',
    ]);
  });
  it('shows payroll-only clients no accounting work', () => {
    const only = text({ ...EMPTY_STATE, plan: 'payroll', employeesOrdinal: 2001 });
    expect(only).not.toMatch(/books|statements|CIPC|Xero|review/i);
  });
  it('has a fee line for every line of the price, and they add up', () => {
    const r = priceBuiltPackage(buildPackage(everything)!, ladder);
    if (!r.ok) throw new Error(r.error);
    expect(r.lines.map((l) => feeLineName(l.slug, everything, '13 employees'))).toEqual([
      'Accounting and tax', 'Bookkeeping', 'VAT returns', 'Customer invoicing from Xero', 'Supplier bills',
      'Payroll for 13 employees', 'Priority support', 'Weekly KPI pulse', 'Personal tax for 2 people',
    ]);
    expect(r.lines.reduce((t, l) => t + l.price, 0)).toBe(r.totalMonthlyZAR);
  });
  it('puts no rand figure on a choice, recommends nothing, and offers no weekly books', () => {
    const words = JSON.stringify(copy);
    expect(words).not.toMatch(/R ?\d|recommended|more than before/i);
    expect(Object.keys(copy.BOOKS_COPY.options)).toEqual(['monthly', 'daily']);
  });
});
