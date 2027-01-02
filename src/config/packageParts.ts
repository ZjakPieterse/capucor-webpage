// The parts a package is built from, and what each one costs (Zjak, 2026-12-28,
// decisions 1-7: one way to build a package, starting at the Basic level). The
// base fees are the Basic prices in `brackets`; these are the rules on top. The add-on prices (priority support, KPI
// pulse, personal tax) are in PRICING_ADDONS, tiers.ts.
// Used by the public calculator and the staff renewal screen. The Basic / Pro /
// Premium config in tiers.ts still prices every proposal already sent.
//
// ⚠️ Runtime imports here and in lib/packagePricing.ts stay relative with a
// `.ts` extension: the retry runner loads pricing code under plain Node.

export const PROCESSING = ['monthly', 'weekly', 'daily'] as const;
export const REVIEW_FREQUENCIES = ['yearly', 'quarterly', 'monthly'] as const;
export const PAY_FREQUENCIES = ['monthly', 'fortnightly', 'weekly'] as const;
export type Processing = (typeof PROCESSING)[number];
export type ReviewFrequency = (typeof REVIEW_FREQUENCIES)[number];
export type PayFrequency = (typeof PAY_FREQUENCIES)[number];

/** The package slug of a proposal built from parts. */
export const BUILT_PACKAGE_TIER = 'custom';

/**
 * Priority support promises a WhatsApp channel. On for new clients since
 * 29 December 2026 (Zjak), ahead of the WhatsApp Business number. To stop
 * offering it, set this to false and deploy.
 */
export const PRIORITY_SUPPORT_FOR_NEW_CLIENTS: boolean = true;

export const PART_RATES = {
  /** On the accounting fee, before any review change. */
  vat: { fixed: 250, pct: 20 },
  /** On the accounting fee. Quarterly is included. */
  review: { yearly: -40, quarterly: 0, monthly: 60 },
  /** On the bookkeeping fee, with a minimum. Monthly is included. */
  processing: { weekly: { pct: 30, min: 250 }, daily: { pct: 80, min: 1200 } },
  /** Fixed, plus a share of the bookkeeping fee with a minimum. */
  suppliers: { fixed: 350, pct: 20, min: 300 },
  /** Payroll without accounting. How often staff are paid never changes the fee (Zjak, 2026-12-31). */
  payrollOnlyMinimum: 750,
} as const;

/**
 * The first price list whose accounting fee includes the Xero plan, whatever
 * plan the client needs (Zjak, 2027-01-02). Older lists were priced with Xero
 * upgrades on top, so a new package is never priced from them.
 */
export const FIRST_LIST_WITH_XERO = 3;

/** The last revenue band (up to R2.5m) that may choose a yearly review. */
export const YEARLY_REVIEW_MAX_BAND = 2;
