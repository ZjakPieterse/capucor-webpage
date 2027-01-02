// Wording of the calculator that builds one package from parts (Zjak,
// 2026-12-31; one question per choice since 2027-01-02). Plain words: a reader
// with no accounting background must follow every line. ⛔ No price and no rand
// difference on a choice: only the one monthly fee changes. What the package
// holds is in lib/packagePlain.ts.

import type { ReviewFrequency } from './packageParts';

export const BUILDER_COPY = {
  seePrice: 'See my price',
  back: 'Back',
  next: 'Review my package',
  /** In the bar on a phone, where the fee needs the room. */
  nextShort: 'Review',
  editBusiness: 'Edit business details',
  confirm: 'This looks right',
  changePackage: 'Change my package',
  send: 'Send my proposal',
  perMonth: 'per month',
} as const;

export const PACKAGE_COPY = {
  title: 'Build your package',
  fee: 'Your monthly fee',
} as const;

/** The questions beside the fee. `info` is behind each question's icon: short, since the overview has the detail. */
export const QUESTION_COPY = {
  review: {
    title: 'How often would you like a business review?',
    options: { yearly: 'Yearly', quarterly: 'Quarterly', monthly: 'Monthly' } satisfies Record<ReviewFrequency, string>,
    info: [
      'A senior accountant sends you a report on your key numbers and tells you, in plain words, what’s going well, what needs attention and what to do next.',
    ],
  },
  books: {
    title: 'How often should we update your books?',
    options: { monthly: 'Monthly', daily: 'Daily' },
    info: [
      'Monthly: you see the full picture after month-end.',
      'Daily: on working days, we process the information already available in Xero or sent to us, so you see where you stand during the month.',
    ],
  },
  pulse: {
    title: 'Would you like a weekly update on your key numbers?',
    /** While the books are updated once a month. */
    locked: 'Available with daily bookkeeping.',
    info: ['The Weekly KPI pulse: a short note on the numbers that matter most to your business, and what to act on. We agree the numbers with you at the start.'],
    removed: 'Weekly KPI pulse removed.',
    available: 'The weekly update is now available.',
  },
  bills: {
    title: 'Should we record your supplier bills?',
    info: ['You send us your bills and supplier statements. We record the bills, match them to your payments and check them against the statements. You still make the payments.'],
  },
  priority: {
    title: 'Would you like priority support on WhatsApp?',
    info: [
      'A dedicated WhatsApp channel to your team. Message us before 15:00 on a business day and we reply the same day, or from 15:00 and we reply by 12:00 the next business day. A reply is the answer, or when you can expect it.',
      'Without it, you email us and we reply within 2 business days.',
    ],
  },
  tax: {
    title: { accounting: 'How many personal tax returns should we add?', payroll: 'How many personal tax returns should we file?' },
    none: 'None',
    info: (full: boolean) => [
      'One income tax return a year for each person: you, your partner or your co-directors. Provisional tax is quoted separately.',
      ...(full ? ['If you trade in your own name, your own returns are already included, so count other people only.'] : []),
    ],
  },
} as const;

/** The answers on the overview, and the pop-up that changes one. `labels` pairs are chosen, then not chosen. */
export const SELECTION_COPY = {
  hint: 'Select any answer to change it.',
  business: 'Your business',
  package: 'Your package',
  change: 'Change',
  title: 'Change your selection',
  description: 'Your package changes once you save.',
  fee: 'Your monthly fee',
  reviewMoved: 'Your business review changes to quarterly, because a yearly review doesn’t fit this answer.',
  cancel: 'Cancel',
  save: 'Save change',
  labels: {
    vat: 'VAT registered',
    noVat: 'Not VAT registered',
    noPayroll: 'No payroll',
    review: { yearly: 'Yearly review', quarterly: 'Quarterly review', monthly: 'Monthly review' } satisfies Record<ReviewFrequency, string>,
    books: { monthly: 'Books updated monthly', daily: 'Books updated daily' },
    bills: ['Supplier bills', 'No supplier bills'],
    pulse: ['Weekly KPI pulse', 'No weekly KPI pulse'],
    priority: ['Priority support', 'No priority support'],
    tax: (people: number) => `${people} personal tax return${people === 1 ? '' : 's'}`,
    noTax: 'No personal tax returns',
  },
} as const;

export const CHECK_COPY = {
  title: 'Check your package',
  label: 'Proposal overview',
  fee: 'Your monthly fee',
  /** As on the proposal. Capucor is not VAT-registered, so the price is final: change this line if that changes. */
  feeNote: 'This is the full monthly price. No VAT is added.',
  schedule: 'Schedule of services',
  columns: { service: 'Service', what: 'What you get', when: 'When' },
  feeReview: 'How we review your fee',
  duties: 'What we need from you',
  limits: 'Limits and exclusions',
  limitsNote: 'Anything not in your schedule of services is out of scope. We quote it first, and start once you’ve accepted in writing and paid for it.',
  next: 'Next, tell us where to send your proposal. No payment or signature is needed here.',
} as const;

// The service pages explain two of these choices in full (config/servicePages.ts).
export const BOOKS_COPY = {
  title: 'How often should we update your books?',
  intro: 'We record what moves through your bank account, and check it after every month-end.',
  options: {
    monthly: { title: 'Monthly', body: 'You see the full picture after month-end.' },
    daily: {
      title: 'Daily',
      body: 'On working days, we process the information already available in Xero or sent to us. You see where you stand during the month.',
    },
  },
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
} as const;

export const SUPPORT_COPY = {
  tax: {
    /** With accounting only: a sole proprietor's own return is part of the package. */
    own: 'If you trade in your own name, your own return is already in your package.',
  },
} as const;
