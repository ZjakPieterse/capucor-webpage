// What the package holds, in plain words, for the calculator: the "What's
// included in my fee?" list, and the overview a visitor checks before asking
// for the proposal. Both read the same rows, so they cannot disagree. The facts
// are those of the approved schedule (builtPackageWording.ts), which is what a
// client signs. Change both together: package-plain.test.ts checks them.

import type { PackageLineSlug } from '@/lib/packagePricing';
import { hasPayroll, type CalculatorState } from '@/lib/calculatorPackage';
import { BUILT_PACKAGE_TIER, PRIORITY_SUPPORT_FOR_NEW_CLIENTS } from '@/config/packageParts';
import { PLAN_REVIEW_ALLOWANCE_NOTE, TRANSACTION_MEANS } from '@/config/serviceScope';
import { PAYROLL_ONLY_TIER, tierDisplayName } from '@/config/tiers';

/** Band labels as the proposal shows them: "R5m to R10m", "up to 225 transactions", "13 employees". */
export interface PackageBands {
  revenue: string;
  transactions: string;
  employees: string;
}

export interface ServiceRow {
  title: string;
  what: string;
  when: string;
}
export interface ServiceGroup {
  id: 'accounting' | 'books' | 'payroll' | 'support';
  title: string;
  rows: ServiceRow[];
}
export interface ScopeNote {
  title: string;
  body: string;
}

const some = <T,>(list: (T | false)[]): T[] => list.filter((x): x is T => x !== false);
const row = (title: string, when: string, what: string): ServiceRow => ({ title, when, what });
const note = (title: string, body: string): ScopeNote => ({ title, body });
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
const list = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : (parts[0] ?? ''));
const sentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;

const REVIEW_WHEN = { yearly: 'Yearly', quarterly: 'Quarterly', monthly: 'Monthly' } as const;
const WORK_HOURS = 'Monday to Friday, 08:00 to 17:00';

/** The name the proposal carries. */
export const packageName = (s: CalculatorState) =>
  tierDisplayName(s.plan === 'payroll' ? PAYROLL_ONLY_TIER : BUILT_PACKAGE_TIER);

/** What the fee is based on, as the proposal's own chips. */
export function packageBasis(s: CalculatorState, bands: PackageBands): string[] {
  const full = s.plan === 'accounting';
  return some([
    full && bands.revenue,
    full && bands.transactions,
    full && (s.vat ? 'VAT registered' : 'Not VAT registered'),
    hasPayroll(s) && bands.employees,
  ]);
}

/** Everything the fee covers, by service. */
export function serviceGroups(s: CalculatorState, bands: PackageBands): ServiceGroup[] {
  const full = s.plan === 'accounting';
  const daily = s.processing === 'daily';
  const books = daily ? 'Every working day' : 'Monthly';
  const personalTax = s.personalTaxPeople > 0;
  const groups: ServiceGroup[] = [
    {
      id: 'accounting',
      title: 'Accounting and tax',
      rows: full
        ? some([
            row(
              'Business review',
              REVIEW_WHEN[s.review],
              'A report on your key numbers, with a senior accountant’s written view of what’s going well, what needs attention and what to do next. You can ask for a call to talk it through.',
            ),
            row(
              'Annual financial statements',
              'After year-end',
              'Your profit or loss, what the business owns and what it owes. For you, SARS, CIPC and your bank. They are not audited or reviewed.',
            ),
            row(
              'Income tax return',
              'Every year',
              'We prepare the return for your business and submit it to SARS. If you trade in your own name, this is your own return.',
            ),
            row(
              'Provisional tax returns',
              'Every provisional tax period',
              'We prepare each return from your estimated taxable income and submit it to SARS.',
            ),
            s.vat === true && row('VAT returns', 'Every VAT period', 'We prepare your VAT201 and submit it to SARS.'),
            row('CIPC annual return', 'Every year', 'For a company or close corporation. We prepare it and submit it to CIPC.'),
            row(
              'Beneficial ownership filing',
              'When CIPC requires it',
              'For a company or close corporation. We tell CIPC who ultimately owns or controls it.',
            ),
          ])
        : [],
    },
    {
      id: 'books',
      title: 'Bookkeeping and Xero',
      rows: full
        ? some([
            row(
              'Updated books',
              books,
              `${
                daily
                  ? 'We process what has reached us each working day'
                  : 'We record your bank transactions and cash purchases'
              }, ${bands.transactions} a month.`,
            ),
            row('Bank reconciliation', 'After month-end', 'We check your books against your bank, so the two agree.'),
            s.supplierBills &&
              row(
                'Supplier bills',
                'As part of your bookkeeping',
                'We record the bills you send us, match them to your payments and check them against the supplier statements you send.',
              ),
            s.kpiPulse &&
              row(
                'Weekly KPI pulse',
                'Weekly',
                'A short written note on the numbers that matter most to your business, agreed with you at the start, and what to act on.',
              ),
            row(
              'Xero accounting software',
              'While you’re our client',
              'We choose and pay for the Xero plan that fits this work. If you’d like to send your own invoices from Xero, we choose a plan that lets you.',
            ),
          ])
        : [],
    },
    {
      id: 'payroll',
      title: 'Payroll',
      rows: hasPayroll(s)
        ? [
            row(
              'Payslips and payrun report',
              'Every pay run',
              `Payslips for ${bands.employees}. Pay them every month, every two weeks or every week: your fee stays the same.`,
            ),
            row('PAYE and UIF', 'Monthly', 'We file your EMP201 with SARS, with SDL if it applies to you.'),
            row('UIF employee declaration', 'Monthly', 'We declare your employees to the UIF.'),
            row('Payroll reconciliation', 'Twice a year', 'We check your payroll against what was declared to SARS and submit your EMP501.'),
            row('IRP5 certificates', 'At tax year-end', 'Your employees’ tax certificates, showing what they earned and the tax deducted.'),
            row('COIDA Return of Earnings', 'Every year', 'We prepare and submit your yearly return to the Compensation Fund.'),
          ]
        : [],
    },
    {
      id: 'support',
      title: personalTax ? 'Support and personal tax' : 'Support',
      rows: some([
        full &&
          row('Dedicated finance team', 'All year', 'A team that knows your business, led by your own accountant.'),
        row('Email support', WORK_HOURS, 'Email us and we reply within 2 business days. Calls are by appointment.'),
        s.prioritySupport &&
          row(
            'Priority support on WhatsApp',
            WORK_HOURS,
            'A dedicated channel to your accountant and team. Message us before 15:00 for a reply the same business day, or from 15:00 for a reply by 12:00 the next business day. A reply is the answer, or when you can expect it.',
          ),
        personalTax &&
          row(
            `Personal tax returns for ${people(s.personalTaxPeople)}`,
            'Every year',
            'We prepare and submit one income tax return (ITR12) for each person.',
          ),
      ]),
    },
  ];
  return groups.filter((g) => g.rows.length > 0);
}

/** When the work starts: the proposal's own first fee note. */
export function feeStart(s: CalculatorState): string {
  return s.plan === 'accounting'
    ? 'Billed monthly in advance. Your first close runs in the following new month.'
    : 'Billed monthly in advance. We agree the month of your first payroll run with you when we set up your payroll in SimplePay.';
}

/** What moves the fee, and how it is checked. */
export function feeReview(s: CalculatorState): string {
  const full = s.plan === 'accounting';
  const basis = list(some([full && 'your annual revenue', full && 'your monthly transactions', hasPayroll(s) && 'the number of people on your payroll']));
  return `Your fee is based on ${basis}. ${
    full ? `${TRANSACTION_MEANS} Invoices, supplier bills and journals don't count. ` : ''
  }${PLAN_REVIEW_ALLOWANCE_NOTE} We may also update our prices once a year, from 1 March, with at least 30 days' written notice.`.replaceAll("'", '’');
}

/** What the client does. */
export function clientDuties(s: CalculatorState): ScopeNote[] {
  const full = s.plan === 'accounting';
  const pays = hasPayroll(s);
  return some([
    full &&
      note(
        'Your records',
        'Send us your bank statements, invoices and supporting documents in good time, and the slips for anything you pay for in cash.',
      ),
    full && s.supplierBills && note('Supplier bills', 'Send us your bills as they arrive, and supplier statements every month.'),
    full &&
      note(
        'Customer invoices',
        'You create and send your invoices, and collect what you’re owed. We match the payments to them only once we’ve confirmed that with you by email.',
      ),
    pays &&
      note(
        'Pay runs',
        'Tell us how often and on which days you pay your staff. Send us changes and new starters’ details before the cut-off: for monthly pay, 17:00 two business days before pay day, and for weekly or two-weekly pay, the time we agreed with you. If we don’t hear from you by then, we run monthly pay on last month’s information. Check the payslips and payrun report before you pay.',
      ),
    s.personalTaxPeople > 0 && note('Personal tax', 'Send us each person’s tax documents when we ask for them.'),
    note('Payments', `You make every payment yourself: ${list(some([full && 'suppliers', pays && 'staff', 'SARS']))}.`),
    note(
      'Accurate information',
      'Make sure what you give us is complete and accurate, and tell us when things change. Approve returns before we submit them where we ask you to.',
    ),
    full && note('Moving from another accountant?', 'With your go-ahead, we ask them for your records.'),
  ]);
}

export interface LimitGroup {
  title: string;
  notes: ScopeNote[];
}

/** What the fee does not cover: what was left out, where a service stops, and what is quoted. */
export function packageLimits(s: CalculatorState): LimitGroup[] {
  const full = s.plan === 'accounting';
  const pays = hasPayroll(s);
  const leftOut = some([
    ...(full ? [] : ['accounting', 'bookkeeping', 'business tax returns', 'VAT returns']),
    full && !pays && 'payroll',
    full && !s.supplierBills && 'supplier bills',
    full && !s.kpiPulse && 'the weekly KPI pulse',
    PRIORITY_SUPPORT_FOR_NEW_CLIENTS && !s.prioritySupport && 'priority support on WhatsApp',
    s.personalTaxPeople === 0 && (full ? 'extra personal tax returns' : 'personal tax returns'),
  ]);
  const groups: LimitGroup[] = [
    {
      title: 'Not in this package',
      notes: some([
        leftOut.length > 0 && note('Not selected', sentence(list(leftOut))),
        full &&
          s.vat === false &&
          note(
            'VAT returns',
            'You told us you’re not registered for VAT. Tell us if your taxable sales come close to R2.3 million in any 12 months, because you must then register.',
          ),
      ]),
    },
    {
      title: 'Where our services stop',
      notes: some([
        full &&
          s.review === 'yearly' &&
          note(
            'Yearly business review',
            'For businesses with annual revenue up to R2.5 million that aren’t registered for VAT and don’t have to be. Tell us straight away if that changes. We then send you an updated proposal with a quarterly review, and VAT returns if you need them. The new fee applies once you accept it.',
          ),
        note(
          full ? 'Behind on your books?' : 'Behind on your payroll?',
          'Work for the 3 months before your plan starts is included, if it would have been in scope then. We quote anything older before we begin.',
        ),
        full &&
          note(
            'Accounting',
            'We don’t do independent audits or assurance work, send your customer invoices or collect what customers owe you. Xero add-ons and other software aren’t included.',
          ),
        pays && note('Payroll', 'We don’t draft employment contracts or handle CCMA and labour disputes.'),
        note('Reply times', 'These are our service standards, not guarantees. We tell you when something will take longer.'),
        note(
          full ? 'CIPC and SARS charges' : 'SARS charges',
          full
            ? 'Statutory fees, such as CIPC filing fees, and any penalties or interest are yours to pay.'
            : 'Any penalties or interest are yours to pay.',
        ),
      ]),
    },
    {
      title: 'Quoted separately',
      notes: some([
        note(
          'A letter from SARS?',
          `We submit your ${full ? '' : 'payroll '}returns as part of your fee. We quote audits, verifications, objections and disputes separately.`,
        ),
        note(
          'Registrations and changes',
          `${
            full ? 'VAT, ' : ''
          }PAYE, UIF, SDL and COIDA registration, company or trust registrations and deregistrations, any other regulatory registration, and changes to your details at CIPC or SARS.`,
        ),
        note(
          'Personal provisional tax',
          `Provisional tax returns for directors, partners or family members in their own names.${
            full ? ' If you trade in your own name, your own are included.' : ''
          }`,
        ),
        note('Planning and projects', 'Budgets, cash-flow forecasts, tax strategy and once-off projects.'),
      ]),
    },
  ];
  return groups.filter((g) => g.notes.length > 0);
}

/** A line of the fee, in the words the proposal uses for it. */
export function feeLineName(slug: PackageLineSlug, s: CalculatorState, employees: string): string {
  switch (slug) {
    case 'accounting':
      return `Accounting and tax, with a ${s.review} business review`;
    case 'bookkeeping':
      return `Bookkeeping, updated every ${s.processing === 'daily' ? 'working day' : 'month'}`;
    case 'vat':
      return 'VAT returns';
    case 'suppliers':
      return 'Supplier bills';
    case 'payroll':
      return `Payroll for ${employees}`;
    case 'priority-support':
      return 'Priority support';
    case 'kpi-pulse':
      return 'Weekly KPI pulse';
    case 'personal-tax':
      return `Personal tax returns for ${people(s.personalTaxPeople)}`;
  }
}
