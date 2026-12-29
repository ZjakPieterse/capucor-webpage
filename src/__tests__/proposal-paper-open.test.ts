import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// The screen comes from the URL: Review (the whole paper), then Accept and sign.
let query = '?step=review';
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(query),
}));
vi.mock('@/lib/signatureFont', () => ({ signatureFont: { className: 'sig', style: { fontFamily: 'cursive' } } }));

import { ProposalSteps } from '@/components/proposal/ProposalSteps';
import {
  INLINE_TERM_IDS,
  PROPOSAL_TERMS,
  feesNotesFor,
  proposalTermsFor,
  responsibilitiesFor,
} from '@/config/proposalTerms';
import { ALLOWANCE_CHANGE_NOTE } from '@/config/serviceScope';
import { addonPricesFor, type ProposalOption } from '@/lib/proposalOptions';
import type { FairUsageLine } from '@/lib/schedule';

// Legal terms (redesign slice 4; decision 1, Zjak 2026-12-02: nothing folds).
// On the Review screen, which comes before Accept and sign and stays one tap
// from it (proposal steps, 2026-12-12), every binding part of the proposal is,
// word for word from its source and outside any closed <details>: the fee
// notes, the payment block, every inline term (liability included: CPA s49
// requires it drawn to the client's attention before signing), the
// allowances and their note, "What each of us does", "What's not included",
// and "Signing accepts them in full".

const decode = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');

const fair: FairUsageLine[] = [
  { slug: 'bookkeeping', name: 'Bookkeeping', bracketLabel: 'Up to 100 transactions', allowance: 'Up to 100 bank transactions a month.' } as FairUsageLine,
];

function render(option: ProposalOption, services: string[], fairUsage: FairUsageLine[], step = '?step=review') {
  query = step;
  return renderToStaticMarkup(
    createElement(ProposalSteps, {
      options: [{ option, fairUsage }],
      header: {
        businessName: 'Acme',
        firstName: 'Jan',
        lastName: 'Botha',
        refNumber: 'FT-2026-12-0001',
        sentAt: '2026-12-01T08:00:00Z',
        expiresAt: '2026-12-08T08:00:00Z',
        version: 1,
      },
      services,
      outOfScope: ['Payroll (not part of this package)'],
      firstPayment: { date: '1 January 2027', note: null },
      token: 't'.repeat(32),
      defaultName: 'Jan Botha',
      letter: { firstName: 'Jan', businessName: 'Acme', note: null, staffIssued: false, renewal: null },
      validUntil: null,
    }),
  );
}

const cases: [string, ProposalOption, string[], FairUsageLine[]][] = [
  [
    'an accounting package',
    {
      tier_slug: 'pro',
      base_monthly_zar: 3925,
      vat_rate: 0,
      line_items: [{ slug: 'core', name: 'Monthly accounting', bracket_label: null, price_zar: 3925 }],
      addon_prices: addonPricesFor('pro'),
      default_addons: [],
      preselected: true,
    },
    ['accounting', 'bookkeeping'],
    fair,
  ],
  [
    'payroll only',
    {
      tier_slug: 'payroll-only',
      base_monthly_zar: 750,
      vat_rate: 0,
      line_items: [{ slug: 'payroll', name: 'Payroll', bracket_label: '5 employees', price_zar: 750 }],
      addon_prices: {},
      default_addons: [],
      preselected: true,
    },
    ['payroll'],
    [],
  ],
];

describe.each(cases)('the proposal before signing: %s', (_name, option, services, fairUsage) => {
  const html = render(option, services, fairUsage);
  const beforeSign = decode(html);
  const sign = render(option, services, fairUsage, '?step=sign');

  it('Review is the step before Accept and sign, and nothing is folded', () => {
    expect(html).toContain('Your proposal');
    expect(html).toContain('Continue to sign');
    expect(html).not.toMatch(/<details/);
    expect(sign).toContain('Accept and sign');
    expect(sign).not.toMatch(/<details/);
  });

  it('the fee notes, word for word', () => {
    for (const note of feesNotesFor(option.tier_slug, null)) expect(beforeSign).toContain(decode(note));
    expect(beforeSign).toContain('Billed monthly in advance · cancel any time with 30 days\' notice');
  });

  it('the payment block, word for word', () => {
    const payment = PROPOSAL_TERMS.find((b) => b.id === 'payment')!;
    expect(beforeSign).toContain(payment.heading);
    for (const p of payment.paragraphs) expect(beforeSign).toContain(decode(p));
  });

  it('every inline term, liability included, word for word', () => {
    const blocks = proposalTermsFor({ tierSlug: option.tier_slug, hasPayroll: false, version: null }).filter((b) => (INLINE_TERM_IDS as readonly string[]).includes(b.id));
    expect(blocks.map((b) => b.id)).toContain('liability');
    for (const b of blocks) {
      expect(beforeSign).toContain(b.heading);
      for (const p of b.paragraphs) expect(beforeSign).toContain(decode(p));
    }
  });

  it('what each of us does, with every line', () => {
    expect(beforeSign).toContain('What each of us does');
    const { ours, yours } = responsibilitiesFor(option.tier_slug);
    for (const t of [...ours, ...yours]) expect(beforeSign).toContain(decode(t));
  });

  it('what is not included, and the quote-first note', () => {
    expect(beforeSign).toContain("What's not included");
    expect(beforeSign).toContain('Payroll (not part of this package)');
    expect(beforeSign).toContain("Anything not listed above is out of scope until we've quoted it");
  });

  it('the allowances and their change note, where the proposal has them', () => {
    if (fairUsage.length === 0) return;
    expect(beforeSign).toContain('Your allowances');
    expect(beforeSign).toContain(fairUsage[0]!.allowance);
    expect(beforeSign).toContain(decode(ALLOWANCE_CHANGE_NOTE));
  });

  it('"Signing accepts them in full" on Review, and the sign screen links back to it', () => {
    expect(beforeSign).toContain('These are the key points. Read the full engagement terms . Signing accepts them in full.');
    expect(sign).toContain('See the full proposal and terms');
  });
});
