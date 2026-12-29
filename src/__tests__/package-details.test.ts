import { describe, expect, it } from 'vitest';
import { leftOutItems, packageDetails, payRhythm, type DetailsInput } from '@/lib/packageDetails';
import { builtWording, type BuiltChoices } from '@/lib/builtPackageWording';
import { CORE_SERVICES } from '@/config/tiers';
import { STARTING_CHOICES } from '@/lib/internal/renewalPricing';

// The table under the finished package tells the visitor what the signed
// schedule will say, in plainer words. It may never promise something else.

const input = (over: Partial<DetailsInput> = {}, choices: Partial<DetailsInput['choices']> = {}): DetailsInput => ({
  payrollOnly: false,
  hasPayroll: true,
  vat: true,
  frequencies: ['monthly'],
  employees: '10 employees',
  prioritySupportOffered: true,
  ...over,
  choices: { ...STARTING_CHOICES, ...choices },
});
const names = (i: DetailsInput) =>
  packageDetails(i).flatMap((g) => g.rows.flatMap((r) => [r.name, ...(r.parts ?? []).map((p) => p.name)]));
const all = { processing: 'weekly', xeroInvoicing: true, supplierManagement: true, kpiPulse: true, prioritySupport: true, personalTaxPeople: 2 } as const;

describe('the details table', () => {
  it('names every SARS and CIPC return of the core services, VAT only when registered', () => {
    const parts = CORE_SERVICES.find((c) => c.text === 'SARS & CIPC submission')!.parts!.map((p) => p.replace(/, if VAT.*/, ''));
    for (const part of parts) expect(names(input())).toContain(part);
    expect(names(input({ vat: false })).join()).not.toContain('VAT201');
  });

  it('covers the same work as the signed schedule', () => {
    const built: BuiltChoices = {
      v: 1,
      accounting: { revenueOrdinal: 1, transactionsOrdinal: 1, vatRegistered: true, processing: 'weekly', review: 'quarterly', xeroInvoicing: true, supplierManagement: true },
      payroll: { employeesOrdinal: 1, frequencies: ['monthly'] },
      party: { legalForm: 'not-asked', legalName: 'Example' },
    };
    const schedule = builtWording(built, { revenue: 'a', transactions: 'b', employees: '10 employees' }, null).schedule.join('\n');
    const table = names(input({}, all)).join('\n');
    for (const item of ['Dedicated finance team', 'Annual financial statements', 'Xero accounting software', 'Quarterly business review', 'Customer invoicing from Xero', 'Supplier bills', 'EMP201', 'UIF employee declaration', 'EMP501 reconciliation', 'COIDA Return of Earnings']) {
      expect(schedule).toContain(item);
      expect(table).toContain(item);
    }
  });

  it('puts each choice either in the package or among what was left out', () => {
    expect(leftOutItems(input({}, all))).toEqual([]);
    expect(leftOutItems(input({ hasPayroll: false })).map((x) => x.name)).toEqual([
      'Customer invoicing from Xero',
      'Weekly KPI pulse',
      'Supplier bills',
      'Payroll',
      'Priority support',
      'Personal tax returns',
    ]);
  });

  it('never names Priority support while it is not on offer', () => {
    const i = input({ prioritySupportOffered: false });
    expect(JSON.stringify([packageDetails(i), leftOutItems(i)])).not.toMatch(/priority support|whatsapp/i);
  });

  it('shows payroll-only clients no accounting work', () => {
    const i = input({ payrollOnly: true });
    expect(packageDetails(i).map((g) => g.title)).toEqual(['Support', 'Payroll']);
    expect(leftOutItems(i).map((x) => x.name)).toEqual(['Priority support', 'Personal tax returns']);
  });

  it('says a sole proprietor\'s own return is included, wherever personal tax is named', () => {
    const own = 'your own return is already in your package';
    expect(JSON.stringify(leftOutItems(input()))).toContain(own);
    expect(JSON.stringify(packageDetails(input({}, all)))).toContain(own);
    expect(JSON.stringify(leftOutItems(input({ payrollOnly: true })))).not.toContain(own);
  });

  it('promises no weekly or daily check of supplier bills: the schedule names none', () => {
    const row = packageDetails(input({}, all)).flatMap((g) => g.rows).find((x) => x.name === 'Supplier bills')!;
    expect(row.when).not.toMatch(/week|day/i);
  });

  it('writes the pay rhythm in one order', () => {
    expect(payRhythm(['weekly', 'monthly', 'fortnightly'])).toBe('every month, every two weeks and every week');
  });
});
