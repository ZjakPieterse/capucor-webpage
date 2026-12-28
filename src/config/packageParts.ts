// The parts a package is built from, and what each one costs (Zjak, 2026-12-28,
// decisions 1-7: one way to build a package, starting at the Basic level). The
// base fees are the Basic prices in `brackets`; these are the rules on top.
// Not used by any page yet. The Basic / Pro / Premium config in tiers.ts still
// prices the live calculator and every proposal already sent.
//
// ⚠️ Runtime imports here and in lib/packagePricing.ts stay relative with a
// `.ts` extension: the retry runner loads pricing code under plain Node.

export type Processing = 'monthly' | 'weekly' | 'daily';
export type ReviewFrequency = 'yearly' | 'quarterly' | 'monthly';
export type PayFrequency = 'monthly' | 'fortnightly' | 'weekly';

/** The package slug of a proposal built from parts. */
export const BUILT_PACKAGE_TIER = 'custom';

export const PART_RATES = {
  /** On the accounting fee, before any review change. */
  vat: { fixed: 250, pct: 20 },
  /** On the accounting fee. Quarterly is included. */
  review: { yearly: -40, quarterly: 0, monthly: 60 },
  /** On the bookkeeping fee, with a minimum. Monthly is included. */
  processing: { weekly: { pct: 30, min: 250 }, daily: { pct: 80, min: 1200 } },
  /** Charged once for invoicing, supplier management or both. */
  xeroUpgrade: 450,
  /** Fixed, plus a share of the bookkeeping fee with a minimum. */
  suppliers: { fixed: 350, pct: 20, min: 300 },
  /** Per employee, with a minimum; only the most frequent cycle, on everyone. */
  payFrequency: { fortnightly: { each: 5, min: 100 }, weekly: { each: 10, min: 200 } },
  /** Payroll without accounting, pay frequency included. */
  payrollOnlyMinimum: 750,
  prioritySupport: 950,
  /** Only with weekly or daily processing. */
  kpiPulse: 950,
} as const;

/** The last revenue band (up to R2.5m) that may choose a yearly review. */
export const YEARLY_REVIEW_MAX_BAND = 2;
