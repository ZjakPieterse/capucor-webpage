// The wording of a package built from parts, word for word as Zjak approved it
// on 29 December 2026 (new pricing model, Build 1), except the lines for pay
// cycles that were not asked and the payroll allowance (Zjak's go, 2026-12-31),
// and the lines for Xero and customer invoicing (2027-01-02, Zjak to approve).
// builtWording() is run once,
// when the proposal is sent, and its result is frozen in proposals.options
// beside the choices and prices: the page, emails, PDF and retry job then read
// the frozen text, so a later edit here never changes what a client signs.
//
// ⚠️ The retry runner loads this file under plain Node: relative runtime
// imports with a `.ts` extension and erasable TypeScript only (see pricing.ts).

import {
  BUILT_PACKAGE_TIER,
  PAY_FREQUENCIES,
  PROCESSING,
  REVIEW_FREQUENCIES,
  type PayFrequency,
  type Processing,
  type ReviewFrequency,
} from '../config/packageParts.ts';
import { ALWAYS_OUT_OF_SCOPE, SERVICE_OUT_OF_SCOPE, TRANSACTION_MEANS } from '../config/serviceScope.ts';
import { CORE_SERVICES, PAYROLL_ONLY_TIER, PRICING_ADDONS } from '../config/tiers.ts';
import {
  ACCURATE_INFORMATION,
  feesNotesFor,
  PAYROLL_ONLY_RESPONSIBILITIES_OURS,
  PAYROLL_ONLY_RESPONSIBILITIES_YOURS,
  RESPONSIBILITIES_OURS,
  RESPONSIBILITIES_YOURS,
  SERVICE_STANDARD_LINES,
  TERMS_VERSION,
} from '../config/proposalTerms.ts';
import { longDay } from './renewals.ts';

/** The marker of a built package on a stored option. It sits outside `built`, so damaged choices are still recognised. */
export const BUILT_MODEL = 'built-1';

export const LEGAL_FORMS = ['company', 'close-corporation', 'trust', 'partnership', 'sole-proprietor', 'other'] as const;
export type LegalForm = (typeof LEGAL_FORMS)[number];
/** The website doesn't ask a new client's legal form; onboarding checks it. The wording then covers both cases. */
export const LEGAL_FORM_NOT_ASKED = 'not-asked';

/** What the client chose, as stored beside the price. */
export type BuiltChoices = {
  /**
   * 1: sent while a bigger Xero plan was a charge and a line of its own.
   * 2: the Xero plan is part of the accounting fee (Zjak, 2027-01-02).
   * Only 2 is sent; 1 must stay readable for as long as its proposals are.
   */
  v: 1 | 2;
  accounting: null | {
    revenueOrdinal: number;
    transactionsOrdinal: number;
    vatRegistered: boolean;
    processing: Processing;
    review: ReviewFrequency;
    /**
     * Whether the client sends customer invoices from Xero and we match the
     * payments. Never changes the fee. null: not agreed yet (the website does
     * not ask), so onboarding agrees it. Always answered in version 1.
     */
    xeroInvoicing: boolean | null;
    supplierManagement: boolean;
  };
  /** `frequencies` is empty when the client was not asked (the website, since 2026-12-31): onboarding asks the pay days. */
  payroll: null | { employeesOrdinal: number; frequencies: PayFrequency[] };
  /** The contracting party, which may differ from the trading name. */
  party: { legalForm: LegalForm | typeof LEGAL_FORM_NOT_ASKED; legalName: string };
  /** Set when Priority support was not on offer (PRIORITY_SUPPORT_FOR_NEW_CLIENTS). */
  withoutPrioritySupport?: true;
};

/** One extra on the Extras screen. Prices are in the option's addon_prices. */
export type BuiltExtra = {
  slug: string;
  name: string;
  description: string;
  /** Per person: the most people. */
  max?: number;
  ours: string[];
  yours: string[];
};

export type BuiltAllowance = { slug: string; name: string; band: string; text: string };

/** Everything a client reads about the package, frozen at send. */
export type BuiltWording = {
  chips: string[];
  schedule: string[];
  exclusions: string[];
  allowances: BuiltAllowance[];
  allowanceNote: string;
  feeNotes: string[];
  ours: string[];
  yours: string[];
  extras: BuiltExtra[];
  /** Per extra token on offer: its fee line and its schedule line. */
  extraLines: Record<string, { fee: string; schedule: string }>;
};

/** Band labels in plain form (formatBandLabel): "R5m to R10m", "up to 150 transactions", "10 employees". */
export type BandLabels = { revenue?: string; transactions?: string; employees?: string };

const PERSONAL_TAX_MAX = PRICING_ADDONS.find((a) => a.slug === 'personal-tax')!.unit!.max;

/** The extras a built package may carry (T3-T6: never today's add-on list). */
export function builtExtraTokens(built: Pick<BuiltChoices, 'accounting' | 'withoutPrioritySupport'>): string[] {
  return [
    ...(built.withoutPrioritySupport ? [] : ['priority-support']),
    ...(built.accounting && built.accounting.processing !== 'monthly' ? ['kpi-pulse'] : []),
    ...Array.from({ length: PERSONAL_TAX_MAX }, (_, i) => `personal-tax:${i + 1}`),
  ];
}

/** The service lines a built package has, in the order shown. */
export function builtLineSlugs(built: Pick<BuiltChoices, 'v' | 'accounting' | 'payroll'>): string[] {
  const a = built.accounting;
  return [
    ...(a ? ['accounting', 'bookkeeping'] : []),
    ...(a?.vatRegistered ? ['vat'] : []),
    ...(built.v === 1 && a && (a.xeroInvoicing || a.supplierManagement) ? ['xero'] : []),
    ...(a?.supplierManagement ? ['suppliers'] : []),
    ...(built.payroll ? ['payroll'] : []),
  ];
}

const CYCLE: Record<PayFrequency, string> = {
  monthly: 'every month',
  fortnightly: 'every two weeks',
  weekly: 'every week',
};

/** "every month and every week", always in the same order. */
export function payCycles(frequencies: readonly PayFrequency[]): string {
  const cycles = PAY_FREQUENCIES.filter((f) => frequencies.includes(f)).map((f) => CYCLE[f]);
  return cycles.length > 1 ? `${cycles.slice(0, -1).join(', ')} and ${cycles.at(-1)}` : (cycles[0] ?? '');
}

const BOOKS_FEE: Record<Processing, string> = {
  monthly: 'Bookkeeping, updated every month',
  weekly: 'Bookkeeping, updated every week',
  daily: 'Bookkeeping, updated every working day',
};
const BOOKS_SCHEDULE: Record<Processing, string> = {
  monthly:
    'Books updated every month: we record your bank transactions and cash purchases, and reconcile your bank after month-end',
  weekly:
    'Books updated every week: we process what has reached us each week, and reconcile in full after month-end',
  daily:
    'Books updated every working day: we process what has reached us each working day, and reconcile in full after month-end',
};
const REVIEW_NAME: Record<ReviewFrequency, string> = { yearly: 'Yearly', quarterly: 'Quarterly', monthly: 'Monthly' };
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

/** The fee line for each service part. */
export function builtFeeLine(slug: string, built: BuiltChoices, bands: BandLabels): string {
  const a = built.accounting;
  switch (slug) {
    case 'accounting':
      return `Accounting and tax, with a ${a!.review} business review`;
    case 'bookkeeping':
      return BOOKS_FEE[a!.processing];
    case 'vat':
      return 'VAT returns';
    case 'suppliers':
      return 'Supplier bills';
    case 'payroll':
      return `Payroll for ${bands.employees}${built.payroll!.frequencies.length ? `, paid ${payCycles(built.payroll!.frequencies)}` : ''}`;
    default:
      throw new Error(`No fee line for ${slug}`);
  }
}

// Its own words here: CORE_SERVICES also writes the schedule of older proposals.
const XERO_SCHEDULE = 'Xero accounting software: we choose and pay for the Xero plan that fits the work in this schedule';
const coreSchedule = CORE_SERVICES.filter((item) => !item.vatOnly).map((item) =>
  item.text === 'Xero accounting software' ? XERO_SCHEDULE : (item.scheduleText ?? item.text),
);

function schedule(built: BuiltChoices): string[] {
  const a = built.accounting;
  const p = built.payroll;
  return [
    ...(a
      ? [
          ...coreSchedule,
          BOOKS_SCHEDULE[a.processing],
          `${REVIEW_NAME[a.review]} business review: a report on your key numbers, with a senior accountant's written view of what's going well, what needs attention and what to do next. You can ask for a call to talk it through`,
        ]
      : []),
    ...(a?.vatRegistered ? ['VAT returns (VAT201), prepared and submitted for every VAT period'] : []),
    ...(a?.xeroInvoicing
      ? [
          'Customer invoicing from Xero: you create and send your invoices in Xero, and we match the payments you receive to them, so you can see who still owes you',
        ]
      : []),
    ...(a && a.xeroInvoicing === null
      ? [
          "Customer invoicing from Xero, if you'd like to use it: you create and send your invoices in Xero. Once we've agreed it with you, we match the payments you receive to them, at no extra fee",
        ]
      : []),
    ...(a?.supplierManagement
      ? [
          'Supplier bills: we record the bills you send us, match them to your payments and check them against the supplier statements you send. You make the payments',
        ]
      : []),
    ...(p
      ? [
          `Payroll and payslips for every pay run (${p.frequencies.length ? `paid ${payCycles(p.frequencies)}` : 'every month, every two weeks, every week or a mix, as you pay your staff'})`,
          'PAYE and UIF, and SDL if it applies to you, filed with SARS every month (EMP201)',
          'UIF employee declaration every month',
          'EMP501 reconciliations twice a year, and IRP5 certificates',
          'COIDA Return of Earnings every year',
        ]
      : []),
  ];
}

function exclusions(built: BuiltChoices): string[] {
  const a = built.accounting;
  const [, , ...liveList] = ALWAYS_OUT_OF_SCOPE; // the first two lines are replaced below
  return [
    ...(a
      ? [
          ...(a.supplierManagement ? [] : ['Supplier bills (not part of this package)']),
          ...(a.xeroInvoicing === false ? ['Matching customer payments to your invoices (not part of this package)'] : []),
          'Creating or sending invoices to your customers, and collecting what they owe you',
          'Xero add-ons, and any other software you choose to use',
          ...(built.payroll ? [] : ['Payroll (not part of this package)']),
          ...(a.vatRegistered
            ? []
            : [
                "VAT returns, because you told us you're not registered for VAT. Tell us if your taxable sales come close to R2.3 million in any 12 months, because you must then register",
              ]),
        ]
      : ['Accounting, bookkeeping, business tax returns and VAT returns (not part of this package)']),
    ...(a ? SERVICE_OUT_OF_SCOPE.accounting! : []),
    ...(built.payroll ? SERVICE_OUT_OF_SCOPE.payroll! : []),
    "Catch-up or prior-period work older than the 3 months before your plan starts, unless we've agreed it with you in writing",
    ...(a ? ['VAT registration itself'] : []),
    'Paying your suppliers, your staff or SARS. You make every payment',
    'Budgets, cash-flow forecasts and tax strategy, which we quote on request',
    `Provisional tax returns for directors, partners or family members in their own names, which we quote on request${
      a && built.party.legalForm === 'sole-proprietor'
        ? '. Your own are included.'
        : a && built.party.legalForm === LEGAL_FORM_NOT_ASKED
          ? '. If you trade in your own name, your own are included.'
          : ''
    }`,
    ...liveList,
  ];
}

function allowances(built: BuiltChoices, bands: BandLabels): BuiltAllowance[] {
  return [
    ...(built.accounting
      ? [
          {
            slug: 'accounting',
            name: 'Accounting, tax and compliance',
            band: bands.revenue!,
            text: 'Your fee is based on your annual turnover band.',
          },
          {
            slug: 'bookkeeping',
            name: 'Bookkeeping',
            band: `${bands.transactions} a month`,
            text: `${TRANSACTION_MEANS} Invoices, supplier bills and journals don't count.`,
          },
        ]
      : []),
    ...(built.payroll
      ? [
          {
            slug: 'payroll',
            name: 'Payroll',
            band: bands.employees!,
            text: 'Your fee is based on everyone on your payroll. It stays the same however often you pay them.',
          },
        ]
      : []),
  ];
}

/** Under the allowances, on every proposal sent with terms 2027.1. */
export const PLAN_REVIEW_ALLOWANCE_NOTE =
  'We check these at your plan review against your average over the last 3 to 12 months. Your fee can go down as well as up, and we agree any change with you before it applies.';

function duties(built: BuiltChoices): { ours: string[]; yours: string[] } {
  const a = built.accounting;
  const p = built.payroll;
  const monthlyPay = p?.frequencies.includes('monthly');
  const wages = p?.frequencies.some((f) => f !== 'monthly');
  const unasked = p?.frequencies.length === 0;
  return {
    ours: [
      ...(a
        ? [
            'Do the work in your schedule as often as it says, and submit your SARS and CIPC filings on time.',
            'Keep your books up to date as often as your package says, reconcile them after month-end and give you your business review.',
          ]
        : []),
      ...(a?.supplierManagement ? ['Record your supplier bills and check them against supplier statements.'] : []),
      ...(a?.xeroInvoicing ? ['Match the payments you receive to your invoices.'] : []),
      ...(a && a.xeroInvoicing === null
        ? ["Agree with you whether you'll send your invoices from Xero, and whether we match the payments to them."]
        : []),
      ...(monthlyPay ? [PAYROLL_ONLY_RESPONSIBILITIES_OURS[0]!] : []),
      ...(unasked ? ['Agree your pay days with you before your first pay run.'] : []),
      ...(wages || unasked ? ['Give you payslips and a payrun report for every pay run.'] : []),
      ...(p
        ? [
            PAYROLL_ONLY_RESPONSIBILITIES_OURS[1]!,
            'Tell you in good time about PAYE and UIF payments (and SDL if it applies to you) that fall due, and flag anything that needs a decision.',
          ]
        : []),
      ...(a ? [RESPONSIBILITIES_OURS[2]!] : []),
      ...SERVICE_STANDARD_LINES,
    ],
    yours: [
      ...(a
        ? [RESPONSIBILITIES_YOURS[0]!, 'Send us the slips for anything you pay for in cash.']
        : []),
      ...(a?.supplierManagement
        ? [
            'Send us your supplier bills as they arrive and supplier statements every month, and pay your suppliers yourself.',
          ]
        : []),
      ...(a?.xeroInvoicing ? ['Create and send your invoices in Xero.'] : []),
      ...(a && a.xeroInvoicing === null ? ["Tell us if you'd like to send your customer invoices from Xero."] : []),
      ...(monthlyPay ? [PAYROLL_ONLY_RESPONSIBILITIES_YOURS[0]!] : []),
      ...(wages ? ['Send us the hours for every pay run by the time we agreed with you.'] : []),
      ...(unasked
        ? [
            'Tell us how often you pay your staff, and on which days.',
            'Send us your payroll changes (hours, overtime, commission, leave taken and leavers) for every pay run: for monthly pay by 17:00, two business days before pay day, and for weekly or two-weekly pay by the time we agreed with you.',
          ]
        : []),
      ...(p
        ? [
            "Give us each new starter's details (ID number, tax number, start date and pay terms) before the cut-off for their first pay run.",
            'Check the payslips and payrun report for every pay run when we send them, and tell us before pay day if anything is wrong. Approve returns before we submit them where we ask you to.',
            'Pay your staff and SARS yourself.',
          ]
        : []),
      ACCURATE_INFORMATION,
      ...(a ? [RESPONSIBILITIES_YOURS[2]!, RESPONSIBILITIES_YOURS[3]!] : [PAYROLL_ONLY_RESPONSIBILITIES_YOURS[4]!]),
    ],
  };
}

function extras(built: BuiltChoices): BuiltExtra[] {
  // With accounting, a sole proprietor's own return is already in the package.
  const ownReturnIncluded = !!built.accounting && built.party.legalForm === 'sole-proprietor';
  const all: BuiltExtra[] = [
    {
      slug: 'priority-support',
      name: 'Priority support',
      description:
        'A dedicated WhatsApp channel to your accountant and team. Message us before 15:00 and we reply the same business day.',
      ours: ['Reply on WhatsApp within the times in your schedule.'],
      yours: ['Use the WhatsApp channel we set up for you, so your messages reach the whole team.'],
    },
    {
      slug: 'kpi-pulse',
      name: 'Weekly KPI pulse',
      description: 'A short note every week on the numbers that matter most to your business, and what to act on.',
      ours: [],
      yours: [],
    },
    {
      slug: 'personal-tax',
      name: 'Personal tax returns',
      description: `${
        ownReturnIncluded
          ? 'For your partner or family members. Your own return is already in your package.'
          : 'For you, your partner or your co-directors.'
      } We prepare and submit one income tax return for each person, every year.${
        built.accounting && built.party.legalForm === LEGAL_FORM_NOT_ASKED
          ? ' If you trade in your own name, your own return is already in your package.'
          : ''
      }`,
      max: PERSONAL_TAX_MAX,
      ours: ["Prepare and submit each person's income tax return."],
      yours: ["Send us each person's tax documents when we ask for them."],
    },
  ];
  const offered = new Set(builtExtraTokens(built).map((t) => t.split(':')[0]));
  return all.filter((e) => offered.has(e.slug));
}

function extraLine(token: string): { fee: string; schedule: string } {
  const [slug, count] = token.split(':');
  switch (slug) {
    case 'priority-support':
      return {
        fee: 'Priority support',
        schedule:
          'Priority support: a dedicated WhatsApp channel to your accountant and team, Monday to Friday, 08:00 to 17:00. Messages before 15:00 get a reply the same business day, and messages from 15:00 by 12:00 the next business day. A reply is the answer, or when you can expect it',
      };
    case 'kpi-pulse':
      return {
        fee: 'Weekly KPI pulse',
        schedule:
          'Weekly KPI pulse: a short written note every week on the numbers that matter most to your business, agreed with you at the start, and what to act on',
      };
    case 'personal-tax': {
      const fee = `Personal tax returns for ${people(Number(count))}`;
      return { fee, schedule: `${fee}: one income tax return (ITR12) for each person, every year` };
    }
    default:
      throw new Error(`No wording for ${token}`);
  }
}

/**
 * Everything the client reads about a package built from parts. `startDay` is
 * the 1st a renewal starts, or null for a new client.
 */
export function builtWording(built: BuiltChoices, bands: BandLabels, startDay: string | null): BuiltWording {
  const a = built.accounting;
  if ((a && !(bands.revenue && bands.transactions)) || (built.payroll && !bands.employees)) {
    throw new Error('A band label is missing');
  }
  return {
    chips: [
      ...(a ? [bands.revenue!, bands.transactions!, a.vatRegistered ? 'VAT registered' : 'Not VAT registered'] : []),
      ...(built.payroll ? [bands.employees!] : []),
    ],
    schedule: schedule(built),
    exclusions: exclusions(built),
    allowances: allowances(built, bands),
    allowanceNote: PLAN_REVIEW_ALLOWANCE_NOTE,
    feeNotes: startDay === null ? feesNotesFor(a ? BUILT_PACKAGE_TIER : PAYROLL_ONLY_TIER, TERMS_VERSION) : [
      `Billed monthly in advance, from ${longDay(startDay)}. Until then, your current plan and fee stay as they are.`,
      'This is the full monthly price. No VAT is added.',
      'Work for the 3 months before your plan starts is included, provided it would have been in scope then. Older periods are catch-up work, which we quote before we begin.',
    ],
    ...duties(built),
    extras: extras(built),
    extraLines: Object.fromEntries(builtExtraTokens(built).map((t) => [t, extraLine(t)])),
  };
}

// ── Reading a stored package back ───────────────────────────────────────────
// Strict on purpose (B2): one missing or odd field makes the whole proposal
// unreadable, and it is then neither shown nor signed. Never a best guess.

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const texts = (v: unknown, min = 1): v is string[] => Array.isArray(v) && v.length >= min && v.every(text);
const bool = (v: unknown): v is boolean => typeof v === 'boolean';
const ordinal = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0;
const oneOf = (list: readonly string[], v: unknown) => typeof v === 'string' && list.includes(v);

export function isBuiltChoices(v: unknown): v is BuiltChoices {
  if (!isRecord(v) || (v.v !== 1 && v.v !== 2) || v.accounting === undefined || v.payroll === undefined) return false;
  const { accounting: a, payroll: p, party } = v;
  if (a === null && p === null) return false;
  if (
    a !== null &&
    !(
      isRecord(a) &&
      ordinal(a.revenueOrdinal) &&
      ordinal(a.transactionsOrdinal) &&
      bool(a.vatRegistered) &&
      (bool(a.xeroInvoicing) || (v.v === 2 && a.xeroInvoicing === null)) &&
      bool(a.supplierManagement) &&
      oneOf(PROCESSING, a.processing) &&
      oneOf(REVIEW_FREQUENCIES, a.review)
    )
  ) {
    return false;
  }
  if (
    p !== null &&
    !(
      isRecord(p) &&
      ordinal(p.employeesOrdinal) &&
      Array.isArray(p.frequencies) &&
      new Set(p.frequencies).size === p.frequencies.length &&
      p.frequencies.every((f) => oneOf(PAY_FREQUENCIES, f))
    )
  ) {
    return false;
  }
  if (v.withoutPrioritySupport !== undefined && v.withoutPrioritySupport !== true) return false;
  return isRecord(party) && oneOf([...LEGAL_FORMS, LEGAL_FORM_NOT_ASKED], party.legalForm) && text(party.legalName);
}

/** The frozen wording, complete for the extras on offer. */
export function isBuiltWording(v: unknown, tokens: string[]): v is BuiltWording {
  if (!isRecord(v)) return false;
  const lists = [v.chips, v.schedule, v.exclusions, v.feeNotes, v.ours, v.yours];
  if (!lists.every((l) => texts(l)) || !text(v.allowanceNote)) return false;
  if (
    !Array.isArray(v.allowances) ||
    v.allowances.length === 0 ||
    !v.allowances.every((x) => isRecord(x) && text(x.slug) && text(x.name) && text(x.band) && text(x.text))
  ) {
    return false;
  }
  const slugs = [...new Set(tokens.map((t) => t.split(':')[0]))];
  if (
    !Array.isArray(v.extras) ||
    v.extras.length !== slugs.length ||
    !v.extras.every(
      (x, i) =>
        isRecord(x) &&
        x.slug === slugs[i] &&
        text(x.name) &&
        text(x.description) &&
        texts(x.ours, 0) &&
        texts(x.yours, 0) &&
        (tokens.includes(String(x.slug)) ? x.max === undefined : Number.isInteger(x.max)),
    )
  ) {
    return false;
  }
  const lines = v.extraLines;
  return (
    isRecord(lines) &&
    Object.keys(lines).length === tokens.length &&
    tokens.every((t) => {
      const line = lines[t];
      return isRecord(line) && text(line.fee) && text(line.schedule);
    })
  );
}
