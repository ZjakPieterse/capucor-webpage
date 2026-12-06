// Copy for the /pricing calculator. Kept apart from config/tiers.ts, which
// holds the package definitions. Build-a-plan E4 (Zjak, 2026-12-02): minimal
// text, every line below confirmed by Zjak on 2 Dec.

import { RECOMMENDED_TIER } from '@/config/tiers';
import type { CalculatorPlan } from '@/types';

// Step 0: two title-only tiles (the live list cards felt "very cheap"). The
// title is screen-reader-only since 3 Dec: the page heading leads this screen.
// Annual only is a future third tile; the grid is ready for it.
export const PLAN_CHOICE_COPY = {
  title: 'How can we help?',
  plans: {
    accounting: { title: 'Monthly accounting' },
    payroll: { title: 'Payroll only' },
  } satisfies Record<CalculatorPlan, { title: string }>,
} as const;

// Step 1, your business: one field per line, the live option wording.
export const BUSINESS_FIELD_COPY = {
  revenue: 'Annual revenue',
  transactions: 'Monthly transactions to process',
  vat: 'VAT registered',
  payroll: 'Payroll',
  employees: 'Active employees',
  // The word beside each switch confirms the answer (Zjak, 2026-12-02).
  vatState: { on: 'Yes', off: 'No' },
  payrollState: { on: 'Included', off: 'Not required' },
  placeholder: 'Choose an option',
  next: 'See your packages',
  nextPayroll: 'See your price',
} as const;

// Step 2, your packages. The proposal always carries all three; "Choose …"
// only pre-selects one, and the client confirms and signs from the email. No
// caption under the buttons (Zjak, 2026-12-06: cleaner).
export const PACKAGES_COPY = {
  title: 'Find the right fit for your business',
  why: 'Every package covers the essentials. The difference is the level of support and insight.',
  payrollTitle: 'Your payroll package',
  payrollWhy: 'One fixed monthly fee for your headcount.',
  payrollLines: [
    'Payslips for every employee, every month',
    'Monthly PAYE and UIF (EMP201)',
    'Twice-yearly EMP501 reconciliation',
    'Annual COIDA return',
  ],
  action: 'Send my proposal',
  choose: (name: string) => `Choose ${name}`,
} as const;

// Above the packages: the visitor's answers, each tap-to-change, read as a
// brief rather than filter tags (package-page feedback, 2026-10-13).
export const ANSWER_RECAP_HEADING = 'Tailored to your business';

// The badge on the featured package's top edge (decision: "Recommended" on
// Pro, not an unproven "Most popular"). Text only, no icon (Zjak, 2026-10-13,
// when the package pills were removed).
export const FEATURED_BADGE = 'Recommended';
export const FEATURED_TIER = RECOMMENDED_TIER;

// Accounting and Bookkeeping are their own lines on every surface; the core
// service slugs live in lib/pricing.ts (CORE_SERVICE_SLUGS).

// Every revenue, transaction and employee band is self-serve; only Premium goes
// to a call (full-site audit decision 1, 2026-10-13, which retired the R50m
// call gate of 2026-10-06).

// The polite live region that names the new screen after each move (audit
// A14). Focus goes to the screen's heading; this adds where the visitor is.
export const stepAnnouncement = (index: number, total: number) => `Step ${index} of ${total}`;

// Page heading and its one line, on the first two screens, each screen its own
// (Zjak, 2026-12-03). The packages screen keeps PRICING_PAGE_HEADING as a
// screen-reader-only page heading.
export const PRICING_PAGE_HEADING = 'Build your subscription';
export const PRICING_PAGE_INTROS = {
  plan: {
    heading: 'See your price in under a minute',
    intro: "Select what you need help with. We'll shape the rest around you.",
  },
  business: {
    heading: PRICING_PAGE_HEADING,
    intro: 'Tell us more about your business, so your price fits you.',
  },
} as const;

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
  title: 'Get your proposal',
  body: 'Tell us where to send it. You’ll choose your package and sign from the email. No payment required to get started.',
  chosenBody: (name: string) =>
    `Tell us where to send it. Your proposal opens on ${name}: confirm it and sign from the email. No payment required to get started.`,
  payrollBody: 'Tell us where to send it. You’ll review and sign from the email. No payment required to get started.',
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
  'Fixed monthly fee',
  'Dedicated finance team',
  'No lock-in: 30 days’ notice to cancel',
] as const;
