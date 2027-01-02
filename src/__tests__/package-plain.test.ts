import { describe, expect, it } from 'vitest';
import { buildPackage, EMPTY_STATE, missingAnswers, settle, type CalculatorState } from '@/lib/calculatorPackage';
import { clientDuties, feeLineName, feeReview, feeStart, packageBasis, packageLimits, packageName, serviceGroups } from '@/lib/packagePlain';
import { builtFeeLine } from '@/lib/builtPackageWording';
import { buildOption } from '@/lib/builtOption';
import { priceBuiltPackage } from '@/lib/packagePricing';
import * as copy from '@/config/packageBuilderCopy';
import { ladder, NO_EXTRAS } from './helpers/built-package';

// The calculator says in plain words what the signed schedule says. It may
// never promise something else.

const state = (over: Partial<CalculatorState> = {}): CalculatorState => ({
  ...EMPTY_STATE,
  plan: 'accounting',
  revenueOrdinal: 3004,
  transactionsOrdinal: 3008,
  employeesOrdinal: 2013,
  vat: true,
  payroll: true,
  ...over,
});
const everything = state({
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
const bands = { revenue: 'R5m to R10m', transactions: 'up to 225 transactions', employees: '13 employees' };
const services = (s: CalculatorState) => serviceGroups(s, bands).flatMap((g) => g.rows.map((r) => `${r.title} | ${r.when} | ${r.what}`)).join('\n');
const titles = (s: CalculatorState) => serviceGroups(s, bands).flatMap((g) => g.rows.map((r) => r.title));
const limits = (s: CalculatorState) => packageLimits(s).flatMap((g) => g.notes.map((n) => `${g.title} | ${n.title} | ${n.body}`)).join('\n');
const duties = (s: CalculatorState) => clientDuties(s).map((n) => `${n.title}: ${n.body}`).join('\n');
/** The same answers as a stored package, and what its proposal says. */
const signed = (s: CalculatorState) => {
  const p = buildPackage(s)!;
  const choices = {
    v: 2 as const,
    accounting: p.accounting && { ...p.accounting, xeroInvoicing: null },
    payroll: p.payroll,
    party: { legalForm: 'not-asked' as const, legalName: 'Example' },
  };
  const built = buildOption(
    choices,
    { ...NO_EXTRAS, prioritySupport: s.prioritySupport, kpiPulse: p.kpiPulse, personalTaxPeople: s.personalTaxPeople },
    ladder,
    null,
  );
  if (!built.ok) throw new Error(built.error);
  return { choices, wording: built.option.wording };
};
const payrollOnly: CalculatorState = { ...EMPTY_STATE, plan: 'payroll', employeesOrdinal: 2013 };
const basic = state({ vat: false, payroll: false });

describe('the answers', () => {
  it('assumes nothing about the business: every question must be answered', () => {
    expect(missingAnswers({ ...EMPTY_STATE, plan: 'accounting' })).toEqual([
      'revenue', 'transactions', 'vat', 'payroll',
    ]);
    expect(missingAnswers({ ...EMPTY_STATE, plan: 'payroll' })).toEqual(['employees']);
    expect(missingAnswers(state({ employeesOrdinal: undefined }))).toEqual(['employees']);
    expect(missingAnswers(state({ payroll: false, employeesOrdinal: undefined }))).toEqual([]);
    expect(buildPackage(state({ vat: null }))).toBeNull();
  });
  it('sends answers only, and never a pay cycle or weekly books', () => {
    expect(buildPackage(state())).toEqual({
      accounting: {
        revenueOrdinal: 3004, transactionsOrdinal: 3008, vatRegistered: true, processing: 'monthly',
        review: 'quarterly', supplierManagement: false,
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
    const small = state({ revenueOrdinal: 3001, vat: false, review: 'yearly' });
    expect(settle(small).review).toBe('yearly');
    expect(settle({ ...small, vat: true }).review).toBe('quarterly');
    expect(settle({ ...small, revenueOrdinal: 3004 }).review).toBe('quarterly');
  });
  it('prices the example business of the approved mock-up', () => {
    expect(total(state())).toBe(5830);
    expect(total(state({ supplierBills: true }))).toBe(6630);
  });
});

describe('what the calculator says the package holds', () => {
  it('covers the same work as the signed schedule', () => {
    const schedule = signed(everything).wording.schedule.join('\n');
    const said = services(everything);
    for (const [there, here] of [
      ['Dedicated finance team', 'Dedicated finance team'],
      ['reply within 2 business days', 'reply within 2 business days'],
      ['Annual financial statements', 'Annual financial statements'],
      ['income tax and provisional tax returns', 'Income tax return'],
      ['income tax and provisional tax returns', 'Provisional tax returns'],
      ['CIPC annual return', 'CIPC annual return'],
      ['beneficial ownership filing', 'Beneficial ownership filing'],
      ['we choose and pay for the Xero plan', 'We choose and pay for the Xero plan'],
      ['Books updated every working day', 'Updated books | Every working day'],
      ['reconcile in full after month-end', 'Bank reconciliation | After month-end'],
      ['Monthly business review', 'Business review | Monthly'],
      ['You can ask for a call to talk it through', 'You can ask for a call to talk it through'],
      ['VAT201', 'VAT201'],
      ['check them against the supplier statements you send', 'check them against the supplier statements you send'],
      ['payslips for every pay run', 'Payslips and payrun report | Every pay run'],
      ['EMP201', 'EMP201'],
      ['UIF employee declaration every month', 'UIF employee declaration | Monthly'],
      ['EMP501 reconciliations twice a year', 'Twice a year'],
      ['IRP5', 'IRP5'],
      ['COIDA Return of Earnings every year', 'COIDA Return of Earnings | Every year'],
    ] as const) {
      expect(schedule).toContain(there);
      expect(said).toContain(here);
    }
    const extras = Object.values(signed(everything).wording.extraLines).map((l) => l.schedule).join('\n');
    for (const line of ['before 15:00', 'by 12:00 the next business day', 'when you can expect it', 'ITR12', 'agreed with you at the start']) {
      expect(extras).toContain(line);
      expect(said).toContain(line);
    }
  });
  it('names only what was chosen, and lists the rest as left out', () => {
    expect(services(basic)).not.toMatch(/VAT|KPI|supplier|payslips|staff|WhatsApp|Personal tax/i);
    expect(limits(basic)).toContain(
      'Payroll, supplier bills, the weekly KPI pulse, priority support on WhatsApp and extra personal tax returns.',
    );
    expect(limits(basic)).toMatch(/not registered for VAT.*R2\.3 million/);
    expect(limits(everything)).not.toContain('Not selected');
  });
  it('lists an extra as included or as left out, never as both or neither', () => {
    const extras = [
      ['supplierBills', 'Supplier bills', 'supplier bills'],
      ['kpiPulse', 'Weekly KPI pulse', 'weekly KPI pulse'],
      ['prioritySupport', 'Priority support on WhatsApp', 'priority support'],
    ] as const;
    for (const [key, title, leftOut] of extras) {
      for (const on of [true, false]) {
        const s = { ...everything, [key]: on };
        expect(titles(s).includes(title)).toBe(on);
        expect(new RegExp(`Not selected.*${leftOut}`, 'i').test(limits(s))).toBe(!on);
      }
    }
  });
  it('shows payroll-only clients no accounting work', () => {
    expect(services(payrollOnly)).not.toMatch(/books|statements|CIPC|Xero|review|your own accountant/i);
    expect(duties(payrollOnly)).not.toMatch(/invoices|suppliers|another accountant/i);
    expect(limits(payrollOnly)).not.toMatch(/Xero|CIPC filing|own name, your own/);
    expect(limits(payrollOnly)).toContain('Accounting, bookkeeping, business tax returns, VAT returns');
  });
  it('carries every signed exclusion', () => {
    const out = signed(state()).wording.exclusions.join('\n');
    const said = limits(state());
    for (const [there, here] of [
      ['Independent audits', 'independent audits or assurance'],
      ['Xero add-ons', 'Xero add-ons'],
      ['CCMA', 'CCMA'],
      ['older than the 3 months before your plan starts', '3 months before your plan starts'],
      ['VAT registration itself', 'VAT, PAYE, UIF, SDL and COIDA registration'],
      ['COIDA', 'COIDA registration'],
      ['Budgets, cash-flow forecasts and tax strategy', 'Budgets, cash-flow forecasts, tax strategy'],
      ['Provisional tax returns for directors, partners or family members', 'Provisional tax returns for directors, partners or family members'],
      ['SARS audits, verifications, objections and disputes', 'audits, verifications, objections and disputes'],
      ['CIPC or SARS change requests', 'changes to your details at CIPC or SARS'],
      ['Company or trust registrations and deregistrations', 'company or trust registrations and deregistrations'],
      ['Once-off or ad-hoc projects', 'once-off projects'],
    ] as const) {
      expect(out).toContain(there);
      expect(said).toContain(here);
    }
  });
  it('promises a reply, never an answer, on the same day', () => {
    expect(services(everything) + JSON.stringify(copy)).not.toMatch(/same-day answer|answer the same day/i);
  });
  it('carries the name, basis and fee lines of the proposal', () => {
    for (const s of [everything, state(), basic, payrollOnly]) {
      const { choices, wording } = signed(s);
      const r = priceBuiltPackage(buildPackage(s)!, ladder);
      if (!r.ok) throw new Error(r.error);
      expect(packageBasis(s, bands)).toHaveLength(wording.chips.length);
      for (const line of r.lines) {
        const token = line.slug === 'personal-tax' ? `personal-tax:${s.personalTaxPeople}` : line.slug;
        expect(feeLineName(line.slug, s, bands.employees)).toBe(
          wording.extraLines[token]?.fee ?? builtFeeLine(line.slug, choices, bands),
        );
      }
      expect(r.lines.reduce((t, l) => t + l.price, 0)).toBe(r.totalMonthlyZAR);
      expect(feeReview(s)).toContain('Your fee can go down as well as up');
      expect(feeReview(s)).toContain('from 1 March, with at least 30 days');
      expect(feeStart(s)).toBe(wording.feeNotes[0]);
    }
    expect([packageName(state()), packageName(payrollOnly)]).toEqual(['Finance Team Subscription', 'Payroll']);
  });
  it('keeps the limits the signed terms put on the work', () => {
    const yearly = state({ vat: false, payroll: false, review: 'yearly' });
    expect(limits(yearly)).toMatch(/R2\.5 million that aren’t registered for VAT/);
    expect(limits(basic)).not.toContain('R2.5 million');
    expect(services(everything)).toContain('They are not audited or reviewed.');
    expect(copy.CHECK_COPY.limitsNote).toContain('accepted in writing and paid');
    expect(duties(everything)).toContain('weekly or two-weekly pay, the time we agreed');
  });
  it('puts no rand figure on a choice, recommends nothing, and offers no weekly books', () => {
    const more = copy.QUESTION_COPY;
    const words = JSON.stringify([copy, more.books.more(true, ''), more.books.more(false, ''), more.pulse.more(true), more.tax.more(true)]);
    expect(words).not.toMatch(/R ?\d|recommended|more than before/i);
    expect(Object.keys(more.books.options)).toEqual(['monthly', 'daily']);
  });
});
