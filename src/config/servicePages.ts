/**
 * The three disciplines, as the homepage services cards and the service pages
 * tell them. One source, so every item on a card is explained on that page
 * (Zjak, 2026-10-11). What sits under which service, what is optional and what
 * the visitor chooses follow the calculator on /pricing (2026-12-29).
 *
 * Each item says what we do (`description`) and what that means for the owner
 * (`covered`). Keep deadlines conditional on the client's information.
 *
 * ⚠️ PAYROLL's item titles are printed on proposals (lib/schedule.ts): don't
 * reword them here alone.
 */

import { BOOKS_COPY, DAILY_COPY, PAGE_COPY, REVIEW_COPY, SUPPORT_COPY } from '@/config/packageBuilderCopy';
import { PAY_FREQUENCIES, PROCESSING } from '@/config/packageParts';

export interface ServiceItem {
  title: string;
  description: string;
  covered: string;
}

/** The one thing a visitor decides about this service on /pricing. */
export interface ServiceChoice {
  title: string;
  intro: string;
  options: { title: string; body?: string }[];
}

export interface ServicePage {
  slug: 'accounting' | 'bookkeeping' | 'payroll';
  title: string;
  href: string;
  /** Short tagline under the card title. */
  hook: string;
  /** Two sentences on what it means for the owner. */
  body: string;
  /** In every package that has this service. */
  items: ServiceItem[];
  choice: ServiceChoice;
  /** Optional, at an extra fee. */
  extras: Pick<ServiceItem, 'title' | 'description'>[];
  /** The homepage card lists the extras too, marked as optional. */
  extrasOnCard?: true;
}

export const ACCOUNTING: ServicePage = {
  slug: 'accounting',
  title: 'Accounting',
  href: '/accounting',
  hook: 'Compliance, covered',
  body: "Your tax and filings are done before anyone asks, so you know what's due before it lands. A senior accountant tells you how the business is doing.",
  items: [
    {
      title: 'Annual financial statements',
      description:
        'Compiled each year by a professional accountant from the books we keep, and checked before they reach you. Ready for SARS, your bank, a funder or a buyer.',
      covered: 'Ready when the bank asks.',
    },
    {
      title: 'Income and provisional tax',
      description:
        "Your company's income tax return and provisional tax calculated correctly and submitted on time as each deadline in your tax year arrives, when we have your information in time.",
      covered: "No tax bill you didn't see coming.",
    },
    {
      title: 'VAT reports and submission',
      description:
        "If you're VAT-registered, your VAT201 prepared and submitted every cycle, monthly or every two months, with input and output VAT reconciled before it goes in.",
      covered: 'Every VAT cycle, handled.',
    },
    {
      title: 'CIPC annual compliance',
      description:
        "Your CIPC annual return and beneficial ownership declaration lodged together each year, with your company details kept up to date. These filings are what keep your company registered.",
      covered: 'Your company stays registered.',
    },
    {
      // A written review; a call only when the client wants one (Zjak, 2026-11-11).
      title: 'Business review delivered',
      description:
        "A report pack on your key numbers, with a senior accountant's written review of what's going well, what needs attention and what to do next. If you'd like to talk it through, you can ask for a call.",
      covered: 'You know what to do next.',
    },
    {
      title: 'Xero accounting software',
      description:
        'Your Xero subscription is part of your fee, set up for your business with your bank feeds connected. Supplier bills and invoicing need a bigger Xero plan, and your price shows what it adds. Your records stay yours: if you ever leave, we hand over your Xero file.',
      covered: 'One fee, software included.',
    },
  ],
  choice: {
    title: REVIEW_COPY.title,
    intro: REVIEW_COPY.intro,
    options: (['quarterly', 'monthly', 'yearly'] as const).map((f) => ({
      title: REVIEW_COPY.options[f].title,
      // The calculator offers it only where it applies; here the reader must know.
      body: f === 'yearly' ? 'For businesses turning over up to R2.5m that aren’t VAT-registered.' : REVIEW_COPY.options[f].body,
    })),
  },
  extras: [
    { title: 'Customer invoicing from Xero', description: DAILY_COPY.invoicing.body },
    { title: SUPPORT_COPY.tax.title, description: `${SUPPORT_COPY.tax.body} ${SUPPORT_COPY.tax.own}` },
  ],
};

export const BOOKKEEPING: ServicePage = {
  slug: 'bookkeeping',
  title: 'Bookkeeping',
  href: '/bookkeeping',
  hook: 'Know your numbers',
  body: 'You decide from real numbers, not your bank balance. We record what moves through your bank, then check it against your statements.',
  items: [
    {
      title: 'Transactions processed',
      description:
        'Every transaction from your bank feeds captured and coded to the right account. Anything we need from you arrives as one short list.',
      covered: 'Books that show what really happened.',
    },
    {
      title: 'Bank accounts reconciled',
      description:
        'Your bank accounts and credit cards, vehicle finance and other loan accounts, and point-of-sale (POS) accounts, reconciled to their statements after every month-end. Any differences are found and cleared.',
      covered: 'Numbers you can trust.',
    },
  ],
  choice: {
    title: BOOKS_COPY.title,
    intro: BOOKS_COPY.intro,
    options: PROCESSING.map((p) => BOOKS_COPY.options[p]),
  },
  extras: [
    { title: 'Supplier bills', description: DAILY_COPY.suppliers.body },
    { title: SUPPORT_COPY.pulse.title, description: `${SUPPORT_COPY.pulse.body} ${SUPPORT_COPY.pulse.locked}` },
  ],
  extrasOnCard: true,
};

export const PAYROLL: ServicePage = {
  slug: 'payroll',
  title: 'Payroll',
  href: '/payroll',
  hook: 'Pay day, sorted',
  body: 'Your people are paid correctly, and you stop carrying SARS dates in your head. Wages flow straight into your books, so nothing is captured twice.',
  items: [
    {
      title: 'Payroll processing and payslips',
      description:
        "Gross pay, deductions and net pay calculated for every pay run, including overtime, commission, new starters and leavers. Payslips ready for pay day once your changes are in.",
      covered: 'Your team, paid correctly.',
    },
    {
      title: 'PAYE and UIF filed every month',
      description:
        'Your EMP201 prepared and submitted to SARS each month, with PAYE, UIF and SDL where it applies, and the payment reconciled to the declaration. The UIF employee declaration goes in each month too.',
      covered: 'One less SARS date to remember.',
    },
    {
      title: 'EMP501 recons and certificates',
      description:
        'The EMP501 reconciliation submitted twice a year, matching the PAYE, UIF and SDL you declared each month to what was paid, and IRP5 certificates issued for every employee at year-end.',
      covered: 'Staff file their tax without waiting on you.',
    },
    {
      title: 'COIDA annual compliance',
      description:
        'Your annual Return of Earnings filed on time from your real payroll figures, so your business stays compliant and your workers stay covered for injuries on the job.',
      covered: 'Your letter of good standing stays valid.',
    },
  ],
  choice: {
    title: DAILY_COPY.payrollTitle,
    intro: `${DAILY_COPY.payrollIntro} ${PAGE_COPY.payroll.filing}`,
    options: PAY_FREQUENCIES.map((f) => ({ title: DAILY_COPY.frequencies[f] })),
  },
  extras: [],
};

/** Homepage card order (Zjak, 2026-10-11). */
export const SERVICE_PAGES: ServicePage[] = [ACCOUNTING, BOOKKEEPING, PAYROLL];
