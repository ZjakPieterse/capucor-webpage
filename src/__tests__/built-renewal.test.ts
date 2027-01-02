// Packages built from parts, end to end: renewals, and new clients from the
// calculator (further down). A renewal (new pricing model, Build 1): the staff
// preview and send, the email, a retry, signing against the real sign_proposal
// (PGlite), the PDF and the owner's email. Made-up clients only.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeJsonRequest } from './helpers/request';
import { ladder } from './helpers/built-package';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/internal/guard', () => ({ guardInternalApi: vi.fn(async () => ({ email: 'staff@example.test' })) }));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn(async () => ({ allowed: true, retryAfter: 0 })) }));
const { sendEmailMock, switchedOn, fulfilmentMock } = vi.hoisted(() => ({
  sendEmailMock: vi.fn(),
  switchedOn: { value: true },
  fulfilmentMock: vi.fn(async (..._args: unknown[]) => ({ deliveryStatus: 'accepted', completed: true })),
}));
vi.mock('@/lib/email/sendEmail', () => ({ sendEmail: sendEmailMock }));
vi.mock('@/lib/portal/fulfilment', () => ({ processProposalFulfilment: fulfilmentMock }));
vi.mock('@/config/renewalSending', () => ({
  get BUILT_RENEWAL_SENDING() {
    return switchedOn.value;
  },
}));
let query = '';
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(query),
}));
vi.mock('@/lib/signatureFont', () => ({ signatureFont: { className: 'sig', style: { fontFamily: 'cursive' } } }));

import { POST as previewPost } from '@/app/api/internal-tools/renewals/preview/route';
import { POST as sendPost } from '@/app/api/internal-tools/renewals/send/route';
import { POST as calculatorPost } from '@/app/api/proposals/route';
import { POST as signPost } from '@/app/api/proposals/sign/route';
import { ProposalSteps } from '@/components/proposal/ProposalSteps';
import { siteConfig } from '@/config/site';
import { builtExtraTokens } from '@/lib/builtPackageWording';
import { buildRenewalReminderMessage, buildSignedClientMessage, buildSignedOwnerMessage } from '@/lib/email/messages.mjs';
import { renewalDates } from '@/lib/internal/renewalPricing';
import { buildSignedProposalPdfPayload } from '@/lib/portal/proposalPdfPayload';
import { optionLineItems, readOptions, type BuiltOption } from '@/lib/proposalOptions';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { buildDeliveryMessage } from '../../scripts/reconcile-deliveries.mjs';

const NOW = new Date('2027-01-29T08:00:00Z');
const NEW_ID = '22222222-2222-4222-8222-222222222222';
const OPEN_ID = '44444444-4444-4444-8444-444444444444';
const REF = 'FT-2027010042';
type Row = Record<string, unknown>;

let others: Row[];
let rows: { op: string; table: string; payload: Row }[];
let priceShift = 0;

function mountAdmin() {
  const chain = (table: string, op: string, payload: Row = {}) => {
    rows.push({ op, table, payload });
    const data =
      table === 'brackets'
        ? ladder.map((b) => ({ ...b, basic_price: b.basic_price + priceShift }))
        : op === 'select'
          ? others
          : op === 'insert'
            ? { id: NEW_ID, ref_number: REF }
            : [{ id: OPEN_ID }];
    const c: Record<string, unknown> = {
      then: (res: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(res),
      single: async () => ({ data, error: null }),
    };
    for (const m of ['select', 'eq', 'in', 'not', 'is']) c[m] = () => c;
    return c;
  };
  vi.mocked(createSupabaseAdminClient).mockReturnValue({
    from: (table: string) => ({
      select: () => chain(table, 'select'),
      insert: (p: Row) => chain(table, 'insert', p),
      update: (p: Row) => chain(table, 'update', p),
    }),
  } as never);
}

const contractor = {
  firstName: 'Thandi',
  lastName: 'Example',
  email: 'Thandi@Example.test',
  businessName: 'Example Trading',
  legalForm: 'company',
  legalName: 'Example Trading (Pty) Ltd',
  engagementRef: 'EL 2024/017',
  currentMonthlyZar: 4800,
  effectiveFrom: '2027-03-01',
  accounting: {
    revenueOrdinal: 3004,
    transactionsOrdinal: 3005,
    vatRegistered: true,
    submitsVat: true,
    processing: 'weekly',
    review: 'monthly',
    xeroInvoicing: true,
    supplierManagement: true,
  },
  payroll: { employeesOrdinal: 2010, frequencies: ['monthly', 'weekly'] },
  prioritySupport: false,
  kpiPulse: false,
  personalTaxPeople: 2,
};
const solo = {
  ...contractor,
  legalForm: 'sole-proprietor',
  legalName: 'Sam Example',
  businessName: 'Sam’s Studio',
  engagementRef: 'EL 2023/004',
  currentMonthlyZar: 1500,
  accounting: {
    revenueOrdinal: 3001,
    transactionsOrdinal: 3001,
    vatRegistered: false,
    mustRegisterVat: false,
    processing: 'monthly',
    review: 'yearly',
    xeroInvoicing: false,
    supplierManagement: false,
  },
  payroll: null,
  personalTaxPeople: 0,
};
const payrollOnly = {
  ...contractor,
  accounting: null,
  payroll: { employeesOrdinal: 2001, frequencies: ['monthly'] },
  engagementRef: 'EL 2022/009',
  currentMonthlyZar: 600,
  personalTaxPeople: 0,
};

const preview = (body: unknown) => previewPost(makeJsonRequest('http://internal/preview', body));
const send = (body: unknown) => sendPost(makeJsonRequest('http://internal/send', body));
const inserted = () => rows.find((r) => r.op === 'insert' && r.table === 'proposals')?.payload;
const emailed = (event: string) => sendEmailMock.mock.calls.find((c) => c[0].eventType === event)?.[0].message;
const plain = (html: string) =>
  html
    .replace(/<(style|script)[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&rsquo;|&#x27;|&#39;|’/g, "'")
    .replace(/&ldquo;|&rdquo;|&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ');

/** Previews, then sends exactly that. Returns the stored row. */
async function issue(body: Row) {
  const p = await (await preview(body)).json();
  const res = await send({ ...body, fingerprint: p.fingerprint });
  expect(res.status).toBe(200);
  return { preview: p, stored: { id: NEW_ID, ref_number: REF, ...inserted()! } as Row };
}

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterAll(() => {
  vi.useRealTimers();
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.setSystemTime(NOW);
  others = [];
  rows = [];
  priceShift = 0;
  switchedOn.value = true;
  query = '';
  process.env.OWNER_NOTIFICATION_EMAIL = 'owner@example.test';
  sendEmailMock.mockResolvedValue({ deliveryStatus: 'accepted', deliveryId: 'd1', providerId: 'p1', errorCode: null, errorMessage: null });
  mountAdmin();
});

describe('dates (B6)', () => {
  it('closes at the end of the 21st day in South Africa, and starts at least 30 days on', () => {
    expect(renewalDates(NOW)).toEqual({
      closes: '2027-02-19',
      expiresAt: '2027-02-19T21:59:59.999Z',
      earliestStart: '2027-03-01',
      latestStart: '2028-05-01',
    });
    // 30 January + 30 days is 1 March; a day later is too late for March.
    expect(renewalDates(new Date('2027-01-30T08:00:00Z')).earliestStart).toBe('2027-03-01');
    expect(renewalDates(new Date('2027-01-31T08:00:00Z')).earliestStart).toBe('2027-04-01');
    // 23:00 UTC is already the next day in South Africa.
    expect(renewalDates(new Date('2027-01-30T23:00:00Z')).earliestStart).toBe('2027-04-01');
  });
  it('refuses a start date without 30 days’ notice', async () => {
    vi.setSystemTime(new Date('2027-02-05T08:00:00Z'));
    const res = await preview(contractor);
    expect(res.status).toBe(422);
    expect((await res.json()).error).toContain("30 days' notice");
  });
});

describe('preview and send', () => {
  it('the preview writes nothing and sends nothing', async () => {
    const res = await preview(contractor);
    expect(res.status).toBe(200);
    expect(rows.some((r) => r.op !== 'select')).toBe(false);
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('stores the example at R7 280, with the parts in the base', async () => {
    const { stored } = await issue(contractor);
    expect(stored).toMatchObject({
      kind: 'review',
      status: 'sent',
      tier_slug: 'custom',
      monthly_total_zar: 7280,
      total_charge_zar: 7280,
      addons: ['personal-tax:2'],
      services: ['accounting', 'bookkeeping', 'payroll'],
      brackets: { accounting: 3004, bookkeeping: 3005, payroll: 2010 },
      previous_monthly_zar: 4800,
      replaces_legacy_ref: 'EL 2024/017',
      effective_from: '2027-03-01',
      expires_at: '2027-02-19T21:59:59.999Z',
      email: 'thandi@example.test',
    });
    expect(readOptions(stored.options, 'custom').kind).toBe('ok');
    expect((stored.options as BuiltOption[])[0]).toMatchObject({ base_monthly_zar: 7130, terms_version: '2027.1' });
  });

  it('sends nothing while the switch is off', async () => {
    const { fingerprint } = await (await preview(contractor)).json();
    switchedOn.value = false;
    expect((await send({ ...contractor, fingerprint })).status).toBe(403);
    expect(inserted()).toBeUndefined();
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('refuses anything that differs from the preview, even at the same price (B4)', async () => {
    const weekly = { ...contractor, payroll: { employeesOrdinal: 2010, frequencies: ['weekly'] } };
    const seen = await (await preview(weekly)).json();
    const other = await (await preview(contractor)).json();
    expect(seen.option.base_monthly_zar).toBe(other.option.base_monthly_zar);
    expect(seen.fingerprint).not.toBe(other.fingerprint);
    for (const change of [
      {},
      { fingerprint: undefined },
      { payroll: weekly.payroll, email: 'someone@example.test' },
      { payroll: weekly.payroll, legalName: 'Another (Pty) Ltd' },
      { payroll: weekly.payroll, personalNote: 'Hello' },
    ]) {
      expect((await send({ ...contractor, fingerprint: seen.fingerprint, ...change })).status).toBe(409);
    }
    // A price-list change in between counts too.
    priceShift = 10;
    expect((await send({ ...weekly, fingerprint: seen.fingerprint })).status).toBe(409);
    expect(inserted()).toBeUndefined();
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('an unclear VAT answer stops it (B10)', async () => {
    const vat = (over: Row) => preview({ ...contractor, accounting: { ...contractor.accounting, ...over } });
    for (const over of [
      { submitsVat: undefined },
      { submitsVat: false },
      { vatRegistered: false, submitsVat: undefined },
      { vatRegistered: false, submitsVat: undefined, mustRegisterVat: true },
    ]) {
      expect((await vat(over)).status).toBe(422);
    }
    expect((await vat({ vatRegistered: false, submitsVat: undefined, mustRegisterVat: false })).status).toBe(200);
  });

  const sibling = (over: Row) => ({
    id: OPEN_ID,
    status: 'viewed',
    ref_number: 'FT-2027010001',
    expires_at: '2027-02-10T21:59:59.999Z',
    signed_at: null,
    replaces_legacy_ref: ' el2024/017 ',
    ...over,
  });

  it('a signed renewal for the same letter refuses a second, however it was typed (B5)', async () => {
    others = [sibling({ status: 'signed', signed_at: '2027-01-20T08:00:00Z' })];
    expect((await preview(contractor)).status).toBe(409);
    expect((await send(contractor)).status).toBe(409);
    expect(inserted()).toBeUndefined();
  });

  it('an open one refuses it too, unless it is named to be withdrawn', async () => {
    others = [sibling({})];
    const p = await (await preview(contractor)).json();
    expect(p.open).toEqual({ id: OPEN_ID, refNumber: 'FT-2027010001' });
    expect((await send({ ...contractor, fingerprint: p.fingerprint })).status).toBe(409);
    expect(inserted()).toBeUndefined();
    const res = await send({ ...contractor, fingerprint: p.fingerprint, withdraw: OPEN_ID });
    expect(await res.json()).toMatchObject({ ok: true, withdrawn: true });
    expect(rows.find((r) => r.op === 'update')!.payload).toEqual({ status: 'superseded' });
  });

  it('expired or withdrawn ones, and other clients’, do not count', async () => {
    others = [
      sibling({ expires_at: '2027-01-20T21:59:59.999Z' }),
      sibling({ status: 'superseded' }),
      sibling({ replaces_legacy_ref: 'EL 2024/018' }),
    ];
    expect((await (await preview(contractor)).json()).open).toBeNull();
  });
});

describe('the renewal email', () => {
  it('reads as approved, and a retry builds the same one after a price change', async () => {
    const { stored } = await issue({ ...contractor, personalNote: 'See you in March.' });
    const first = emailed('proposal.created_client');
    const text = plain(first.html);
    expect(first.subject).toBe(`Your updated Capucor plan (${REF})`);
    for (const part of [
      "Hi Thandi, here's your updated plan",
      "It's time for your plan review. We now build each package from the parts a business uses, so you can see what you pay for. Here is your updated plan for Example Trading .",
      'Finance Team Subscription A month Accounting and tax, with a monthly business review R 2 560',
      'Payroll for 10 employees, paid every month and every week R 1 170 Personal tax returns for 2 people R 150',
      'Total monthly charge R 7 280',
      'You pay R 4 800 a month now. Change: R 2 480 more.',
      'Please sign by 19 February 2027 . Your new plan and fee then start on 1 March 2027 . Until then, your current plan and fee stay as they are.',
      "Want to change something, or not ready to sign? Reply to this email and we'll talk it through.",
      'See you in March.',
    ]) {
      expect(text).toContain(part);
    }
    expect(text.match(/Accept and sign/g)).toHaveLength(1);

    const retry = (event_type: string, recipient: string, over: Row = {}) =>
      buildDeliveryMessage(
        { source_type: 'proposal', source_id: NEW_ID, event_type, recipient, created_at: stored.sent_at },
        { one: async () => ({ ...stored, ...over }), request: vi.fn(), deliveryStatusAt: async () => 'accepted' },
        { marketingUrl: siteConfig.marketingUrl },
      );
    expect(await retry('proposal.created_client', 'thandi@example.test')).toEqual(first);
    expect(await retry('proposal.created_owner', 'owner@example.test')).toEqual(emailed('proposal.created_owner'));
    await expect(retry('proposal.created_client', 'thandi@example.test', { options: null })).rejects.toMatchObject({ code: 'options_damaged' });
  });

  it('payroll on its own has its own opening', async () => {
    await issue(payrollOnly);
    const text = plain(emailed('proposal.created_client').html);
    expect(text).toContain("It's time for your plan review. Here is your updated payroll plan for Example Trading . Payroll A month");
    expect(text).not.toContain('We now build');
  });

  it('a reduction reads as less', async () => {
    await issue(solo);
    expect(plain(emailed('proposal.created_client').html)).toMatch(/You pay R 1 500 a month now\. Change: R [\d ]+ less\./);
  });
});

// ── Signing, against the real function ──────────────────────────────────────

const migration = (f: string) => readFileSync(join(process.cwd(), 'supabase/migrations', f), 'utf8').replace(/\r\n/g, '\n');
const cut = (src: string, start: string, end: string) => {
  const i = src.indexOf(start);
  return src.slice(i, src.indexOf(end, i) + end.length);
};

describe('screen, signing, PDF and signed emails', () => {
  let db: PGlite;
  beforeAll(async () => {
    const base = migration('000_baseline_funnel.sql');
    db = new PGlite();
    await db.exec(`create role anon; create role authenticated; create role service_role;
      ${cut(base, 'create table public.proposals (', '\n);').replace(/references public\.(leads|client_orgs)\(id\) on delete set null/g, '')};
      ${cut(base, 'create table public.proposal_fulfilment (', '\n);').replace(/references public\.email_deliveries\(id\)/g, '')};
      ${cut(base, 'create or replace function public.commit_proposal_signature(', "same transaction.';")}`);
    for (const f of ['004_plan_reviews.sql', '005_engagement_letter_capture.sql', '006_sign_without_registered_address.sql', '008_one_step_signing.sql']) {
      await db.exec(migration(f));
    }
  }, 60_000);
  afterAll(() => db.close());

  /** Puts the stored row in Postgres and signs it through the real route. */
  async function sign(stored: Row, choice: Row, at = '2027-02-05T09:00:00Z') {
    vi.setSystemTime(new Date(at));
    const { id: _id, ref_number: _ref, ...row } = stored;
    const cols = Object.keys(row);
    const JSONB = new Set(['brackets', 'addons', 'options']);
    const values = cols.map((c) => (JSONB.has(c) ? JSON.stringify(row[c]) : row[c]));
    const token = `t${Math.random().toString(36).slice(2)}`.padEnd(32, 'x');
    values[cols.indexOf('token')] = token;
    const { rows: made } = await db.query<{ id: string }>(
      `insert into public.proposals (${cols.join(', ')}) values (${cols.map((c, i) => `$${i + 1}${JSONB.has(c) ? '::jsonb' : ''}`).join(', ')}) returning id`,
      values,
    );
    const read = async () =>
      (await db.query<Row>(
        `select *, to_char(effective_from, 'YYYY-MM-DD') as effective_from, total_charge_zar::float8 as total_charge_zar,
                previous_monthly_zar::float8 as previous_monthly_zar, signed_at::text as signed_at
           from public.proposals where id = $1`,
        [made[0]!.id],
      )).rows[0]!;
    vi.mocked(createSupabaseAdminClient).mockReturnValue({
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: await read(), error: null }) }) }) }),
      rpc: async (_name: string, a: Row) => {
        const keys = Object.keys(a);
        const out = await db.query<Row>(
          `select * from public.sign_proposal(${keys.map((k, i) => `${k} => $${i + 1}${k === 'p_addons' ? '::jsonb' : ''}`).join(', ')})`,
          keys.map((k) => (k === 'p_addons' ? JSON.stringify(a[k]) : a[k])),
        );
        return { data: out.rows, error: null };
      },
    } as never);
    const res = await signPost(
      makeJsonRequest('http://test/api/proposals/sign', {
        token,
        signatureName: 'Thandi Example',
        method: 'typed',
        imageDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        consentGiven: true,
        authorityConfirmed: true,
        ...choice,
      }),
    );
    return { status: res.status, row: await read() };
  }

  function pdf(row: Row) {
    const option = (row.options as BuiltOption[])[0]!;
    const lines = optionLineItems(option, row.addons as string[]);
    expect(lines.reduce((s, l) => s + l.price, 0)).toBe(row.total_charge_zar);
    const payload = buildSignedProposalPdfPayload(
      row as never,
      { services: [], brackets: [] } as never,
      { lineItems: lines, totalChargeZAR: Number(row.total_charge_zar) } as never,
      option,
    );
    return plain(payload.html);
  }

  function screen(stored: Row, step: string, renewal = true) {
    query = `step=${step}`;
    const option = (stored.options as BuiltOption[])[0]!;
    return plain(
      renderToStaticMarkup(
        createElement(ProposalSteps, {
          options: [{ option, fairUsage: [] }],
          header: {
            businessName: String(stored.business_name),
            firstName: 'Thandi',
            lastName: 'Example',
            refNumber: REF,
            sentAt: String(stored.sent_at),
            expiresAt: String(stored.expires_at),
            version: 1,
          },
          services: stored.services as string[],
          outOfScope: [],
          firstPayment: { date: '1 March 2027', note: null },
          token: 't'.repeat(32),
          defaultName: 'Thandi Example',
          letter: {
            firstName: 'Thandi',
            businessName: String(stored.business_name),
            note: null,
            staffIssued: renewal,
            renewal: renewal ? { startDate: '1 March 2027' } : null,
            built: { signBy: '19 February 2027', payrollOnly: option.built.accounting === null },
          },
          renewal: renewal ? { startDate: '1 March 2027' } : null,
          validUntil: '19 February 2027',
        } as never),
      ),
    );
  }

  it('R7 280 offered, R7 130 signed: every surface agrees, and the old fee stands until March', async () => {
    const { stored } = await issue(contractor);

    const review = screen(stored, 'review');
    for (const part of ['Finance Team Subscription', 'Built for Example Trading', 'R5m to R10m', 'Example Trading (Pty) Ltd', 'R 7 280', 'Catch-up work', 'How your payroll works']) {
      expect(review).toContain(part);
    }
    expect(screen(stored, 'welcome')).toContain(
      "If you sign by 19 February 2027, it starts on 1 March 2027. Until then, your current plan and fee stay as they are. We now build each package from the parts a business uses, so you can see what you pay for. This one is built for Example Trading.",
    );
    expect(screen(stored, 'welcome')).not.toContain('How we work');
    expect(screen(stored, 'extras')).toContain('Extras already switched on are in your price. Switch any on or off and your total changes. Prices are per month.');

    const { status, row } = await sign(stored, { tierSlug: 'custom', addons: [] });
    expect(status).toBe(200);
    expect(row).toMatchObject({
      status: 'signed',
      total_charge_zar: 7130,
      addons: [],
      terms_version: '2027.1',
      client_legal_name: 'Example Trading (Pty) Ltd',
      effective_from: '2027-03-01',
    });

    const client = plain(buildSignedClientMessage(row as never, 'AAAA').html);
    expect(client).toContain('Your package: Finance Team Subscription , R 7 130 a month.');
    expect(client).toContain('Your new fee of R 7 130 a month starts on 1 March 2027. Until then your current plan continues.');
    expect(client).toContain("Any discount we've agreed with you in writing still applies.");
    const owner = plain(buildSignedOwnerMessage(row as never, 'owner@example.test').html);
    expect(owner).toContain(
      "Update the recurring invoice in Xero from R 4 800 to R 7 130 a month, less any discount you've agreed in writing, from 1 March 2027.",
    );

    const doc = pdf(row);
    for (const part of [
      'Package: Finance Team Subscription Built for Example Trading',
      'Signed 5 February 2027 New services and fee start 1 March 2027',
      'Your new fee starts on 1 March 2027',
      'Accepted when you signed.',
      'Terms version 2027.1',
      'R 7 130',
      'Payroll and payslips for every pay run (paid every month and every week)',
    ]) {
      expect(doc).toContain(part);
    }
    expect(doc).not.toMatch(/First payment due|Personal tax returns for|Finance Team Subscription package/);
  });

  it('extras chosen while signing reach the price, the schedule and the duties', async () => {
    const { stored } = await issue(contractor);
    const { row } = await sign(stored, { tierSlug: 'custom', addons: ['priority-support', 'kpi-pulse', 'personal-tax:3'] });
    expect(row.total_charge_zar).toBe(7130 + 950 + 950 + 225);
    const doc = pdf(row);
    expect(doc).toContain('Reply on WhatsApp within the times in your schedule.');
    expect(doc).toContain('Personal tax returns for 3 people: one income tax return (ITR12) for each person, every year');
    expect(plain(buildSignedOwnerMessage(row as never, 'o@example.test').html)).toMatch(/Extras (?=.*Priority support)(?=.*Weekly KPI pulse).*Personal tax returns \(3 people\)/);
  });

  it('a yearly review (a reduction) signs at the lower total', async () => {
    const { stored } = await issue(solo);
    const { status, row } = await sign(stored, { tierSlug: 'custom', addons: [] });
    expect(status).toBe(200);
    expect(row.total_charge_zar).toBe(stored.monthly_total_zar);
    expect(Number(row.total_charge_zar)).toBeLessThan(1500);
    expect(row.client_legal_name).toBe('Sam Example');
    expect(pdf(row)).toContain('yearly business review');
  });

  it('payroll on its own signs at the R750 minimum', async () => {
    const { stored } = await issue(payrollOnly);
    const { status, row } = await sign(stored, { tierSlug: 'payroll-only', addons: [] });
    expect([status, row.total_charge_zar, row.tier_slug]).toEqual([200, 750, 'payroll-only']);
    expect(pdf(row)).not.toContain('Built for');
    expect(screen(stored, 'welcome')).not.toContain('We now build each package');
    expect(screen(stored, 'review')).toContain('Client Example Trading (Pty) Ltd');
    expect(screen(stored, 'review')).not.toContain('Built for');
  });

  it('a changed request is refused, and nothing is signed', async () => {
    const { stored } = await issue(contractor);
    for (const choice of [
      {},
      { tierSlug: 'custom' },
      { tierSlug: 'basic', addons: [] },
      { tierSlug: 'custom', addons: ['whatsapp-support'] },
      { tierSlug: 'custom', addons: ['personal-tax:1', 'personal-tax:2'] },
    ]) {
      const { status, row } = await sign(stored, choice);
      expect(status).toBeGreaterThanOrEqual(400);
      expect(row.status).toBe('sent');
    }
    expect(fulfilmentMock).not.toHaveBeenCalled();
  });

  it('a damaged package is refused before signing', async () => {
    const { stored } = await issue(contractor);
    const damaged = structuredClone(stored.options) as Row[];
    delete damaged[0]!.wording;
    const { status, row } = await sign({ ...stored, options: damaged }, { tierSlug: 'custom', addons: [] });
    expect([status, row.status]).toEqual([409, 'sent']);
  });

  it('signs until the last minute of the closing day, and not after', async () => {
    const { stored } = await issue(contractor);
    const choice = { tierSlug: 'custom', addons: [] };
    expect((await sign(stored, choice, '2027-02-19T21:59:00Z')).status).toBe(200);
    expect((await sign(stored, choice, '2027-02-19T22:00:00Z')).status).toBeGreaterThanOrEqual(400);
  });

  describe('a new client from the calculator', () => {
    const asked = (over: Row = {}) => {
      const { submitsVat: _s, ...accounting } = contractor.accounting;
      return {
        // What the website sells since 2026-12-31: daily books, and no question about pay cycles.
        accounting: { ...accounting, processing: 'daily' },
        payroll: { employeesOrdinal: 2010, frequencies: [] },
        prioritySupport: false,
        kpiPulse: false,
        personalTaxPeople: 2,
        firstName: 'Thandi',
        lastName: 'Example',
        email: 'thandi@example.test',
        businessName: 'Example Trading',
        website: '',
        ...over,
      };
    };
    async function ask(over: Row = {}) {
      rows = [];
      sendEmailMock.mockClear();
      mountAdmin();
      vi.setSystemTime(NOW);
      const res = await calculatorPost(makeJsonRequest('http://test/api/proposals', asked(over)));
      expect(res.status).toBe(200);
      return { id: NEW_ID, ref_number: REF, kind: 'new', ...inserted()! } as Row;
    }

    it('the email reads as approved, and a retry builds the same one after a price change', async () => {
      const stored = await ask();
      const first = emailed('proposal.created_client');
      expect(first.subject).toBe(`Your Capucor proposal (${REF}) is ready`);
      const text = plain(first.html);
      for (const part of [
        "Hi Thandi, here's your proposal",
        "Thanks for building your package for Example Trading . A summary of your Finance Team Subscription is below. Open your proposal to review the full details and sign online. There's no payment to get started.",
        'Finance Team Subscription A month Accounting and tax, with a monthly business review R 2 560',
        'Payroll for 10 employees R 1 170',
        // 7 280 with weekly books: R1 320 for daily instead of R500.
        'Total monthly charge R 8 100',
        'Your first payment is due on the 1st of the month after you sign: 1 February 2027 if you sign in January.',
        'Review your proposal and sign online. Valid until 5 February 2027.',
      ]) {
        expect(text).toContain(part);
      }
      expect(text).not.toMatch(/plan review|You pay|new plan/);

      priceShift = 100;
      for (const [event_type, recipient] of [
        ['proposal.created_client', 'thandi@example.test'],
        ['proposal.created_owner', 'owner@example.test'],
      ] as const) {
        const again = await buildDeliveryMessage(
          { source_type: 'proposal', source_id: NEW_ID, event_type, recipient, created_at: stored.sent_at },
          { one: async () => stored, request: vi.fn(), deliveryStatusAt: async () => 'accepted' },
          { marketingUrl: siteConfig.marketingUrl },
        );
        expect(again).toEqual(emailed(event_type));
      }
    });

    it('the proposal keeps a new client’s fee notes, first payment and "How we work"', async () => {
      const stored = await ask();
      expect(screen(stored, 'welcome', false)).toContain('How we work');
      const review = screen(stored, 'review', false);
      for (const part of [
        'First payment due: 1 March 2027',
        'Billed monthly in advance. Your first close runs in the following new month.',
        'Work for the 3 months before your plan starts is included, provided it would have been in scope then.',
        'If you trade in your own name, your own are included.',
      ]) {
        expect(review).toContain(part);
      }
      expect(review).not.toMatch(/current plan and fee|new fee starts/i);
      expect(screen(stored, 'sign', false)).toContain('First payment due');
      const extras = screen(stored, 'extras', false);
      expect(extras).toContain('If you trade in your own name, your own return is already in your package.');
      expect(extras).toContain('Weekly KPI pulse');
      expect(extras).toContain('Priority support');
    });

    it('signs, prints and confirms with nothing of the old packages', async () => {
      for (const over of [
        {},
        { payroll: null, personalTaxPeople: 0 },
        { accounting: null, personalTaxPeople: 0 },
      ]) {
        const stored = await ask(over);
        const email = plain(emailed('proposal.created_client').html);
        const owner = emailed('proposal.created_owner').text;
        const { status, row } = await sign(stored, { tierSlug: stored.tier_slug, addons: stored.addons }, '2027-02-01T09:00:00Z');
        expect(status).toBe(200);
        expect(row).toMatchObject({
          status: 'signed',
          kind: 'new',
          total_charge_zar: stored.total_charge_zar,
          client_legal_name: 'Example Trading',
          effective_from: null,
        });
        const signed = plain(buildSignedClientMessage(row as never).html);
        expect(signed).toContain('Book your onboarding call');
        const document = pdf(row);
        expect(document).toContain('First payment due: 1 March 2027');
        expect(document).toContain('subject to our identity checks');
        const all = [
          email,
          owner,
          signed,
          document,
          plain(buildSignedOwnerMessage(row as never, 'o@example.test').html),
          ...['welcome', 'extras', 'review', 'sign'].map((s) => screen(stored, s, false)),
        ].join('\n');
        expect(all).not.toMatch(/\b(Basic|Pro|Premium)\b|\bcustom\b|not-asked/i);
        expect(all).not.toMatch(/undefined|NaN|\[object|—/);
      }
    });

    it('from staff after a call: the same package, their own opening, no renewal fields', async () => {
      const { currentMonthlyZar: _f, effectiveFrom: _e, engagementRef: _r, ...client } = contractor;
      const { submitsVat: _s, ...accounting } = contractor.accounting;
      const call = { ...client, accounting, kind: 'new', personalNote: 'Good to meet you.' };
      const { stored } = await issue(call);
      expect(stored).toMatchObject({
        kind: 'new',
        tier_slug: 'custom',
        monthly_total_zar: 7280,
        effective_from: null,
        previous_monthly_zar: null,
        replaces_legacy_ref: null,
        issued_by: 'staff@example.test',
        expires_at: '2027-02-19T21:59:59.999Z',
      });
      const email = emailed('proposal.created_client');
      const text = plain(email.html);
      expect(text).toContain(
        "Thanks for speaking with us. Here is your proposal for Example Trading : a summary of your Finance Team Subscription is below. Open your proposal to review the full details and sign online. There's no payment to get started.",
      );
      expect(text).toContain('Good to meet you.');
      const again = await buildDeliveryMessage(
        { source_type: 'proposal', source_id: NEW_ID, event_type: 'proposal.created_client', recipient: 'thandi@example.test', created_at: stored.sent_at },
        { one: async () => stored, request: vi.fn(), deliveryStatusAt: async () => 'accepted' },
        { marketingUrl: siteConfig.marketingUrl },
      );
      expect(again).toEqual(email);
      const { status, row } = await sign(stored, { tierSlug: 'custom', addons: stored.addons }, '2027-02-01T09:00:00Z');
      expect(status).toBe(200);
      expect(pdf(row)).toContain('First payment due: 1 March 2027');

      mountAdmin(); // sign() swapped in the database
      for (const over of [
        { engagementRef: 'EL 1' },
        { currentMonthlyZar: 100 },
        { effectiveFrom: '2027-03-01' },
      ]) {
        expect((await preview({ ...call, ...over })).status, JSON.stringify(over)).toBe(422);
      }
      // One already out to the same address must be withdrawn by name, so a
      // send that looked failed can't go out twice.
      others = [{ id: OPEN_ID, status: 'sent', ref_number: 'FT-2027010001', expires_at: '2027-02-19T21:59:59.999Z', sent_at: '2027-01-29T08:00:00Z' }];
      const p = await (await preview(call)).json();
      expect(p.open).toEqual({ id: OPEN_ID, refNumber: 'FT-2027010001' });
      expect((await send({ ...call, fingerprint: p.fingerprint })).status).toBe(409);
      expect((await send({ ...call, fingerprint: p.fingerprint, withdraw: OPEN_ID })).status).toBe(200);
      // A renewal still needs all three.
      expect((await preview({ ...call, kind: 'review' })).status).toBe(422);
    });

    it('priority support can be added while signing, at its own price', async () => {
      const stored = await ask({ personalTaxPeople: 0 });
      const { status, row } = await sign(stored, { tierSlug: 'custom', addons: ['priority-support'] }, '2027-02-01T09:00:00Z');
      expect(status).toBe(200);
      expect(row.total_charge_zar).toBe(Number(stored.total_charge_zar) + 950);
      expect(pdf(row)).toContain('Messages before 15:00 get a reply the same business day');
    });

    it('a proposal sent while priority support was off never offers it', () => {
      expect(builtExtraTokens({ accounting: null, withoutPrioritySupport: true })).not.toContain('priority-support');
      expect(builtExtraTokens({ accounting: null })).toContain('priority-support');
    });
  });

  it('no built screen, email or PDF names Basic, Pro, Premium or "custom"', async () => {
    for (const body of [contractor, solo, payrollOnly]) {
      rows = [];
      sendEmailMock.mockClear();
      mountAdmin();
      vi.setSystemTime(NOW);
      const { stored } = await issue(body);
      const { row } = await sign(stored, { tierSlug: stored.tier_slug, addons: stored.addons });
      const all = [
        ...['welcome', 'extras', 'review', 'sign'].map((s) => screen(stored, s)),
        plain(emailed('proposal.created_client').html),
        emailed('proposal.created_owner').text,
        plain(buildRenewalReminderMessage('day7', stored as never, 'https://x.test').html),
        plain(buildSignedClientMessage(row as never).html),
        plain(buildSignedOwnerMessage(row as never, 'o@example.test').html),
        pdf(row),
      ].join('\n');
      expect(all).not.toMatch(/\b(Basic|Pro|Premium)\b|\bcustom\b/i);
      expect(all).not.toMatch(/undefined|NaN|\[object/);
      expect(all).not.toContain('—');
    }
  });
});
