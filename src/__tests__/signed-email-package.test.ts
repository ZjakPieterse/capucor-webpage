import { describe, expect, it } from 'vitest';
import { buildSignedClientMessage, buildSignedOwnerMessage } from '@/lib/email/messages.mjs';

// Both signed emails name the package actually signed (proposal-journey PR 3,
// copy approved by Zjak 2026-12-01). The Worker and the retry runner pass the
// same proposals row, so both build the same body for one idempotency key.
const row = {
  id: 'prop_1',
  email: 'pat@example.com',
  first_name: 'Pat',
  last_name: 'Patterson',
  business_name: 'Pat Trading Co',
  ref_number: 'FT-2026-12-0001',
  signed_at: '2026-12-01T10:00:00Z',
  proposal_pdf_drive_id: null,
  tier_slug: 'pro',
  addons: ['personal-tax:3', 'not-vat-registered'],
  total_charge_zar: '5975.00',
};

describe('signed emails carry the chosen package', () => {
  it('client: "Your package: Pro, R 5 975 a month."', () => {
    const { html } = buildSignedClientMessage(row);
    expect(html).toContain('Your package: <strong>Pro</strong>, R 5 975 a month.');
  });

  it('owner: package, monthly fee and paid extras', () => {
    const { html } = buildSignedOwnerMessage(row, 'owner@capucor.com');
    expect(html).toMatch(/Package<\/td><td[^>]*>Pro<\/td>/);
    expect(html).toMatch(/Monthly<\/td><td[^>]*>R 5 975<\/td>/);
    expect(html).toMatch(/Extras<\/td><td[^>]*>Personal tax returns \(3 people\)<\/td>/);
    expect(html).not.toContain('Not VAT-registered');
  });

  it('an older caller without the package columns gets no package line', () => {
    const { tier_slug: _t, addons: _a, total_charge_zar: _c, ...bare } = row;
    expect(buildSignedClientMessage(bare).html).not.toContain('Your package');
    expect(buildSignedOwnerMessage(bare, 'o@x').html).not.toContain('>Package<');
  });
});

// PR 6 live test (1 Dec): a staff-issued proposal signed by someone other than
// the contact showed the contact's name as "Signed by" in the owner email.
describe('owner email: Signed by', () => {
  it('names the person who signed, not the contact', () => {
    const { html } = buildSignedOwnerMessage({ ...row, signature_name: 'Sam Signer' }, 'o@x');
    expect(html).toMatch(/Signed by<\/td><td[^>]*>Sam Signer<\/td>/);
  });
  it('falls back to the contact name when no signature name is on the row', () => {
    expect(buildSignedOwnerMessage(row, 'o@x').html).toMatch(/Signed by<\/td><td[^>]*>Pat Patterson<\/td>/);
  });
});

// PR 6 live test F5–F7 (wording approved by Zjak 2026-12-01).
describe('signed renewal emails', () => {
  const renewal = {
    ...row,
    kind: 'review',
    total_charge_zar: '4025.00',
    previous_monthly_zar: '2500.00',
    effective_from: '2027-03-01',
    proposal_pdf_drive_id: 'drive123',
  };
  it('client: renewal steps with the new fee and start date, no checklist button, reference in the subject', () => {
    const m = buildSignedClientMessage(renewal);
    expect(m.subject).toBe('Your updated Capucor plan is signed (FT-2026-12-0001)');
    expect(m.html).toContain('Your new fee of R 4 025 a month starts on 1 March 2027. Until then your current plan continues.');
    expect(m.html).toContain('From then we invoice the new fee, payable by EFT.');
    expect(m.html).not.toMatch(/onboarding|Start gathering/);
  });
  it('owner: renewal subject, steps and the fee change', () => {
    const m = buildSignedOwnerMessage(renewal, 'o@x');
    expect(m.subject).toBe('Renewal signed: Pat Trading Co (FT-2026-12-0001), update billing');
    expect(m.html).toContain('Update the recurring invoice in Xero from R 2 500 to R 4 025 a month, from 1 March 2027.');
    expect(m.html).toMatch(/Was<\/td><td[^>]*>R 2 500<\/td>/);
    expect(m.html).toMatch(/New fee from<\/td><td[^>]*>1 March 2027<\/td>/);
    expect(m.html).not.toMatch(/Create the Xero contact|first invoice|mark the plan verified/);
  });
  it('a new client keeps the onboarding steps and the set-up subject', () => {
    expect(buildSignedClientMessage(row).subject).toBe('Your Capucor proposal is signed (FT-2026-12-0001)');
    expect(buildSignedClientMessage(row).html).toContain('Start gathering');
    expect(buildSignedOwnerMessage(row, 'o@x').subject).toBe('Signed: Pat Trading Co (FT-2026-12-0001), set up billing');
  });
});
