// Web-owned since 2026-10-07 (web-standalone phase 2).
//
// Package content follows the package simplification (2026-10-06): a
// bare-minimum baseline of five core services in every package, tiers defined
// by processing rhythm (Basic monthly, Pro weekly, Premium daily), Premium sold
// by application. Card lines from the Premium redesign, "more for better"
// (Zjak, 2026-10-24): titles only, the same order on every card, the cadence
// word first (plain text since 2026-10-25). Since the package step value
// decision (Zjak, 2026-10-25) the cards show them as the change from the
// package below (tierCardLines). Direct Partner Access (2026-10-18) was
// removed from every surface the same day (Zjak).

export interface TierHighlightItem {
  text: string;
  services: string[];
  tooltip: string;
  calculatorOnly?: boolean;
  /**
   * Items in the same group replace each other as the package goes up (the
   * rhythm, the business review). A cumulative list, such as the signed
   * schedule, keeps only the highest package's item of each group.
   */
  group?: 'rhythm' | 'reports';
  /** A card summary line ("Core services included"), not a schedule item. */
  summary?: boolean;
  /** The signed schedule's wording where the contract must say more than the card line. */
  scheduleText?: string;
}

// Each package's full list, starting with the core services and the processing
// rhythm (package simplification, 2026-10-06), for the comparison table, the
// review step and the signed schedule. Payroll is flat across packages, so its
// one line repeats on every package when payroll is chosen.
const CORE_SERVICES_INCLUDED: TierHighlightItem = {
  text: 'Core services included',
  services: ['accounting', 'bookkeeping'],
  tooltip: 'Everything in the core services: your year-round finance team, annual financials, your SARS and CIPC returns and your accounting software.',
  summary: true,
};

// The statutory basics only (decision 2026-10-06): no employee self-service
// portal or payment files on any package.
const PAYROLL_SERVICES: TierHighlightItem = {
  text: 'Payroll processing',
  services: ['payroll'],
  tooltip: 'Monthly payroll and payslips, with EMP201, EMP501, UIF and COIDA submissions handled on their cycles.',
  calculatorOnly: true,
};

// Its own line from Pro up, so it is clear Basic does not include it (Zjak,
// 2026-10-24).
const SUPPLIER_BILLS: TierHighlightItem = {
  text: 'Supplier bills captured and reconciled',
  services: ['bookkeeping'],
  tooltip: 'Supplier bills and receipts captured, matched to payments and checked against supplier statements.',
};

// A report pack with a senior accountant's written review; a call is an
// option, not part of every review (Zjak, 2026-10-24; renamed "business
// review" 2026-11-11).
const BUSINESS_REVIEW_TOOLTIP =
  "A report pack on your key numbers, with a senior accountant's written review of what's going well, what needs attention and what to do next. If you'd like to talk it through, you can ask for a call.";

export const TIER_HIGHLIGHTS: Record<string, TierHighlightItem[]> = {
  basic: [
    CORE_SERVICES_INCLUDED,
    {
      text: 'Monthly processing',
      services: ['bookkeeping'],
      tooltip: 'Your bank is captured and reconciled once a month, at the monthly close.',
      group: 'rhythm',
    },
    {
      text: 'Quarterly business review',
      services: ['accounting', 'bookkeeping'],
      tooltip: BUSINESS_REVIEW_TOOLTIP,
      group: 'reports',
    },
    PAYROLL_SERVICES,
  ],
  pro: [
    CORE_SERVICES_INCLUDED,
    {
      text: 'Weekly processing',
      services: ['bookkeeping'],
      tooltip: 'We process what is available each week, so your books stay current between month-ends. Bank statements are still requested at every monthly close.',
      group: 'rhythm',
    },
    // Cadence, then the report, then supplier bills (Zjak, 2026-10-27);
    // Premium follows, so the cards grow in the same order.
    {
      text: 'Monthly business review',
      services: ['accounting', 'bookkeeping'],
      tooltip: BUSINESS_REVIEW_TOOLTIP,
      group: 'reports',
    },
    SUPPLIER_BILLS,
    PAYROLL_SERVICES,
  ],
  premium: [
    CORE_SERVICES_INCLUDED,
    {
      text: 'Daily processing',
      services: ['bookkeeping'],
      tooltip: 'We process what is available every business day, so your numbers are close to live.',
      group: 'rhythm',
    },
    {
      text: 'Monthly business review',
      services: ['accounting', 'bookkeeping'],
      tooltip: BUSINESS_REVIEW_TOOLTIP,
      group: 'reports',
    },
    SUPPLIER_BILLS,
    {
      text: 'Weekly KPI pulse',
      services: ['accounting', 'bookkeeping'],
      tooltip: 'A short weekly note on the handful of numbers that matter most to your business, agreed with you at the start, and what to act on this week.',
    },
    {
      text: 'Cash-flow forecast and budget',
      services: ['accounting', 'bookkeeping'],
      tooltip: "An annual budget, and a 12-month cash-flow forecast updated every month, so you can see what's coming before it arrives.",
    },
    {
      text: 'Quarterly tax strategy',
      services: ['accounting', 'bookkeeping'],
      tooltip: 'Each quarter, a sit-down with your partner on your tax position: provisional tax estimates, year-end planning and practical steps to pay no more tax than the law requires, timed around SARS deadlines.',
    },
    PAYROLL_SERVICES,
  ],
};

// The package cards build on each other (Zjak, package step value,
// 2026-10-25): Basic lists three core services by name, then its own lines;
// Pro and Premium open with "Everything in <lower>, plus:" and list only what
// is new or changed against the package below. TIER_HIGHLIGHTS still drives
// the comparison table, the review step and the signed schedule.
export const TIER_CARD_LEAD: Record<string, string> = {
  pro: 'Everything in Basic, plus:',
  premium: 'Everything in Pro, plus:',
};

const CARD_CORE_TEXTS = ['Dedicated finance team', 'Annual financial statements', 'SARS & CIPC submission'];

/** The lines on a package card: Basic in full, higher packages as the change from the one below. */
export function tierCardLines(tierSlug: string): TierHighlightItem[] {
  const own = (TIER_HIGHLIGHTS[tierSlug] ?? []).filter((item) => !item.summary);
  const below = TIER_ORDER[TIER_ORDER.indexOf(tierSlug) - 1];
  if (!below) {
    const core = CORE_SERVICES.filter((c) => CARD_CORE_TEXTS.includes(c.text)).map(
      (c): TierHighlightItem => ({ text: c.text, tooltip: c.tooltip, services: ['accounting', 'bookkeeping'] })
    );
    return [...core, ...own];
  }
  const lower = new Set((TIER_HIGHLIGHTS[below] ?? []).map((item) => item.text));
  return own.filter((item) => !lower.has(item.text));
}

// No package is sold by application any more: Premium is a firm price and
// signable like the others since proposal-journey PR 3 (reversing 2026-10-15
// #6; the fit check moves to onboarding). TIERS_BY_APPLICATION went with it.

// Canonical display names for the three package slugs. The Supabase `tiers`
// table carries its own `name`, but the proposal PDF and emails are rendered
// without a DB read, so this is the single source for showing the chosen
// package by name there. Keep it in step with the `tiers.name` column.
export const TIER_DISPLAY_NAMES: Record<string, string> = {
  basic: 'Basic',
  pro: 'Pro',
  premium: 'Premium',
  'payroll-only': 'Payroll',
  // Built from parts (packageParts.ts, BUILT_PACKAGE_TIER); Zjak, 2026-12-29.
  custom: 'Finance Team Subscription',
};

// Payroll on its own, without monthly accounting (Zjak, 2026-10-18). Stored as
// the proposal's tier_slug (plain text, no tiers row), so every surface shows
// it as the "Payroll" package. Priced at the payroll bracket's Basic price,
// the same flat figure payroll costs inside any package; no add-ons.
export const PAYROLL_ONLY_TIER = 'payroll-only';

/**
 * The package the calculator marks "Recommended" on /pricing and on a
 * proposal sent with nothing pre-selected (build-a-plan E4, Zjak 2026-12-02).
 */
export const RECOMMENDED_TIER = 'pro';

/** The package slugs /api/proposals accepts. */
export const PROPOSAL_TIER_SLUGS: readonly string[] = ['basic', 'pro', 'premium', PAYROLL_ONLY_TIER];

/**
 * Human display name for a tier slug (e.g. `pro` → `Pro`), with a title-cased
 * fallback for any slug not in the map. Use wherever a proposal surface needs
 * to show the package by name rather than its slug.
 */
export function tierDisplayName(slug: string): string {
  return (
    TIER_DISPLAY_NAMES[slug] ??
    slug
      .split(/[-_]/)
      .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : w))
      .join(' ')
  );
}

// The core services, included in every package. One list drives both the
// core-service rows in the /pricing comparison and the signed Schedule of
// Services (2026-10-13), so the site and the contract name the same things.
// `scheduleText` is the schedule's wording where the contract must say more
// than the row (the schedule shows names, not tooltips). `scheduleOnly` items
// are not comparison rows. `vatOnly` items apply only to a VAT-registered
// business. `parts` and `notIncluded` show under the row in the comparison
// tables, so what the row covers is visible before signing (Zjak, 2026-12-06).
export interface PackageCommonItem {
  text: string;
  tooltip: string;
  scheduleText?: string;
  scheduleOnly?: boolean;
  vatOnly?: boolean;
  parts?: string[];
  notIncluded?: string;
}

export const CORE_SERVICES: PackageCommonItem[] = [
  {
    text: 'Dedicated finance team',
    tooltip: 'A team that knows your business and runs your month, led by your own accountant.',
  },
  // The service level Zjak set on 2026-10-17 (service item register): the same
  // on every package. Premium's own support line must beat it.
  {
    text: 'Year-round support',
    scheduleText:
      'Year-round support (email to team@capucor.com, Monday to Friday 08:00 to 17:00, reply within 2 business days; calls by appointment)',
    tooltip:
      "Email team@capucor.com all year round. We work Monday to Friday, 08:00 to 17:00, and reply within 2 business days. If a question needs a conversation, we'll book a call. WhatsApp support is an add-on, included in Premium.",
  },
  {
    text: 'Annual financial statements',
    tooltip: 'Year-end financial statements prepared for compliance, SARS, banks and other stakeholders.',
  },
  // "SARS & CIPC submission" was Zjak's choice over "returns" (2026-10-13). On
  // the signed schedule it names the returns, so it never reads as "anything
  // SARS or CIPC"; audits, objections and change requests stay out of scope
  // (ALWAYS_OUT_OF_SCOPE in serviceScope.ts). VAT201 is its own item below.
  {
    text: 'SARS & CIPC submission',
    scheduleText:
      'SARS & CIPC submission (income tax and provisional tax returns, CIPC annual return and beneficial ownership filing)',
    tooltip: 'Your income tax and provisional tax returns, CIPC annual return and beneficial ownership filing, plus VAT returns if you are VAT-registered, each submitted on its cycle. SARS audits, verifications, objections and disputes, and CIPC or SARS change requests, are quoted separately.',
    // The comparison's sub-rows: the schedule's returns one by one (tiers.test
    // locks them to scheduleText and VAT201), and what stays out
    // (ALWAYS_OUT_OF_SCOPE in serviceScope.ts).
    parts: [
      'Income tax return',
      'Provisional tax returns',
      'CIPC annual return',
      'Beneficial ownership filing',
      'VAT returns (VAT201), if VAT-registered',
    ],
    notIncluded: 'Not included: SARS audits, verifications, objections and disputes, and CIPC or SARS change requests (quoted separately)',
  },
  { text: 'Xero accounting software', tooltip: 'Xero accounting software included in your monthly fee.' },
  // Named on the schedule so the signed scope stays explicit (package
  // simplification, 2026-10-06).
  {
    text: 'VAT returns (VAT201)',
    tooltip: 'VAT returns prepared and submitted for each applicable cycle.',
    scheduleOnly: true,
    vatOnly: true,
  },
];

/** The core services as the first rows of the comparison table. */
export const CORE_SERVICE_LINES: PackageCommonItem[] = CORE_SERVICES.filter((item) => !item.scheduleOnly);

/** The core items on the signed schedule, in schedule wording, hiding VAT201 when not VAT-registered. */
export function scheduleCommonItemsFor(vatRegistered: boolean): PackageCommonItem[] {
  return CORE_SERVICES.filter((item) => vatRegistered || !item.vatOnly).map((item) => ({
    ...item,
    text: item.scheduleText ?? item.text,
  }));
}

// Package slugs from lowest to highest. An add-on included "from" a tier is
// included in that tier and every tier after it.
export const TIER_ORDER: readonly string[] = ['basic', 'pro', 'premium'];

// Add-ons, flat monthly fees added on top of the bracket-based package price,
// unless the chosen package includes the add-on (includedFromTier), in which
// case it is carried at no charge. Server-side proposal pricing reads from this
// same list, so a slug here is the whitelist for /api/proposals and for
// re-pricing at signing.
//
// A proposal stores add-ons as a list of tokens in proposals.addons: the slug,
// or "slug:count" for a per-unit add-on (e.g. "personal-tax:3"). See
// parseAddonToken in lib/pricing.ts.
export interface PricingAddon {
  slug: string;
  name: string;
  /** Monthly price; per unit for a per-unit add-on. */
  priceZAR: number;
  description: string;
  includedFromTier?: string;
  /** Not offered as a choice on the add-ons step; set from a calculator answer. */
  hidden?: boolean;
  /** Priced per unit per month; the stored token carries the count. */
  unit?: { singular: string; plural: string; max: number };
  /** Charged inside this service's line rather than as its own line. */
  foldIntoService?: string;
  /** A zero-price scope marker that travels with the proposal; never a line. */
  scopeFlag?: boolean;
  /** Set from a calculator answer and fixed on the proposal: the client cannot untick it. */
  fromAnswers?: boolean;
  /** Line label when the package charges for it (e.g. Dext on Basic). */
  chargedLabel?: string;
}

/** True when the calculator answers, not a tick, decide this add-on (fixed on the proposal). */
export function isAnswerAddon(addon: PricingAddon): boolean {
  return addon.scopeFlag === true || addon.fromAnswers === true;
}

/** True when the package includes this add-on at no charge. */
export function addonIncludedInTier(addon: PricingAddon, tierSlug: string): boolean {
  if (!addon.includedFromTier) return false;
  const from = TIER_ORDER.indexOf(addon.includedFromTier);
  const at = TIER_ORDER.indexOf(tierSlug);
  return from >= 0 && at >= from;
}

export const PRICING_ADDONS: PricingAddon[] = [
  {
    slug: 'dext',
    name: 'Dext with AI Assist',
    priceZAR: 375,
    description:
      'Snap receipts and invoices with the Dext app, AI Assist included, and they flow straight into your books.',
    includedFromTier: 'pro',
    // Basic has no supplier processing, so on Basic the client does the processing.
    chargedLabel: 'Software access, you process the items',
    // WITHDRAWN 2026-10-06 (tweaks round 1): no longer offered on Basic and not
    // mentioned anywhere; Capucor still delivers Dext on Pro and Premium. Kept
    // so proposals already sent with the token price and render as sent.
    hidden: true,
  },
  {
    slug: 'whatsapp-support',
    name: 'WhatsApp support',
    priceZAR: 750,
    description: 'A dedicated WhatsApp channel to your accountant and team for simpler questions and support.',
    // Included in Premium at no charge (Zjak, 2026-10-18; kept as a Premium
    // inclusion in its own right when Direct Partner Access went, 2026-10-24).
    includedFromTier: 'premium',
  },
  {
    slug: 'category-tracking',
    name: 'Category tracking',
    priceZAR: 1200,
    description:
      'Tracking categories set up for your branches, projects or departments, with every transaction coded to them so your reports split by category.',
  },
  {
    slug: 'personal-tax',
    name: 'Personal tax returns',
    priceZAR: 75,
    description:
      'Annual income tax returns (ITR12) prepared and filed for selected individuals.',
    unit: { singular: 'person', plural: 'people', max: 10 },
  },
  // Add-ons of the packages built from parts (Zjak, 2026-12-28; packageParts.ts).
  // Hidden: today's packages never offer them. They are listed here because
  // signing, the PDF and the emails keep only add-ons on this list.
  {
    slug: 'priority-support',
    name: 'Priority support',
    priceZAR: 950,
    description: 'A dedicated WhatsApp channel to your accountant and team.',
    hidden: true,
  },
  {
    slug: 'kpi-pulse',
    name: 'Weekly KPI pulse',
    priceZAR: 950,
    description: 'A short weekly note on the numbers that matter most to your business.',
    hidden: true,
  },
  // RETIRED 2026-10-06 (calculator review answers): the Xero-invoicing question
  // and the R 200 Basic charge are withdrawn. Nothing offers or derives this
  // token any more, and /api/proposals strips it. It stays here, unchanged, so
  // proposals already sent with it still price and render exactly as signed
  // (signing and the PDF re-price from the stored tokens).
  {
    slug: 'xero-invoicing',
    name: 'Xero Plan with Customer Invoicing',
    priceZAR: 200,
    description: 'A Xero plan that supports customer invoicing and payment tracking. Included from Pro.',
    includedFromTier: 'pro',
    hidden: true,
    foldIntoService: 'accounting',
  },
  {
    slug: 'not-vat-registered',
    name: 'Not VAT-registered',
    priceZAR: 0,
    description: 'The business is not registered for VAT, so VAT201 returns are not part of the schedule.',
    hidden: true,
    scopeFlag: true,
  },
  // VAT admin fee (Zjak, 2026-12-07): a VAT-registered business pays R 150 a
  // month more in every package, folded into the accounting line (no "admin
  // fee" line). Added from the VAT Yes answer on new proposals only; proposals
  // sent before carry no token and keep their price.
  {
    slug: 'vat-admin',
    name: 'VAT201 returns',
    priceZAR: 150,
    description: 'VAT201 returns prepared, submitted and paid on time every period.',
    hidden: true,
    fromAnswers: true,
    foldIntoService: 'accounting',
  },
];

// The line under each package name: what it gets (the Steady / Growing /
// Fast-moving pills went on 2026-10-13, Zjak). No monthly, weekly or
// daily here; the rhythm lives in the item lists (Zjak, calculator design
// review, 2026-10-13). "Reviews" read as meetings, so the wording changed with
// the Premium redesign (2026-10-24). Basic still reads as complete: every package carries the
// core services.
export const TIER_BUYER_FIT: Record<string, string> = {
  basic: 'Essentials done properly, with regular check-ins on where the business stands and what to do next.',
  pro: "Current numbers, suppliers handled and a closer eye every month, so growth doesn't outrun the books.",
  premium: "Know where you stand every week, see what's coming, and plan ahead for tax with your partner.",
};
