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
