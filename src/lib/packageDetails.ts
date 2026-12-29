// The table under the finished package on /pricing (Zjak, 2026-12-29): every
// item, what it means in plain words and how often it happens. The facts are
// those of the approved schedule (builtPackageWording.ts and CORE_SERVICES),
// which is what a client signs. Change both together: package-details.test.ts
// checks the items, not every word.

import { DAILY_COPY, SUPPORT_COPY } from '@/config/packageBuilderCopy';
import { PAY_FREQUENCIES, type PayFrequency, type Processing, type ReviewFrequency } from '@/config/packageParts';
import type { RenewalChoices } from '@/lib/internal/renewalPricing';

export interface DetailItem {
  name: string;
  detail: string;
  when: string;
}
export interface DetailRow extends Omit<DetailItem, 'when'> {
  /** Left out on a row that only heads its parts. */
  when?: string;
  parts?: DetailItem[];
  /** What stays outside this row. */
  note?: string;
}
export interface DetailGroup {
  title: string;
  rows: DetailRow[];
}
/** The pages of the calculator an item can be changed on. */
export type DetailScreen = 'business' | 'accounting' | 'bookkeeping' | 'support';
export interface LeftOutItem {
  name: string;
  detail: string;
  screen: DetailScreen;
}

export interface DetailsInput {
  payrollOnly: boolean;
  hasPayroll: boolean;
  vat: boolean;
  /** Settled choices. */
  choices: RenewalChoices;
  frequencies: readonly PayFrequency[];
  /** "10 employees" */
  employees: string;
  /** False: Priority support is not named at all. */
  prioritySupportOffered: boolean;
}

export const REVIEW_NAME: Record<ReviewFrequency, string> = { yearly: 'Yearly', quarterly: 'Quarterly', monthly: 'Monthly' };
const REVIEW_WHEN: Record<ReviewFrequency, string> = {
  yearly: 'Once a year',
  quarterly: 'Every three months',
  monthly: 'Every month',
};
const BOOKS_WHEN: Record<Processing, string> = {
  monthly: 'Every month',
  weekly: 'Every week',
  daily: 'Every working day',
};

/** "every month, every two weeks and every week", always in the same order. */
export function payRhythm(frequencies: readonly PayFrequency[]): string {
  const days = PAY_FREQUENCIES.filter((f) => frequencies.includes(f)).map((f) => DAILY_COPY.frequencies[f].toLowerCase());
  return days.length > 1 ? `${days.slice(0, -1).join(', ')} and ${days.at(-1)}` : (days[0] ?? '');
}

export const personalTaxName = (n: number) => `Personal tax returns for ${n} ${n === 1 ? 'person' : 'people'}`;

const EMAIL_SUPPORT: DetailRow = {
  name: 'Email support',
  detail: 'We reply within 2 business days, Monday to Friday, 08:00 to 17:00. Calls are by appointment.',
  when: 'All year',
};

function accounting({ vat, choices }: DetailsInput): DetailGroup {
  const rows: DetailRow[] = [
    {
      name: 'Annual financial statements',
      detail: 'Your year-end statements, for SARS, your bank and anyone else who asks for them.',
      when: 'Every year',
    },
    {
      name: 'SARS & CIPC submission',
      detail: 'We prepare these and submit them on time.',
      parts: [
        { name: 'Income tax return', detail: 'The tax on your business’s profit for the year.', when: 'Every year' },
        {
          name: 'Provisional tax returns',
          detail: 'Tax paid in advance, on an estimate of the year’s profit.',
          when: 'Twice a year',
        },
        ...(vat
          ? [
              {
                name: 'VAT returns (VAT201)',
                detail: 'The VAT you charged, less the VAT you can claim back.',
                when: 'Every VAT period',
              },
            ]
          : []),
        { name: 'CIPC annual return', detail: 'For a company or close corporation. It keeps the business registered.', when: 'Every year' },
        { name: 'Beneficial ownership filing', detail: 'For a company or close corporation. It tells CIPC who owns or controls the business.', when: 'Every year' },
      ],
      note: 'Not included: SARS audits, verifications, objections and disputes, and CIPC or SARS change requests. We quote these separately.',
    },
    {
      name: `${REVIEW_NAME[choices.review]} business review`,
      detail:
        'A report on your key numbers, with a senior accountant’s written view of what’s going well, what needs attention and what to do next. You can ask for a call to talk it through.',
      when: REVIEW_WHEN[choices.review],
    },
    { name: 'Xero accounting software', detail: 'Your Xero subscription is part of the monthly fee.', when: 'All year' },
  ];
  if (choices.xeroInvoicing) {
    rows.push({
      name: 'Customer invoicing from Xero',
      detail:
        'You create and send your invoices in Xero. We match the payments you receive to them, so you can see who still owes you.',
      when: 'As you invoice',
    });
  }
  return { title: 'Accounting and tax', rows };
}

function bookkeeping({ choices }: DetailsInput): DetailGroup {
  const rows: DetailRow[] = [
    {
      name: 'Recording what moves through your bank',
      detail: 'Your bank transactions and cash purchases, each in the right place in your books.',
      when: BOOKS_WHEN[choices.processing],
    },
    {
      name: 'Bank reconciliation',
      detail: 'We check your books against your bank statements, so the two agree.',
      when: 'After every month-end',
    },
  ];
  if (choices.kpiPulse) {
    rows.push({
      name: 'Weekly KPI pulse',
      detail: 'A short note on the numbers that matter most to your business, agreed with you at the start, and what to act on.',
      when: 'Every week',
    });
  }
  if (choices.supplierManagement) {
    rows.push({
      name: 'Supplier bills',
      detail:
        'We record the bills you send us, match them to your payments and check them against the supplier statements you send. You make the payments.',
      // The schedule gives bills no frequency of their own; clients send statements monthly.
      when: 'When we update your books. Statements every month',
    });
  }
  return { title: 'Bookkeeping', rows };
}

function payroll({ employees, frequencies }: DetailsInput): DetailGroup {
  const rhythm = payRhythm(frequencies);
  return {
    title: 'Payroll',
    rows: [
      {
        name: 'Payroll and payslips',
        detail: `For ${employees}. You pay your staff.`,
        when: rhythm.charAt(0).toUpperCase() + rhythm.slice(1),
      },
      {
        name: 'PAYE and UIF return (EMP201)',
        detail: 'The tax and UIF on your staff’s salaries, and SDL if it applies to you, filed with SARS.',
        when: 'Every month',
      },
      { name: 'UIF employee declaration', detail: 'Tells the UIF who works for you and what they earn.', when: 'Every month' },
      {
        name: 'EMP501 reconciliation',
        detail: 'Checks what you declared against what you paid. Your staff’s IRP5 tax certificates come from it.',
        when: 'Twice a year',
      },
      {
        name: 'COIDA Return of Earnings',
        detail: 'The yearly return for cover when someone is injured at work.',
        when: 'Every year',
      },
    ],
  };
}

/** With accounting, a sole proprietor's own return is already in the package. */
const withOwnReturn = (detail: string, payrollOnly: boolean) =>
  payrollOnly ? detail : `${detail} ${SUPPORT_COPY.tax.own}`;

function addOns({ choices, payrollOnly }: DetailsInput): DetailGroup[] {
  const rows: DetailRow[] = [];
  if (choices.prioritySupport) {
    rows.push({ name: SUPPORT_COPY.priority.title, detail: SUPPORT_COPY.priority.body, when: 'All year' });
  }
  if (choices.personalTaxPeople > 0) {
    rows.push({
      name: personalTaxName(choices.personalTaxPeople),
      detail: withOwnReturn('One income tax return (ITR12) for each person.', payrollOnly),
      when: 'Every year',
    });
  }
  return rows.length > 0 ? [{ title: 'Add-ons', rows }] : [];
}

/** Everything in the package, grouped like the calculator's pages. */
export function packageDetails(input: DetailsInput): DetailGroup[] {
  return [
    input.payrollOnly
      ? { title: 'Support', rows: [EMAIL_SUPPORT] }
      : {
          title: 'Your team',
          rows: [
            {
              name: 'Dedicated finance team',
              detail: 'A team that knows your business, led by your own accountant.',
              when: 'All year',
            },
            EMAIL_SUPPORT,
          ],
        },
    ...(input.payrollOnly ? [] : [accounting(input), bookkeeping(input)]),
    ...(input.hasPayroll ? [payroll(input)] : []),
    ...addOns(input),
  ];
}

/** What the visitor could still add, and where. */
export function leftOutItems({ payrollOnly, hasPayroll, choices, prioritySupportOffered }: DetailsInput): LeftOutItem[] {
  const items: LeftOutItem[] = [];
  if (!payrollOnly) {
    if (!choices.xeroInvoicing) {
      items.push({ name: 'Customer invoicing from Xero', detail: DAILY_COPY.invoicing.body, screen: 'accounting' });
    }
    if (!choices.kpiPulse) {
      const { title, body, locked } = SUPPORT_COPY.pulse;
      items.push({ name: title, detail: choices.processing === 'monthly' ? `${body} ${locked}` : body, screen: 'bookkeeping' });
    }
    if (!choices.supplierManagement) {
      items.push({ name: 'Supplier bills', detail: DAILY_COPY.suppliers.body, screen: 'bookkeeping' });
    }
  }
  if (!hasPayroll) items.push({ name: 'Payroll', detail: DAILY_COPY.payrollIntro, screen: 'business' });
  if (prioritySupportOffered && !choices.prioritySupport) {
    items.push({ name: SUPPORT_COPY.priority.title, detail: SUPPORT_COPY.priority.body, screen: 'support' });
  }
  if (choices.personalTaxPeople === 0) {
    items.push({ name: SUPPORT_COPY.tax.title, detail: withOwnReturn(SUPPORT_COPY.tax.body, payrollOnly), screen: 'support' });
  }
  return items;
}
