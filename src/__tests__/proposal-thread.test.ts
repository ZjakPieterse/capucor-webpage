import { describe, expect, it } from 'vitest';
import { addonPricesFor, optionLineItems, optionMonthly, type ProposalOption } from '@/lib/proposalOptions';
import { extrasOffered, initialChoice, initialStage, initialTicks, signSelection } from '@/lib/proposalThread';

// The choose-and-sign thread (redesign, Zjak 2026-12-02): where each kind of
// proposal opens, and that signing sends exactly the visible choice.
const opt = (tier: string, extra: Partial<ProposalOption> = {}): ProposalOption => ({
  tier_slug: tier,
  base_monthly_zar: 4000,
  vat_rate: 0,
  line_items: [{ slug: 'core', name: 'Monthly accounting', bracket_label: null, price_zar: 4000 }],
  addon_prices: addonPricesFor(tier),
  default_addons: tier === 'premium' ? ['whatsapp-support'] : [],
  ...extra,
});
const wrap = (o: ProposalOption, locked = false) => ({ option: o, locked, fairUsage: [] });

describe('where the thread opens', () => {
  it('calculator from 2 Dec (nothing pre-selected): no choice, at the packages', () => {
    const options = [opt('basic'), opt('pro', { recommended: true }), opt('premium')].map((o) => wrap(o));
    const chosen = initialChoice(options);
    expect(chosen).toBeNull();
    expect(initialStage(true, chosen)).toBe('choose');
  });

  it('staff-issued: on the flagged package (Recommended), at the extras', () => {
    const options = [opt('basic'), opt('pro', { recommended: true, preselected: true }), opt('premium')].map((o) => wrap(o));
    const chosen = initialChoice(options);
    expect(chosen?.option.tier_slug).toBe('pro');
    expect(initialStage(true, chosen)).toBe('extras');
  });

  it('staff-issued with no Recommended: on the first package, as flagged (item 25)', () => {
    const options = [opt('basic', { preselected: true }), opt('pro'), opt('premium')].map((o) => wrap(o));
    expect(initialChoice(options)?.option.tier_slug).toBe('basic');
  });

  it('renewal: on the current package', () => {
    const options = [opt('basic'), opt('pro', { current: true, preselected: true }), opt('premium')].map((o) => wrap(o));
    expect(initialChoice(options)?.option.tier_slug).toBe('pro');
  });

  it('never hard-coded: the pre-selected flag wins wherever it is', () => {
    const options = [opt('basic'), opt('pro', { recommended: true }), opt('premium', { preselected: true })].map((o) =>
      wrap(o),
    );
    expect(initialChoice(options)?.option.tier_slug).toBe('premium');
  });

  it('a single package (payroll only, a locked row): at the proposal, ready to sign', () => {
    const payroll = wrap(opt('payroll-only', { addon_prices: {}, preselected: true }));
    expect(initialStage(false, initialChoice([payroll]))).toBe('proposal');
    const locked = wrap(opt('pro', { preselected: true }), true);
    expect(extrasOffered(locked.option, true)).toHaveLength(0);
    expect(initialStage(false, initialChoice([locked]))).toBe('proposal');
  });
});

describe('what signing sends', () => {
  it('the package and the ticked extras, exactly as the page prices them', () => {
    const pro = wrap(opt('pro'));
    const ticks = { 'category-tracking': 1, 'personal-tax': 3, 'whatsapp-support': 0 };
    const sel = signSelection(pro, ticks);
    expect(sel.tierSlug).toBe('pro');
    expect(sel.addons.sort()).toEqual(['category-tracking', 'personal-tax:3']);
    // The fee lines and total shown come from the same tokens.
    const shown = optionLineItems(pro.option, sel.addons).reduce((a, l) => a + l.price, 0);
    expect(shown).toBe(optionMonthly(pro.option, sel.addons));
  });

  it('a package that includes an add-on keeps it, whatever is ticked', () => {
    const sel = signSelection(wrap(opt('premium')), {});
    expect(sel.addons).toContain('whatsapp-support');
  });

  it('a locked row signs its stored add-ons', () => {
    const locked = wrap(opt('pro', { default_addons: ['category-tracking'] }), true);
    expect(signSelection(locked, { 'personal-tax': 2 })).toEqual({ tierSlug: 'pro', addons: ['category-tracking'] });
  });

  it('the visitor’s own picks open ticked', () => {
    expect(initialTicks(opt('pro', { default_addons: ['personal-tax:2'] }))).toEqual({ 'personal-tax': 2 });
  });
});
