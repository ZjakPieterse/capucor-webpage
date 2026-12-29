// Pricing decisions → code, locked by test (codebase review, 2026-10-07).
//
// Each describe names the decision it locks. The figures in these fixtures are
// test data shaped like the live ladders (the real rows live in the Supabase
// `brackets` table), so these tests prove the RULES, not the live figures:
// a ladder change is a data change and does not need a code change here.
//
// What these tests deliberately do not cover: the live bracket figures (the
// current ladder's rows and formulas are locked against migration 010 in
// pricing-ladder-2026-12.test.ts), and the anon read path used by the proposal
// page and the signed PDF.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/db';
import {
  addonTotal,
  addonsForTier,
  buildAddonLineItems,
  currentBandOrdinal,
  formatBandLabel,
  monthlyTotal,
  payrollOnlyError,
  resolveAddons,
} from '@/lib/pricing';
import { RETIRED_BAND_ERROR, priceProposalOptions, priceProposalSelection, type ProposalSelectionInput } from '@/lib/proposalPricing';
import * as calculatorFlow from '@/lib/calculatorFlow';
import { deriveServices, effectiveAddons } from '@/lib/calculatorFlow';
import * as calculatorCopy from '@/config/calculatorCopy';
import * as tiersConfig from '@/config/tiers';
import {
  PAYROLL_ONLY_TIER,
  PRICING_ADDONS,
  PROPOSAL_TIER_SLUGS,
  TIER_ORDER,
  addonIncludedInTier,
  tierDisplayName,
} from '@/config/tiers';
import { PAYROLL } from '@/config/servicePages';
import { cumulativeInclusions } from '@/lib/schedule';
import { CATCHUP_FREE_MONTHS } from '@/config/serviceScope';
import {
  EARLIER_TERMS_VERSION,
  FEES_NOTES,
  PAYROLL_ONLY_TERMS,
  feesNotesFor,
  proposalTermsFor,
  PAYROLL_TERMS,
  PROPOSAL_TERMS,
  TERMS_2026_6,
  TERMS_VERSION,
  RESPONSIBILITIES_OURS,
  RESPONSIBILITIES_YOURS,
  responsibilitiesFor,
} from '@/config/proposalTerms';
import { renderProposalDocumentHtml } from '@/lib/proposal/renderProposalDocumentHtml';
import { createdEmailContent, fixedAddonTokens, normaliseChosenAddons, optionLineItems, optionMonthly } from '@/lib/proposalOptions';
import { formatZAR } from '@/lib/utils';

// ── Fixtures ────────────────────────────────────────────────────────────────

interface Row {
  service_slug: string;
  ordinal: number;
  label: string;
  basic_price: number;
  pro_price: number;
  premium_price: number;
  active: boolean;
}

const row = (service_slug: string, ordinal: number, label: string, basic: number, pro: number, premium: number, active = true): Row => ({
  service_slug, ordinal, label, basic_price: basic, pro_price: pro, premium_price: premium, active,
});

const ROWS: Row[] = [
  // Price list v2 (ladder reset, 2026-12-06) at ordinal 2000+n; migration 010.
  row('accounting', 2000, 'Dormant', 600, 840, 1350),
  row('accounting', 2001, '0 – 1 Mil', 750, 1050, 1690),
  row('accounting', 2012, '45 Mil – 50 Mil', 3500, 4900, 7880),
  row('accounting', 2013, '50 Mil – 75 Mil', 3750, 5250, 8440),
  row('accounting', 2025, '350 Mil+', 6750, 9450, 15190),
  row('bookkeeping', 2000, 'Dormant', 0, 0, 0),
  row('bookkeeping', 2012, 'Up to 300', 2950, 4130, 6640),
  row('bookkeeping', 2013, 'Up to 325', 3150, 4410, 7090),
  row('payroll', 2005, 'Employees: 5', 770, 770, 770),
  // Retired price lists stay, inactive, for proposals sent before: October
  // accounting (0+n), payroll v1 (1000+n, flat) and the original payroll rows.
  row('accounting', 1, '0 – 1 Mil', 725, 950, 1525, false),
  row('payroll', 1005, 'Employees: 5', 750, 750, 750, false),
  row('payroll', 5, 'Employees: 5', 750, 975, 1575, false),
];

// A stand-in for the service-role client: records the query and answers the
// `.in(...)` call the way PostgREST would, with every row (active or not).
function fakeAdmin(rows: Row[] = ROWS, error: unknown = null) {
  const calls: unknown[][] = [];
  const query = {
    select(cols: string) {
      calls.push(['select', cols]);
      return query;
    },
    in(col: string, values: string[]) {
      calls.push(['in', col, values]);
      return Promise.resolve(
        error ? { data: null, error } : { data: rows.filter((r) => values.includes(r.service_slug)), error: null },
      );
    },
  };
  const client = {
    from(table: string) {
      calls.push(['from', table]);
      return query;
    },
  };
  return { admin: client as unknown as SupabaseClient<Database>, calls };
}

const CORE = { accounting: 2001, bookkeeping: 2012 };

async function price(input: Partial<ProposalSelectionInput> & { tierSlug: string }) {
  const { admin } = fakeAdmin();
  const result = await priceProposalSelection(admin, {
    services: ['accounting', 'bookkeeping'],
    brackets: CORE,
    addons: [],
    ...input,
  });
  if (!result.ok) throw new Error(`expected a price, got ${result.status} ${result.error}`);
  return result.data;
}

const sum = (xs: { price: number }[]) => xs.reduce((s, x) => s + x.price, 0);

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

// ── Package structure: Accounting and Bookkeeping, two lines from two ladders ─
// (one "Monthly accounting" line until Zjak, 2026-12-01: "shown separately
// everywhere")

describe('core service (calculator-v2 package structure 1; review answers 2)', () => {
  it.each(TIER_ORDER)('on %s, accounting and bookkeeping are their own lines, summing to the total', async (tier) => {
    const d = await price({ tierSlug: tier });
    const acc = ROWS.find((r) => r.service_slug === 'accounting' && r.ordinal === 2001)!;
    const bk = ROWS.find((r) => r.service_slug === 'bookkeeping' && r.ordinal === 2012)!;
    const key = `${tier}_price` as 'basic_price' | 'pro_price' | 'premium_price';
    // Premium also lists WhatsApp support, included at no charge (2026-10-18, kept 2026-10-24).
    expect(d.lineItems.filter((l) => l.slug !== 'whatsapp-support')).toEqual([
      { slug: 'accounting', name: 'Accounting', label: 'R0 to R1m', price: acc[key] },
      { slug: 'bookkeeping', name: 'Bookkeeping', label: 'up to 300 transactions', price: bk[key] },
    ]);
    expect(d.lineItems.filter((l) => l.slug === 'whatsapp-support').map((l) => l.price)).toEqual(tier === 'premium' ? [0] : []);
    expect(d.monthlyTotalZAR).toBe(acc[key] + bk[key]);
  });

  it('Accounting and Bookkeeping come first, in that order, whatever order the services arrive in', async () => {
    const d = await price({ tierSlug: 'basic', services: ['payroll', 'bookkeeping', 'accounting'], brackets: { ...CORE, payroll: 2005 } });
    expect(d.lineItems.map((l) => l.slug)).toEqual(['accounting', 'bookkeeping', 'payroll']);
    expect(sum(d.lineItems)).toBe(d.monthlyTotalZAR);
  });

  it('a dormant business still pays the dormant accounting price (bookkeeping dormant is R0)', async () => {
    const d = await price({ tierSlug: 'basic', brackets: { accounting: 2000, bookkeeping: 2000 } });
    expect(d.monthlyTotalZAR).toBe(600);
    expect(d.lineItems.map((l) => l.label)).toEqual(['Dormant', 'no transactions']);
  });
});

// ── Tier uplift on core only; payroll at the Basic rate ─────────────────────

describe('payroll on and off (package structure 3; pricing figures 2)', () => {
  it('a payroll No drops a remembered headcount, so it is not priced', () => {
    const brackets = { ...CORE, payroll: 2005 };
    const no = [...deriveServices(brackets, { needsAccounting: true, needsPayroll: false })];
    const yes = [...deriveServices(brackets, { needsAccounting: true, needsPayroll: true })];
    expect(no).not.toContain('payroll');
    expect(monthlyTotal(yes, brackets, 'basic', ROWS) - monthlyTotal(no, brackets, 'basic', ROWS)).toBe(770);
  });

  it('with flat payroll rows, the only difference between packages is the core uplift', async () => {
    const withPayroll = { services: ['accounting', 'bookkeeping', 'payroll'], brackets: { ...CORE, payroll: 2005 } };
    for (const tier of TIER_ORDER) {
      const core = (await price({ tierSlug: tier })).monthlyTotalZAR;
      const all = (await price({ tierSlug: tier, ...withPayroll })).monthlyTotalZAR;
      expect(all - core).toBe(770);
    }
  });

  it('payroll shows as its own line with a plain headcount label', async () => {
    const d = await price({ tierSlug: 'pro', services: ['accounting', 'bookkeeping', 'payroll'], brackets: { ...CORE, payroll: 2005 } });
    expect(d.lineItems.find((l) => l.slug === 'payroll')).toMatchObject({ label: '5 employees', price: 770 });
  });
});

// ── Price-list changes are new rows: retired rows still price ───────────────

describe('retired bracket rows (pricing figures, "How it is implemented")', () => {
  it('server pricing reads brackets with no active filter, so a proposal on a retired ordinal prices as sent', async () => {
    const { admin, calls } = fakeAdmin();
    const r = await priceProposalSelection(admin, {
      services: ['accounting', 'bookkeeping', 'payroll'],
      brackets: { ...CORE, payroll: 5 },
      tierSlug: 'pro',
      addons: [],
    });
    expect(r.ok && r.data.lineItems.find((l) => l.slug === 'payroll')?.price).toBe(975);
    expect(calls.some((c) => c[0] === 'eq')).toBe(false);
  });

  it('an open proposal on an October accounting ordinal still prices as quoted after the reset', async () => {
    const d = await price({ tierSlug: 'pro', brackets: { accounting: 1, bookkeeping: 2012 } });
    expect(d.lineItems.find((l) => l.slug === 'accounting')?.price).toBe(950);
  });

  it('a NEW proposal on a retired band is refused, never frozen at the old price (ladder reset, verifier)', async () => {
    const opts = (brackets: Record<string, number>, services = ['accounting', 'bookkeeping']) =>
      priceProposalOptions(fakeAdmin().admin, {
        services, brackets, tierSlugs: [...TIER_ORDER], preselectedTier: 'pro', addons: [],
      });
    expect(await opts({ accounting: 1, bookkeeping: 2012 })).toEqual({ ok: false, error: RETIRED_BAND_ERROR, status: 409 });
    expect(await opts({ payroll: 1005 }, ['payroll'])).toMatchObject({ ok: false, status: 409 });
    expect(await opts({ accounting: 99999, bookkeeping: 2012 })).toMatchObject({ ok: false, status: 409 });
    const ok = await opts(CORE);
    expect(ok.ok && ok.stored.base_monthly_zar).toBe(1050 + 4130);
  });

  it('a staff review opens on the current ladder at the same band (ladder reset, 2026-12-06)', () => {
    const active = ROWS.filter((r) => r.active);
    expect(currentBandOrdinal('accounting', 1, active)).toBe(2001);
    expect(currentBandOrdinal('payroll', 5, active)).toBe(2005);
    expect(currentBandOrdinal('payroll', 1005, active)).toBe(2005);
    expect(currentBandOrdinal('accounting', 2013, active)).toBe(2013);
    expect(currentBandOrdinal('bookkeeping', 40, active)).toBe(40); // no such band: unchanged
  });

  it('a stored ordinal with no row at all is left out rather than priced at zero', async () => {
    const d = await price({ tierSlug: 'basic', services: ['accounting', 'bookkeeping', 'payroll'], brackets: { ...CORE, payroll: 9999 } });
    expect(d.lineItems.map((l) => l.slug)).toEqual(['accounting', 'bookkeeping']);
  });

  it('a selection with no priced bracket is refused (422); a fetch error is a 500', async () => {
    const empty = await priceProposalSelection(fakeAdmin([]).admin, { services: ['accounting'], brackets: { accounting: 1 }, tierSlug: 'basic', addons: ['whatsapp-support'] });
    expect(empty).toMatchObject({ ok: false, status: 422 });
    const failed = await priceProposalSelection(fakeAdmin(ROWS, new Error('down')).admin, { services: ['accounting'], brackets: CORE, tierSlug: 'basic', addons: [] });
    expect(failed).toMatchObject({ ok: false, status: 500 });
  });
});

// ── Band boundaries ─────────────────────────────────────────────────────────

// Full-site audit decision 1 (2026-10-13, domains/capucor/wiki/decisions/
// 2026-10-13-full-audit-decisions.md): every revenue, transaction and employee
// band is self-serve; only Premium goes to a call. Supersedes review answers 4
// (revenue above R50m to a call), which this block used to lock.
describe('every band is self-serve (audit decision 1; supersedes review answers 4)', () => {
  it.each([
    [2013, 'R50m to R75m'],
    [2025, 'R350m+'],
  ])('revenue ordinal %i (%s) prices on Basic and Pro like any other band', async (ordinal, label) => {
    const band = ROWS.find((r) => r.service_slug === 'accounting' && r.ordinal === ordinal)!;
    expect(formatBandLabel('accounting', band.label)).toBe(label);
    for (const tierSlug of ['basic', 'pro'] as const) {
      const d = await price({ tierSlug, brackets: { accounting: ordinal, bookkeeping: 2012 } });
      const bk = ROWS.find((r) => r.service_slug === 'bookkeeping' && r.ordinal === 2012)!;
      expect(d.monthlyTotalZAR).toBe(band[`${tierSlug}_price`] + bk[`${tierSlug}_price`]);
    }
  });

  it('no revenue gate is left in the calculator flow or its copy', () => {
    expect('revenueNeedsCall' in calculatorFlow).toBe(false);
    expect('REVENUE_CALL_FROM_ORDINAL' in calculatorCopy).toBe(false);
    expect('REVENUE_CALL_COPY' in calculatorCopy).toBe(false);
    expect('TIERS_BY_APPLICATION' in tiersConfig).toBe(false);
  });

  it('adjacent transaction bands price independently (up to 300 vs up to 325)', () => {
    const at = (bk: number) => monthlyTotal(['bookkeeping'], { bookkeeping: bk }, 'basic', ROWS);
    expect(at(2013) - at(2012)).toBe(200);
    expect(formatBandLabel('bookkeeping', 'Up to 1000')).toBe('up to 1,000 transactions');
  });
});

// ── Premium is signable (proposal-journey PR 3, reversing 2026-10-15 #6) ──────

describe('Premium is a firm, signable price (proposal-journey PR 3)', () => {
  it('no package is sold by application, and Premium is the top package', () => {
    expect('TIERS_BY_APPLICATION' in tiersConfig).toBe(false);
    expect('PREMIUM_REQUEST_COPY' in calculatorCopy).toBe(false);
    expect(TIER_ORDER[TIER_ORDER.length - 1]).toBe('premium');
  });

  it('the Premium price is the calculated price: no floor (premium floor decision 1)', async () => {
    const d = await price({ tierSlug: 'premium', brackets: { accounting: 2000, bookkeeping: 2000 } });
    expect(d.monthlyTotalZAR).toBe(1350);
  });
});

// ── Add-on catalogue and combinations ──────────────────────────────────────

describe('add-on figures (Phase 0 figures; tweaks round 1 item 7; premium floor decision 2 parked)', () => {
  const bySlug = Object.fromEntries(PRICING_ADDONS.map((a) => [a.slug, a]));

  it('the add-ons step offers exactly WhatsApp, category tracking and personal tax', () => {
    expect(PRICING_ADDONS.filter((a) => !a.hidden).map((a) => a.slug)).toEqual([
      'whatsapp-support',
      'category-tracking',
      'personal-tax',
    ]);
  });

  it('carries the decided figures', () => {
    expect(bySlug['whatsapp-support']!.priceZAR).toBe(750);
    // 25% of the transaction price, minimum R 750, is decided but parked until
    // a client asks; until then the flat R 1 200 stays live.
    expect(bySlug['category-tracking']!.priceZAR).toBe(1200);
    expect(bySlug['personal-tax']!.priceZAR * 12).toBe(900);
    expect(bySlug['personal-tax']!.unit).toMatchObject({ max: 10 });
    expect(bySlug.dext).toMatchObject({ priceZAR: 375, includedFromTier: 'pro', hidden: true });
    expect(bySlug['xero-invoicing']).toMatchObject({ priceZAR: 200, includedFromTier: 'pro', hidden: true, foldIntoService: 'accounting' });
    expect(bySlug['not-vat-registered']).toMatchObject({ priceZAR: 0, scopeFlag: true, hidden: true });
    expect(bySlug['vat-admin']).toMatchObject({ priceZAR: 150, hidden: true, fromAnswers: true, foldIntoService: 'accounting' });
    expect(bySlug['vat-admin']!.includedFromTier).toBeUndefined();
  });

  it('WhatsApp is included in Premium only (2026-10-18, kept 2026-10-24); every other visible add-on is charged on every package', () => {
    for (const addon of PRICING_ADDONS.filter((a) => !a.hidden)) {
      for (const tier of TIER_ORDER) {
        expect(addonIncludedInTier(addon, tier)).toBe(addon.slug === 'whatsapp-support' && tier === 'premium');
      }
    }
  });

  it.each(TIER_ORDER)('all three visible add-ons together on %s: totals and lines agree', async (tier) => {
    const addons = ['whatsapp-support', 'category-tracking', 'personal-tax:3'];
    const core = (await price({ tierSlug: tier })).monthlyTotalZAR;
    const d = await price({ tierSlug: tier, addons });
    expect(d.monthlyTotalZAR - core).toBe((tier === 'premium' ? 0 : 750) + 1200 + 3 * 75);
    expect(sum(d.lineItems)).toBe(d.monthlyTotalZAR);
    expect(d.lineItems.find((l) => l.slug === 'personal-tax')).toMatchObject({ label: '3 people', price: 225 });
    expect(d.addonSlugs).toEqual(['whatsapp-support', 'category-tracking', 'personal-tax:3']);
  });

  it('personal tax: one person is singular; a count above 10 is capped; 0 or a bad count reads as 1', () => {
    expect(buildAddonLineItems(['personal-tax:1'], 'basic')[0]).toMatchObject({ label: '1 person', price: 75 });
    expect(addonTotal(['personal-tax:99'], 'basic')).toBe(750);
    expect(addonTotal(['personal-tax:0'], 'basic')).toBe(75);
    expect(resolveAddons(['personal-tax:2', 'personal-tax:5'])).toEqual([{ addon: expect.objectContaining({ slug: 'personal-tax' }), quantity: 5 }]);
  });

  it('a repeated flat add-on is charged once', () => {
    expect(addonTotal(['whatsapp-support', 'whatsapp-support'], 'pro')).toBe(750);
  });
});

// ── VAT and Xero: scope, never price ───────────────────────────────────────

describe('VAT and Xero answers (package structure 8; review answers 1; VAT admin fee 2026-12-07)', () => {
  it.each(TIER_ORDER)('on %s: a VAT No adds a free scope flag; a VAT Yes adds R150 inside the Accounting line', async (tier) => {
    const plain = await price({ tierSlug: tier });
    const yes = await price({ tierSlug: tier, addons: effectiveAddons([], { vatRegistered: true }) });
    const no = await price({ tierSlug: tier, addons: effectiveAddons([], { vatRegistered: false }) });
    expect(no.monthlyTotalZAR).toBe(plain.monthlyTotalZAR);
    expect(no.addonSlugs).toContain('not-vat-registered');
    expect(no.addonSlugs).not.toContain('vat-admin');
    expect(no.lineItems).toEqual(plain.lineItems);
    expect(yes.monthlyTotalZAR - plain.monthlyTotalZAR).toBe(150);
    expect(yes.addonSlugs).toContain('vat-admin');
    expect(yes.lineItems).toEqual([{ ...plain.lineItems[0]!, price: plain.lineItems[0]!.price + 150 }, ...plain.lineItems.slice(1)]);
    expect(plain.lineItems[0]!.slug).toBe('accounting');
  });

  it('an unanswered VAT question or the payroll-only path adds no VAT token; a client cannot send its own', () => {
    expect(effectiveAddons(['vat-admin', 'not-vat-registered'], { vatRegistered: null })).toEqual([]);
    expect(effectiveAddons([], { needsAccounting: false, vatRegistered: true })).toEqual([]);
    expect(effectiveAddons(['vat-admin'], { vatRegistered: false })).toEqual(['not-vat-registered']);
  });

  it('the calculator can no longer produce the Xero token', () => {
    expect(effectiveAddons(['xero-invoicing', 'whatsapp-support'], { vatRegistered: true })).toEqual(['whatsapp-support', 'vat-admin']);
  });

  it('a proposal frozen with a VAT Yes keeps the R150 through choice and signing on every package', async () => {
    const r = await priceProposalOptions(fakeAdmin().admin, {
      services: ['accounting', 'bookkeeping'], brackets: CORE, tierSlugs: [...TIER_ORDER], preselectedTier: 'basic',
      addons: effectiveAddons(['whatsapp-support'], { vatRegistered: true }),
    });
    if (!r.ok) throw new Error('not priced');
    for (const o of r.options) {
      expect(o.addon_prices['vat-admin']).toBe(150);
      expect(o.default_addons).toContain('vat-admin');
      expect(fixedAddonTokens(o)).toContain('vat-admin');
      // Unticking everything (or a tampered request) cannot drop the fee.
      const signed = normaliseChosenAddons(o, []);
      expect(signed).toContain('vat-admin');
      expect(optionMonthly(o, signed)).toBe(o.base_monthly_zar + 150);
      const lines = optionLineItems(o, signed);
      expect(lines.map((l) => l.slug)).not.toContain('vat-admin');
      expect(lines[0]!.price).toBe(o.line_items[0]!.price_zar + 150);
      expect(sum(lines)).toBe(optionMonthly(o, signed));
    }
    // The fee is not an extra the visitor chose.
    const noExtras = await priceProposalOptions(fakeAdmin().admin, {
      services: ['accounting', 'bookkeeping'], brackets: CORE, tierSlugs: [...TIER_ORDER], preselectedTier: 'basic',
      addons: effectiveAddons([], { vatRegistered: true }),
    });
    if (!noExtras.ok) throw new Error('not priced');
    expect(createdEmailContent(noExtras.options).extrasIncluded).toBe(false);
  });

  it('a proposal frozen before the fee (no vat-admin price) cannot gain it at signing', async () => {
    const r = await priceProposalOptions(fakeAdmin().admin, {
      services: ['accounting', 'bookkeeping'], brackets: CORE, tierSlugs: ['basic'], preselectedTier: 'basic', addons: [],
    });
    if (!r.ok) throw new Error('not priced');
    const o = r.options[0]!;
    expect(o.addon_prices['vat-admin']).toBeUndefined();
    expect(normaliseChosenAddons(o, ['vat-admin'])).toEqual([]);
    expect(optionMonthly(o, normaliseChosenAddons(o, ['vat-admin']))).toBe(o.base_monthly_zar);
  });
});

// ── Legacy tokens on proposals already sent ────────────────────────────────

describe('legacy slugs on proposals already sent (tweaks round 1 item 7; review answers 1)', () => {
  it('Basic with the retired Xero charge: +R200 inside the Accounting line, no line of its own', async () => {
    const plain = await price({ tierSlug: 'basic' });
    const legacy = await price({ tierSlug: 'basic', addons: ['xero-invoicing'] });
    expect(legacy.monthlyTotalZAR - plain.monthlyTotalZAR).toBe(200);
    expect(legacy.lineItems).toEqual([{ ...plain.lineItems[0]!, price: plain.lineItems[0]!.price + 200 }, plain.lineItems[1]]);
    expect(plain.lineItems[0]!.slug).toBe('accounting');
  });

  it('Pro or Premium with the retired Xero token: no charge and the token is dropped', async () => {
    for (const tier of ['pro', 'premium']) {
      const legacy = await price({ tierSlug: tier, addons: ['xero-invoicing'] });
      expect(legacy.monthlyTotalZAR).toBe((await price({ tierSlug: tier })).monthlyTotalZAR);
      expect(legacy.addonSlugs).not.toContain('xero-invoicing');
    }
  });

  it('Basic with the withdrawn Dext add-on still prices R375 on its own labelled line', async () => {
    const d = await price({ tierSlug: 'basic', addons: ['dext'] });
    expect(d.lineItems.find((l) => l.slug === 'dext')).toMatchObject({ price: 375, label: 'Software access, you process the items' });
    expect(sum(d.lineItems)).toBe(d.monthlyTotalZAR);
  });

  it('Pro with an old Dext token: still free, and no longer listed', async () => {
    const d = await price({ tierSlug: 'pro', addons: ['dext'] });
    expect(d.monthlyTotalZAR).toBe((await price({ tierSlug: 'pro' })).monthlyTotalZAR);
    expect(d.addonSlugs).toEqual([]);
    expect(addonsForTier([], 'premium')).not.toContain('dext');
  });

  it('every legacy combination on Basic still sums line by line', async () => {
    const d = await price({
      tierSlug: 'basic',
      services: ['accounting', 'bookkeeping', 'payroll'],
      brackets: { ...CORE, payroll: 5 },
      addons: ['xero-invoicing', 'dext', 'not-vat-registered', 'whatsapp-support', 'personal-tax:2'],
    });
    expect(d.monthlyTotalZAR).toBe(750 + 2950 + 200 + 750 + 375 + 750 + 150);
    expect(sum(d.lineItems)).toBe(d.monthlyTotalZAR);
  });
});

// ── All-in prices and rounding ─────────────────────────────────────────────

describe('all-in prices and display (pricing model: not VAT-registered; review answers 6)', () => {
  it('no VAT is added: the charge is the monthly total', async () => {
    const d = await price({ tierSlug: 'pro', addons: ['whatsapp-support'] });
    expect(d.vatZAR).toBe(0);
    expect(d.totalChargeZAR).toBe(d.monthlyTotalZAR);
  });

  // Audit decision 2 (2026-10-13): "R 5 750", no cents; supersedes review
  // answers 6 ("R 6,200"). Spaces are no-break spaces (U+00A0).
  it('prices read "R 6 200": a space between thousands and no cents', () => {
    expect(formatZAR(6200)).toBe('R\u00a06\u00a0200');
    expect(formatZAR(0.1 + 0.2)).toBe('R\u00a00.30');
  });
});

// ── Catch-up ───────────────────────────────────────────────────────────────

describe('catch-up (pricing figures 4)', () => {
  it('the proposal terms promise the same number of free months as the config', () => {
    // 2026.6 counts back from acceptance, 2027.1 from the start of the plan.
    const phrase = `${CATCHUP_FREE_MONTHS} months before you accept`;
    expect(CATCHUP_FREE_MONTHS).toBe(3);
    expect(FEES_NOTES.some((n) => n.includes(phrase))).toBe(true);
    expect(JSON.stringify(TERMS_2026_6)).toContain(phrase);
    const now = `${CATCHUP_FREE_MONTHS} months before your plan starts`;
    expect(JSON.stringify(PROPOSAL_TERMS)).toContain(now);
    expect(JSON.stringify(PROPOSAL_TERMS)).not.toContain(phrase);
    expect(feesNotesFor('pro', TERMS_VERSION).some((n) => n.includes(now))).toBe(true);
  });
});

// ── Payroll on its own (Zjak, 2026-10-18) ──────────────────────────────────
//
// Supersedes package structure 2 ("payroll-only buyers go to a fit call") for
// payroll: "Do you need monthly accounting services?" No prices payroll alone
// at the payroll bracket price (the Basic column, flat across packages), with
// no add-ons, and the client gets a proposal to sign online like any package.

describe('payroll-only package (2026-10-18)', () => {
  const PAYROLL_ONLY = { tierSlug: PAYROLL_ONLY_TIER, services: ['payroll'], brackets: { payroll: 2005 } };

  it('prices payroll alone at its Basic price, as one "Payroll" line', async () => {
    const d = await price(PAYROLL_ONLY);
    expect(d.lineItems).toEqual([{ slug: 'payroll', name: 'Payroll', label: '5 employees', price: 770 }]);
    expect(d.monthlyTotalZAR).toBe(770);
    expect(d.addonSlugs).toEqual([]);
  });

  it('costs exactly what payroll adds to any package', async () => {
    const only = (await price(PAYROLL_ONLY)).monthlyTotalZAR;
    for (const tier of TIER_ORDER) {
      const core = (await price({ tierSlug: tier })).monthlyTotalZAR;
      const all = (await price({ tierSlug: tier, services: ['accounting', 'bookkeeping', 'payroll'], brackets: { ...CORE, payroll: 2005 } })).monthlyTotalZAR;
      expect(all - core).toBe(only);
    }
  });

  it('a retired payroll row prices at its Basic column, never Pro or Premium', async () => {
    const d = await price({ ...PAYROLL_ONLY, brackets: { payroll: 5 } });
    expect(d.monthlyTotalZAR).toBe(750);
  });

  it('carries no add-ons and no VAT flag; Premium-only inclusions do not apply', () => {
    expect(effectiveAddons(['whatsapp-support', 'personal-tax:2'], { needsAccounting: false, vatRegistered: false })).toEqual([]);
    expect(addonsForTier([], PAYROLL_ONLY_TIER)).toEqual([]);
    for (const addon of PRICING_ADDONS) expect(addonIncludedInTier(addon, PAYROLL_ONLY_TIER)).toBe(false);
  });

  it('is self-serve, shown as the "Payroll" package, and only payroll with a headcount qualifies', () => {
    expect(PROPOSAL_TIER_SLUGS).toEqual([...TIER_ORDER, PAYROLL_ONLY_TIER]);
    expect(tierDisplayName(PAYROLL_ONLY_TIER)).toBe('Payroll');
    expect(payrollOnlyError(['payroll'], { payroll: 2005 })).toBeNull();
    expect(payrollOnlyError(['payroll'], {})).not.toBeNull();
    expect(payrollOnlyError(['accounting', 'bookkeeping', 'payroll'], { ...CORE, payroll: 2005 })).not.toBeNull();
  });

  it('No to accounting drops remembered core bands from the priced services', () => {
    const remembered = { ...CORE, payroll: 2005 };
    expect([...deriveServices(remembered, { needsAccounting: false, needsPayroll: true })]).toEqual(['payroll']);
  });

  it('the signed schedule lists the /payroll page items, and only those', () => {
    const items = PAYROLL.items.map((i) => i.title);
    expect(items).toEqual([
      'Payroll processing and payslips',
      'PAYE and UIF filed every month',
      'EMP501 recons and certificates',
      'COIDA annual compliance',
    ]);
    expect(cumulativeInclusions(['payroll'], PAYROLL_ONLY_TIER, [])).toEqual(items);
  });

  // Amended by proposal-journey §1 (Zjak, 2026-11-30): the first question
  // became a choice of two cards, and the "No to both" screen a /contact line.
  it('the calculator opens on two plans: Monthly accounting and Payroll only', () => {
    expect(calculatorFlow.FIRST_STEP).toBe('plan');
    expect(calculatorCopy.PLAN_CHOICE_COPY.plans.accounting.title).toBe('Monthly accounting');
    expect(calculatorCopy.PLAN_CHOICE_COPY.plans.payroll.title).toBe('Payroll only');
    // Build-a-plan E4 (Zjak, 2026-12-02): the tiles open one business form.
    expect(calculatorFlow.nextStep('plan')).toBe('business');
    expect(calculatorFlow.parsePlan('payroll')).toBe('payroll');
  });

  it('the signed proposal speaks of payroll, not books, reports or Xero, and keeps the shared service standards', () => {
    const { ours, yours } = responsibilitiesFor(PAYROLL_ONLY_TIER);
    const all = [...ours, ...yours].join(' ');
    expect(all).not.toMatch(/books|reports|Xero|bank statements|CIPC/);
    expect(yours.join(' ')).toContain('by the payroll cut-off: 17:00, two business days before pay day');
    expect(yours.join(' ')).toMatch(/new starter/);
    expect(ours).toEqual(expect.arrayContaining(RESPONSIBILITIES_OURS.filter((t) => /team@capucor.com|service standards|SAICA/.test(t))));
    expect(responsibilitiesFor('pro')).toEqual({ ours: RESPONSIBILITIES_OURS, yours: RESPONSIBILITIES_YOURS });
  });

  it('the payroll-only PDF carries the payroll responsibilities and the same 3-month catch-up', () => {
    const base = {
      businessName: 'Pat Co', firstName: 'Pat', lastName: 'P', tierName: 'Payroll', refNumber: null, version: 1,
      sentAt: null, expiresAt: null, firstDebitFrom: null, signedAt: null, signatureName: null, signatureMethod: null,
      signatureImage: null, signatureIp: null, inclusions: [], fairUsage: [], outOfScope: [], lineItems: [], totalChargeZAR: 750,
    };
    const html = renderProposalDocumentHtml({ ...base, tierSlug: PAYROLL_ONLY_TIER });
    expect(html).toContain('by the payroll cut-off: 17:00, two business days before pay day');
    expect(html).not.toContain('Keep your books reconciled');
    expect(html).toContain('3 months before you accept');
    expect(renderProposalDocumentHtml(base)).toContain('Keep your books reconciled');
  });
});

describe('payroll-only fee note and terms (#163 follow-up)', () => {
  it('payroll-only drops the "first close" note; the accounting packages keep it unchanged', () => {
    for (const slug of ['basic', 'pro', 'premium']) {
      expect(feesNotesFor(slug, EARLIER_TERMS_VERSION)).toBe(FEES_NOTES);
    }
    expect(FEES_NOTES[0]).toBe('Billed monthly in advance. Your first close runs in the following new month.');
    const payroll = feesNotesFor(PAYROLL_ONLY_TIER, EARLIER_TERMS_VERSION);
    expect(payroll.join(' ')).not.toMatch(/close/);
    expect(payroll[0]).toMatch(/^Billed monthly in advance\./);
    expect(payroll.slice(1)).toEqual(FEES_NOTES.slice(1));
  });

  it('2026.6: only payroll-only terms carry the payroll block', () => {
    const version = EARLIER_TERMS_VERSION;
    expect(proposalTermsFor({ tierSlug: 'pro', hasPayroll: true, version })).toBe(TERMS_2026_6);
    expect(proposalTermsFor({ tierSlug: PAYROLL_ONLY_TIER, hasPayroll: true, version })).toEqual([PAYROLL_ONLY_TERMS, ...TERMS_2026_6]);
    // The firm-wide terms name SimplePay among the systems we access (2026-10-26),
    // but the payroll block itself stays out of them.
    expect(PROPOSAL_TERMS.map((b) => b.id)).not.toContain(PAYROLL_ONLY_TERMS.id);
    const text = PAYROLL_ONLY_TERMS.paragraphs.join(' ');
    expect(text).toContain('SimplePay');
    expect(text).toContain('EMP201');
    expect(text).not.toContain('—');
  });

  it('the payroll-only PDF carries the payroll fee note and block; an accounting PDF does not', () => {
    const base = {
      businessName: 'Pat Co', firstName: 'Pat', lastName: 'P', tierName: 'Payroll', refNumber: null, version: 1,
      sentAt: null, expiresAt: null, firstDebitFrom: null, signedAt: null, signatureName: null, signatureMethod: null,
      signatureImage: null, signatureIp: null, inclusions: [], fairUsage: [], outOfScope: [], lineItems: [], totalChargeZAR: 750,
    };
    const payroll = renderProposalDocumentHtml({ ...base, tierSlug: PAYROLL_ONLY_TIER });
    expect(payroll).toContain('How your payroll works');
    expect(payroll).not.toContain('first close');
    const pro = renderProposalDocumentHtml({ ...base, tierName: 'Pro', tierSlug: 'pro' });
    expect(pro).toContain('Your first close runs in the following new month.');
    expect(pro).not.toContain('How your payroll works');
  });
});

// ── Firm-wide terms (Zjak, 2026-10-26) ─────────────────────────────────────
//
// One set of shared terms for every client: no package versions of the shared
// blocks, and fair usage, records and scope speak of payroll as well as books.

describe('firm-wide shared terms (2026-10-26)', () => {
  const block = (id: string) => PROPOSAL_TERMS.find((b) => b.id === id)!.paragraphs.join(' ');

  it('every package signs the same shared blocks', () => {
    // 2027.1: the payroll block joins them for every client with payroll.
    for (const tierSlug of ['basic', 'pro', 'premium', PAYROLL_ONLY_TIER]) {
      expect(proposalTermsFor({ tierSlug, hasPayroll: false, version: TERMS_VERSION })).toBe(PROPOSAL_TERMS);
      const withPayroll = proposalTermsFor({ tierSlug, hasPayroll: true, version: TERMS_VERSION });
      expect(withPayroll.filter((b) => b !== PAYROLL_TERMS)).toEqual(PROPOSAL_TERMS);
      expect(withPayroll).toContain(PAYROLL_TERMS);
    }
  });

  it('fair usage, records and scope cover payroll as well as accounting', () => {
    expect(block('fair-usage')).toContain(
      'Each service in your schedule has an allowance, such as your annual turnover, your monthly transactions or the number of employees on your payroll. Work within those allowances is covered by your monthly fee.',
    );
    expect(block('ownership')).toContain(
      'What we produce for you, such as financial statements, returns, payslips and reports, is yours to use in your business.',
    );
    expect(block('scope-limits')).toContain(
      'We act as your accountants, not your auditors. Our work, including any financial statements we compile and the payroll we run, is based on the information you give us. It is not designed to find fraud, theft or every error, and it is not an audit or an assurance opinion.',
    );
    expect(JSON.stringify(PROPOSAL_TERMS)).not.toContain('—');
  });
});
