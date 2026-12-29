import { describe, it, expect, beforeEach, vi } from 'vitest';
import { makeJsonRequest } from './helpers/request';

// One-step signing (proposal-journey PR 1, decision 2026-11-30): POST
// /api/proposals/sign commits the signature in this request through the
// sign_proposal RPC (migration 008, tested against Postgres in
// migration-008-one-step-signing.test.ts), then runs the signed PDF and the two
// "signed" emails. No confirm email, no pending signature.

vi.mock('server-only', () => ({}));

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn(async () => ({ allowed: true, retryAfter: 0 })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdminClient: vi.fn(),
}));

const { fulfilmentMock, sendEmailMock } = vi.hoisted(() => ({
  fulfilmentMock: vi.fn(),
  sendEmailMock: vi.fn(),
}));
vi.mock('@/lib/portal/fulfilment', () => ({
  processProposalFulfilment: fulfilmentMock,
}));
vi.mock('@/lib/email/sendEmail', () => ({
  sendEmail: sendEmailMock,
}));

import { checkRateLimit } from '@/lib/rate-limit';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { EARLIER_TERMS_VERSION } from '@/config/proposalTerms';
import { POST } from '@/app/api/proposals/sign/route';
import { boundPartyName } from '@/lib/proposal/boundPartyName';

// A real (tiny) 1×1 PNG data URL — passes the prefix regex and decodes small.
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const FUTURE = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
const PAST = new Date(Date.now() - 1000).toISOString();

let lookupResult: { data: Record<string, unknown> | null; error: unknown };
let rpcResult: { data: { proposal_id: string | null; outcome: string }[] | null; error: unknown };
const rpc = vi.fn(async (_name: string, _args: Record<string, unknown>) => rpcResult);
const update = vi.fn();

function viewedRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'prop_1',
    token: 'a'.repeat(32),
    ref_number: 'FT-2026110001',
    first_name: 'Pat',
    last_name: 'Patterson',
    business_name: 'Pat Trading Co',
    email: 'pat@example.com',
    status: 'viewed',
    expires_at: FUTURE,
    tier_slug: 'pro',
    addons: ['dext'],
    ...overrides,
  };
}

function mountAdmin() {
  vi.mocked(createSupabaseAdminClient).mockReturnValue({
    from: (table: string) => {
      if (table !== 'proposals') throw new Error(`unexpected table ${table}`);
      return {
        // Returns only the selected columns, as PostgREST does, so a read
        // that forgets a column the emails need is caught (PR 6 verifier).
        select: (columns: string) => ({
          eq: () => ({
            maybeSingle: async () => {
              const { data, error } = lookupResult as { data: Record<string, unknown> | null; error: unknown };
              if (!data) return { data, error };
              const keys = columns.split(',').map((c) => c.trim());
              return { data: Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])), error };
            },
          }),
        }),
        update,
      };
    },
    rpc,
  } as unknown as ReturnType<typeof createSupabaseAdminClient>);
}

const validBody = {
  token: 'a'.repeat(32),
  signatureName: 'Pat Patterson',
  method: 'typed' as const,
  imageDataUrl: PNG,
  consentGiven: true as const,
  authorityConfirmed: true as const,
};

const sign = (body: Record<string, unknown> = validBody) =>
  POST(makeJsonRequest('http://test/api/proposals/sign', body));

const rpcArgs = () => rpc.mock.calls[0]![1];

beforeEach(() => {
  vi.clearAllMocks();
  lookupResult = { data: viewedRow(), error: null };
  rpcResult = { data: [{ proposal_id: 'prop_1', outcome: 'signed' }], error: null };
  vi.mocked(checkRateLimit).mockResolvedValue({ allowed: true, retryAfter: 0 });
  fulfilmentMock.mockResolvedValue({ deliveryStatus: 'accepted', completed: true });
  mountAdmin();
});

describe('POST /api/proposals/sign (one step)', () => {
  it.each(['typed', 'drawn', 'uploaded'] as const)(
    'signs in one request (%s): sign_proposal, then the PDF and signed emails; no confirm email',
    async (method) => {
      const res = await sign({ ...validBody, method });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toMatchObject({ ok: true, deliveryStatus: 'accepted' });
      expect(typeof body.signedAt).toBe('string');
      expect(body).not.toHaveProperty('pendingConfirmation');
      expect(body).not.toHaveProperty('maskedEmail');

      expect(rpc).toHaveBeenCalledTimes(1);
      expect(rpc.mock.calls[0]![0]).toBe('sign_proposal');
      expect(rpcArgs()).toMatchObject({
        p_token: validBody.token,
        p_signature_name: 'Pat Patterson',
        p_signature_method: method,
        p_signature_image: PNG,
        p_signed_at: body.signedAt,
      });
      expect(fulfilmentMock).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ id: 'prop_1', email: 'pat@example.com', last_name: 'Patterson' }),
        body.signedAt,
      );
      // Nothing is written outside the RPC, and no confirm email goes out.
      expect(update).not.toHaveBeenCalled();
      expect(sendEmailMock).not.toHaveBeenCalled();
    },
  );

  it('signs the stored package until options proposals (PR 3)', async () => {
    await sign();
    expect(rpcArgs()).toMatchObject({ p_tier_slug: 'pro', p_addons: ['dext'] });
  });

  it('binds the business named in the proposal and records the terms it was sent with', async () => {
    await sign();
    expect(rpcArgs()).toMatchObject({
      p_client_legal_name: 'Pat Trading Co',
      p_terms_version: EARLIER_TERMS_VERSION,
    });
  });

  it('binds a trimmed business name, or the signer when the business name is unusable', () => {
    expect(boundPartyName('  Pat Trading Co  ', 'Pat Patterson')).toBe('Pat Trading Co');
    expect(boundPartyName('x'.repeat(200), 'Pat Patterson')).toHaveLength(160);
    expect(boundPartyName(' ', 'Pat Patterson')).toBe('Pat Patterson');
    expect(boundPartyName(null, 'Pat Patterson')).toBe('Pat Patterson');
  });

  it('ignores a registered name, number or address an old form still sends', async () => {
    const res = await sign({
      ...validBody,
      clientLegalName: 'Someone Else (Pty) Ltd',
      clientRegistrationNumber: '2021/123456/07',
      clientRegisteredAddress: '1 Main Road, Centurion, 0157',
    });
    expect(res.status).toBe(200);
    expect(rpcArgs().p_client_legal_name).toBe('Pat Trading Co');
    expect(JSON.stringify(rpcArgs())).not.toMatch(/Someone Else|2021\/123456|Main Road/);
  });

  it('records the client IP, or an empty one when unknown (stored as null)', async () => {
    await sign();
    expect(rpcArgs().p_signature_ip).toBe('203.0.113.1');
    rpc.mockClear();
    await POST(makeJsonRequest('http://test/api/proposals/sign', validBody, { ip: '' }));
    expect(rpcArgs().p_signature_ip).toBe('');
  });

  it('reports a pending delivery when the signed email is not yet accepted', async () => {
    fulfilmentMock.mockResolvedValueOnce({ deliveryStatus: 'pending', completed: false });
    const res = await sign();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, deliveryStatus: 'pending' });
  });

  it('honeypot — silently succeeds, no DB calls', async () => {
    const res = await sign({ ...validBody, website: 'http://spam.example' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
    expect(createSupabaseAdminClient).not.toHaveBeenCalled();
  });

  it('rate limited — 429 with Retry-After, no DB calls', async () => {
    vi.mocked(checkRateLimit).mockResolvedValueOnce({ allowed: false, retryAfter: 23 });
    const res = await sign();
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('23');
    expect(createSupabaseAdminClient).not.toHaveBeenCalled();
  });

  it('malformed JSON — 400', async () => {
    const res = await POST(makeJsonRequest('http://test/api/proposals/sign', null, { raw: '{nope' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid request body.' });
  });

  it.each([
    ['signatureName', { signatureName: '' }],
    ['consentGiven', { consentGiven: false }],
    ['authorityConfirmed', { authorityConfirmed: false }],
    ['authorityConfirmed', { authorityConfirmed: undefined }],
    ['method', { method: 'stamp' }],
    ['imageDataUrl', { imageDataUrl: 'data:text/plain;base64,aGVsbG8=' }],
  ])('zod — refuses an invalid %s (422 with field, no RPC)', async (field, over) => {
    const res = await sign({ ...validBody, ...over });
    expect(res.status).toBe(422);
    expect((await res.json()).field).toBe(field);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('oversized image — server byte guard returns 422 on imageDataUrl', async () => {
    const res = await sign({ ...validBody, imageDataUrl: 'data:image/png;base64,' + 'A'.repeat(720_000) });
    expect(res.status).toBe(422);
    expect((await res.json()).field).toBe('imageDataUrl');
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['unknown token', { data: null, error: null }, 404],
    ['already signed', { data: viewedRow({ status: 'signed' }), error: null }, 409],
    ['voided', { data: viewedRow({ status: 'void' }), error: null }, 409],
    ['superseded', { data: viewedRow({ status: 'superseded' }), error: null }, 409],
    ['expired by status', { data: viewedRow({ status: 'expired' }), error: null }, 410],
    ['expired by date', { data: viewedRow({ expires_at: PAST }), error: null }, 410],
  ])('%s — %i before the RPC', async (_label, lookup, status) => {
    lookupResult = lookup;
    const res = await sign();
    expect(res.status).toBe(status);
    expect(rpc).not.toHaveBeenCalled();
    expect(fulfilmentMock).not.toHaveBeenCalled();
  });

  it('lookup error — 500', async () => {
    lookupResult = { data: null, error: new Error('db boom') };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await sign();
    expect(res.status).toBe(500);
    expect(rpc).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it.each([
    ['already_signed', 409, /already been signed/],
    ['not_signable', 409, /can no longer be signed/],
    ['expired', 410, /expired/],
    ['invalid_choice', 409, /refresh the page/],
    ['plan_not_in_force', 409, /plan this proposal replaces/],
    ['not_found', 404, /not found/],
  ])('RPC refusal %s (a race after the read) — %i, no fulfilment', async (outcome, status, message) => {
    rpcResult = { data: [{ proposal_id: 'prop_1', outcome }], error: null };
    const res = await sign();
    expect(res.status).toBe(status);
    expect((await res.json()).error).toMatch(message);
    expect(fulfilmentMock).not.toHaveBeenCalled();
  });

  it('RPC error or an unexpected outcome — 500, no fulfilment', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    rpcResult = { data: null, error: new Error('rpc boom') };
    expect((await sign()).status).toBe(500);
    rpcResult = { data: [{ proposal_id: 'prop_1', outcome: 'weird' }], error: null };
    expect((await sign()).status).toBe(500);
    rpcResult = { data: [], error: null };
    expect((await sign()).status).toBe(500);
    expect(fulfilmentMock).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});

// Options proposals (PR 3): the signer's package and extras go to sign_proposal,
// kept to what the frozen snapshot prices; scope flags and included add-ons
// ride along whatever the page sent.
describe('POST /api/proposals/sign — options proposals (PR 3)', () => {
  const snapshot = [
    {
      tier_slug: 'basic',
      base_monthly_zar: 1000,
      vat_rate: 0,
      line_items: [],
      addon_prices: { 'whatsapp-support': 750, 'personal-tax:2': 150, 'not-vat-registered': 0 },
      default_addons: ['not-vat-registered'],
    },
    {
      tier_slug: 'pro',
      base_monthly_zar: 1500,
      vat_rate: 0,
      line_items: [],
      addon_prices: { 'whatsapp-support': 750, 'personal-tax:2': 150, 'not-vat-registered': 0 },
      default_addons: ['whatsapp-support', 'not-vat-registered'],
      preselected: true,
    },
    {
      tier_slug: 'premium',
      base_monthly_zar: 2500,
      vat_rate: 0,
      line_items: [],
      addon_prices: { 'whatsapp-support': 0, 'personal-tax:2': 150, 'not-vat-registered': 0 },
      default_addons: ['whatsapp-support', 'not-vat-registered'],
    },
  ];
  const optionsRow = () =>
    viewedRow({
      options: snapshot,
      tier_slug: 'pro',
      addons: ['whatsapp-support', 'not-vat-registered'],
      total_charge_zar: 2250,
    });

  it('signs the chosen package and extras; the scope flag is kept even if the page drops it', async () => {
    lookupResult = { data: optionsRow(), error: null };
    const res = await sign({ ...validBody, tierSlug: 'basic', addons: ['personal-tax:2'] });
    expect(res.status).toBe(200);
    expect(rpcArgs()).toMatchObject({ p_tier_slug: 'basic', p_addons: ['personal-tax:2', 'not-vat-registered'] });
  });

  it('keeps an add-on the package includes, and drops one the snapshot does not price', async () => {
    lookupResult = { data: optionsRow(), error: null };
    await sign({ ...validBody, tierSlug: 'premium', addons: ['category-tracking', 'personal-tax:9'] });
    expect(rpcArgs()).toMatchObject({ p_tier_slug: 'premium', p_addons: ['whatsapp-support', 'not-vat-registered'] });
  });

  it('refuses a package that is not on the proposal, before the RPC', async () => {
    lookupResult = { data: optionsRow(), error: null };
    const res = await sign({ ...validBody, tierSlug: 'gold', addons: [] });
    expect(res.status).toBe(409);
    expect(rpc).not.toHaveBeenCalled();
  });

  // build-a-plan E4 (Zjak, 2026-12-02): nothing pre-selected, Pro recommended;
  // the columns hold Pro only as a placeholder.
  const openRow = () =>
    viewedRow({
      options: snapshot.map(({ preselected: _p, ...o }) => (o.tier_slug === 'pro' ? { ...o, recommended: true } : o)),
      tier_slug: 'pro',
      addons: ['not-vat-registered'],
      total_charge_zar: 1500,
    });

  it('nothing pre-selected: a signature without a package is refused, before the RPC', async () => {
    lookupResult = { data: openRow(), error: null };
    const res = await sign(validBody);
    expect(res.status).toBe(409);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('nothing pre-selected: the chosen package signs at its snapshot price', async () => {
    lookupResult = { data: openRow(), error: null };
    const res = await sign({ ...validBody, tierSlug: 'premium', addons: [] });
    expect(res.status).toBe(200);
    expect(rpcArgs()).toMatchObject({ p_tier_slug: 'premium', p_addons: ['whatsapp-support', 'not-vat-registered'] });
  });

  it('a page loaded before PR 3 (no tierSlug) signs the pre-selected package as stored', async () => {
    lookupResult = { data: optionsRow(), error: null };
    await sign(validBody);
    expect(rpcArgs()).toMatchObject({ p_tier_slug: 'pro', p_addons: ['whatsapp-support', 'not-vat-registered'] });
  });

  it('a row sent before options signs its stored package, whatever the page sends', async () => {
    lookupResult = { data: viewedRow({ options: null }), error: null };
    await sign({ ...validBody, tierSlug: 'premium', addons: ['whatsapp-support'] });
    expect(rpcArgs()).toMatchObject({ p_tier_slug: 'pro', p_addons: ['dext'] });
  });

  it('hands fulfilment the package the RPC wrote, for the signed emails', async () => {
    lookupResult = { data: optionsRow(), error: null };
    await sign({ ...validBody, tierSlug: 'pro', addons: [] });
    expect(fulfilmentMock.mock.calls[0]![1]).toMatchObject({ tier_slug: 'pro', total_charge_zar: 2250 });
  });

  // PR 6 verifier: the Worker's first send must build the same renewal emails
  // as the retry runner, so fulfilment gets the renewal fields and the signed name.
  it('hands fulfilment the renewal fields and the name signed', async () => {
    lookupResult = {
      data: { ...optionsRow(), kind: 'review', effective_from: '2027-03-01', previous_monthly_zar: 2500, signature_name: 'Sam Signer' },
      error: null,
    };
    await sign({ ...validBody, tierSlug: 'pro', addons: [] });
    expect(fulfilmentMock.mock.calls[0]![1]).toMatchObject({
      kind: 'review',
      effective_from: '2027-03-01',
      previous_monthly_zar: 2500,
      signature_name: 'Sam Signer',
    });
  });
});
