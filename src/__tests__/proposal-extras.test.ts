import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {} }),
  useSearchParams: () => new URLSearchParams('?step=extras'),
}));
vi.mock('@/lib/signatureFont', () => ({ signatureFont: { className: 'sig', style: { fontFamily: 'cursive' } } }));

import { ProposalExtras } from '@/components/proposal/ProposalExtras';
import { ProposalSteps } from '@/components/proposal/ProposalSteps';
import { addonPricesFor, fixedAddonTokens, optionMonthly, type ProposalOption } from '@/lib/proposalOptions';
import { extrasOffered, signSelection } from '@/lib/proposalThread';
import { parseAddonToken } from '@/lib/pricing';
import { formatZAR } from '@/lib/utils';

// The extras rows (redesign slice 3, Zjak 2026-12-02): the running total is
// the snapshot price of exactly the ticks; included add-ons say so.
const opt = (tier: string, extra: Partial<ProposalOption> = {}): ProposalOption => ({
  tier_slug: tier,
  base_monthly_zar: 3925,
  vat_rate: 0,
  line_items: [{ slug: 'core', name: 'Monthly accounting', bracket_label: null, price_zar: 3925 }],
  addon_prices: addonPricesFor(tier),
  default_addons: tier === 'premium' ? ['whatsapp-support'] : [],
  ...extra,
});

function extras(option: ProposalOption, ticks: Record<string, number>) {
  const { addons } = signSelection({ option }, ticks);
  const monthly = optionMonthly(option, addons);
  const html = renderToStaticMarkup(
    createElement(ProposalExtras, {
      option,
      extras: extrasOffered(option),
      fixedSlugs: new Set(fixedAddonTokens(option).map((t) => parseAddonToken(t).slug)),
      tierName: option.tier_slug === 'premium' ? 'Premium' : 'Pro',
      ticks,
      monthly,
      onTicks: () => {},
    }),
  );
  return { html, monthly };
}

describe('ProposalExtras', () => {
  it('the running total is the snapshot price of the ticks', () => {
    const ticks = { 'whatsapp-support': 1, 'personal-tax': 3 };
    const { html, monthly } = extras(opt('pro'), ticks);
    expect(monthly).toBe(3925 + 750 + 3 * 75);
    expect(html).toContain(formatZAR(monthly));
    expect(html).toContain('3 people');
    // Each on row is a checked switch.
    expect(html.match(/role="switch" aria-checked="true"/g)).toHaveLength(2);
  });

  it('nothing ticked: the package fee alone, every switch off', () => {
    const { html, monthly } = extras(opt('pro'), {});
    expect(monthly).toBe(3925);
    expect(html).toContain(formatZAR(3925));
    expect(html).not.toContain('aria-checked="true"');
  });

  it('an add-on the package includes reads "Included in …", switched on and fixed', () => {
    const { html } = extras(opt('premium'), {});
    expect(html).toContain('Included in Premium');
    expect(html).toMatch(/role="switch" aria-checked="true"[^>]*disabled/);
  });
});

describe('no extras section where none are on offer', () => {
  it('a locked row sent before options: no Extras step, even when the link asks for it', () => {
    const html = renderToStaticMarkup(
      createElement(ProposalSteps, {
        options: [{ option: opt('pro', { preselected: true }), locked: true, fairUsage: [] }],
        header: {
          businessName: 'Acme',
          firstName: 'Jan',
          lastName: 'Botha',
          refNumber: null,
          sentAt: null,
          expiresAt: null,
          version: 1,
        },
        services: ['accounting', 'bookkeeping'],
        outOfScope: [],
        firstPayment: { date: '1 January 2027', note: null },
        token: 't'.repeat(32),
        defaultName: 'Jan Botha',
        letter: { firstName: 'Jan', businessName: 'Acme', note: null, staffIssued: false, renewal: null },
        validUntil: null,
      }),
    );
    expect(html).not.toMatch(/Add any extras|>Extras</);
    expect(html).toContain('Proposal for Acme');
  });
});
