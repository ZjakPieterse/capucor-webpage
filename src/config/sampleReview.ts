// The sample monthly business review (Pro package) excerpted in the homepage
// hero (HeroReviewExcerpt). No full report is published: Zjak, 2026-12-05,
// so clients cannot hold us to an exact report (the two-page page and PDF are
// archived in the Capucor OS website-v2 project folder).
//
// ⚠️ Illustrative only: the client, people and figures are invented, and every
// surface that shows them says so. It depicts the "Monthly business review"
// line in tiers.ts (a report pack with a written review of what is going well,
// what needs attention and what to do next). It is not an audit, annual
// financial statements, a cash-flow forecast or Premium's tax strategy, and it
// must not grow a balance sheet or extra balances to look complete.
//
// One source for every figure the hero shows; derived numbers (margins,
// changes, totals) are computed, never typed. src/__tests__/sample-review.test.ts checks the sums.

export interface MonthFigures {
  revenue: number;
  directCosts: number;
  operatingExpenses: number;
  closingBank: number;
  overdueReceivables: number;
}

export const SAMPLE_REVIEW = {
  client: 'Cedar & Coast Interiors (Pty) Ltd',
  clientShort: 'Cedar & Coast Interiors',
  business: 'Interior fit-out and installation',
  period: 'November 2026',
  periodShort: 'Nov 2026',
  prepared: '5 December 2026',
  packageName: 'Pro',
  /** Months of revenue in the trend chart, oldest first. */
  revenueTrend: [
    { month: 'Aug', revenue: 440_000 },
    { month: 'Sep', revenue: 460_000 },
    { month: 'Oct', revenue: 480_000 },
    { month: 'Nov', revenue: 520_000 },
  ],
  october: {
    revenue: 480_000,
    directCosts: 316_800,
    operatingExpenses: 115_200,
    closingBank: 180_000,
    overdueReceivables: 72_000,
  } satisfies MonthFigures,
  november: {
    revenue: 520_000,
    directCosts: 353_600,
    operatingExpenses: 118_400,
    closingBank: 190_000,
    overdueReceivables: 96_000,
  } satisfies MonthFigures,
  /** Part of November's overdue balance owed by the three largest debtors. */
  topThreeOverdue: 68_000,
  /** November bank movements, VAT-inclusive where applicable. Signed: + in, − out. */
  cashMovements: [
    { label: 'Customer receipts', amount: 495_000 },
    { label: 'Supplier payments', amount: -330_000 },
    { label: 'Payroll and other operating payments', amount: -112_000 },
    { label: 'Tax payments', amount: -28_000 },
    { label: 'Equipment purchased', amount: -15_000 },
  ],
  /** Known payments due in the next 30 days. Not a forecast, not cash available to spend. */
  commitments: [
    { label: 'Supplier payments', amount: 85_000 },
    { label: 'Payroll', amount: 70_000 },
    { label: 'Estimated tax payment, subject to confirmation', amount: 22_000 },
  ],
  actions: [
    {
      text: 'Confirm payment dates with the three overdue customers.',
      short: 'Confirm payment dates with the three overdue customers',
      owner: 'You',
      target: '9 December 2026',
      targetShort: '9 Dec',
      main: false,
    },
    {
      text: 'Compare quoted and actual labour hours on the two affected projects.',
      short: 'Compare quoted and actual hours on both jobs',
      owner: 'You, supported by Capucor',
      target: '14 December 2026',
      targetShort: '14 Dec',
      main: true,
    },
    {
      text: 'Confirm upcoming supplier payments and the estimated tax payment.',
      short: 'Confirm upcoming supplier payments and the tax estimate',
      owner: 'Capucor and you',
      target: '11 December 2026',
      targetShort: '11 Dec',
      main: false,
    },
  ],
} as const;

export const grossProfit = (m: MonthFigures) => m.revenue - m.directCosts;
export const operatingProfit = (m: MonthFigures) => grossProfit(m) - m.operatingExpenses;
/** Gross margin as a percentage, e.g. 32 for 32 %. */
export const grossMarginPct = (m: MonthFigures) => (grossProfit(m) / m.revenue) * 100;
export const pctChange = (from: number, to: number) => ((to - from) / from) * 100;

const oct = SAMPLE_REVIEW.october;
const nov = SAMPLE_REVIEW.november;

/** Every derived figure the report prints. */
export const REVIEW_DERIVED = {
  revenueGrowthPct: pctChange(oct.revenue, nov.revenue),
  directCostGrowthPct: pctChange(oct.directCosts, nov.directCosts),
  grossProfitOct: grossProfit(oct),
  grossProfitNov: grossProfit(nov),
  grossProfitChange: grossProfit(nov) - grossProfit(oct),
  operatingExpensesChange: nov.operatingExpenses - oct.operatingExpenses,
  grossMarginOct: grossMarginPct(oct),
  grossMarginNov: grossMarginPct(nov),
  /** Percentage points, negative when the margin fell. */
  grossMarginChangePts: grossMarginPct(nov) - grossMarginPct(oct),
  operatingProfitOct: operatingProfit(oct),
  operatingProfitNov: operatingProfit(nov),
  /** Gross profit November would have earned at October's margin, less what it did earn. */
  marginShortfall: Math.round(nov.revenue * (grossMarginPct(oct) / 100)) - grossProfit(nov),
  overdueChange: nov.overdueReceivables - oct.overdueReceivables,
  topThreeShare: (SAMPLE_REVIEW.topThreeOverdue / nov.overdueReceivables) * 100,
  openingBank: oct.closingBank,
  closingBankFromMovements:
    oct.closingBank + SAMPLE_REVIEW.cashMovements.reduce((sum, m) => sum + m.amount, 0),
  bankChange: nov.closingBank - oct.closingBank,
  /** Money in and money out, as the hero's page 2 summarises the bank movements. */
  receiptsTotal: SAMPLE_REVIEW.cashMovements.filter((m) => m.amount > 0).reduce((s, m) => s + m.amount, 0),
  paymentsTotal: SAMPLE_REVIEW.cashMovements.filter((m) => m.amount < 0).reduce((s, m) => s + m.amount, 0),
  commitmentsTotal: SAMPLE_REVIEW.commitments.reduce((sum, c) => sum + c.amount, 0),
  revenueTrendUpEveryMonth: SAMPLE_REVIEW.revenueTrend.every(
    (m, i, all) => i === 0 || m.revenue > all[i - 1].revenue,
  ),
};

/** One decimal place, as the report prints percentages ("8.3"). */
export const fmtPct = (n: number) => n.toFixed(1);

/** "−R 330 000" with a true minus sign; positives get no sign unless `signed`. */
export function fmtRand(amount: number, { signed = false } = {}): string {
  const NBSP = ' ';
  const body = 'R' + NBSP + Math.abs(Math.round(amount)).toLocaleString('en-US').replace(/,/g, NBSP);
  if (amount < 0) return '−' + body;
  if (signed && amount > 0) return '+' + body;
  return body;
}

