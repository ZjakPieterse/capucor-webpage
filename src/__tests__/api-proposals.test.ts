import { describe, it, expect, beforeEach, vi } from 'vitest';
import { makeJsonRequest } from './helpers/request';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn(async () => ({ allowed: true, retryAfter: 0 })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdminClient: vi.fn(),
}));

const { sendEmailMock } = vi.hoisted(() => ({ sendEmailMock: vi.fn() }));
vi.mock('@/lib/email/sendEmail', () => ({
  sendEmail: sendEmailMock,
}));

import { checkRateLimit } from '@/lib/rate-limit';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { POST } from '@/app/api/proposals/route';

// Pro prices: accounting ordinal 1 = 950, bookkeeping Dormant = 0, payroll
// ordinal 1 = 600 → 1550 monthly. Bookkeeping is there because Monthly
// accounting (accounting plus bookkeeping) is required on every proposal.
const PRO_BRACKETS = [
  {
    service_slug: 'accounting',
    ordinal: 1,
    label: '0–1 Mil',
    basic_price: 725,
    pro_price: 950,
    premium_price: 1525,
  },
  {
    service_slug: 'bookkeeping',
    ordinal: 0,
    label: 'Dormant',
    basic_price: 0,
    pro_price: 0,
    premium_price: 0,
  },
  {
    service_slug: 'accounting',
    ordinal: 13,
    label: '50 Mil – 75 Mil',
    basic_price: 3425,
    pro_price: 4475,
    premium_price: 7200,
  },
  {
    service_slug: 'accounting',
    ordinal: 25,
    label: '350 Mil+',
    basic_price: 6125,
    pro_price: 7975,
    premium_price: 12875,
  },
  {
    service_slug: 'accounting',
    ordinal: 12,
    label: '45 Mil – 50 Mil',
    basic_price: 3200,
    pro_price: 4175,
    premium_price: 6725,
  },
  {
    service_slug: 'payroll',
    ordinal: 1,
    label: '1 employee',
    basic_price: 450,
    pro_price: 600,
    premium_price: 950,
  },
];
const DORMANT_BRACKETS = [
  // Every selected band has a row (a missing one is refused as 409 first);
  // all priced at zero, so the selection carries no price.
  { service_slug: 'accounting', ordinal: 0, label: 'Dormant', basic_price: 0, pro_price: 0, premium_price: 0 },
  {
    service_slug: 'bookkeeping',
    ordinal: 0,
    label: 'Dormant',
    basic_price: 0,
    pro_price: 0,
    premium_price: 0,
  },
];

// Mutable per-test results, read at call time by the from() closures below.
let bracketRows: unknown = PRO_BRACKETS;
let bracketError: unknown = null;
let leadResult: { data: { id: string } | null; error: unknown } = {
  data: { id: 'lead_1' },
  error: null,
};
// The route reads the trigger-assigned ref_number back via .select().single().
let proposalResult: { data: { id: string; ref_number: string } | null; error: unknown } = {
  data: { id: '11111111-1111-4111-8111-111111111111', ref_number: 'FT-2026-06-0001' },
  error: null,
};

const leadInsert = vi.fn((_payload: Record<string, unknown>) => ({
  select: () => ({ single: async () => leadResult }),
}));
const proposalInsert = vi.fn((_payload: Record<string, unknown>) => ({
  select: () => ({ single: async () => proposalResult }),
}));

function mountAdmin() {
  vi.mocked(createSupabaseAdminClient).mockReturnValue({
    from: (table: string) => {
      if (table === 'brackets') {
        return {
          select: () => ({
            // ⚠️ Resolves at `.in()`, mirroring production. Until 2026-09-04 it
            // resolved at `.returns()`, which meant this mock REQUIRED the
            // production code to keep the type override that disabled the
            // select-string check. A mock shaped around an escape hatch pins it
            // in place — see src/__tests__/supabase-query-typing.test.ts.
            in: async () => ({ data: bracketRows, error: bracketError }),
          }),
        };
      }
      if (table === 'leads') return { insert: leadInsert };
      if (table === 'proposals') return { insert: proposalInsert };
      throw new Error(`unexpected table ${table}`);
    },
  } as unknown as ReturnType<typeof createSupabaseAdminClient>);
}

const validBody = {
  services: ['accounting', 'bookkeeping', 'payroll'],
  brackets: { accounting: 1, bookkeeping: 0, payroll: 1 },
  tierSlug: 'pro',
  firstName: 'Pat',
  lastName: 'Patterson',
  businessName: 'Pat Trading Co',
  email: 'pat@example.com',
};

beforeEach(() => {
  vi.clearAllMocks();
  bracketRows = PRO_BRACKETS;
  bracketError = null;
  leadResult = { data: { id: 'lead_1' }, error: null };
  proposalResult = {
    data: { id: '11111111-1111-4111-8111-111111111111', ref_number: 'FT-2026-06-0001' },
    error: null,
  };
  vi.mocked(checkRateLimit).mockResolvedValue({ allowed: true, retryAfter: 0 });
  sendEmailMock.mockResolvedValue({
    deliveryStatus: 'accepted',
    deliveryId: 'delivery_1',
    providerId: 'email_1',
    errorCode: null,
    errorMessage: null,
  });
  process.env.RESEND_API_KEY = 're_test';
  process.env.OWNER_NOTIFICATION_EMAIL = 'owner@capucor.com';
  mountAdmin();
});

describe('POST /api/proposals', () => {
  it('1. happy path — persists lead + proposal, returns no proposal link (email-only)', async () => {
    const res = await POST(makeJsonRequest('http://test/api/proposals', validBody));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.deliveryStatus).toBe('accepted');
    // The link only ever reaches the visitor by email (Zjak, 2026-12-01).
    expect(body).not.toHaveProperty('proposalUrl');
    expect(JSON.stringify(body)).not.toContain('/proposal/');
    expect(Date.parse(body.expiresAt)).toBeGreaterThan(Date.now());

    // Lead captured
    const leadPayload = leadInsert.mock.calls[0]![0] as Record<string, unknown>;
    expect(leadPayload).toMatchObject({
      source: 'proposal',
      name: 'Pat Patterson',
      business: 'Pat Trading Co',
      email: 'pat@example.com',
    });

    // Proposal priced server-side
    const propPayload = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    expect(propPayload).toMatchObject({
      status: 'sent',
      monthly_total_zar: 1550,
      vat_zar: 0,
      total_charge_zar: 1550,
      tier_slug: 'pro',
    });
    expect(typeof propPayload.token).toBe('string');

    // Two emails attempted (client + owner)
    expect(sendEmailMock).toHaveBeenCalledTimes(2);
    expect(sendEmailMock.mock.calls[0]![0]).toMatchObject({
      sourceType: 'proposal',
      sourceId: '11111111-1111-4111-8111-111111111111',
      eventType: 'proposal.created_client',
      idempotencyKey: 'capucor_web_proposal_created_client_11111111-1111-4111-8111-111111111111',
    });
    expect(sendEmailMock.mock.calls[0]![0].idempotencyKey).not.toContain(String(propPayload.token));
  });

  it('2. tamper — server ignores client-supplied prices and recomputes', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...validBody,
        monthly_total_zar: 1,
        total_charge_zar: 1,
      }),
    );
    expect(res.status).toBe(200);
    const propPayload = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    expect(propPayload.monthly_total_zar).toBe(1550);
  });

  it('3. honeypot — silently succeeds, no DB calls', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...validBody,
        website: 'http://spam.example',
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(createSupabaseAdminClient).not.toHaveBeenCalled();
  });

  it('4. rate limited — 429 with Retry-After, no DB calls', async () => {
    vi.mocked(checkRateLimit).mockResolvedValueOnce({
      allowed: false,
      retryAfter: 17,
    });
    const res = await POST(makeJsonRequest('http://test/api/proposals', validBody));
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('17');
    expect(createSupabaseAdminClient).not.toHaveBeenCalled();
  });

  it('5. malformed JSON — 400', async () => {
    const res = await POST(makeJsonRequest('http://test/api/proposals', null, { raw: '{nope' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid request body.' });
  });

  it('6. zod invalid — empty services returns 422 with field', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...validBody,
        services: [],
      }),
    );
    expect(res.status).toBe(422);
    expect((await res.json()).field).toBe('services');
  });

  it('7. a stale page that still sends consentGiven is not rejected (privacy notice v2)', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...validBody,
        consentGiven: false,
      }),
    );
    expect(res.status).not.toBe(422);
  });

  it('8. zod invalid — missing firstName returns 422 with field', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...validBody,
        firstName: '',
      }),
    );
    expect(res.status).toBe(422);
    expect((await res.json()).field).toBe('firstName');
  });

  it('9. brackets fetch error — 500, no proposal insert', async () => {
    bracketError = new Error('db boom');
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await POST(makeJsonRequest('http://test/api/proposals', validBody));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toMatch(/price your proposal/i);
    expect(proposalInsert).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('10. dormant-only selection priced at 0 — 422', async () => {
    bracketRows = DORMANT_BRACKETS;
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...validBody,
        services: ['accounting', 'bookkeeping'],
        brackets: { accounting: 0, bookkeeping: 0 },
      }),
    );
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/no priced services/i);
    expect(proposalInsert).not.toHaveBeenCalled();
  });

  it('11. lead insert error — 500, no proposal insert', async () => {
    leadResult = { data: null, error: new Error('lead boom') };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await POST(makeJsonRequest('http://test/api/proposals', validBody));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toMatch(/save your details/i);
    expect(proposalInsert).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('12. proposal insert error — 500', async () => {
    proposalResult = { data: null, error: new Error('proposal boom') };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await POST(makeJsonRequest('http://test/api/proposals', validBody));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toMatch(/generate your proposal/i);
    errorSpy.mockRestore();
  });

  it('13. addons omitted on Pro — nothing is stored (Dext is delivered but not listed since 2026-10-06)', async () => {
    const res = await POST(makeJsonRequest('http://test/api/proposals', validBody));
    expect(res.status).toBe(200);
    const propPayload = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    expect(propPayload.addons).toEqual([]);
    expect(propPayload.monthly_total_zar).toBe(1550);
  });

  it('13b. addons omitted on Basic — defaults to empty, no addon charge', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', { ...validBody, tierSlug: 'basic' }),
    );
    expect(res.status).toBe(200);
    const propPayload = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    expect(propPayload.addons).toEqual([]);
    expect(propPayload.monthly_total_zar).toBe(1175);
  });

  it('14. a stale page cannot add the withdrawn Dext add-on on Basic (tweaks round 1)', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...validBody,
        tierSlug: 'basic',
        addons: ['dext'],
      }),
    );
    expect(res.status).toBe(200);

    const propPayload = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    expect(propPayload).toMatchObject({
      addons: [],
      monthly_total_zar: 1175,
      vat_zar: 0,
      total_charge_zar: 1175,
    });

    const leadPayload = leadInsert.mock.calls[0]![0] as Record<string, unknown>;
    expect((leadPayload.config as Record<string, unknown>).addons).toEqual([]);
  });

  it('15. unknown addon slugs are filtered out, not priced', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...validBody,
        tierSlug: 'basic',
        addons: ['whatsapp-support', 'mystery-addon'],
      }),
    );
    expect(res.status).toBe(200);
    const propPayload = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    expect(propPayload.addons).toEqual(['whatsapp-support']);
    expect(propPayload.monthly_total_zar).toBe(1175 + 750);
  });

  it('16. an add-on alone cannot carry a proposal — dormant selection still 422', async () => {
    bracketRows = DORMANT_BRACKETS;
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...validBody,
        services: ['accounting', 'bookkeeping'],
        brackets: { accounting: 0, bookkeeping: 0 },
        addons: ['dext'],
      }),
    );
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/no priced services/i);
    expect(proposalInsert).not.toHaveBeenCalled();
  });

  it('17. returned provider error — proposal persists and response reports pending', async () => {
    sendEmailMock.mockResolvedValueOnce({
      deliveryStatus: 'pending',
      deliveryId: 'delivery_1',
      providerId: null,
      errorCode: 'validation_error',
      errorMessage: 'recipient rejected',
    });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await POST(makeJsonRequest('http://test/api/proposals', validBody));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      ok: true,
      deliveryStatus: 'pending',
    });
    expect(proposalInsert).toHaveBeenCalledOnce();
    // The owner copy is independent and is still attempted after client rejection.
    expect(sendEmailMock).toHaveBeenCalledTimes(2);
    errorSpy.mockRestore();
  });

  // ── calculator-v2 (Phase 1): VAT / Xero-invoicing answers and the review action ──

  it('18. answers and intent are stored in leads.config and change neither price nor the proposal row', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...validBody,
        answers: { vatRegistered: false, xeroInvoicing: true },
        intent: 'accept',
      }),
    );
    expect(res.status).toBe(200);

    const config = (leadInsert.mock.calls[0]![0] as Record<string, unknown>).config as Record<string, unknown>;
    // The withdrawn Xero-invoicing answer is accepted from a stale page but not stored.
    expect(config.answers).toEqual({ vatRegistered: false });
    expect(config.intent).toBe('accept');

    // Same price and same stored services as without the answers.
    const propPayload = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    expect(propPayload).toMatchObject({ monthly_total_zar: 1550, services: ['accounting', 'bookkeeping', 'payroll'] });
    expect(propPayload).not.toHaveProperty('answers');
    expect(propPayload).not.toHaveProperty('intent');
  });

  it('19. answers omitted — leads.config carries no answers or intent keys', async () => {
    const res = await POST(makeJsonRequest('http://test/api/proposals', validBody));
    expect(res.status).toBe(200);
    const config = (leadInsert.mock.calls[0]![0] as Record<string, unknown>).config as Record<string, unknown>;
    expect(config).not.toHaveProperty('answers');
    expect(config).not.toHaveProperty('intent');
  });

  it('20. an unknown answer key or intent is rejected with 422, nothing persisted', async () => {
    const bad = await POST(
      makeJsonRequest('http://test/api/proposals', { ...validBody, answers: { discount: true } }),
    );
    expect(bad.status).toBe(422);
    const badIntent = await POST(
      makeJsonRequest('http://test/api/proposals', { ...validBody, intent: 'buy-now' }),
    );
    expect(badIntent.status).toBe(422);
    expect(leadInsert).not.toHaveBeenCalled();
  });

  // ── calculator-v2 Phase 2: Premium by call, answer-driven add-ons, per-person add-ons ──

  // Premium is signable since PR 3 (reversing 2026-10-15 #6), and every intent
  // from a stale page creates the same emailed proposal.
  it('21. Premium creates a signable proposal at a firm price, for any intent', async () => {
    for (const intent of [undefined, 'send', 'accept', 'request']) {
      vi.clearAllMocks();
      mountAdmin();
      const res = await POST(makeJsonRequest('http://test/api/proposals', { ...validBody, tierSlug: 'premium', intent }));
      expect(res.status).toBe(200);
      expect(await res.json()).not.toHaveProperty('requested');
      const leadPayload = leadInsert.mock.calls[0]![0] as Record<string, unknown>;
      expect(leadPayload.source).toBe('proposal');
      expect(leadPayload.config).not.toHaveProperty('estimatedMonthlyZAR');
      // Premium prices: accounting 1525 + bookkeeping 0 + payroll 950.
      expect(proposalInsert.mock.calls[0]![0]).toMatchObject({ tier_slug: 'premium', total_charge_zar: 2475 });
    }
  });

  it('21b. every package is priced and frozen; the visitor’s own is pre-selected (PR 3)', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', { ...validBody, addons: ['whatsapp-support', 'personal-tax:3'] }),
    );
    expect(res.status).toBe(200);
    const p = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    const options = p.options as {
      tier_slug: string;
      base_monthly_zar: number;
      addon_prices: Record<string, number>;
      default_addons: string[];
      line_items: { name: string; price_zar: number }[];
      preselected?: boolean;
    }[];
    expect(options.map((o) => o.tier_slug)).toEqual(['basic', 'pro', 'premium']);
    expect(options.map((o) => o.base_monthly_zar)).toEqual([1175, 1550, 2475]);
    expect(options.filter((o) => o.preselected).map((o) => o.tier_slug)).toEqual(['pro']);
    const [basic, pro, premium] = options;
    // Add-ons priced per package; WhatsApp is included in Premium.
    expect(pro!.addon_prices['whatsapp-support']).toBe(750);
    expect(premium!.addon_prices['whatsapp-support']).toBe(0);
    expect(basic!.addon_prices['personal-tax:10']).toBe(750);
    expect(pro!.default_addons).toEqual(['whatsapp-support', 'personal-tax:3']);
    // Service lines sum to the base; the columns hold the pre-selected option.
    expect(pro!.line_items.reduce((s, l) => s + l.price_zar, 0)).toBe(1550);
    expect(p).toMatchObject({ tier_slug: 'pro', addons: ['whatsapp-support', 'personal-tax:3'], total_charge_zar: 1550 + 750 + 225 });
  });

  it('21c. the client email lists every package, its choice marked, then "Confirm your package" and "Review and sign" with the validity date', async () => {
    const res = await POST(makeJsonRequest('http://test/api/proposals', validBody));
    expect(res.status).toBe(200);
    const html = sendEmailMock.mock.calls[0]![0].message.html as string;
    expect(html).toMatch(/Basic<\/td>[\s\S]*R\u00a01\u00a0175 a month/);
    expect(html).toMatch(/Pro<span[^>]*> \(your choice\)<\/span><\/td>[\s\S]*R\u00a01\u00a0550 a month/);
    expect(html).toMatch(/Premium<\/td>[\s\S]*R\u00a02\u00a0475 a month/);
    expect(html).toMatch(/with <strong>Pro<\/strong>, your choice, marked\.\s+Add any extras, confirm and sign online\./);
    expect(html).toMatch(/Confirm your package and sign online\. Valid until \d{1,2} [A-Z][a-z]+ \d{4}\./);
    expect(html).toContain('>Review and sign</a>');
    expect(html).not.toMatch(/valid for 7 days|View &amp; sign|Choose the one that suits you|Choose and sign/);
    const owner = sendEmailMock.mock.calls[1]![0].message.text as string;
    expect(owner).toContain('Package: Pro (their choice), R\u00a01\u00a0550 a month');
    expect(owner).toContain('+2 other options: Basic R\u00a01\u00a0175, Premium R\u00a02\u00a0475');
  });

  it('21d. no package sent (build-a-plan E4): three packages, none pre-selected, Pro recommended', async () => {
    const { tierSlug: _omit, ...body } = validBody;
    const res = await POST(makeJsonRequest('http://test/api/proposals', body));
    expect(res.status).toBe(200);
    const p = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    const options = p.options as { tier_slug: string; base_monthly_zar: number; preselected?: boolean; recommended?: boolean }[];
    expect(options.map((o) => o.tier_slug)).toEqual(['basic', 'pro', 'premium']);
    expect(options.map((o) => o.base_monthly_zar)).toEqual([1175, 1550, 2475]);
    expect(options.some((o) => o.preselected)).toBe(false);
    expect(options.filter((o) => o.recommended).map((o) => o.tier_slug)).toEqual(['pro']);
    // The columns hold Pro as a placeholder until signing overwrites them.
    expect(p).toMatchObject({ tier_slug: 'pro', recommended_tier: 'pro', addons: [], total_charge_zar: 1550 });
    const lead = leadInsert.mock.calls[0]![0] as { config: Record<string, unknown> };
    expect(lead.config.tier).toBeNull();

    const html = sendEmailMock.mock.calls[0]![0].message.html as string;
    expect(html).toMatch(/Pro<span[^>]*> \(recommended\)<\/span><\/td>[\s\S]*R\u00a01\u00a0550 a month/);
    expect(html).not.toContain('your choice');
    expect(html).not.toContain('font-weight:700;">Pro');
    expect(html).toContain('Pick your package and sign online.');
    expect(html).toContain('>Review and sign</a>');
    const owner = sendEmailMock.mock.calls[1]![0].message.text as string;
    expect(owner).toContain(
      'Packages (the client chooses when signing): Basic R\u00a01\u00a0175, Pro (recommended) R\u00a01\u00a0550, Premium R\u00a02\u00a0475',
    );
    expect(owner).not.toMatch(/their choice|Total monthly charge/);
  });

  it('21e. a page loaded before E4 that still sends a package keeps it pre-selected, nothing recommended', async () => {
    const res = await POST(makeJsonRequest('http://test/api/proposals', { ...validBody, tierSlug: 'basic' }));
    expect(res.status).toBe(200);
    const p = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    const options = p.options as { tier_slug: string; preselected?: boolean; recommended?: boolean }[];
    expect(options.filter((o) => o.preselected).map((o) => o.tier_slug)).toEqual(['basic']);
    expect(options.some((o) => o.recommended)).toBe(false);
    expect(p).toMatchObject({ tier_slug: 'basic', recommended_tier: null });
  });

  it('22. the withdrawn Xero-invoicing answer adds nothing on Basic (decision 2026-10-06)', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...validBody,
        tierSlug: 'basic',
        addons: [],
        answers: { xeroInvoicing: true },
      }),
    );
    expect(res.status).toBe(200);
    const propPayload = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    expect(propPayload).toMatchObject({ addons: [], monthly_total_zar: 1175 });
  });

  it('22b. a proposal without Monthly accounting is refused with 422, nothing persisted (F30)', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...validBody,
        services: ['accounting', 'payroll'],
        brackets: { accounting: 1, payroll: 1 },
      }),
    );
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.field).toBe('services');
    expect(body.error).toMatch(/Monthly accounting/);
    expect(leadInsert).not.toHaveBeenCalled();
    expect(proposalInsert).not.toHaveBeenCalled();
  });

  // Every band is self-serve (full-site audit decision 1, 2026-10-13); this
  // replaced "above R50m goes to a call: 422".
  it.each([
    [13, 'basic', 3425],
    [13, 'pro', 4475],
    [25, 'basic', 6125],
    [25, 'pro', 7975],
  ])('22c. revenue ordinal %i above R50m creates a %s proposal at its own price', async (accounting, tierSlug, price) => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...validBody,
        tierSlug,
        brackets: { accounting, bookkeeping: 0, payroll: 1 },
      }),
    );
    expect(res.status).toBe(200);
    expect(proposalInsert).toHaveBeenCalledTimes(1);
    const propPayload = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    const payroll = tierSlug === 'basic' ? 450 : 600;
    expect(propPayload.monthly_total_zar).toBe(price + payroll);
    expect(propPayload.total_charge_zar).toBe(price + payroll);
  });

  it('22d. the band just below R50m stays self-serve', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...validBody,
        brackets: { accounting: 12, bookkeeping: 0, payroll: 1 },
      }),
    );
    expect(res.status).toBe(200);
    const propPayload = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    expect(propPayload.monthly_total_zar).toBe(4175 + 600);
  });

  it('22e. the owner email and snapshot list Accounting and Bookkeeping as their own lines', async () => {
    const res = await POST(makeJsonRequest('http://test/api/proposals', validBody));
    expect(res.status).toBe(200);
    // The client email lists packages, not lines, since PR 3; the owner email
    // and the frozen snapshot list the two core lines (Zjak, 2026-12-01).
    const ownerText = sendEmailMock.mock.calls[1]![0].message.text as string;
    const snapshot = JSON.stringify((proposalInsert.mock.calls[0]![0] as Record<string, unknown>).options);
    for (const body of [snapshot, ownerText]) {
      expect(body).not.toContain('Monthly accounting');
      expect(body).toContain('Accounting');
      expect(body).toContain('Bookkeeping');
      expect(body).toContain('R0 to R1m');
    }
    expect(ownerText).toMatch(/Accounting \(R0 to R1m\): R\u00a0[\d\u00a0]+/);
    expect(ownerText).toMatch(/Bookkeeping \(no transactions\): R\u00a0[\d\u00a0]+/);
  });

  it('23. a client cannot add the Xero charge or the VAT flag without the answers; a VAT Yes adds the R150 fee', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...validBody,
        tierSlug: 'basic',
        addons: ['xero-invoicing', 'not-vat-registered'],
        answers: { xeroInvoicing: false, vatRegistered: true },
      }),
    );
    expect(res.status).toBe(200);
    const propPayload = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    expect(propPayload).toMatchObject({ addons: ['vat-admin'], monthly_total_zar: 1175 + 150 });
  });

  it('24. a Xero invoicing Yes on Pro costs nothing and is not stored', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', { ...validBody, answers: { xeroInvoicing: true } }),
    );
    expect(res.status).toBe(200);
    const propPayload = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    expect(propPayload).toMatchObject({ addons: [], monthly_total_zar: 1550 });
  });

  it('25. a VAT No stores the not-VAT-registered flag at no charge', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...validBody,
        tierSlug: 'basic',
        answers: { vatRegistered: false },
      }),
    );
    expect(res.status).toBe(200);
    const propPayload = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    expect(propPayload).toMatchObject({ addons: ['not-vat-registered'], monthly_total_zar: 1175 });
  });

  it('26. personal tax returns are priced per person from the stored count', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...validBody,
        tierSlug: 'basic',
        addons: ['personal-tax:3', 'whatsapp-support'],
      }),
    );
    expect(res.status).toBe(200);
    const propPayload = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    expect(propPayload).toMatchObject({
      addons: ['whatsapp-support', 'personal-tax:3'],
      monthly_total_zar: 1175 + 750 + 3 * 75,
    });
  });

  it('27. a malformed add-on token is rejected with 422', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', { ...validBody, addons: ['personal-tax:abc'] }),
    );
    expect(res.status).toBe(422);
    expect(leadInsert).not.toHaveBeenCalled();
  });

  // ── Payroll on its own (Zjak, 2026-10-18) ──────────────────────────────────
  const payrollOnlyBody = {
    ...validBody,
    services: ['payroll'],
    brackets: { payroll: 1 },
    tierSlug: 'payroll-only',
    intent: 'accept' as const,
  };

  it('28. a payroll-only proposal is created at the payroll Basic price, with no add-ons', async () => {
    const res = await POST(
      makeJsonRequest('http://test/api/proposals', {
        ...payrollOnlyBody,
        // A stale add-on or VAT answer from the package path is not carried.
        addons: ['whatsapp-support'],
        answers: { vatRegistered: false },
        brackets: { payroll: 1, accounting: 1, bookkeeping: 0 },
      }),
    );
    const leadConfig = (leadInsert.mock.calls[0]![0] as { config: Record<string, unknown> }).config;
    expect(leadConfig.brackets).toEqual({ payroll: 1 });
    expect(leadConfig).not.toHaveProperty('answers');
    expect(res.status).toBe(200);
    expect(await res.json()).not.toHaveProperty('proposalUrl');
    // Payroll only is always a single option (spec §2).
    const only = (proposalInsert.mock.calls[0]![0] as {
      options: { tier_slug: string; addon_prices: Record<string, number>; default_addons: string[] }[];
    }).options;
    expect(only.map((o) => o.tier_slug)).toEqual(['payroll-only']);
    // No extras on payroll only: nothing priced, so nothing can be ticked or signed.
    expect(only[0]!.addon_prices).toEqual({});
    expect(only[0]!.default_addons).toEqual([]);
    const propPayload = proposalInsert.mock.calls[0]![0] as Record<string, unknown>;
    expect(propPayload).toMatchObject({
      services: ['payroll'],
      brackets: { payroll: 1 },
      tier_slug: 'payroll-only',
      addons: [],
      monthly_total_zar: 450,
      total_charge_zar: 450,
    });
    const clientHtml = sendEmailMock.mock.calls[0]![0].message.html as string;
    const ownerText = sendEmailMock.mock.calls[1]![0].message.text as string;
    expect(clientHtml).toContain('your Payroll package');
    expect(clientHtml).not.toContain('Monthly accounting');
    expect(ownerText).toContain('Package: Payroll');
    expect(ownerText).toContain('Payroll (1 employee): R 450');
  });

  it.each([
    [['accounting', 'bookkeeping', 'payroll'], { accounting: 1, bookkeeping: 0, payroll: 1 }],
    [['payroll'], {}],
    [['accounting'], { accounting: 1 }],
  ])('28b. the payroll-only package with anything but payroll and a headcount is refused (%j)', async (services, brackets) => {
    const res = await POST(makeJsonRequest('http://test/api/proposals', { ...payrollOnlyBody, services, brackets }));
    expect(res.status).toBe(422);
    expect((await res.json()).field).toBe('services');
    expect(leadInsert).not.toHaveBeenCalled();
    expect(proposalInsert).not.toHaveBeenCalled();
  });

  it('28c. a package the calculator does not offer is refused with 422', async () => {
    const res = await POST(makeJsonRequest('http://test/api/proposals', { ...validBody, tierSlug: 'gold' }));
    expect(res.status).toBe(422);
    expect((await res.json()).field).toBe('tierSlug');
    expect(leadInsert).not.toHaveBeenCalled();
  });

  it('28d. a payroll-only proposal from a stale "request" page is created as normal', async () => {
    const res = await POST(makeJsonRequest('http://test/api/proposals', { ...payrollOnlyBody, intent: 'request' }));
    expect(res.status).toBe(200);
    expect(proposalInsert).toHaveBeenCalledTimes(1);
  });
});
