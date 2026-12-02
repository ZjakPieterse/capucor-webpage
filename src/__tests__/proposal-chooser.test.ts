import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
// next/font does not run under Vitest.
vi.mock('@/lib/signatureFont', () => ({ signatureFont: { className: 'sig', style: { fontFamily: 'cursive' } } }));

import { ProposalChooser, type ChooserOption } from '@/components/proposal/ProposalChooser';
import { addonPricesFor, type ProposalOption } from '@/lib/proposalOptions';

// The choose-and-sign page (proposal-journey PR 3, layout approved by Zjak
// 2026-12-01), rendered on the server as the first paint.
const header = {
  businessName: 'Acme (Pty) Ltd',
  firstName: 'Jan',
  lastName: 'Botha',
  refNumber: 'FT-2026-12-0001',
  sentAt: '2026-12-01T08:00:00Z',
  expiresAt: '2026-12-08T08:00:00Z',
  version: 1,
};

function render(
  options: ChooserOption[],
  services: string[],
  extra: { staffIssued?: boolean; note?: { text: string; from: string } | null } = {},
) {
  return renderToStaticMarkup(
    createElement(ProposalChooser, {
      options,
      header,
      services,
      outOfScope: [],
      firstPayment: { date: '1 January 2027', note: null },
      token: 't'.repeat(32),
      defaultName: 'Jan Botha',
      ...extra,
    }),
  );
}

const opt = (tier: string, base: number, pre = false): ProposalOption => ({
  tier_slug: tier,
  base_monthly_zar: base,
  vat_rate: 0,
  line_items: [{ slug: 'core', name: 'Monthly accounting', bracket_label: null, price_zar: base }],
  addon_prices: addonPricesFor(tier),
  default_addons: tier === 'premium' ? ['whatsapp-support'] : [],
  ...(pre && { preselected: true }),
});

describe('ProposalChooser', () => {
  it('a visitor’s choice before 2 Dec: opens on it at the extras, the proposal and signature not yet open', () => {
    const html = render(
      [opt('basic', 4000), opt('pro', 5750, true), opt('premium', 8900)].map((option) => ({ option, fairUsage: [] })),
      ['accounting', 'bookkeeping'],
    );
    for (const text of ['Choose your package', 'Optional extras', 'No extras, show my proposal', 'Your choice']) {
      expect(html).toContain(text);
    }
    expect(html).toContain('id="sec-choose" data-state="done"');
    expect(html).toContain('id="sec-extras" data-state="now"');
    expect(html).not.toMatch(/id="sec-proposal"|Accept and sign/);
    expect(html.match(/role="radio"/g)).toHaveLength(3);
    expect(html).toMatch(/aria-checked="true"[^>]*tabindex="0"|tabindex="0"[^>]*aria-checked="true"/);
    expect(html).not.toMatch(/Sign &amp; accept|View &amp; sign/);
  });

  it('nothing pre-selected (build-a-plan E4): no package chosen, Pro recommended, no extras, proposal or signature yet', () => {
    const html = render(
      [opt('basic', 4000), { ...opt('pro', 5750), recommended: true }, opt('premium', 8900)].map((option) => ({
        option,
        fairUsage: [],
      })),
      ['accounting', 'bookkeeping'],
    );
    expect(html.match(/role="radio"/g)).toHaveLength(3);
    expect(html).not.toContain('aria-checked="true"');
    // The first card is the group's one tab stop.
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html).toContain('Recommended');
    expect(html).not.toContain('Your choice');
    expect(html).toContain('Choose a package to see your proposal and sign.');
    expect(html).not.toMatch(/Optional extras|>Your proposal<|Total monthly charge|Accept and sign| package<\/span>|proposal-pill/);
  });

  it('payroll only: one package, no choice and no extras (approved layout)', () => {
    const payroll: ProposalOption = {
      tier_slug: 'payroll-only',
      base_monthly_zar: 450,
      vat_rate: 0,
      line_items: [{ slug: 'payroll', name: 'Payroll', bracket_label: '1 employee', price_zar: 450 }],
      addon_prices: {},
      default_addons: [],
      preselected: true,
    };
    const html = render([{ option: payroll, fairUsage: [] }], ['payroll']);
    expect(html).toContain('Here’s your payroll proposal');
    expect(html).not.toMatch(/Choose your package|Optional extras|role="radio"/);
    // A single package opens at the proposal, ready to sign.
    expect(html).toContain('id="sec-proposal"');
    expect(html).toContain('Accept and sign');
  });

  it('staff-issued (PR 4): the note at the top, Recommended and the current package badged, no "Your choice"', () => {
    const html = render(
      [
        { ...opt('basic', 4000), current: true },
        { ...opt('pro', 5750, true), recommended: true },
        opt('premium', 8900),
      ].map((option) => ({ option, fairUsage: [] })),
      ['accounting', 'bookkeeping'],
      { staffIssued: true, note: { text: 'Good <speaking>\nPro fits.', from: 'Zjak Pieterse' } },
    );
    expect(html).toContain('A note from Zjak Pieterse');
    expect(html).toContain('Good &lt;speaking&gt;');
    expect(html).toContain('Recommended');
    expect(html).toContain('Your current package');
    expect(html).not.toContain('Your choice');
    expect(html.indexOf('A note from')).toBeLessThan(html.indexOf('Choose your package'));
    // Opens on the Recommended package.
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?Pro</);
  });
});

// PR 6 live test (1 Dec): a calculator proposal without payroll showed
// "Payroll processing" on the Basic card. The cards list only lines for the
// services the client chose, as the calculator's package step does.
describe('ProposalChooser package cards', () => {
  const opts = () =>
    [opt('basic', 4000), opt('pro', 5750, true), opt('premium', 8900)].map((option) => ({ option, fairUsage: [] }));
  it('no payroll chosen: no card lists Payroll processing', () => {
    expect(render(opts(), ['accounting', 'bookkeeping'])).not.toContain('Payroll processing');
  });
  it('payroll chosen: the Basic card lists it', () => {
    const html = render(opts(), ['accounting', 'bookkeeping', 'payroll']);
    const cards = html.slice(0, html.indexOf('Optional extras'));
    expect(cards).toContain('Payroll processing');
  });
});

// F2 (Zjak, 1 Dec): a staff-issued client answered no questions.
describe('ProposalChooser intro', () => {
  const opts = () =>
    [opt('basic', 4000), opt('pro', 5750, true), opt('premium', 8900)].map((option) => ({ option, fairUsage: [] }));
  it('staff-issued: priced for your business', () => {
    const html = render(opts(), ['accounting', 'bookkeeping'], { staffIssued: true });
    expect(html).toContain('priced for your business.');
    expect(html).not.toContain('priced for your answers');
  });
  it('calculator: priced for your answers', () => {
    expect(render(opts(), ['accounting', 'bookkeeping'])).toContain('priced for your answers.');
  });
});
