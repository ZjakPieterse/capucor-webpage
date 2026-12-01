// Copy for the calculator-v2 wizard (Phase 1). Kept apart from config/tiers.ts,
// which holds the package definitions.

import type { CalculatorPlan, CalculatorStep } from '@/types';

// One plain question per screen, with one line on why it matters to the price
// (calculator journey, 2026-10-25, reversing "no subtexts" of 2026-10-06).
export interface QuestionCopy {
  title: string;
  why: string;
}

// /pricing opens on two cards, not a question (proposal-journey §1, Zjak
// 2026-11-30). The card lines are Zjak's; a line under both replaces the old
// "No to both" screen.
export const PLAN_CHOICE_COPY = {
  title: 'What do you need?',
  why: 'Choose one. A few questions follow, then your price.',
  plans: {
    accounting: {
      title: 'Monthly accounting',
      body: 'Accounting, bookkeeping and tax, with payroll if you need it.',
    },
    payroll: {
      title: 'Payroll only',
      body: 'Payslips, your monthly PAYE and UIF, and your annual COIDA return.',
    },
  } satisfies Record<CalculatorPlan, { title: string; body: string }>,
  other: { lead: 'Need something else?', action: 'Let’s talk', href: '/contact' },
} as const;

// The first screen of each plan links to the other one (proposal-journey §1).
export const PLAN_SWITCH_COPY: Record<CalculatorPlan, { lead: string; action: string }> = {
  accounting: { lead: 'Only need payroll?', action: 'Switch to Payroll only' },
  payroll: { lead: 'Need accounting too?', action: 'Switch to Monthly accounting' },
};

export const QUESTION_COPY = {
  revenue: {
    title: 'What is your annual revenue?',
    why: 'Your turnover sets the size of your compliance and reporting work, and so your fee.',
  },
  transactions: {
    title: 'How many transactions do you have each month?',
    why: 'Count every bank line, invoice, supplier bill and journal. This sets your monthly processing allowance.',
  },
  vat: {
    title: 'Is your business registered for VAT?',
    why: 'If you are, your VAT returns are included. Your answer does not change the price.',
  },
  payroll: {
    title: 'Do you need payroll services?',
    why: 'Payslips every month, your monthly PAYE and UIF submissions, and your annual COIDA return.',
  },
  employees: {
    title: 'How many employees are on your payroll?',
    why: 'Count everyone paid through payroll each month. Your headcount sets the payroll fee.',
  },
} satisfies Partial<Record<CalculatorStep, QuestionCopy>>;

// Above the packages: the visitor's answers, each tap-to-change, read as a
// brief rather than filter tags (package-page feedback, 2026-10-13).
export const ANSWER_RECAP_HEADING = 'Tailored to your business';

// The badge on the featured package's top edge (decision: "Recommended" on
// Pro, not an unproven "Most popular"). Text only, no icon (Zjak, 2026-10-13,
// when the package pills were removed).
export const FEATURED_BADGE = 'Recommended';
export const FEATURED_TIER = 'pro';

// Accounting and Bookkeeping are their own lines on every surface; the core
// service slugs live in lib/pricing.ts (CORE_SERVICE_SLUGS).

// Every revenue, transaction and employee band is self-serve; only Premium goes
// to a call (full-site audit decision 1, 2026-10-13, which retired the R50m
// call gate of 2026-10-06).

// The polite live region that names the new screen after each move (audit
// A14). Focus goes to the screen's heading; this adds where the visitor is.
export const stepAnnouncement = (index: number, total: number) => `Step ${index} of ${total}`;

// Page heading and the one promise above the progress bar on /pricing
// (tweaks round 2, 2026-10-07).
export const PRICING_PAGE_HEADING = 'Build your subscription';
export const PRICING_PAGE_INTRO = 'A few quick questions, then your price. No sign-up needed.';

// Dropdown placeholder on the bracket questions.
export const QUESTION_PLACEHOLDER = 'Choose an option';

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

// The end of the calculator: one path for every package, Premium included
// (proposal-journey PR 3; email-only, Zjak 2026-12-01, copy approved the same
// day). The proposal is only ever emailed; the visitor chooses a package and
// signs from that email, so the link reaches only someone who can read it.
// Premium is a firm price and signable (reversing 2026-10-15 #6; the fit
// check moves to onboarding).
export const REVIEW_GET_PROPOSAL = {
  lead: 'Check the details, then we’ll email you your proposal.',
  title: 'Get your proposal',
  body: 'We email you your proposal with all three packages priced for your answers. Choose one and sign from that email. It takes about 2 minutes.',
  // Payroll only is one package (Zjak, 2026-12-01).
  payrollBody: 'We email you your proposal. Review it and sign from that email. It takes about 2 minutes.',
  action: 'Email me my proposal',
} as const;

export const PROPOSAL_FORM_COPY = {
  title: 'Get your proposal',
  body: 'Tell us where to send it. You’ll choose your package and sign from the email. No payment required to get started.',
  payrollBody: 'Tell us where to send it. You’ll review and sign from the email. No payment required to get started.',
  submit: 'Email me my proposal',
  submitting: 'Sending your proposal...',
  sentTitle: 'Check your inbox',
  pendingTitle: 'Your proposal is ready',
} as const;

// Every review lists what the package includes under the price summary, in
// the comparison table's short wording (Zjak, 2026-10-18); the items come from
// reviewInclusions in lib/schedule.ts. `packageName` is the display name
// (Basic, Pro, Premium, Payroll).
// The included prior months are the last tick in that list, worded as the
// proposal terms put it (design review F2, Zjak 2026-10-26). Older work is
// catch-up.
export const REVIEW_PRIOR_MONTHS_INCLUDED = 'Work for the 3 months before you accept';

export function reviewInclusionsHeading(packageName: string): string {
  return `What your ${packageName} subscription includes`;
}

// The review step's "what happens next" list (funnel review F14, 2026-10-08).
// ⚠️ "No timelines" is reversed (proposal-journey §5, Zjak 2026-11-30): every
// screen says what happens next AND when. Since PR 3 (Zjak, 2026-12-01) the
// proposal is only ever emailed, and steps 3-4 match the signed page's steps
// (SIGNED_NEXT_STEPS in lib/email/messages.mjs). Payment is by EFT until debit
// orders are rolled out (Zjak, 2026-11-30).
export const AFTER_YOU_SIGN = [
  'We email you your proposal. It’s valid for 7 days.',
  'You choose your package and sign online from that email.',
  'Within 2 business days we welcome you and book a short onboarding call.',
  'We send your first invoice, payable by EFT.',
] as const;

// The same list on the payroll-only path, which has one package (Zjak, 2026-12-01).
export const AFTER_YOU_SIGN_PAYROLL = [
  AFTER_YOU_SIGN[0],
  'You review and sign online from that email.',
  AFTER_YOU_SIGN[2],
  AFTER_YOU_SIGN[3],
] as const;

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
