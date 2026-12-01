import { describe, expect, it } from 'vitest';
import {
  addonPricesFor,
  addonSummary,
  createdEmailContent,
  fixedAddonTokens,
  normaliseChosenAddons,
  offeredAddonTokens,
  optionLineItems,
  optionMonthly,
  parseOptions,
  type ProposalOption,
} from '@/lib/proposalOptions';

// The frozen options snapshot (proposal-journey PR 3; shape in migration 008).
const pro: ProposalOption = {
  tier_slug: 'pro',
  base_monthly_zar: 1500,
  vat_rate: 0,
  line_items: [{ slug: 'core', name: 'Monthly accounting', bracket_label: 'R0 to R1m', price_zar: 1500 }],
  addon_prices: addonPricesFor('pro', ['not-vat-registered']),
  default_addons: ['whatsapp-support', 'not-vat-registered'],
  preselected: true,
};
const premium: ProposalOption = {
  tier_slug: 'premium',
  base_monthly_zar: 2500,
  vat_rate: 0,
  line_items: [{ slug: 'core', name: 'Monthly accounting', bracket_label: 'R0 to R1m', price_zar: 2500 }],
  addon_prices: addonPricesFor('premium', ['not-vat-registered']),
  default_addons: ['whatsapp-support', 'not-vat-registered'],
};

describe('options snapshot helpers', () => {
  it('offers every visible add-on, per-unit ones at every count, and no scope flag or hidden add-on', () => {
    const tokens = offeredAddonTokens();
    expect(tokens).toContain('whatsapp-support');
    expect(tokens).toContain('category-tracking');
    expect(tokens).toContain('personal-tax:1');
    expect(tokens).toContain('personal-tax:10');
    expect(tokens).not.toContain('personal-tax:11');
    expect(tokens.some((t) => /dext|xero|not-vat/.test(t))).toBe(false);
  });

  it('prices add-ons per package: WhatsApp is included (R 0) in Premium', () => {
    expect(pro.addon_prices['whatsapp-support']).toBe(750);
    expect(premium.addon_prices['whatsapp-support']).toBe(0);
    expect(pro.addon_prices['personal-tax:3']).toBe(225);
    expect(pro.addon_prices['not-vat-registered']).toBe(0);
  });

  it('fixes scope flags and included add-ons; never trusts the page to keep them', () => {
    expect(fixedAddonTokens(pro)).toEqual(['not-vat-registered']);
    expect(fixedAddonTokens(premium)).toEqual(['whatsapp-support', 'not-vat-registered']);
    expect(normaliseChosenAddons(premium, [])).toEqual(['whatsapp-support', 'not-vat-registered']);
    expect(normaliseChosenAddons(pro, ['personal-tax:3', 'bogus', 'dext'])).toEqual([
      'personal-tax:3',
      'not-vat-registered',
    ]);
  });

  it('totals and lines come from the snapshot and agree', () => {
    const addons = ['whatsapp-support', 'personal-tax:3', 'not-vat-registered'];
    expect(optionMonthly(pro, addons)).toBe(1500 + 750 + 225);
    const lines = optionLineItems(pro, addons);
    expect(lines.map((l) => l.name)).toEqual(['Monthly accounting', 'WhatsApp support', 'Personal tax returns']);
    expect(lines.reduce((s, l) => s + l.price, 0)).toBe(optionMonthly(pro, addons));
    expect(optionLineItems(premium, ['whatsapp-support'])[1]).toMatchObject({ label: 'Included in Premium', price: 0 });
  });

  it('names the paid extras for the signed emails', () => {
    expect(addonSummary(['personal-tax:3', 'not-vat-registered'], 'pro')).toEqual(['Personal tax returns (3 people)']);
    expect(addonSummary(['whatsapp-support'], 'premium')).toEqual([]);
  });

  it('builds the created-email content from the snapshot, the pre-selected option marked', () => {
    const c = createdEmailContent([pro, premium]);
    expect(c.options).toEqual([
      { tierName: 'Pro', monthlyZAR: 2250, preselected: true, recommended: false, current: false },
      { tierName: 'Premium', monthlyZAR: 2500, preselected: false, recommended: false, current: false },
    ]);
    expect(c.totalChargeZAR).toBe(2250);
    expect(c.extrasIncluded).toBe(true);
  });

  it('reads a stored snapshot defensively', () => {
    expect(parseOptions(null)).toBeNull();
    expect(parseOptions([])).toBeNull();
    expect(parseOptions([{ tier_slug: 'pro' }])).toBeNull();
    expect(parseOptions(JSON.parse(JSON.stringify([pro, premium])))).toEqual([pro, premium]);
  });
});
