import { describe, expect, it } from 'vitest';
import { addonPricesFor, optionLineItems, optionMonthly, type ProposalOption } from '@/lib/proposalOptions';
import {
  extrasOffered,
  initialChoice,
  initialTicks,
  readStepState,
  signSelection,
  stepQuery,
  stepsFor,
  ticksFromParam,
} from '@/lib/proposalThread';

// The proposal steps (separate screens, Zjak 2026-12-12): which screens each
// kind of proposal has, where a link opens, and that signing sends exactly the
// visible choice.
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

describe('which screens a proposal has (variants, Zjak 2026-12-12)', () => {
  const three = () => [opt('basic'), opt('pro', { recommended: true }), opt('premium')].map((o) => wrap(o));

  it('several packages: all five screens', () => {
    expect(stepsFor(three(), null)).toEqual(['welcome', 'package', 'extras', 'review', 'sign']);
  });

  it('one package: no Package screen', () => {
    const one = [wrap(opt('pro', { preselected: true }))];
    expect(stepsFor(one, initialChoice(one))).toEqual(['welcome', 'extras', 'review', 'sign']);
  });

  it('payroll only and a locked row: no Package, no Extras', () => {
    const payroll = [wrap(opt('payroll-only', { addon_prices: {}, preselected: true }))];
    expect(stepsFor(payroll, initialChoice(payroll))).toEqual(['welcome', 'review', 'sign']);
    const locked = [wrap(opt('pro', { preselected: true }), true)];
    expect(extrasOffered(locked[0]!.option, true)).toHaveLength(0);
    expect(stepsFor(locked, initialChoice(locked))).toEqual(['welcome', 'review', 'sign']);
  });
});

describe('where a link opens (each screen its own history entry, reload keeps the step)', () => {
  const q = (s: string) => new URLSearchParams(s);
  const three = (pre?: string) =>
    [opt('basic'), opt('pro', { recommended: true }), opt('premium')].map((o) =>
      wrap(o.tier_slug === pre ? { ...o, preselected: true } : o),
    );

  it('no step: Welcome, on the pre-selected package (staff Recommended, renewal current, visitor pick)', () => {
    expect(readStepState(q(''), three('pro'))).toEqual({ step: 'welcome', tierSlug: 'pro', ticks: {} });
  });

  it('calculator with nothing pre-selected (E4): no choice until the client picks', () => {
    expect(readStepState(q(''), three()).tierSlug).toBeNull();
  });

  it('a reload keeps the step, the package and the extras', () => {
    const state = readStepState(q('?step=review&pkg=premium&x=category-tracking,personal-tax:3'), three('pro'));
    expect(state).toEqual({ step: 'review', tierSlug: 'premium', ticks: { 'category-tracking': 1, 'personal-tax': 3 } });
    // And writes back the same query.
    expect(readStepState(q(stepQuery('', state)), three('pro'))).toEqual(state);
  });

  it('a step past Package without a choice falls back to Package', () => {
    expect(readStepState(q('?step=sign'), three()).step).toBe('package');
  });

  it('a step the proposal does not have falls back to Welcome', () => {
    const payroll = [wrap(opt('payroll-only', { addon_prices: {}, preselected: true }))];
    expect(readStepState(q('?step=extras'), payroll).step).toBe('welcome');
    expect(readStepState(q('?step=nonsense'), three('pro')).step).toBe('welcome');
  });

  it('a hand-edited link never ticks an unknown extra or an out-of-range count', () => {
    expect(ticksFromParam('bogus,personal-tax:999,category-tracking:5')).toEqual({ 'personal-tax': 10, 'category-tracking': 1 });
    // An unknown package falls back to the pre-selected one.
    expect(readStepState(q('?pkg=gold'), three('pro')).tierSlug).toBe('pro');
  });

  it('an empty ?x= means no extras; no ?x= means the visitor\u2019s own picks', () => {
    const picked = [wrap(opt('pro', { preselected: true, default_addons: ['personal-tax:2'] })), wrap(opt('basic'))];
    expect(readStepState(q(''), picked).ticks).toEqual({ 'personal-tax': 2 });
    expect(readStepState(q('?x='), picked).ticks).toEqual({});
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
