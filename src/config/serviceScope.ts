/**
 * Schedule-of-Services scope config for the proposal document.
 *
 * "What's included" is NOT re-listed here — it's derived from the same
 * TIER_HIGHLIGHTS / CORE_SERVICES the calculator already uses (see
 * cumulativeInclusions in src/lib/schedule.ts), so there's one source of truth.
 *
 * This file adds the two things a proposal needs on top of that:
 *   1. FAIR_USAGE — what each service's bracket limit means, plus the one
 *      neutral line on what happens if the business outgrows its band
 *      (ALLOWANCE_CHANGE_NOTE).
 *   2. The out-of-scope lists — ALWAYS_OUT_OF_SCOPE (shown on every proposal)
 *      plus any service-specific exclusions.
 *
 * Plain config so it's easy to extend without touching the page. Strings live
 * in JS (not JSX), so normal apostrophes are fine here.
 */

export interface ServiceFairUsage {
  /** Heading for the service block, e.g. "Bookkeeping". */
  name: string;
  /** What the chosen bracket actually limits, e.g. "monthly transactions to process". */
  unit: string;
  /** How the included allowance is framed against the client's bracket label. */
  allowance: string;
  /** The wording under terms 2027.1; `allowance` stays for proposals sent before. */
  allowance2027?: string;
  /** Package-specific allowance wording, keyed by tier slug; falls back to `allowance`. */
  allowanceByTier?: Record<string, string>;
}

// No overage rates are quoted anywhere (Zjak, 2026-10-08: "don't reference any
// of this for now"). Wherever an allowance is shown (calculator review step,
// proposal page, signed PDF) the one neutral ALLOWANCE_CHANGE_NOTE stands in.
export const ALLOWANCE_CHANGE_NOTE =
  "If your business grows beyond your band, we'll agree any change in fees with you at your review before it applies.";

/** Under the allowances, on every proposal sent with terms 2027.1. */
export const PLAN_REVIEW_ALLOWANCE_NOTE =
  'We check these at your plan review against your average over the last 3 to 12 months. Your fee can go down as well as up, and we agree any change with you before it applies.';

/** What counts as a transaction (decision 11, Zjak 2026-12-28; terms 2027.1). */
export const TRANSACTION_MEANS =
  'A transaction is a line on your business bank or card statement, or a purchase you pay for in cash that never goes through the bank.';

// Keyed by service slug (services.slug in Supabase: accounting / bookkeeping / payroll).
export const FAIR_USAGE: Record<string, ServiceFairUsage> = {
  accounting: {
    name: 'Accounting, tax & compliance',
    unit: 'annual turnover band',
    allowance:
      'Your fee is set against the turnover band you selected. It covers the compliance and reporting work for a business of that size.',
  },
  bookkeeping: {
    name: 'Bookkeeping & monthly processing',
    unit: 'monthly transactions to process',
    // One overall count on every package (decision 2026-10-06): everything we
    // process in a month counts, whatever the package includes.
    allowance:
      'Your processing allowance is the transaction count in your selected bracket, measured per month: every bank line, invoice, supplier bill and journal we process.',
    // Decision 11 (Zjak, 2026-12-28): bank and card lines and cash purchases only.
    allowance2027: `${TRANSACTION_MEANS} Invoices, supplier bills and journals don't count.`,
  },
  payroll: {
    name: 'Payroll',
    unit: 'active employees',
    allowance:
      'Your fee covers payroll for the headcount band you selected, including payslips and the EMP201, EMP501 and UIF submissions on their cycles.',
  },
};

/**
 * Services that are out of scope on every proposal, whatever the client picked.
 * These are quoted and billed separately when needed. Extend this list over
 * time — it's the master "always excluded" register.
 */
export const ALWAYS_OUT_OF_SCOPE: string[] = [
  'Catch-up or prior-period work older than the 3 months before you accept the proposal',
  'VAT registration itself (ongoing VAT returns are included where you selected accounting)',
  'COIDA / Workmen’s Compensation registration',
  'PAYE, UIF or SDL employer registration with SARS',
  'SARS audits, verifications, objections and disputes',
  'CIPC or SARS change requests (director, member, address, name or public-officer changes)',
  'Company or trust registrations and deregistrations, and any other regulatory registrations',
  'Once-off or ad-hoc projects, and any work not listed in your schedule above',
];

/**
 * Optional service-specific exclusions, merged in only when that service is in
 * the proposal. Keep these short — the always-list covers the broad strokes.
 */
export const SERVICE_OUT_OF_SCOPE: Record<string, string[]> = {
  accounting: ['Independent audits or assurance engagements (we act as your accountants, not auditors)'],
  payroll: ['Drafting employment contracts or handling CCMA / labour disputes'],
};

/** Processing before the start date that we include free of charge. */
export const CATCHUP_FREE_MONTHS = 3;
