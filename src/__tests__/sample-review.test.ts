import { describe, expect, it } from 'vitest';
import {
  SAMPLE_REVIEW,
  REVIEW_DERIVED as d,
  fmtPct,
  fmtRand,
  grossProfit,
  operatingProfit,
} from '@/config/sampleReview';

// The sample review is marketing, but it shows figures as an accountant's
// report: every number on the hero's two pages must add up (the brief's own
// figures, checked here so a later edit cannot make the hero say something false).
describe('sample business review figures', () => {
  const { october: oct, november: nov } = SAMPLE_REVIEW;

  it('matches the stated October and November results', () => {
    expect(grossProfit(oct)).toBe(163_200);
    expect(grossProfit(nov)).toBe(166_400);
    expect(fmtPct(d.grossMarginOct)).toBe('34.0');
    expect(fmtPct(d.grossMarginNov)).toBe('32.0');
    expect(operatingProfit(oct)).toBe(48_000);
    expect(operatingProfit(nov)).toBe(48_000);
  });

  it('tells "more sales, the same profit" correctly', () => {
    expect(fmtPct(d.revenueGrowthPct)).toBe('8.3');
    expect(fmtPct(d.grossMarginChangePts)).toBe('-2.0');
    expect(d.grossProfitChange).toBe(3_200);
    expect(d.operatingExpensesChange).toBe(d.grossProfitChange);
    expect(d.marginShortfall).toBe(10_400);
    expect(fmtPct(d.directCostGrowthPct)).toBe('11.6');
  });

  it('reconciles the bank from opening to closing', () => {
    expect(d.openingBank).toBe(180_000);
    expect(d.closingBankFromMovements).toBe(nov.closingBank);
    expect(nov.closingBank).toBe(190_000);
    expect(d.receiptsTotal).toBe(495_000);
    expect(d.paymentsTotal).toBe(-485_000);
    expect(d.openingBank + d.receiptsTotal + d.paymentsTotal).toBe(nov.closingBank);
  });

  it('totals the commitments and the overdue balances', () => {
    expect(d.commitmentsTotal).toBe(177_000);
    expect(d.overdueChange).toBe(24_000);
    expect(SAMPLE_REVIEW.topThreeOverdue).toBeLessThan(nov.overdueReceivables);
    expect(SAMPLE_REVIEW.revenueTrend.at(-1)?.revenue).toBe(nov.revenue);
    expect(SAMPLE_REVIEW.revenueTrend.at(-2)?.revenue).toBe(oct.revenue);
    expect(d.revenueTrendUpEveryMonth).toBe(true);
  });

  it('formats rand amounts the site way', () => {
    expect(fmtRand(-330_000)).toBe('−R 330 000');
    expect(fmtRand(495_000, { signed: true })).toBe('+R 495 000');
  });
});
