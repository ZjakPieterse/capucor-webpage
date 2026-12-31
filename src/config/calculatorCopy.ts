// Copy for the /pricing calculator. Kept apart from config/tiers.ts, which
// holds the package definitions. Build-a-plan E4 (Zjak, 2026-12-02): minimal
// text, every line below confirmed by Zjak on 2 Dec.

import type { CalculatorPlan } from '@/types';

// The top of the first two pages keeps the live look and words (Zjak, 2026-12-31).
export const INTRO_COPY = {
  plan: {
    heading: 'See your price in a few minutes',
    intro: "Select what you need help with. We'll shape the rest around you.",
  },
  business: {
    heading: 'Build your subscription',
    intro: 'Tell us more about your business, so your price fits you.',
  },
} as const;

// Page 1, on its own (Zjak, 2026-12-31): a tap goes straight on.
export const PLAN_CHOICE_COPY = {
  // Names the two choices for screen readers.
  title: 'How can we help?',
  plans: {
    accounting: { title: 'Monthly accounting' },
    payroll: { title: 'Payroll only' },
  } satisfies Record<CalculatorPlan, { title: string }>,
} as const;

// Page 2, your business: the names alone, with no line of explanation below
// them (Zjak, 2026-12-31).
export const BUSINESS_FIELD_COPY = {
  revenue: 'Annual revenue',
  transactions: 'Monthly transactions to process',
  vat: 'Are you registered for VAT?',
  invoicing: 'Will you send your invoices from Xero?',
  payroll: 'Should we do your payroll too?',
  employees: 'Active employees',
  placeholder: 'Choose an option',
  chooseOne: 'Please choose one.',
  chooseYesNo: 'Please choose yes or no.',
} as const;

// The package step of a proposal that offers several packages (sent before the
// packages built from parts, or from the staff builder).
export const PACKAGES_COPY = {
  why: 'Every package covers the essentials. The difference is the level of support and insight.',
} as const;

// The polite live region that names the new screen after each move (audit
// A14). Focus goes to the screen's heading; this adds where the visitor is.
export const stepAnnouncement = (index: number, total: number) => `Step ${index} of ${total}`;

// The packages differ by rhythm, so the side-by-side table shows these rows
// as a value per package instead of cumulative ticks (a tick for Premium on
// "processed monthly" and "processed weekly" read as all three at once).
// `replaces` lists the TIER_HIGHLIGHTS texts these rows stand in for; the
// table drops those from its tick rows. Web-only (tiers.ts is paired).
export interface RhythmRow {
  label: string;
  tooltip: string;
  values: Record<'basic' | 'pro' | 'premium', string>;
  replaces: string[];
}

// The business review is one row since the Premium redesign (Zjak,
// 2026-10-24; renamed from "insights report and business health check"
// 2026-11-11): a written review, a call only when the client wants one. The
// processing tooltip says the client captures their own sales invoices (Zjak,
// same day); receivables are reviewed on every package.
export const RHYTHM_ROWS: RhythmRow[] = [
  {
    label: 'Processing',
    tooltip:
      'How often we capture and reconcile your bank, including checking which customers have paid. You capture your own sales invoices; we request bank statements at every monthly close.',
    values: { basic: 'Monthly', pro: 'Weekly', premium: 'Daily' },
    replaces: ['Monthly processing', 'Weekly processing', 'Daily processing'],
  },
  {
    label: 'Business review',
    tooltip:
      "A report pack on your key numbers, with a senior accountant's written review of what's going well, what needs attention and what to do next. If you'd like to talk it through, you can ask for a call.",
    values: { basic: 'Quarterly', pro: 'Monthly', premium: 'Monthly' },
    replaces: [
      'Quarterly business review',
      'Monthly business review',
    ],
  },
];

// The details form behind "Send my proposal". The proposal is only ever
// emailed (Zjak, 2026-12-01), so the link reaches only someone who can read it.
export const PROPOSAL_FORM_COPY = {
  title: 'Where should we send your proposal?',
  body: 'You’ll review and sign from the email, when you’re ready.',
  submit: 'Send my proposal',
  submitting: 'Sending your proposal...',
  sentTitle: 'Check your inbox',
  pendingTitle: 'Your proposal is ready',
} as const;

// The /pricing trust bar. Sentence case, one fact each (funnel review F13,
// 2026-10-08): "No lock-in contracts" and "Cancel with 30 days' notice" said
// the same thing twice, so they are one item now. 'SARS registered' said
// registered as what; we act from a tax practitioner eFiling profile (Zjak,
// 2026-10-12).
export const PRICING_TRUST_ITEMS = [
  'Registered tax practitioner',
  'Predictable monthly fee',
  'Dedicated finance team',
  'No lock-in: 30 days’ notice to cancel',
] as const;
