import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderCreatedProposalClientEmail } from '@/lib/email/messages.mjs';
import { CORE_LINES } from '@/config/packageBuilderCopy';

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
  it('one package (payroll only): "Review your proposal and sign online." and a "Accept and sign" button', () => {
    const html = renderCreatedProposalClientEmail({
      ...base,
      options: [{ tierName: 'Payroll only', monthlyZAR: 450, preselected: true }],
    });
    expect(html).toContain('Review your proposal and sign online. Valid until 8 December 2026.');
    expect(html).toContain('>Accept and sign</a>');
    expect(html).not.toContain('Pick your package');
    expect(html).not.toContain('Choose and sign');
  });

  it('a row sent before options (no options list) reads the same', () => {
    const html = renderCreatedProposalClientEmail({ ...base, tierName: 'Pro' });
    expect(html).toContain('Review your proposal and sign online.');
    expect(html).toContain('>Accept and sign</a>');
  });

  // A visitor who clicked "Choose Pro" on /pricing (web #232): confirm, not
  // choose; every calculator proposal reads "Accept and sign" (Zjak 2026-12-06).
  it('several packages, one pre-selected: names the pick, "Confirm your package" and "Accept and sign"', () => {
    const html = renderCreatedProposalClientEmail({
      ...base,
      options: [
        { tierName: 'Basic', monthlyZAR: 2000, preselected: false },
        { tierName: 'Pro', monthlyZAR: 2500, preselected: true },
      ],
    });
    expect(html).toMatch(/priced\s+two packages for your answers, with <strong>Pro<\/strong>, your choice, marked\.\s+Add any extras, confirm and sign online\./);
    expect(html).toContain('Confirm your package and sign online. Valid until 8 December 2026.');
    expect(html).toContain('>Accept and sign</a>');
    expect(html).not.toMatch(/Choose the one that suits you|Pick your package|Choose and sign/);
  });

  it('several packages, none pre-selected: "Choose the one that suits you", "Pick your package" and "Accept and sign"', () => {
    const html = renderCreatedProposalClientEmail({
      ...base,
      options: [
        { tierName: 'Basic', monthlyZAR: 2000, preselected: false },
        { tierName: 'Pro', monthlyZAR: 2500, preselected: false, recommended: true },
      ],
    });
    expect(html).toContain('Choose the one that suits you');
    expect(html).toContain('Pick your package and sign online. Valid until 8 December 2026.');
    expect(html).toContain('>Accept and sign</a>');
    expect(html).not.toMatch(/your choice|Confirm your package|Choose and sign/);
  });

  it('a staff proposal with several packages keeps "Choose the one that suits you", with "Accept and sign"', () => {
    const html = renderCreatedProposalClientEmail({
      ...base,
      staffIssued: true,
      options: [
        { tierName: 'Basic', monthlyZAR: 2000, preselected: false },
        { tierName: 'Pro', monthlyZAR: 2500, preselected: true, recommended: true },
      ],
    });
    expect(html).toContain('Choose the one that suits you');
    expect(html).toContain('Pick your package and sign online.');
    expect(html).toContain('>Accept and sign</a>');
    expect(html).not.toMatch(/your choice|Confirm your package|Choose and sign/);
  });

  it('a single-package renewal also reads "Accept and sign" (every proposal email, Zjak 2026-12-06)', () => {
    const html = renderCreatedProposalClientEmail({
      ...base,
      renewal: true,
      previousMonthlyZAR: 400,
      effectiveFrom: '2027-03-01',
      options: [{ tierName: 'Payroll only', monthlyZAR: 450, preselected: true, current: true }],
    });
    expect(html).toContain('>Accept and sign</a>');
    expect(html).not.toContain('Choose and sign');
    expect(html).not.toContain('Review your proposal');
  });
});

describe('N3, N6, N7: the proposal page', () => {
  const page = srcFile('app/proposal/[token]/page.tsx');

  it('N7: "Signed by … on <date>" is in SAST', () => {
    expect(page).toContain('const signedOn = row.signed_at ? formatDateSast(row.signed_at) : null;');
  });
});

describe('N8: COIDA is annual on the payroll card', () => {
  it('reads monthly PAYE and UIF, annual COIDA (E4 Payroll card)', () => {
    const lines = CORE_LINES.payroll.map((l) => l.text);
    expect(lines).toContain('Monthly PAYE and UIF (EMP201)');
    expect(lines).toContain('Annual COIDA return');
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

});
