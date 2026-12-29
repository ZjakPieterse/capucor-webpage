// Wording of the calculator that builds one package from parts (Zjak,
// 2026-12-28). Plain words: a reader with no
// accounting background must follow every line. No prices on a choice; the
// effect shows only in the live price.

import type { PayFrequency, Processing, ReviewFrequency } from './packageParts';

export const BUILDER_COPY = {
  next: 'Continue',
  finish: 'See your package',
  backToPackage: 'Back to your package',
  /** The same button in the phone's bar, where the long label does not fit. */
  backShort: 'Done',
  send: 'Send my proposal',
  recommended: 'Recommended',
  panelTitle: 'Your package',
  fee: 'Your monthly fee',
  feeSoFar: 'Your monthly fee so far',
  /** Under the price in the phone's bar, until every page has been opened. */
  soFar: 'So far',
  panelEmpty: 'Your price builds up here, one part at a time, as you answer.',
  /** Capucor is not VAT-registered, so the price is final. Change this line if that changes. */
  noVat: 'No VAT is added',
  /** The phone's bar: tap the price to see the package. */
  peek: 'See what’s included',
} as const;

/** One line of help under a business question. A transaction is a bank line or a cash purchase (Zjak, 2026-12-28). */
export const BUSINESS_HINTS = {
  transactions: 'Lines on your bank statement, plus anything you pay for in cash. A good guess is fine.',
} as const;

export const BOOKS_COPY = {
  title: 'How up to date should your books be?',
  intro: 'We record and check what moves through your bank account. You choose how often.',
  options: {
    monthly: { title: 'Every month', body: 'For owners who look at the numbers after month-end.' },
    weekly: { title: 'Every week', body: 'For owners who make decisions during the month.' },
    daily: { title: 'Every working day', body: 'For busy businesses that want numbers close to today’s.' },
  } satisfies Record<Processing, { title: string; body: string }>,
  monthTitle: 'When your books are updated',
  month: {
    monthly: 'Once, after month-end.',
    weekly: 'Every week, and again after month-end.',
    daily: 'Every working day, and again after month-end.',
  } satisfies Record<Processing, string>,
} as const;

export const REVIEW_COPY = {
  title: 'How often would you like a business review?',
  intro: 'A senior accountant writes to you in plain words: what’s going well, what needs attention and what to do next.',
  options: {
    yearly: { title: 'Once a year', body: 'Your books are still kept up to date. Only the review is yearly.' },
    quarterly: { title: 'Every three months', body: 'A regular check on where the business stands.' },
    monthly: { title: 'Every month', body: 'For a business that’s growing or changing quickly.' },
  } satisfies Record<ReviewFrequency, { title: string; body: string }>,
  sampleTitle: 'What a review looks like',
  sampleOpen: 'See an example review',
  sampleClose: 'Close the example',
} as const;

export const DAILY_COPY = {
  intro: 'Switch on what you need and leave the rest off.',
  payrollTitle: 'How often do you pay your staff?',
  payrollIntro: 'We prepare payslips for every pay run.',
  invoicing: {
    title: 'Invoice your customers from Xero',
    body: 'You create and send your invoices in Xero, your accounting software, and see who still owes you. Invoicing and supplier bills share one bigger Xero plan, which your fee includes when you choose either.',
  },
  suppliers: {
    title: 'Keep track of supplier bills',
    body: 'Send us the bills. We record them, match them to your payments and check supplier statements. You make the payments. Invoicing and supplier bills share one bigger Xero plan, which your fee includes when you choose either.',
  },
  pay: { body: 'Choose every one that applies.' },
  frequencies: {
    monthly: 'Every month',
    fortnightly: 'Every two weeks',
    weekly: 'Every week',
  } satisfies Record<PayFrequency, string>,
} as const;

export const SUPPORT_COPY = {
  intro: 'Every client can email us, and we reply within 2 business days. Add more if it would be useful.',
  priority: {
    title: 'Priority support',
    body: 'A dedicated WhatsApp channel to your accountant and team. Message us before 15:00 and we reply the same business day.',
  },
  pulse: {
    title: 'Weekly KPI pulse',
    body: 'A short note every week on the numbers that matter most to your business, and what to act on.',
    locked: 'You can add it when your books are updated every week or every working day.',
  },
  tax: {
    title: 'Personal tax returns',
    body: 'For you, your partner or your co-directors. We prepare and submit one income tax return for each person, every year.',
    /** With accounting only: a sole proprietor's own return is part of the package. */
    own: 'If you trade in your own name, your own return is already in your package.',
  },
} as const;

export const FINAL_COPY = {
  title: 'Your package is ready',
  intro: 'Built around your answers. Change anything before we send your proposal.',
  breakdown: 'What makes up your monthly fee',
  note: 'We’ll email your proposal. You read and sign it from there. No payment is required to get started.',
  /** The terms' catch-up rule in one line, where the price is read (2026-12-29). */
  catchUp: 'Behind on your books? The 3 months before your plan starts are included. We quote anything older first.',
  /** Payroll only: the package holds no bookkeeping to catch up. */
  catchUpPayroll: 'Behind on your payroll? The 3 months before your plan starts are included. We quote anything older first.',
  switching: 'Moving from another accountant? With your go-ahead, we ask them for your records.',
} as const;

/** The heading of each service's page (Zjak, 2026-12-29: one page per service). */
export const PAGE_COPY = {
  accounting: {
    title: 'Your accounting',
    intro: 'We take care of your tax and yearly statements. You choose how closely you follow the numbers.',
    invoicing: 'Will you send your invoices from Xero?',
  },
  bookkeeping: { title: 'Your bookkeeping', extras: 'What else would help?' },
  payroll: { title: 'Your payroll', filing: 'We also file PAYE and UIF with SARS every month.' },
  support: { title: 'Anything else?' },
} as const;

/** The table under the finished package; its rows are in lib/packageDetails.ts. */
export const DETAILS_COPY = {
  title: 'See everything in your package',
  intro: 'What each part covers and how often we do it.',
  item: 'What’s included',
  when: 'How often',
  leftOut: 'Not in your package',
  add: 'Add',
} as const;
