import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// The step the page is on comes from the URL (?step=, ?pkg=, ?x=).
let query = '';
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(query),
}));
// next/font does not run under Vitest.
vi.mock('@/lib/signatureFont', () => ({ signatureFont: { className: 'sig', style: { fontFamily: 'cursive' } } }));

import { ProposalSteps, type ChooserOption } from '@/components/proposal/ProposalSteps';
import { addonPricesFor, type ProposalOption } from '@/lib/proposalOptions';

// The proposal steps (separate screens, decision 2026-12-12, Zjak), rendered on
// the server as the first paint of each screen.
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
  step: string,
  extra: { staffIssued?: boolean; note?: string | null; renewal?: boolean } = {},
) {
  query = step;
  const renewal = extra.renewal ? { previousMonthly: 3500, startDate: '1 March 2027' } : null;
  return renderToStaticMarkup(
    createElement(ProposalSteps, {
      options,
      header,
      services,
      outOfScope: [],
      firstPayment: { date: '1 January 2027', note: null },
      token: 't'.repeat(32),
      defaultName: 'Jan Botha',
      staffIssued: extra.staffIssued ?? false,
      renewal,
      letter: {
        firstName: 'Jan',
        businessName: header.businessName,
        note: extra.note ?? null,
        staffIssued: extra.staffIssued ?? false,
        renewal: renewal ? { startDate: renewal.startDate } : null,
      },
      validUntil: '8 December 2026',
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
const three = (pre?: string) =>
  [opt('basic', 4000, pre === 'basic'), opt('pro', 5750, pre === 'pro'), opt('premium', 8900, pre === 'premium')].map(
    (option) => ({ option, fairUsage: [] }),
  );
const navSteps = (html: string) =>
  [...html.matchAll(/class="proposal-step-label[^"]*">([A-Za-z]+)/g)].map((m) => m[1]);

describe('the welcome screen (item 3)', () => {
  it('calculator: the navbar, "Proposal for …", the letter and the four HOWs; no fees yet', () => {
    const html = render(three('pro'), ['accounting', 'bookkeeping'], '');
    expect(navSteps(html)).toEqual(['Welcome', 'Package', 'Extras', 'Review', 'Sign']);
    expect(html).toContain('Valid until 8 December 2026');
    expect(html).toContain('Proposal for Acme (Pty) Ltd');
    expect(html).toContain('Hi Jan,');
    expect(html).toContain('already priced for Acme (Pty) Ltd, from what you told us on our website.');
    expect(html).toContain('book your onboarding call with me.');
    expect(html).toContain('How we work');
    expect(html).toContain('Explain it in plain words');
    expect(html).toContain('>Choose your package');
    expect(html).not.toMatch(/R\s?\d|Total monthly charge|Accept and sign|role="radio"/);
  });

  it('staff-issued: the letter opens with the note, word for word and escaped (F2: never "your answers")', () => {
    const html = render(three('pro'), ['accounting'], '', { staffIssued: true, note: 'Good <speaking>\nPro fits.' });
    expect(html).toContain('Good &lt;speaking&gt;\nPro fits.');
    expect(html).not.toContain('what you told us on our website');
    const noNote = render(three('pro'), ['accounting'], '', { staffIssued: true });
    expect(noNote).toContain('already priced for Acme (Pty) Ltd.');
    expect(noNote).not.toContain('what you told us on our website');
  });

  it('a renewal: a thank-you letter with the start date and no onboarding call', () => {
    const html = render(three('pro'), ['accounting'], '', { renewal: true });
    expect(html).toContain('Your updated plan for Acme (Pty) Ltd');
    expect(html).toContain('This is your updated plan, with new fees from 1 March 2027.');
    expect(html).not.toContain('onboarding call');
  });
});

describe('the package screen', () => {
  it('a visitor’s pick: three cards, the pick checked and the one tab stop', () => {
    const html = render(three('pro'), ['accounting', 'bookkeeping'], '?step=package');
    expect(html).toContain('Step 2 of 5');
    expect(html).toContain('Choose your package');
    expect(html.match(/role="radio"/g)).toHaveLength(3);
    expect(html).toMatch(/aria-checked="true"[^>]*tabindex="0"|tabindex="0"[^>]*aria-checked="true"/);
    expect(html).toContain('Your choice');
  });

  it('nothing pre-selected (E4): no card checked, Continue greyed, and a later step falls back here', () => {
    const html = render(three(), ['accounting', 'bookkeeping'], '?step=review');
    expect(html).toContain('Choose your package');
    expect(html).not.toContain('aria-checked="true"');
    // The first card is the group's one tab stop.
    expect(html.match(/role="radio"[^>]*tabindex="0"|tabindex="0"[^>]*role="radio"/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*?Continue/);
    expect(html).not.toMatch(/Total monthly charge|Accept and sign/);
  });

  it('staff-issued: Recommended and the current package badged, no "Your choice"', () => {
    const options = three('pro');
    options[0]!.option.current = true;
    options[1]!.option.recommended = true;
    const html = render(options, ['accounting', 'bookkeeping'], '?step=package', { staffIssued: true });
    expect(html).toContain('Recommended');
    expect(html).toContain('Your current package');
    expect(html).not.toContain('Your choice');
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?Pro</);
  });

  // PR 6 live test (1 Dec): the cards list only lines for the chosen services.
  it('no payroll chosen: no card lists Payroll processing; payroll chosen: Basic does', () => {
    expect(render(three('pro'), ['accounting', 'bookkeeping'], '?step=package')).not.toContain('Payroll processing');
    expect(render(three('pro'), ['accounting', 'bookkeeping', 'payroll'], '?step=package')).toContain('Payroll processing');
  });
});

describe('payroll only (one package, no extras)', () => {
  const payroll: ProposalOption = {
    tier_slug: 'payroll-only',
    base_monthly_zar: 450,
    vat_rate: 0,
    line_items: [{ slug: 'payroll', name: 'Payroll', bracket_label: '1 employee', price_zar: 450 }],
    addon_prices: {},
    default_addons: [],
    preselected: true,
  };
  it('Welcome, Review, Sign; the welcome button goes to the review', () => {
    const html = render([{ option: payroll, fairUsage: [] }], ['payroll'], '?step=package');
    expect(navSteps(html)).toEqual(['Welcome', 'Review', 'Sign']);
    expect(html).toContain('>Review your proposal');
    expect(html).not.toMatch(/role="radio"|Add any extras/);
  });
});

describe('the extras and sign screens', () => {
  it('extras: the running total stays on the page, and the bar holds Back and the main action only', () => {
    const html = render(three('pro'), ['accounting'], '?step=extras&pkg=pro&x=category-tracking');
    expect(html).toContain('Add any extras');
    expect(html).toContain('Pro + 1 extra');
    expect(html).toContain('a month');
    const bar = html.slice(html.indexOf('class="proposal-actionbar"'));
    expect(bar.match(/<button/g)).toHaveLength(2);
    expect(bar).toContain('Back');
    expect(bar).toContain('Review my proposal');
    expect(bar).not.toMatch(/R\s?\d/);
  });

  it('sign: "Accept and sign", the paper-top summary, the way back to the terms, and the bar submits the form', () => {
    const html = render(three('pro'), ['accounting'], '?step=sign&pkg=pro&x=');
    expect(html).toContain('Accept and sign');
    expect(html).toContain('Reference');
    expect(html).toContain('Acme (Pty) Ltd');
    expect(html).toContain('Prepared for Jan Botha');
    expect(html).toContain('Total monthly charge');
    expect(html).toContain('Billed monthly in advance');
    expect(html).toContain('See the full proposal and terms');
    // The summary only: the terms are on Review.
    expect(html).not.toContain('What each of us does');
    expect(html).toMatch(/<form id="proposal-sign"/);
    expect(html).toMatch(/type="submit"[^>]*form="proposal-sign"|form="proposal-sign"[^>]*type="submit"/);
    expect(html).toContain('After you sign, you can book your onboarding call straight away');
  });
});
