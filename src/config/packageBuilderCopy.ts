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
  editBusiness: 'Edit business details',
  confirm: 'This looks right',
  changePackage: 'Change my package',
  send: 'Send my proposal',
  perMonth: 'per month',
  xero: 'Xero included',
  /** Capucor is not VAT-registered, so the price is final. Change this line if that changes. */
  noVat: 'No VAT is added',
  readMore: 'Read more',
  showLess: 'Show less',
} as const;

export const PACKAGE_COPY = {
  title: 'Your monthly fee',
  included: 'What’s included in my fee?',
  includedNext: 'The full schedule and its limits are on the next page.',
} as const;

/** The questions beside the fee. Each answer is behind "Read more", and follows what is chosen. */
export const QUESTION_COPY = {
  review: {
    title: 'How often would you like a business review?',
    options: { yearly: 'Yearly', quarterly: 'Quarterly', monthly: 'Monthly' } satisfies Record<ReviewFrequency, string>,
    more: (review: ReviewFrequency) => [
      `${{ yearly: 'Once a year', quarterly: 'Every three months', monthly: 'Every month' }[review]}, a senior accountant sends you a report on your key numbers and writes to you in plain words: what’s going well, what needs attention and what to do next. You can ask for a call to talk it through.`,
    ],
  },
  books: {
    title: 'How often should we update your books?',
    options: { monthly: 'Monthly', daily: 'Every working day' },
    more: (daily: boolean, transactions: string) => [
      daily
        ? 'We process what has reached us each working day, so you see where you stand during the month. We still check your books against your bank after every month-end.'
        : 'We record your bank transactions and cash purchases every month, and check your books against your bank after month-end. Choose every working day to see where you stand during the month.',
      `Your fee covers ${transactions} a month. We count bank and card statement lines, and purchases you pay for in cash. Invoices, supplier bills and journals don’t count.`,
    ],
  },
  pulse: {
    title: 'Would you like a weekly update on your key numbers?',
    /** While the books are updated once a month. */
    locked: 'Available with daily bookkeeping.',
    more: (daily: boolean) => [
      `The Weekly KPI pulse is a short note every week on the numbers that matter most to your business, and what to act on. We agree the numbers with you at the start.${
        daily ? '' : ' It needs books that are up to date, so it comes with updates every working day.'
      }`,
    ],
    removed: 'Weekly KPI pulse removed.',
    available: 'The weekly update is now available.',
  },
  bills: {
    title: 'Should we record your supplier bills?',
    more: [
      'You send us your bills as they arrive, and supplier statements every month. We record the bills, match them to your payments and check them against the statements. You still make the payments.',
    ],
  },
  priority: {
    title: 'Would you like priority support on WhatsApp?',
    more: [
      'Every client can email us, and we reply within 2 business days.',
      'With priority support you also get a dedicated WhatsApp channel to your team. Message us before 15:00 on a business day and we reply the same day, or from 15:00 and we reply by 12:00 the next business day. A reply is the answer, or when you can expect it.',
    ],
  },
  tax: {
    title: { accounting: 'How many personal tax returns should we add?', payroll: 'How many personal tax returns should we file?' },
    none: 'None',
    more: (full: boolean) => [
      `For you, your partner or your co-directors. We prepare and submit one income tax return for each person, every year. Personal provisional tax returns are quoted separately.${
        full ? ' If you trade in your own name, your own returns are already included, so count other people only.' : ''
      }`,
    ],
  },
} as const;

export const CHECK_COPY = {
  title: 'Check your package',
  label: 'Proposal overview',
  fee: 'Your monthly fee',
  /** As on the proposal. Goes with BUILDER_COPY.noVat. */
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
    monthly: { title: 'Every month', body: 'You see the full picture after month-end.' },
    daily: { title: 'Every working day', body: 'You see where you stand during the month.' },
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
