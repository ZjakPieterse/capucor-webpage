/**
 * The internal builder (proposal-journey PR 4, screens and copy approved by
 * Zjak 2026-12-01): preview and send on internal.capucor.com for a new
 * prospect, a legacy client and a review of a plan in force, the 21-day
 * expiry, the staff-issued email, the retry runner rebuilding it identically,
 * and the cadence settings. The Access gate itself is covered by
 * internal-host.test.ts and internal-routes-guarded.test.ts; plan_settings
 * against Postgres by migration-009-plan-settings.test.ts.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeJsonRequest } from './helpers/request';
import { siteConfig } from '@/config/site';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/internal/guard', () => ({ guardInternalApi: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: vi.fn() }));
const { sendEmailMock } = vi.hoisted(() => ({ sendEmailMock: vi.fn() }));
vi.mock('@/lib/email/sendEmail', () => ({ sendEmail: sendEmailMock }));

import { guardInternalApi } from '@/lib/internal/guard';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { POST as previewPost } from '@/app/api/internal-tools/proposals/preview/route';
import { POST as sendPost } from '@/app/api/internal-tools/proposals/send/route';
import { POST as settingsPost } from '@/app/api/internal-tools/plan-settings/route';
import { defaultNextReview } from '@/lib/internal/planSettings';
import { firstOfNextMonth } from '@/lib/internal/staffProposal';
import { buildDeliveryMessage } from '../../scripts/reconcile-deliveries.mjs';

const NEW_ID = '22222222-2222-4222-8222-222222222222';
const PLAN_ID = '33333333-3333-4333-8333-333333333333';
const OPEN_ID = '44444444-4444-4444-8444-444444444444';
const REF = 'FT-2026120042';
const OWNER = 'owner@example.test';
const STAFF = 'staff@example.test';
const CLIENT = 'client@example.test';
const NOW = new Date('2026-12-01T08:00:00Z');

const BRACKETS = [
  { service_slug: 'accounting', ordinal: 1, label: '0 – 1 Mil', basic_price: 725, pro_price: 950, premium_price: 1525 },
  { service_slug: 'bookkeeping', ordinal: 2, label: 'Up to 100', basic_price: 300, pro_price: 450, premium_price: 700 },
  { service_slug: 'payroll', ordinal: 3, label: 'Employees: 3', basic_price: 450, pro_price: 600, premium_price: 950 },
];

type Op = { table: string; op: string; payload: unknown; cols: string | null; filters: unknown[][] };
let ops: Op[];
let planInForce: Record<string, unknown> | null;
let openReview: { id: string; status: string } | null;
let settingsPlan: { id: string } | null;
let withdrawRows: { id: string }[];
let sameLetter: Record<string, unknown>[] = [];

function respond(st: Op) {
  if (st.table === 'brackets') return { data: BRACKETS, error: null };
  if (st.table === 'proposals' && st.op === 'select') {
    if (st.cols?.includes('monthly_total_zar')) return { data: planInForce, error: null };
    if (st.cols?.includes('replaces_legacy_ref')) return { data: sameLetter, error: null };
    if (st.cols === 'id, status') return { data: openReview, error: null };
    if (st.cols === 'ref_number') return { data: openReview ? { ref_number: 'FT-2026110007' } : null, error: null };
    if (st.cols === 'id') return { data: settingsPlan, error: null };
  }
  if (st.table === 'proposals' && st.op === 'insert') return { data: { id: NEW_ID, ref_number: REF }, error: null };
  if (st.table === 'proposals' && st.op === 'update' && st.cols === 'id') return { data: withdrawRows, error: null };
  return { data: null, error: null };
}

function chain(st: Op) {
  const c: Record<string, unknown> = {
    select: (cols: string) => ((st.cols = cols), c),
    eq: (...a: unknown[]) => (st.filters.push(['eq', ...a]), c),
    in: (...a: unknown[]) => (st.filters.push(['in', ...a]), c),
    is: (...a: unknown[]) => (st.filters.push(['is', ...a]), c),
    not: (...a: unknown[]) => (st.filters.push(['not', ...a]), c),
    limit: () => c,
    order: () => c,
    maybeSingle: async () => respond(st),
    single: async () => respond(st),
    then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(respond(st)).then(res, rej),
  };
  return c;
}

function mountAdmin() {
  const start = (table: string, op: string, payload: unknown = null) => {
    const st: Op = { table, op, payload, cols: null, filters: [] };
    ops.push(st);
    return chain(st);
  };
  vi.mocked(createSupabaseAdminClient).mockReturnValue({
    from: (table: string) => ({
      select: (cols: string) => {
        const c = start(table, 'select');
        return (c.select as (s: string) => unknown)(cols);
      },
      insert: (p: unknown) => start(table, 'insert', p),
      update: (p: unknown) => start(table, 'update', p),
      upsert: (p: unknown) => start(table, 'upsert', p),
    }),
  } as unknown as ReturnType<typeof createSupabaseAdminClient>);
}

const inserted = () => ops.find((o) => o.table === 'proposals' && o.op === 'insert')?.payload as Record<string, unknown>;
const sent = (event: string) => sendEmailMock.mock.calls.find((c) => c[0].eventType === event)?.[0];

const base = {
  mode: 'new',
  firstName: 'Pat',
  lastName: 'Patterson',
  businessName: 'Acme <Trading>',
  email: 'Client@Example.test',
  plan: 'accounting',
  brackets: { accounting: 1, bookkeeping: 2, payroll: 3 },
  needsPayroll: true,
  vatRegistered: true,
  addons: ['whatsapp-support'],
  tiers: ['basic', 'pro', 'premium'],
};

const send = (body: unknown) => sendPost(makeJsonRequest('http://internal/api/internal-tools/proposals/send', body));
const preview = (body: unknown) => previewPost(makeJsonRequest('http://internal/api/internal-tools/proposals/preview', body));

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  ops = [];
  planInForce = null;
  openReview = null;
  settingsPlan = { id: PLAN_ID };
  withdrawRows = [{ id: OPEN_ID }];
  sendEmailMock.mockResolvedValue({
    deliveryStatus: 'accepted',
    deliveryId: 'd1',
    providerId: 'p1',
    errorCode: null,
    errorMessage: null,
  });
  process.env.OWNER_NOTIFICATION_EMAIL = OWNER;
  vi.mocked(guardInternalApi).mockResolvedValue({ email: STAFF });
  mountAdmin();
});

describe('send: a new prospect from a phone call', () => {
  it('stops at the gate', async () => {
    vi.mocked(guardInternalApi).mockResolvedValueOnce(Response.json({ error: 'Forbidden' }, { status: 403 }));
    expect((await send(base)).status).toBe(403);
    expect(createSupabaseAdminClient).not.toHaveBeenCalled();
  });

  it('prices all three from the ladder, opens on Recommended, 21 days, no link returned', async () => {
    const res = await send({ ...base, recommendedTier: 'pro', personalNote: 'Good speaking to you.\nPro fits.' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, refNumber: REF, deliveryStatus: 'accepted', withdrawn: false });
    expect(JSON.stringify(body)).not.toMatch(/proposal\//);

    const row = inserted();
    expect(row).toMatchObject({
      kind: 'new',
      email: CLIENT,
      issued_by: STAFF,
      recommended_tier: 'pro',
      personal_note: 'Good speaking to you.\nPro fits.',
      tier_slug: 'pro',
      status: 'sent',
      supersedes_id: null,
      effective_from: null,
      ip_address: null,
      user_agent: null,
    });
    const days = (Date.parse(row.expires_at as string) - Date.parse(row.sent_at as string)) / 86_400_000;
    expect(days).toBe(21);
    const options = row.options as Record<string, unknown>[];
    expect(options.map((o) => o.tier_slug)).toEqual(['basic', 'pro', 'premium']);
    expect(options.find((o) => o.tier_slug === 'pro')).toMatchObject({ preselected: true, recommended: true });
    expect(options.find((o) => o.tier_slug === 'basic')?.preselected).toBeUndefined();
  });

  it('the client email is the approved staff wording, the note escaped and signed', async () => {
    await send({ ...base, recommendedTier: 'pro', personalNote: 'Good <b>speaking</b>\nPro fits.' });
    const msg = sent('proposal.created_client')!.message;
    expect(msg.to).toBe(CLIENT);
    expect(msg.subject).toBe(`Your Capucor proposal (${REF}) is ready`);
    expect(msg.html).toContain('Thanks for speaking with us. Here is your proposal for <strong>Acme &lt;Trading&gt;</strong>');
    expect(msg.html).toContain('three packages for your business');
    expect(msg.html).toContain('Good &lt;b&gt;speaking&lt;/b&gt;<br>Pro fits.');
    expect(msg.html).toContain('&mdash; Zjak Pieterse');
    expect(msg.html).toContain('(recommended)');
    expect(msg.html).not.toContain('your choice');
    expect(msg.html).toContain('Prices include the extras we discussed.');
    expect(msg.html).toContain('Valid until 22 December 2026.');
    expect(msg.html).toContain('>Accept and sign</a>');
    const owner = sent('proposal.created_owner')!.message;
    expect(owner.text).toContain('You sent a proposal from internal.capucor.com.');
    expect(owner.text).toContain('Package: Pro (recommended)');
  });

  it('a retried email is identical to the first send (client and owner)', async () => {
    await send({ ...base, recommendedTier: 'premium', personalNote: 'Note' });
    const stored: Record<string, unknown> = { id: NEW_ID, ref_number: REF, ...inserted() };
    const retry = (event_type: string, recipient: string) =>
      buildDeliveryMessage(
        { source_type: 'proposal', source_id: NEW_ID, event_type, recipient, created_at: stored.sent_at },
        {
          one: vi.fn(async () => stored),
          request: vi.fn(async () => BRACKETS),
          deliveryStatusAt: vi.fn(async () => 'accepted'),
        },
        { marketingUrl: siteConfig.marketingUrl },
      );
    expect(await retry('proposal.created_client', CLIENT)).toEqual(sent('proposal.created_client')!.message);
    expect(await retry('proposal.created_owner', OWNER)).toEqual(sent('proposal.created_owner')!.message);
  });

  it('no Recommended: the first package offered opens, with no badge', async () => {
    await send({ ...base, tiers: ['pro', 'premium'] });
    const row = inserted();
    const options = row.options as Record<string, unknown>[];
    expect(options.map((o) => o.tier_slug)).toEqual(['pro', 'premium']);
    expect(row.tier_slug).toBe('pro');
    expect(row.recommended_tier).toBeNull();
    expect(options.some((o) => o.recommended)).toBe(false);
    const html = sent('proposal.created_client')!.message.html as string;
    expect(html).toContain('two packages for your business');
    expect(html).not.toMatch(/\((recommended|your choice)\)/);
  });

  it('payroll only is one option', async () => {
    const res = await send({
      ...base,
      plan: 'payroll',
      brackets: { payroll: 3 },
      needsPayroll: undefined,
      vatRegistered: undefined,
      addons: [],
      tiers: [],
      recommendedTier: null,
    });
    expect(res.status).toBe(200);
    const row = inserted();
    expect((row.options as unknown[]).length).toBe(1);
    expect(row).toMatchObject({ tier_slug: 'payroll-only', services: ['payroll'], recommended_tier: null });
    expect(sent('proposal.created_client')!.message.html).toContain('a summary of your Payroll package is below');
  });

  it('refuses a Recommended package that is not offered, and no package at all', async () => {
    expect((await send({ ...base, tiers: ['basic'], recommendedTier: 'pro' })).status).toBe(422);
    expect((await send({ ...base, tiers: [] })).status).toBe(422);
    expect(inserted()).toBeUndefined();
    expect(sendEmailMock).not.toHaveBeenCalled();
  });
});

describe('send: a legacy client keyed in once', () => {
  const legacy = {
    ...base,
    mode: 'legacy',
    legacy: { currentTier: 'pro', currentMonthlyZar: 5800, engagementRef: 'EL-2023 Acme' },
  };

  it('marks the current package, records the old fee and letter, starts next month by default', async () => {
    expect((await send(legacy)).status).toBe(200);
    const row = inserted();
    expect(row).toMatchObject({
      kind: 'review',
      replaces_legacy_ref: 'EL-2023 Acme',
      previous_monthly_zar: 5800,
      effective_from: '2027-01-01',
      tier_slug: 'pro',
      supersedes_id: null,
    });
    const pro = (row.options as Record<string, unknown>[]).find((o) => o.tier_slug === 'pro');
    expect(pro).toMatchObject({ current: true, preselected: true });
    expect(sent('proposal.created_client')!.message.html).toContain('(your current package)');
  });

  it('refuses a second renewal for the same letter, open or signed (B5)', async () => {
    const row = { id: 'x', ref_number: 'FT-1', expires_at: null, replaces_legacy_ref: legacy.legacy.engagementRef.toLowerCase() };
    for (const other of [{ ...row, status: 'viewed', signed_at: null }, { ...row, status: 'signed', signed_at: '2026-11-01' }]) {
      sameLetter = [other];
      expect((await send(legacy)).status).toBe(409);
    }
    sameLetter = [];
    expect(inserted()).toBeUndefined();
  });

  it('a later start month is stated in the email; an earlier one is refused', async () => {
    await send({ ...legacy, effectiveFrom: '2027-03-01' });
    expect(inserted().effective_from).toBe('2027-03-01');
    expect(sent('proposal.created_client')!.message.html).toContain(
      'Your new fee starts on <strong>1 March 2027</strong>. Until then, your current plan and fee stay as they are.',
    );
    ops = [];
    expect((await send({ ...legacy, effectiveFrom: '2026-12-01' })).status).toBe(422);
    expect((await send({ ...legacy, effectiveFrom: '2027-13-01' })).status).toBe(422);
    expect((await send({ ...legacy, effectiveFrom: '2028-04-01' })).status).toBe(422);
    expect(inserted()).toBeUndefined();
  });

  it('"Other" marks no package as current', async () => {
    await send({ ...legacy, legacy: { ...legacy.legacy, currentTier: 'other' } });
    expect((inserted().options as Record<string, unknown>[]).some((o) => o.current)).toBe(false);
  });
});

describe('send: a review of a plan in force', () => {
  const review = { ...base, mode: 'review', reviewOf: PLAN_ID, effectiveFrom: '2027-03-01' };
  const plan = {
    id: PLAN_ID,
    ref_number: 'FT-2026100003',
    first_name: 'Pat',
    last_name: 'Patterson',
    business_name: 'Acme',
    email: CLIENT,
    services: ['accounting', 'bookkeeping'],
    brackets: { accounting: 1, bookkeeping: 2 },
    tier_slug: 'basic',
    addons: [],
    monthly_total_zar: 1025,
  };

  it('409 and nothing written when the plan is no longer in force', async () => {
    const res = await send(review);
    expect(res.status).toBe(409);
    expect(ops.filter((o) => o.op !== 'select')).toEqual([]);
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('409 and nothing sent when the open review is signed while sending', async () => {
    planInForce = plan;
    openReview = { id: OPEN_ID, status: 'sent' };
    withdrawRows = [];
    expect((await send(review)).status).toBe(409);
    expect(inserted()).toBeUndefined();
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('replaces the plan on signing, withdraws the review already out, logs the review', async () => {
    planInForce = plan;
    openReview = { id: OPEN_ID, status: 'viewed' };
    const res = await send(review);
    expect(res.status).toBe(200);
    expect((await res.json()).withdrawn).toBe(true);
    const row = inserted();
    expect(row).toMatchObject({ kind: 'review', supersedes_id: PLAN_ID, previous_monthly_zar: 1025, effective_from: '2027-03-01' });
    expect((row.options as Record<string, unknown>[]).find((o) => o.tier_slug === 'basic')).toMatchObject({ current: true });
    const updates = ops.filter((o) => o.table === 'proposals' && o.op === 'update');
    expect(updates[0]).toMatchObject({ payload: { status: 'superseded' } });
    expect(updates[0]!.filters).toEqual(expect.arrayContaining([['eq', 'id', OPEN_ID], ['eq', 'status', 'viewed']]));
    expect(updates[1]).toMatchObject({ payload: { superseded_by_id: NEW_ID } });
    const log = ops.find((o) => o.table === 'plan_reviews');
    expect(log?.payload).toEqual({ proposal_id: PLAN_ID, outcome: 'proposal_sent', new_proposal_id: NEW_ID });
  });
});

describe('preview', () => {
  it('renders the email and packages, writes nothing, sends nothing', async () => {
    const res = await preview({ ...base, recommendedTier: 'pro', personalNote: 'Hi' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.html).toContain('Thanks for speaking with us.');
    expect(body.to).toBe(CLIENT);
    expect(body.packages.map((p: { tierSlug: string }) => p.tierSlug)).toEqual(['basic', 'pro', 'premium']);
    expect(body.packages[1]).toMatchObject({ recommended: true, preselected: true });
    expect(ops.filter((o) => o.op !== 'select')).toEqual([]);
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('warns when a review is already out for the plan', async () => {
    planInForce = { id: PLAN_ID, tier_slug: 'basic', monthly_total_zar: 1025 };
    openReview = { id: OPEN_ID, status: 'sent' };
    const body = await (await preview({ ...base, mode: 'review', reviewOf: PLAN_ID })).json();
    expect(body.openReview).toBe('FT-2026110007');
  });
});

describe('plan settings', () => {
  const save = (body: unknown) => settingsPost(makeJsonRequest('http://internal/api/internal-tools/plan-settings', body));

  it('saves the cadence and date for the chain, by the Access email', async () => {
    const res = await save({ planRootId: PLAN_ID, cadence: 'quarterly', nextReviewOn: '2027-04-09' });
    expect(res.status).toBe(200);
    const up = ops.find((o) => o.op === 'upsert');
    expect(up?.payload).toMatchObject({
      plan_root_id: PLAN_ID,
      cadence: 'quarterly',
      next_review_on: '2027-04-09',
      updated_by: STAFF,
    });
  });

  it('409 when no plan in that chain is in force; 422 on a bad cadence', async () => {
    settingsPlan = null;
    expect((await save({ planRootId: PLAN_ID, cadence: 'annual', nextReviewOn: null })).status).toBe(409);
    expect((await save({ planRootId: PLAN_ID, cadence: 'monthly', nextReviewOn: null })).status).toBe(422);
    expect(ops.some((o) => o.op === 'upsert')).toBe(false);
  });

  it('defaults: annual → the next 1 March; quarterly → signed + 3 months', () => {
    expect(defaultNextReview('annual', null, new Date('2026-12-01T08:00:00Z'))).toBe('2027-03-01');
    expect(defaultNextReview('annual', null, new Date('2027-02-10T08:00:00Z'))).toBe('2027-03-01');
    expect(defaultNextReview('annual', null, new Date('2027-03-01T08:00:00Z'))).toBe('2028-03-01');
    expect(defaultNextReview('quarterly', '2027-01-09T10:00:00Z', NOW)).toBe('2027-04-09');
    expect(defaultNextReview('quarterly', null, NOW)).toBeNull();
  });

  it('firstOfNextMonth is on the SA calendar', () => {
    expect(firstOfNextMonth(new Date('2026-12-31T22:30:00Z'))).toBe('2027-02-01');
    expect(firstOfNextMonth(new Date('2026-12-31T21:30:00Z'))).toBe('2027-01-01');
  });
});

// Renewals (proposal-journey PR 5, approved as drawn by Zjak 2026-12-01).
describe('renewal email: "Your updated plan"', () => {
  const legacy = {
    ...base,
    mode: 'legacy',
    legacy: { currentTier: 'pro', currentMonthlyZar: 5800, engagementRef: 'EL-2023 Acme' },
    effectiveFrom: '2027-03-01',
  };

  it('says updated plan, states today’s fee once and each package’s change, and the start date', async () => {
    expect((await send(legacy)).status).toBe(200);
    const msg = sent('proposal.created_client')!.message;
    expect(msg.subject).toBe(`Your updated Capucor plan (${REF})`);
    const html = msg.html as string;
    expect(html).toContain('here&rsquo;s your updated plan</h1>');
    expect(html).toContain('It&rsquo;s time for your plan review.');
    expect(html).toContain(', with your current package marked.');
    expect(html).not.toContain('Thanks for speaking with us');
    expect(html.match(/You pay R 5 800 a month now\./g)).toHaveLength(1);
    expect(html).toContain('From 1 March');
    expect(html).toMatch(/R [\d ]+ (more|less)|Same fee/);
    expect(html).toContain('Your new fee starts on <strong>1 March 2027</strong>. Until then, your current plan and fee stay as they are.');
    expect(html).toContain('Valid until 22 December 2026.');
    expect(html).not.toContain('Pick your package and sign online.');
    const owner = sent('proposal.created_owner')!.message;
    expect(owner.subject).toBe(`Renewal sent: Acme <Trading> (${REF})`);
    expect(owner.text).toContain('You sent a renewal from internal.capucor.com.');
    expect(owner.text).toContain('Current fee: R 5 800 a month');
    expect(owner.text).toContain('New fee starts: 1 March 2027');
  });

  it('"Other" package: no "current package marked", today’s fee still shown', async () => {
    await send({ ...legacy, legacy: { ...legacy.legacy, currentTier: 'other' } });
    const html = sent('proposal.created_client')!.message.html as string;
    expect(html).not.toContain('with your current package marked');
    expect(html).toContain('You pay R 5 800 a month now.');
  });

  it('a retried renewal email is identical to the first send (client and owner)', async () => {
    await send(legacy);
    const stored: Record<string, unknown> = { id: NEW_ID, ref_number: REF, ...inserted() };
    const retry = (event_type: string, recipient: string) =>
      buildDeliveryMessage(
        { source_type: 'proposal', source_id: NEW_ID, event_type, recipient, created_at: stored.sent_at },
        {
          one: vi.fn(async () => stored),
          request: vi.fn(async () => BRACKETS),
          deliveryStatusAt: vi.fn(async () => 'accepted'),
        },
        { marketingUrl: siteConfig.marketingUrl },
      );
    expect(await retry('proposal.created_client', CLIENT)).toEqual(sent('proposal.created_client')!.message);
    expect(await retry('proposal.created_owner', OWNER)).toEqual(sent('proposal.created_owner')!.message);
  });

  it('a new-prospect proposal keeps its own wording', async () => {
    await send(base);
    const msg = sent('proposal.created_client')!.message;
    expect(msg.subject).toBe(`Your Capucor proposal (${REF}) is ready`);
    expect(msg.html).not.toContain('updated plan');
    expect(msg.html).not.toContain('a month now');
  });
});
