// POST /api/proposals: the calculator's request for one package built from
// parts. The server prices the answers; the page, email, signing and PDF of the
// result are covered end to end in built-renewal.test.ts.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { makeJsonRequest } from './helpers/request';
import { ladder } from './helpers/built-package';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn(async () => ({ allowed: true, retryAfter: 0 })) }));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: vi.fn() }));
const { sendEmailMock } = vi.hoisted(() => ({ sendEmailMock: vi.fn() }));
vi.mock('@/lib/email/sendEmail', () => ({ sendEmail: sendEmailMock }));

import { checkRateLimit } from '@/lib/rate-limit';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { readOptions } from '@/lib/proposalOptions';
import { RETIRED_BAND_ERROR } from '@/lib/proposalPricing';
import { POST } from '@/app/api/proposals/route';

const ID = '11111111-1111-4111-8111-111111111111';
type Row = Record<string, unknown>;
let bracketResult: { data: unknown; error: unknown };
let leadError: unknown;
let proposalError: unknown;
const inserts: Record<string, Row[]> = { leads: [], proposals: [] };

const body = {
  accounting: {
    revenueOrdinal: 3004,
    transactionsOrdinal: 3005,
    vatRegistered: true,
    processing: 'daily',
    review: 'monthly',
    supplierManagement: true,
  },
  payroll: { employeesOrdinal: 2010, frequencies: [] as string[] },
  prioritySupport: false,
  kpiPulse: false,
  personalTaxPeople: 2,
  firstName: 'Pat',
  lastName: 'Example',
  businessName: 'Example Trading',
  email: 'pat@example.com',
  website: '',
};
const post = (over: Row = {}) => POST(makeJsonRequest('http://test/api/proposals', { ...body, ...over }));

beforeEach(() => {
  vi.clearAllMocks();
  bracketResult = { data: ladder, error: null };
  leadError = proposalError = null;
  inserts.leads = [];
  inserts.proposals = [];
  process.env.OWNER_NOTIFICATION_EMAIL = 'owner@example.test';
  sendEmailMock.mockResolvedValue({ deliveryStatus: 'accepted', errorCode: null });
  vi.mocked(createSupabaseAdminClient).mockReturnValue({
    from: (table: string) =>
      table === 'brackets'
        ? { select: () => ({ in: () => ({ eq: async () => bracketResult }) }) }
        : {
            insert: (row: Row) => {
              inserts[table]!.push(row);
              const error = table === 'leads' ? leadError : proposalError;
              return { select: () => ({ single: async () => ({ data: error ? null : { id: ID, ref_number: 'FT-2027010001' }, error }) }) };
            },
          },
  } as never);
});

const nothingHappened = () => {
  expect(inserts).toEqual({ leads: [], proposals: [] });
  expect(sendEmailMock).not.toHaveBeenCalled();
};

describe('POST /api/proposals', () => {
  it('prices, freezes and emails the package, and returns no link', async () => {
    const res = await post();
    expect(res.status).toBe(200);
    const out = await res.json();
    expect(Object.keys(out).sort()).toEqual(['deliveryStatus', 'expiresAt', 'ok']);

    const row = inserts.proposals[0]!;
    expect(row).toMatchObject({
      tier_slug: 'custom',
      monthly_total_zar: 8100,
      vat_zar: 0,
      total_charge_zar: 8100,
      addons: ['personal-tax:2'],
      services: ['accounting', 'bookkeeping', 'payroll'],
      brackets: { accounting: 3004, bookkeeping: 3005, payroll: 2010 },
      recommended_tier: null,
      status: 'sent',
    });
    const read = readOptions(row.options, 'custom', 'new');
    expect(read.kind).toBe('ok');
    expect(read.kind === 'ok' && read.options[0]!.base_monthly_zar).toBe(7950);

    expect(inserts.leads[0]).toMatchObject({
      source: 'proposal',
      name: 'Pat Example',
      config: { tier: 'custom', answers: { accounting: body.accounting, payroll: body.payroll } },
    });
    expect(sendEmailMock.mock.calls.map((c) => [c[0].eventType, c[0].message.to])).toEqual([
      ['proposal.created_client', 'pat@example.com'],
      ['proposal.created_owner', 'owner@example.test'],
    ]);
    expect(JSON.stringify(out)).not.toContain(String(row.token));
  });

  it('ignores any price the browser sends', async () => {
    await post({ monthly_total_zar: 1, total: 1, options: [{ base_monthly_zar: 1 }] });
    expect(inserts.proposals[0]!.monthly_total_zar).toBe(8100);
  });

  it('payroll on its own keeps its slug and its minimum', async () => {
    await post({ accounting: null, payroll: { employeesOrdinal: 2001, frequencies: ['monthly'] }, personalTaxPeople: 0 });
    expect(inserts.proposals[0]).toMatchObject({ tier_slug: 'payroll-only', monthly_total_zar: 750, services: ['payroll'] });
  });

  it('refuses what the calculator does not offer', async () => {
    const a = body.accounting;
    for (const over of [
      { accounting: null, payroll: null },
      { accounting: { ...a, review: 'yearly' } }, // VAT registered
      { accounting: { ...a, processing: 'monthly' }, kpiPulse: true },
      { accounting: { ...a, processing: 'hourly' } },
      { accounting: { ...a, discount: 50 } },
      { payroll: { employeesOrdinal: 2010 } },
      { payroll: { employeesOrdinal: 2010, frequencies: ['weekly', 'weekly'] } },
      { personalTaxPeople: 11 },
      { accounting: undefined },
      { firstName: '' },
      { email: 'nope' },
      { accounting: { ...a, revenueOrdinal: 3000 } }, // Dormant
    ]) {
      expect((await post(over)).status, JSON.stringify(over)).toBe(422);
    }
    nothingHappened();
  });

  it('takes Priority support, on offer since 29 December 2026', async () => {
    expect((await post({ prioritySupport: true })).status).toBe(200);
    expect(inserts.proposals[0]!.addons).toContain('priority-support');
  });

  it('asks for a reload when the page is older than the prices or the packages', async () => {
    const stale = { services: ['accounting', 'bookkeeping'], brackets: { accounting: 2004, bookkeeping: 2005 }, tierSlug: 'pro' };
    for (const over of [
      stale,
      { accounting: { ...body.accounting, revenueOrdinal: 1004 } },
      // Weekly books left the calculator on 2026-12-31.
      { accounting: { ...body.accounting, processing: 'weekly' } },
    ]) {
      const res = await post(over);
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe(RETIRED_BAND_ERROR);
    }
    nothingHappened();
  });

  it('between the deploy and migration 012: accounting on the old list asks for a reload, never a price', async () => {
    const res = await post({ accounting: { ...body.accounting, revenueOrdinal: 2001, transactionsOrdinal: 2001 } });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(RETIRED_BAND_ERROR);
    nothingHappened();
  });

  it('a filled honeypot looks fine and does nothing', async () => {
    expect((await post({ website: 'x' })).status).toBe(200);
    nothingHappened();
  });

  it('rate limit and malformed body', async () => {
    vi.mocked(checkRateLimit).mockResolvedValueOnce({ allowed: false, retryAfter: 60 });
    const limited = await post();
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBe('60');
    expect((await POST(makeJsonRequest('http://test/api/proposals', null, { raw: '{nope' }))).status).toBe(400);
    nothingHappened();
  });

  it('a database failure sends nothing', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    bracketResult = { data: null, error: new Error('down') };
    expect((await post()).status).toBe(500);
    bracketResult = { data: ladder, error: null };
    leadError = new Error('down');
    expect((await post()).status).toBe(500);
    expect(inserts.proposals).toEqual([]);
    leadError = null;
    proposalError = new Error('down');
    expect((await post()).status).toBe(500);
    expect(sendEmailMock).not.toHaveBeenCalled();
    quiet.mockRestore();
  });

  it('a failed email keeps the proposal and says pending', async () => {
    sendEmailMock.mockResolvedValue({ deliveryStatus: 'pending', errorCode: 'provider' });
    const res = await post();
    expect(await res.json()).toMatchObject({ ok: true, deliveryStatus: 'pending' });
    expect(inserts.proposals).toHaveLength(1);
  });
});
