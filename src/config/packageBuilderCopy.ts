// Wording of the calculator that builds one package from parts (Zjak,
// 2026-12-28). Draft for his comments. Plain words: a reader with no
// accounting background must follow every line. No prices on a choice; the
// effect shows only in the live price.

import type { PayFrequency, Processing, ReviewFrequency } from './packageParts';

export const BUILDER_COPY = {
  next: 'Continue',
  seePrice: 'See your price',
  finish: 'See your package',
  backToPackage: 'Back to your package',
  /** The same button in the phone's bar, where the long label does not fit. */
  backShort: 'Done',
  send: 'Send my proposal',
  recommended: 'Recommended',
  panelTitle: 'Your package',
  shaped: 'Shaped by you',
  core: 'Included for every client',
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
  sampleBody: 'Your key numbers and what to act on next. This example is for a made-up business.',
  sampleOpen: 'Open the example',
  sampleClose: 'Close the example',
} as const;

export const DAILY_COPY = {
  title: 'What should we take off your hands?',
  intro: 'Switch on what you need and leave the rest off.',
  payrollTitle: 'How often do you pay your staff?',
  payrollIntro: 'We prepare payslips for every pay run.',
  invoicing: {
    title: 'Invoice your customers from Xero',
    body: 'Send your invoices from Xero, your accounting software, and see who still owes you.',
  },
  suppliers: {
    title: 'Keep track of supplier bills',
    body: 'Send us the bills. We record them, match them to your payments and check supplier statements. You make the payments.',
  },
  pay: { title: 'How often do you pay your staff?', body: 'Choose every one that applies.' },
  frequencies: {
    monthly: 'Every month',
    fortnightly: 'Every two weeks',
    weekly: 'Every week',
  } satisfies Record<PayFrequency, string>,
} as const;

export const SUPPORT_COPY = {
  title: 'Would you like extra support?',
  intro: 'Help by email is included for every client. Add more if it would be useful.',
  priority: {
    title: 'Priority support',
    body: 'A dedicated WhatsApp channel to your accountant and team.',
  },
  pulse: {
    title: 'Weekly KPI pulse',
    body: 'A short note every week on the numbers that matter most to your business, and what to act on.',
    locked: 'Available when your books are updated every week or every working day.',
  },
  tax: {
    title: 'Personal tax returns',
    body: 'For you, your partner or your co-directors. We prepare and submit each yearly return.',
  },
} as const;

export const FINAL_COPY = {
  title: 'Your package is ready',
  intro: 'Built around your answers. Change anything before we send your proposal.',
  breakdown: 'What makes up your monthly fee',
  note: 'We’ll email your proposal. You read and sign it from there. No payment is required to get started.',
  previewOnly: 'Preview only: nothing was sent.',
} as const;

export const CORE_LINES = {
  accounting: ['Dedicated finance team', 'Annual financial statements', 'SARS & CIPC submission', 'Xero accounting software'],
  payroll: ['Payslips for every employee', 'Monthly PAYE and UIF (EMP201)', 'Twice-yearly EMP501 reconciliation', 'Annual COIDA return'],
} as const;
