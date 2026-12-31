// Wording of the calculator that builds one package from parts, approved line
// by line on the mock-up (Zjak, 2026-12-31). Plain words: a reader with no
// accounting background must follow every line. ⛔ No price and no rand
// difference on a choice: only the one monthly fee changes.

import type { ReviewFrequency } from './packageParts';

/** The four pages, as the steps above them name them. */
export const STEP_NAMES = ['Your needs', 'Your business', 'Your package', 'Check'] as const;

export const BUILDER_COPY = {
  seePrice: 'See your price',
  next: 'Continue',
  confirm: 'This looks right',
  send: 'Send my proposal',
  fee: 'Your monthly fee',
  /** Capucor is not VAT-registered, so the price is final. Change this line if that changes. */
  noVat: 'No VAT is added',
  change: 'Change',
  changeAnswers: 'Change your answers',
  changeSomething: 'Change something',
} as const;

export const PACKAGE_COPY = {
  title: 'Here’s your price',
  intro: 'This is what you’d pay each month. Extras are optional, and your fee changes when you add one.',
  extras: 'Optional extras',
  included: 'See what’s included',
  /** On a card whose extras are all taken. */
  changeChoices: 'Change your choices',
  noPayroll: 'Not in your package',
  sarsQuoted: 'SARS audits, verifications and disputes are quoted separately.',
} as const;

export const BOOKS_COPY = {
  title: 'How often should we update your books?',
  intro: 'We record what moves through your bank account, and check it after every month-end.',
  options: {
    monthly: { title: 'Every month', body: 'You see the full picture after month-end.' },
    daily: { title: 'Every working day', body: 'You see where you stand during the month.' },
  },
  invite: { benefit: 'Know where you stand any day of the month', name: 'Books updated every working day' },
} as const;

export const REVIEW_COPY = {
  title: 'How often should we review your business with you?',
  intro:
    'A senior accountant writes to you in plain words: what’s going well, what needs attention and what to do next. You can ask for a call to talk it through.',
  options: {
    yearly: { title: 'Once a year', body: 'You look back once, at year-end.' },
    quarterly: { title: 'Every three months', body: 'A regular check on where you stand.' },
    monthly: { title: 'Every month', body: 'You can act while there’s still time to change the month ahead.' },
  } satisfies Record<ReviewFrequency, { title: string; body: string }>,
  invite: { benefit: 'See your business clearly every month', name: 'Monthly business review' },
} as const;

export const PULSE_COPY = {
  title: 'Weekly KPI pulse',
  body: 'A short note every week on your most important numbers, and what to act on.',
  /** While the books are updated once a month. */
  locked: 'A short note every week on your most important numbers. Choose “Every working day” to add it.',
  invite: { benefit: 'Get your most important numbers every week', name: 'Weekly KPI pulse' },
} as const;

export const SUPPLIERS_COPY = {
  question: 'Should we record your supplier bills?',
  title: 'Hand us your supplier bills',
  body: 'You send us the bills. We record them and match them to your payments. You make the payments.',
  invite: { benefit: 'See what you still owe your suppliers', name: 'Supplier bills' },
} as const;

export const PAYROLL_COPY = {
  question: 'Active employees',
  /** Weekly pay costs nothing extra, whatever the team size (Zjak, 2026-12-31). */
  body: 'Weekly, every two weeks or monthly: the price is the same.',
  add: 'Choose a number to add payroll. We do the payslips and file PAYE and UIF.',
  none: 'No payroll',
  invite: { benefit: 'Let us do your payslips and SARS returns', name: 'Payroll' },
} as const;

export const SUPPORT_COPY = {
  priority: {
    question: 'How quickly do you need answers?',
    intro: 'Every client can email us, and we reply within 2 business days.',
    title: 'Priority support',
    body: 'Your own WhatsApp channel to your team. Message us before 15:00 and we reply the same business day.',
    invite: { benefit: 'Get an answer the same day', name: 'Priority support on WhatsApp' },
  },
  tax: {
    question: 'Should we do personal tax returns too?',
    body: 'For you, your partner or your co-directors, every year.',
    /** With accounting only: a sole proprietor's own return is part of the package. */
    own: 'If you trade in your own name, your own return is already in your package.',
    invite: { benefit: 'Leave your own tax return to us', name: 'Personal tax returns' },
  },
} as const;

export const CHECK_COPY = {
  title: 'This is what you’ll get',
  intro: 'Check that it fits your business. You can still change anything.',
  noPayment: 'No VAT is added. No payment is required to get started.',
  breakdown: 'What makes up this fee',
  total: 'Total a month',
  /** The terms' catch-up rule in one line, where the price is read (2026-12-29). */
  catchUp: {
    books: 'Behind on your books?',
    payroll: 'Behind on your payroll?',
    body: 'The 3 months before you start are included. We’ll quote anything older first.',
  },
  switching: { title: 'Moving from another accountant?', body: 'With your go-ahead, we ask them for your records.' },
  sars: {
    title: 'A letter from SARS?',
    body: 'We submit your returns as part of your fee. We quote audits, verifications and disputes separately.',
  },
} as const;
