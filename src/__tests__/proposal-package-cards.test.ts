import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PackageCards } from '@/components/proposal/PackageCards';
import { addonPricesFor, normaliseChosenAddons, optionMonthly, type ProposalOption } from '@/lib/proposalOptions';
import { pricedForChips } from '@/lib/pricedFor';
import { formatZAR } from '@/lib/utils';

// The proposal's package cards (redesign slice 2, Zjak 2026-12-02): prices
// from the frozen snapshot, labels from the option flags only.
const opt = (tier: string, base: number, extra: Partial<ProposalOption> = {}): ProposalOption => ({
  tier_slug: tier,
  base_monthly_zar: base,
  vat_rate: 0,
  line_items: [{ slug: 'core', name: 'Monthly accounting', bracket_label: null, price_zar: base }],
  addon_prices: addonPricesFor(tier),
  default_addons: tier === 'premium' ? ['whatsapp-support'] : [],
  ...extra,
});

function cards(options: ProposalOption[], extra: { previousMonthly?: number | null; ticks?: Record<string, number> } = {}) {
  const html = renderToStaticMarkup(
    createElement(PackageCards, {
      options,
      chosenSlug: null,
      ticks: extra.ticks ?? {},
      services: ['accounting', 'bookkeeping'],
      staffIssued: false,
      previousMonthly: extra.previousMonthly ?? null,
      onChoose: () => {},
    }),
  );
  // One chunk per card.
  return html.split('role="radio"').slice(1);
}

describe('package card prices', () => {
  it('each card shows its own option’s snapshot fee', () => {
    const options = [opt('basic', 3175), opt('pro', 3925), opt('premium', 5850)];
    const chunks = cards(options);
    options.forEach((o, i) => {
      expect(chunks[i]).toContain(`${formatZAR(optionMonthly(o, normaliseChosenAddons(o, [])))} a month`);
    });
  });

  it('with ticks, each card prices the same extras at its own package’s price', () => {
    const options = [opt('basic', 3175), opt('pro', 3925), opt('premium', 5850)];
    const ticks = { 'whatsapp-support': 1, 'category-tracking': 1 };
    const chunks = cards(options, { ticks });
    options.forEach((o, i) => {
      const fee = optionMonthly(o, normaliseChosenAddons(o, ['whatsapp-support', 'category-tracking']));
      expect(chunks[i]).toContain(`${formatZAR(fee)} a month`);
    });
  });

  it('renewal: today’s fee and the change on each card', () => {
    const chunks = cards([opt('basic', 3175), opt('pro', 3925)], { previousMonthly: 3400 });
    expect(chunks[0]).toContain(`Now ${formatZAR(3400)} · ${formatZAR(225)} less`);
    expect(chunks[1]).toContain(`Now ${formatZAR(3400)} · ${formatZAR(525)} more`);
  });
});

describe('package card labels', () => {
  it('"Recommended" only on the flagged option', () => {
    const chunks = cards([opt('basic', 1), opt('pro', 2), opt('premium', 3, { recommended: true })]);
    expect(chunks.map((c) => c.includes('Recommended'))).toEqual([false, false, true]);
  });

  it('no flag, no "Recommended"', () => {
    expect(cards([opt('basic', 1), opt('pro', 2)]).join('')).not.toContain('Recommended');
  });

  it('the current package on a renewal', () => {
    const chunks = cards([opt('basic', 1, { current: true }), opt('pro', 2)]);
    expect(chunks[0]).toContain('Your current package');
    expect(chunks[1]).not.toContain('Your current package');
  });
});

describe('"Priced for" chips', () => {
  const brackets = [
    { service_slug: 'accounting', ordinal: 2, label: 'R2.5m - R5m' },
    { service_slug: 'bookkeeping', ordinal: 3, label: 'Up to 100' },
    { service_slug: 'payroll', ordinal: 1, label: 'Employees: 5' },
  ];

  it('from the stored answers only', () => {
    const chips = pricedForChips({
      services: ['accounting', 'bookkeeping', 'payroll'],
      selectedBrackets: { accounting: 2, bookkeeping: 3, payroll: 1 },
      brackets,
      addons: [],
    });
    expect(chips).toHaveLength(4);
    expect(chips[1]).toBe('Up to 100 transactions');
    expect(chips[2]).toBe('VAT-registered');
    expect(chips[3]).toBe('Payroll for 5 employees');
  });

  it('not VAT-registered when the scope flag is stored', () => {
    const chips = pricedForChips({
      services: ['accounting', 'bookkeeping'],
      selectedBrackets: { accounting: 2, bookkeeping: 3 },
      brackets,
      addons: ['not-vat-registered'],
    });
    expect(chips).toContain('Not VAT-registered');
    expect(chips.join(' ')).not.toMatch(/Payroll/);
  });

  it('a band the proposal does not hold is left out, never invented', () => {
    expect(
      pricedForChips({ services: ['payroll'], selectedBrackets: { payroll: 9 }, brackets, addons: [] }),
    ).toEqual([]);
  });
});
