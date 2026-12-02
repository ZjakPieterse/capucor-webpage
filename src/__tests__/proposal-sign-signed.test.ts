import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/lib/signatureFont', () => ({ signatureFont: { className: 'sig', style: { fontFamily: 'cursive' } } }));

import {
  AUTHORITY_TICK,
  CONSENT_TICK,
  ProposalSignForm,
  buildSignPayload,
} from '@/components/proposal/ProposalSignForm';
import { SignedMoment } from '@/components/proposal/SignedMoment';
import { SIGNED_NEXT_STEPS, renewalSignedSteps } from '@/lib/email/messages.mjs';
import { SignProposalSchema } from '@/lib/validations';
import { formatZAR } from '@/lib/utils';

// The signing act (redesign slice 5, Zjak 2026-12-02). The two ticks are legal
// text (consent and authority to bind the business): word for word. The
// payload the form posts is unchanged. The signed link shows no fees
// (decision 6).

describe('the signing ticks', () => {
  it('read word for word', () => {
    expect(AUTHORITY_TICK).toBe('I am authorised to sign for this business.');
    expect(CONSENT_TICK).toBe(
      'I agree to this proposal and its terms, and I accept the signature above as my electronic signature.',
    );
  });

  it('are the labels of the two required boxes', () => {
    const html = renderToStaticMarkup(
      createElement(ProposalSignForm, { token: 't'.repeat(32), defaultName: 'Jan Botha', businessName: 'Acme' }),
    ).replace(/&#x27;/g, "'");
    expect(html).toMatch(new RegExp(`for="sign-authority"[^>]*>${AUTHORITY_TICK.replace('.', '\\.')}<`));
    expect(html).toMatch(new RegExp(`for="sign-consent"[^>]*>${CONSENT_TICK.replace(/[.,]/g, (c) => `\\${c}`)}<`));
    expect(html.match(/aria-required="true"/g)).toHaveLength(2);
  });
});

describe('the sign form', () => {
  it('keeps the one signing verb, and states the package and total just above it (decision 5)', () => {
    const html = renderToStaticMarkup(
      createElement(ProposalSignForm, {
        token: 't'.repeat(32),
        defaultName: 'Jan Botha',
        businessName: 'Acme',
        tierSlug: 'pro',
        addons: [],
        tierName: 'Pro',
        monthly: 5200,
      }),
    );
    expect(html).toContain('Accept and sign');
    expect(html).not.toMatch(/Accept and sign ·|Sign &amp; accept/);
    expect(html.indexOf('Pro package')).toBeGreaterThan(-1);
    expect(html.indexOf('Pro package')).toBeLessThan(html.lastIndexOf('Accept and sign'));
    expect(html).toContain(formatZAR(5200));
    // The preview caption has no date: the recorded date is the server's.
    expect(html).toContain('Signed for Acme by Jan Botha, today');
  });

  it('posts the same payload as before the redesign', () => {
    const payload = buildSignPayload({
      token: 't'.repeat(32),
      signatureName: 'Jan Botha',
      method: 'typed',
      imageDataUrl: 'data:image/png;base64,AAAA',
      tierSlug: 'pro',
      addons: ['category-tracking', 'personal-tax:2'],
    });
    expect(payload).toEqual({
      token: 't'.repeat(32),
      signatureName: 'Jan Botha',
      method: 'typed',
      imageDataUrl: 'data:image/png;base64,AAAA',
      consentGiven: true,
      authorityConfirmed: true,
      tierSlug: 'pro',
      addons: ['category-tracking', 'personal-tax:2'],
      website: '',
    });
    expect(SignProposalSchema.safeParse(payload).success).toBe(true);
  });

  it('a locked row posts no package (the server signs the stored one)', () => {
    const payload = buildSignPayload({
      token: 't'.repeat(32),
      signatureName: 'Jan Botha',
      method: 'drawn',
      imageDataUrl: 'data:image/png;base64,AAAA',
    });
    expect(payload).not.toHaveProperty('tierSlug');
    expect(payload).not.toHaveProperty('addons');
  });
});

describe('the signed page (decision 6)', () => {
  it('shows the next steps and no package, fee or rand amount', () => {
    const html = renderToStaticMarkup(
      createElement(SignedMoment, { title: 'You’re signed up', detail: 'Signed by Jan Botha on 2 December 2026' }),
    );
    expect(html).toContain('What happens next');
    for (const step of SIGNED_NEXT_STEPS.slice(1)) expect(html).toContain(step.replace(/'/g, '&#x27;'));
    const text = html.replace(/<[^>]+>/g, ' ');
    expect(text).not.toMatch(/R\s?\d/);
    expect(text).not.toMatch(/package|a month/i);
  });

  it('a renewal: its own steps, still no amount shown beyond the steps’ own wording', () => {
    const steps = renewalSignedSteps(3925, '2027-03-01');
    const html = renderToStaticMarkup(
      createElement(SignedMoment, { title: 'Your updated plan is signed', renewalSteps: steps }),
    );
    expect(html).toContain('Your updated plan is signed');
    expect(html).not.toContain('Start gathering');
  });
});
