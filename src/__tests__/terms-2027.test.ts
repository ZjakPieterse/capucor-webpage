// Terms 2027.1 beside 2026.6 (new pricing model, Build 1; wording approved by
// Zjak 2026-12-29). engagement-letter-terms.test.ts locks the 2026.6 text.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EngagementTerms } from '@/components/terms/EngagementTerms';
import {
  INLINE_TERM_IDS,
  PAYROLL_TERMS,
  PROPOSAL_TERMS,
  TERMS_2026_6,
  proposalTermsFor,
  termsPath,
} from '@/config/proposalTerms';

const text = (id: string) => PROPOSAL_TERMS.find((b) => b.id === id)!.paragraphs.join('\n');

describe('terms 2027.1', () => {
  it('changes only the approved blocks', () => {
    const same = TERMS_2026_6.filter((b) => PROPOSAL_TERMS.includes(b)).map((b) => b.id);
    const changed = TERMS_2026_6.map((b) => b.id).filter((id) => !same.includes(id));
    expect(changed).toEqual(['parties', 'period-review', 'fair-usage', 'changes']);
    expect(PROPOSAL_TERMS.map((b) => b.id).filter((id) => !TERMS_2026_6.some((b) => b.id === id))).toEqual(['catch-up']);
  });

  it('the promises that move money', () => {
    expect(text('parties')).toMatch(/If you are already our client, this check does not apply and we accept when you sign\.$/);
    expect(text('period-review')).toContain(
      'If this proposal updates a plan you already have with us, its services and fee start on the date shown in the proposal. Until then your current plan continues.',
    );
    expect(text('period-review')).toContain('Your fee can go down as well as up.');
    expect(text('fair-usage')).toContain('Invoices, supplier bills and journals do not count as transactions.');
    expect(text('fair-usage')).toContain('(R2.3 million at the date of these terms), or once a signed contract means they will.');
    expect(text('catch-up')).toContain('Each older month of bookkeeping costs 75% of our normal fee for books updated every month');
    expect(text('catch-up')).toContain('If you are already a client, you pay for it before we start.');
    expect(text('changes')).toContain('start once you have accepted the quote in writing and paid for it.');
    expect(PAYROLL_TERMS.paragraphs.join('\n')).toContain('file your PAYE and UIF, and SDL if it applies to you, on the EMP201 every month');
  });

  it('catch-up and payroll are in full on the proposal, before signing', () => {
    expect(INLINE_TERM_IDS).toEqual(expect.arrayContaining(['catch-up', 'payroll', 'liability']));
  });

  it('a proposal links the terms it was sent with', () => {
    expect(termsPath('2027.1')).toBe('/terms/engagement');
    expect(termsPath('2026.6')).toBe('/terms/engagement/2026-6');
    expect(termsPath(null)).toBe('/terms/engagement/2026-6');
  });

  it('each terms page prints its own version in full', () => {
    const page = (version: '2027.1' | '2026.6') =>
      renderToStaticMarkup(createElement(EngagementTerms, { version })).replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
    for (const [version, blocks] of [['2027.1', PROPOSAL_TERMS], ['2026.6', TERMS_2026_6]] as const) {
      const html = page(version);
      expect(html).toContain(`Terms version ${version}`);
      for (const b of blocks) for (const p of b.paragraphs) expect(html).toContain(p);
    }
    expect(page('2026.6')).not.toContain('Catch-up work</h2>');
    expect(proposalTermsFor({ tierSlug: 'custom', hasPayroll: true, version: '2027.1' })).toContain(PAYROLL_TERMS);
  });
});
