// What the package holds, in plain words, for the calculator (Zjak,
// 2026-12-31): the "See what's included" fold on each card, and the check page
// grouped by how often the client gets it. The facts are those of the approved
// schedule (builtPackageWording.ts), which is what a client signs. Change both
// together: package-plain.test.ts checks the items, not every word.

import type { PackageLineSlug } from '@/lib/packagePricing';
import { hasPayroll, type CalculatorState } from '@/lib/calculatorPackage';

export type IconName =
  | 'bank'
  | 'bill'
  | 'books'
  | 'calculator'
  | 'calendar'
  | 'chat'
  | 'compass'
  | 'flag'
  | 'help'
  | 'lock'
  | 'mail'
  | 'people'
  | 'person'
  | 'pulse'
  | 'screen'
  | 'send'
  | 'sun'
  | 'trend';

export interface PlainItem {
  icon: IconName;
  name: string;
  detail: string;
}
export interface PlainGroup {
  title: string;
  items: PlainItem[];
}
export type ServiceCard = 'accounting' | 'bookkeeping' | 'payroll' | 'support';

const some = <T,>(list: (T | false)[]): T[] => list.filter((x): x is T => x !== false);
const item = (icon: IconName, name: string, detail: string): PlainItem => ({ icon, name, detail });
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

/** What the price already covers for one service. */
export function includedItems(card: ServiceCard, s: CalculatorState): PlainItem[] {
  switch (card) {
    case 'accounting':
      return some([
        item('flag', 'Annual financial statements', 'For SARS, your bank and anyone else who asks for them.'),
        item('calculator', 'Income tax and provisional tax', 'We prepare your returns and submit them on time.'),
        s.vat === true && item('bill', 'VAT returns', 'Prepared and sent to SARS every VAT period.'),
        item('bank', 'CIPC annual return', 'For a company or close corporation, with the beneficial ownership filing.'),
        item('screen', 'Xero accounting software', 'Your subscription is part of the fee.'),
      ]);
    case 'bookkeeping':
      return some([
        item('books', 'Your bank and cash transactions', 'Each one recorded in the right place in your books.'),
        item('bank', 'A check against your bank', 'After every month-end, so your books and your bank agree.'),
        s.invoicing === true &&
          item(
            'send',
            'Customer payments matched to your invoices',
            'You create and send your invoices in Xero, and can see who still owes you.',
          ),
      ]);
    case 'payroll':
      return [
        item('people', 'Payslips for every pay run', 'Weekly, every two weeks or monthly. You make the payments.'),
        item('flag', 'PAYE and UIF', 'Sent to SARS every month.'),
        item('bill', 'IRP5 certificates and COIDA', 'Your yearly staff returns, done on time.'),
      ];
    case 'support':
      return some([
        s.plan === 'accounting' &&
          item('people', 'Your own finance team', 'A team that knows your business, led by your own accountant.'),
        item('mail', 'Email support', 'We reply within 2 business days, Monday to Friday, 08:00 to 17:00.'),
      ]);
  }
}

/** The check page: everything the visitor gets, grouped by how often. `employees` reads "10 employees". */
export function checkGroups(s: CalculatorState, employees: string): PlainGroup[] {
  const full = s.plan === 'accounting';
  const pays = hasPayroll(s);
  const daily = s.processing === 'daily';
  const review = item(
    'trend',
    'A written review of your business',
    'What’s going well, what needs attention and what to do next.',
  );
  const groups: PlainGroup[] = [
    {
      title: 'Every working day',
      items: some([full && daily && item('sun', 'Your books updated', 'You see where you stand during the month.')]),
    },
    {
      title: 'Every week',
      items: some([
        full && s.kpiPulse && item('pulse', 'Your KPI pulse', 'Your most important numbers, and what to act on.'),
      ]),
    },
    {
      title: 'Every month',
      items: some([
        full &&
          item(
            'bank',
            daily ? 'Your books checked against your bank' : 'Your books updated and checked against your bank',
            'So you can trust your numbers.',
          ),
        full && s.review === 'monthly' && review,
        full &&
          s.supplierBills &&
          item('bill', 'Your supplier bills recorded and matched', 'You see what’s paid and what you still owe.'),
      ]),
    },
    { title: 'Every three months', items: some([full && s.review === 'quarterly' && review]) },
    {
      title: 'Every pay day',
      items: some([
        pays && item('people', `Payslips for ${employees}`, 'Weekly, every two weeks or monthly. You make the payments.'),
      ]),
    },
    {
      title: 'Through the year, on time',
      items: some([
        full &&
          item(
            'calculator',
            'Your tax and yearly statements',
            'Income tax, provisional tax, CIPC returns and annual financial statements.',
          ),
        full && s.vat === true && item('bill', 'Your VAT returns', 'Prepared and sent to SARS.'),
        pays &&
          item(
            'flag',
            'Your staff returns',
            'PAYE and UIF every month, IRP5 certificates and the yearly COIDA return.',
          ),
        full && s.review === 'yearly' && review,
        s.personalTaxPeople > 0 &&
          item(
            'person',
            `Personal tax returns for ${people(s.personalTaxPeople)}`,
            'One income tax return each, every year.',
          ),
      ]),
    },
    {
      title: 'Whenever you need it',
      items: some([
        s.prioritySupport
          ? item('chat', 'Same-day replies on WhatsApp', 'When you message us before 15:00 on a business day.')
          : item('mail', 'Answers by email', 'Within 2 business days.'),
        full &&
          (s.invoicing === true
            ? item(
                'send',
                'Your invoices, from Xero',
                'You send them. We match the payments, so you can see who still owes you. Xero is included.',
              )
            : item('screen', 'Your Xero accounting software', 'Included in your fee.')),
      ]),
    },
  ];
  return groups.filter((g) => g.items.length > 0);
}

/** A line of "What makes up this fee". */
export function feeLineName(slug: PackageLineSlug, s: CalculatorState, employees: string): string {
  switch (slug) {
    case 'accounting':
      return 'Accounting and tax';
    case 'bookkeeping':
      return 'Bookkeeping';
    case 'vat':
      return 'VAT returns';
    case 'xero':
      // One Xero upgrade covers both.
      return s.invoicing ? 'Customer invoicing from Xero' : 'Xero plan for supplier bills';
    case 'suppliers':
      return 'Supplier bills';
    case 'payroll':
      return `Payroll for ${employees}`;
    case 'priority-support':
      return 'Priority support';
    case 'kpi-pulse':
      return 'Weekly KPI pulse';
    case 'personal-tax':
      return `Personal tax for ${people(s.personalTaxPeople)}`;
  }
}
