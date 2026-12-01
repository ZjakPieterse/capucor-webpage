import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderCreatedProposalClientEmail } from '@/lib/email/messages.mjs';
import { PLAN_CHOICE_COPY, QUESTION_COPY } from '@/config/calculatorCopy';

// proposal-journey polish PR: site-reviewer N3–N8 and the verifier's notes
// (PR 6 re-check, 2026-12-01; copy approved by Zjak 2026-12-01).

const srcFile = (p: string) => readFileSync(join(process.cwd(), 'src', p), 'utf8');

const base = {
  firstName: 'Pat',
  businessName: 'Pat Trading Co',
  refNumber: 'FT-2026120099',
  proposalUrl: 'https://capucor.com/proposal/x',
  firstDebitFrom: '2026-12-01T08:00:00Z',
  expiresAt: '2026-12-08T08:00:00Z',
  lineItems: [{ slug: 'payroll', name: 'Payroll', label: '3 employees', price: 450 }],
  totalChargeZAR: 450,
};

describe('N5: a single-package proposal email says review, not choose', () => {
  it('one package (payroll only): "Review your proposal and sign online." and a "Review and sign" button', () => {
    const html = renderCreatedProposalClientEmail({
      ...base,
      options: [{ tierName: 'Payroll only', monthlyZAR: 450, preselected: true }],
    });
    expect(html).toContain('Review your proposal and sign online. Valid until 8 December 2026.');
    expect(html).toContain('>Review and sign</a>');
    expect(html).not.toContain('Pick your package');
    expect(html).not.toContain('Choose and sign');
  });

  it('a row sent before options (no options list) reads the same', () => {
    const html = renderCreatedProposalClientEmail({ ...base, tierName: 'Pro' });
    expect(html).toContain('Review your proposal and sign online.');
    expect(html).toContain('>Review and sign</a>');
  });

  it('several packages keep "Pick your package" and "Choose and sign"', () => {
    const html = renderCreatedProposalClientEmail({
      ...base,
      options: [
        { tierName: 'Basic', monthlyZAR: 2000, preselected: false },
        { tierName: 'Pro', monthlyZAR: 2500, preselected: true },
      ],
    });
    expect(html).toContain('Pick your package and sign online. Valid until 8 December 2026.');
    expect(html).toContain('>Choose and sign</a>');
    expect(html).not.toContain('Review and sign');
  });

  it('a single-package renewal keeps "Choose and sign" (the renewal flow is unchanged)', () => {
    const html = renderCreatedProposalClientEmail({
      ...base,
      renewal: true,
      previousMonthlyZAR: 400,
      effectiveFrom: '2027-03-01',
      options: [{ tierName: 'Payroll only', monthlyZAR: 450, preselected: true, current: true }],
    });
    expect(html).toContain('>Choose and sign</a>');
    expect(html).not.toContain('Review and sign');
    expect(html).not.toContain('Review your proposal');
  });
});

describe('N3, N6, N7: the proposal page', () => {
  const page = srcFile('app/proposal/[token]/page.tsx');

  it('N3: the logo (linked home) sits above the card on unavailable links and the signed view', () => {
    expect(srcFile('components/proposal/ProposalLogo.tsx')).toMatch(/<Link href="\/"/);
    expect(page.match(/<ProposalLogo/g)).toHaveLength(2);
    // On the site's dark page background: the navbar's mark.
    expect(page).toMatch(/<ProposalLogo onDark \/>\s*<\/div>\s*<SignedConfirmation/);
    expect(page).toMatch(/<ProposalLogo onDark className="mb-8" \/>\s*<h1/);
    expect(srcFile('components/proposal/ProposalLogo.tsx')).toContain("'/brand/capucor-logo-on-dark.png'");
  });

  it('N6: the replaced date stays on one line; "Email us" carries the subject; no duplicate line', () => {
    expect(page).toMatch(/formatDateSast\(replacedOn\)\.replace\(\/ \/g, /);
    expect(page).toContain('`Question about my updated plan (${refNumber})`');
    expect(page).toMatch(/reason === 'plan_replaced' \? \([\s\S]*?planQuestionMailto\(refNumber\)/);
    expect(page).toMatch(/\{reason !== 'plan_replaced' && \(\s*<p[^>]*>\s*Or email us at/);
  });

  it('N7: "Signed by … on <date>" is in SAST', () => {
    expect(page).toContain('const signedOn = row.signed_at ? formatDateSast(row.signed_at) : null;');
  });
});

describe('N8: COIDA is annual on the payroll card and question', () => {
  it('reads monthly PAYE and UIF, annual COIDA', () => {
    expect(PLAN_CHOICE_COPY.plans.payroll.body).toBe('Payslips, your monthly PAYE and UIF, and your annual COIDA return.');
    expect(QUESTION_COPY.payroll.why).toBe(
      'Payslips every month, your monthly PAYE and UIF submissions, and your annual COIDA return.',
    );
  });
});

describe('verifier notes: the signing wait', () => {
  const form = srcFile('components/proposal/ProposalSignForm.tsx');

  it('after 15 s on the signed card, offers a reload', () => {
    expect(form).toContain('const SLOW_REFRESH_MS = 15_000;');
    expect(form).toMatch(/setTimeout\(\(\) => setSlowRefresh\(true\), SLOW_REFRESH_MS\)/);
    expect(form).toContain('Taking a while? Your signature is saved.');
    expect(form).toMatch(/onClick=\{\(\) => window\.location\.reload\(\)\}[\s\S]*?Reload this page/);
  });

  it('the proposal scroll helper has its own name and jumps (no glide)', () => {
    expect(srcFile('components/proposal/SignedScrollToTop.tsx')).toContain('jumpToTop()');
    expect(srcFile('components/proposal/SignedMoment.tsx')).not.toContain('ScrollToTopOnMount');
  });
});
