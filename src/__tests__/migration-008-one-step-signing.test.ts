/**
 * Migration 008 (one-step signing, M1) run against real Postgres (PGlite,
 * in-process), as 004 is.
 *
 * The fixture is cut from 000_baseline_funnel.sql (the live proposals and
 * proposal_fulfilment tables and commit_proposal_signature), then 004, 005 and
 * 006 are applied as they were in production, then 008 exactly as Zjak will
 * paste it. Nothing here touches the live database.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BUILT_PACKAGE_TIER } from '@/config/packageParts';
import { priceBuiltPackage } from '@/lib/packagePricing';
import { addonPricesFor, normaliseChosenAddons, optionLineItems, optionMonthly, type ProposalOption } from '@/lib/proposalOptions';

const MIGRATIONS = join(process.cwd(), 'supabase', 'migrations');
const read = (f: string) => readFileSync(join(MIGRATIONS, f), 'utf8');
const baseline = read('000_baseline_funnel.sql');
const m004 = read('004_plan_reviews.sql');
const m005 = read('005_engagement_letter_capture.sql');
const m006 = read('006_sign_without_registered_address.sql');
const m008 = read('008_one_step_signing.sql');

function cut(src: string, start: string, end: string): string {
  const i = src.indexOf(start);
  const j = src.indexOf(end, i);
  if (i < 0 || j < 0) throw new Error(`baseline block not found: ${start}`);
  return src.slice(i, j + end.length);
}

const proposalsTable = cut(baseline, 'create table public.proposals (', '\n);').replace(
  /references public\.(leads|client_orgs)\(id\) on delete set null/g,
  '',
);
const fulfilmentTable = cut(baseline, 'create table public.proposal_fulfilment (', '\n);').replace(
  /references public\.email_deliveries\(id\)/g,
  '',
);
const signFn000 = cut(
  baseline,
  'create or replace function public.commit_proposal_signature(',
  "same transaction.';",
);

const FIXTURE = `
  create role anon; create role authenticated; create role service_role;
  ${proposalsTable};
  ${fulfilmentTable};
  ${signFn000}
`;

/** The ROLL BACK block, uncommented. */
function rollbackSql(): string {
  const lines = m008.slice(m008.indexOf('── ROLL BACK')).split('\n').slice(1);
  const all = lines.filter((l) => l.startsWith('-- ')).map((l) => l.slice(3));
  const begin = all.indexOf('begin;');
  return all.slice(begin, all.indexOf('commit;', begin) + 1).join('\n');
}

type Row = Record<string, unknown>;

let seq = 0;
async function insertProposal(db: PGlite, over: Row = {}): Promise<string> {
  seq += 1;
  const row: Row = {
    token: `tok-${seq}-xxxxxxxxxxxxxxxx`,
    first_name: 'Test',
    last_name: 'Client',
    business_name: `Biz ${seq}`,
    email: `c${seq}@example.test`,
    services: '{monthly-accounting}',
    brackets: '{}',
    tier_slug: 'essentials',
    monthly_total_zar: 1000,
    vat_zar: 0,
    total_charge_zar: 1000,
    status: 'sent',
    ...(over.kind === 'review' && !('effective_from' in over) ? { effective_from: '2026-12-01' } : {}),
    ...over,
  };
  const cols = Object.keys(row);
  const res = await db.query<{ id: string }>(
    `insert into public.proposals (${cols.join(', ')})
     values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
    Object.values(row),
  );
  return res.rows[0].id;
}

async function tokenOf(db: PGlite, id: string): Promise<string> {
  return (await db.query<{ token: string }>('select token from public.proposals where id = $1', [id])).rows[0]
    .token;
}

interface SignArgs {
  tier?: string;
  addons?: unknown;
  at?: string;
  name?: string;
}

async function sign(db: PGlite, id: string, a: SignArgs = {}): Promise<string> {
  const res = await db.query<{ outcome: string }>(
    `select * from public.sign_proposal($1, $2, $3::jsonb, $4, 'typed', 'data:image/png;base64,AA==',
                                        '10.0.0.1', $5, '2026.4', $6)`,
    [
      await tokenOf(db, id),
      a.tier ?? 'essentials',
      JSON.stringify(a.addons ?? []),
      a.name ?? 'Test Client',
      'Biz Legal',
      a.at ?? '2026-12-10T09:00:00Z',
    ],
  );
  return res.rows[0].outcome;
}

async function voidIt(db: PGlite, id: string, reason = 'Spam signature'): Promise<Row> {
  const res = await db.query<Row>(
    `select * from public.void_proposal($1, $2, 'zjak@example.test', '2026-12-11T09:00:00Z')`,
    [id, reason],
  );
  return res.rows[0];
}

async function get(db: PGlite, id: string): Promise<Row> {
  const res = await db.query<Row>(
    `select status, superseded_by_id, supersedes_id, signed_at, tier_slug, addons,
            monthly_total_zar::float8 as monthly, vat_zar::float8 as vat,
            total_charge_zar::float8 as total, signature_name, signer_authority_confirmed,
            client_legal_name, terms_version, pending_signature_name, sign_confirm_token,
            verified_at, verified_by, plan_root_id, void_reason, voided_by,
            to_char(effective_from, 'YYYY-MM-DD') as effective_from
       from public.proposals where id = $1`,
    [id],
  );
  return res.rows[0];
}

const fulfilmentCount = async (db: PGlite, id: string) =>
  (await db.query('select 1 from public.proposal_fulfilment where proposal_id = $1', [id])).rows.length;

const OPTIONS = [
  {
    tier_slug: 'essentials',
    base_monthly_zar: 2000,
    vat_rate: 0,
    line_items: [],
    addon_prices: { dext: 150 },
  },
  {
    tier_slug: 'growth',
    base_monthly_zar: 3500,
    vat_rate: 0,
    line_items: [],
    addon_prices: { dext: 200, payroll: 400 },
  },
];

describe('migration 008: one-step signing', () => {
  let db: PGlite;
  let preExisting: { root: string; superseded: string; amended: string };

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(FIXTURE);
    await db.exec(m004);
    await db.exec(m005);
    await db.exec(m006);
    // Rows on record before 008: one chain (the old portal revision) and a
    // pending signature from the live two-step flow.
    const root = await insertProposal(db, { status: 'superseded' });
    const amended = await insertProposal(db, { status: 'signed', supersedes_id: root, version: 2 });
    await db.query('update public.proposals set superseded_by_id = $1 where id = $2', [amended, root]);
    preExisting = { root, superseded: root, amended };
    await db.exec(m008);
  });
  afterAll(async () => {
    await db.close();
  });
  beforeEach(async () => {
    await db.exec(`
      delete from public.plan_reviews; delete from public.proposal_fulfilment;
      delete from public.proposals where id not in ('${preExisting.root}', '${preExisting.amended}');
    `);
  });

  it('is run-once: a second apply aborts and changes nothing', async () => {
    await expect(db.exec(m008)).rejects.toThrow(/008: .* already exists/);
    await db.exec('rollback');
  });

  it('backfills plan_root_id by walking supersedes_id to the first row', async () => {
    expect((await get(db, preExisting.root)).plan_root_id).toBe(preExisting.root);
    expect((await get(db, preExisting.amended)).plan_root_id).toBe(preExisting.root);
  });

  it('fills plan_root_id on insert: own root, or the predecessor’s root for a review', async () => {
    const plan = await insertProposal(db, { status: 'signed' });
    expect((await get(db, plan)).plan_root_id).toBe(plan);
    const review = await insertProposal(db, { kind: 'review', supersedes_id: preExisting.amended });
    expect((await get(db, review)).plan_root_id).toBe(preExisting.root);
  });

  describe('sign_proposal, pre-M1 row (options IS NULL)', () => {
    it('signs in one call: signature, legal fields, fulfilment row, status signed', async () => {
      const id = await insertProposal(db, { status: 'viewed', addons: '["dext"]' });
      expect(await sign(db, id, { addons: ['dext'] })).toBe('signed');
      expect(await get(db, id)).toMatchObject({
        status: 'signed',
        tier_slug: 'essentials',
        addons: ['dext'],
        monthly: 1000,
        total: 1000,
        signature_name: 'Test Client',
        signer_authority_confirmed: true,
        client_legal_name: 'Biz Legal',
        terms_version: '2026.4',
        effective_from: null,
      });
      expect(await fulfilmentCount(db, id)).toBe(1);
    });

    it('clears a pending signature and confirm token left by the two-step flow', async () => {
      const id = await insertProposal(db, {
        sign_confirm_token: 'confirm-old',
        sign_confirm_expires_at: '2026-12-10T09:30:00Z',
        pending_signature_name: 'Someone',
        pending_signature_method: 'typed',
        pending_signature_image: 'data:image/png;base64,AA==',
      });
      expect(await sign(db, id)).toBe('signed');
      expect(await get(db, id)).toMatchObject({ pending_signature_name: null, sign_confirm_token: null });
    });

    it('refuses another package or other add-ons, and writes nothing', async () => {
      const id = await insertProposal(db, { addons: '["dext"]' });
      expect(await sign(db, id, { tier: 'growth', addons: ['dext'] })).toBe('invalid_choice');
      expect(await sign(db, id, { addons: [] })).toBe('invalid_choice');
      expect(await sign(db, id, { addons: ['dext', 'payroll'] })).toBe('invalid_choice');
      expect(await sign(db, id, { addons: ['dext', 'dext'] })).toBe('invalid_choice');
      expect(await sign(db, id, { addons: { dext: true } })).toBe('invalid_choice');
      expect(await get(db, id)).toMatchObject({ status: 'sent', signed_at: null });
      expect(await fulfilmentCount(db, id)).toBe(0);
    });

    it('accepts the stored add-ons in any order', async () => {
      const id = await insertProposal(db, { addons: '["dext","payroll"]' });
      expect(await sign(db, id, { addons: ['payroll', 'dext'] })).toBe('signed');
    });
  });

  describe('sign_proposal, options proposal (PR 3 shape)', () => {
    it('prices the chosen option and add-ons from the frozen snapshot', async () => {
      const id = await insertProposal(db, { options: JSON.stringify(OPTIONS), tier_slug: 'essentials' });
      // A live bracket change cannot reach it: the stored row says 1000, the
      // snapshot says 3500 + 400.
      expect(await sign(db, id, { tier: 'growth', addons: ['payroll'] })).toBe('signed');
      expect(await get(db, id)).toMatchObject({
        tier_slug: 'growth',
        addons: ['payroll'],
        monthly: 3900,
        vat: 0,
        total: 3900,
      });
    });

    it('applies the option’s VAT rate', async () => {
      const opts = [{ ...OPTIONS[0], vat_rate: 0.15 }];
      const id = await insertProposal(db, { options: JSON.stringify(opts) });
      expect(await sign(db, id, { addons: ['dext'] })).toBe('signed');
      expect(await get(db, id)).toMatchObject({ monthly: 2150, vat: 322.5, total: 2472.5 });
    });

    it('refuses a package or add-on not in the snapshot', async () => {
      const id = await insertProposal(db, { options: JSON.stringify(OPTIONS) });
      expect(await sign(db, id, { tier: 'premium' })).toBe('invalid_choice');
      expect(await sign(db, id, { tier: 'essentials', addons: ['payroll'] })).toBe('invalid_choice');
      expect((await get(db, id)).status).toBe('sent');
    });

    // The snapshot the app writes (lib/proposalOptions.ts) and the choice the
    // sign route sends, through the real RPC: the database total equals the
    // total the page showed (optionMonthly).
    it('signs the snapshot the app writes, at the total the page showed', async () => {
      const options: ProposalOption[] = ['basic', 'pro', 'premium'].map((tier, i) => ({
        tier_slug: tier,
        base_monthly_zar: [1175, 1550, 2475][i]!,
        vat_rate: 0,
        line_items: [],
        addon_prices: addonPricesFor(tier, ['not-vat-registered']),
        default_addons: ['not-vat-registered'],
        ...(tier === 'pro' && { preselected: true }),
      }));
      for (const [tier, picks] of [
        ['basic', ['whatsapp-support', 'personal-tax:3']],
        ['premium', ['category-tracking']],
      ] as const) {
        const option = options.find((o) => o.tier_slug === tier)!;
        const addons = normaliseChosenAddons(option, [...picks]);
        const id = await insertProposal(db, { options: JSON.stringify(options), tier_slug: 'pro' });
        expect(await sign(db, id, { tier, addons })).toBe('signed');
        expect(await get(db, id)).toMatchObject({ tier_slug: tier, addons, total: optionMonthly(option, addons) });
      }
    });
  });

  // A package built from parts (Zjak, 2026-12-28): the service parts, the
  // yearly-review reduction included, are the base; only add-ons can be left off.
  it('signs a package built from parts, with or without its add-ons', async () => {
    const priced = priceBuiltPackage(
      {
        accounting: {
          revenueOrdinal: 2002,
          transactionsOrdinal: 2004,
          vatRegistered: false,
          processing: 'weekly',
          review: 'yearly',
          xeroInvoicing: false,
          supplierManagement: true,
        },
        payroll: null,
        prioritySupport: true,
        kpiPulse: true,
        personalTaxPeople: 2,
      },
      [
        { service_slug: 'accounting', ordinal: 2002, basic_price: 1000, active: true },
        { service_slug: 'bookkeeping', ordinal: 2004, basic_price: 1350, active: true },
      ],
    );
    if (!priced.ok) throw new Error(priced.error);
    const option: ProposalOption = {
      tier_slug: BUILT_PACKAGE_TIER,
      base_monthly_zar: priced.baseMonthlyZAR,
      vat_rate: 0,
      line_items: [{ slug: 'services', name: 'Services', bracket_label: null, price_zar: priced.baseMonthlyZAR }],
      addon_prices: priced.addonPrices,
      default_addons: Object.keys(priced.addonPrices),
    };
    // 1000 - 400 + 1350 + 410 + 450 + 650 = 3460; add-ons 950 + 950 + 150.
    for (const [picks, total] of [
      [option.default_addons, 5510],
      [['kpi-pulse'], 4410],
      [[], 3460],
    ] as const) {
      // The path /api/proposals/sign takes, and the lines the PDF and emails show.
      const addons = normaliseChosenAddons(option, [...picks]);
      expect(addons).toHaveLength(picks.length);
      expect(optionLineItems(option, addons).reduce((sum, l) => sum + l.price, 0)).toBe(total);
      const id = await insertProposal(db, { options: JSON.stringify([option]), tier_slug: BUILT_PACKAGE_TIER });
      expect(await sign(db, id, { tier: BUILT_PACKAGE_TIER, addons })).toBe('signed');
      expect(await get(db, id)).toMatchObject({ tier_slug: 'custom', monthly: total, total });
    }
  });

  describe('sign_proposal refusals', () => {
    for (const status of ['signed', 'active', 'paid']) {
      it(`'${status}' → already_signed`, async () => {
        const id = await insertProposal(db, { status });
        expect(await sign(db, id)).toBe('already_signed');
      });
    }
    for (const status of ['expired', 'superseded', 'declined', 'void']) {
      it(`'${status}' → not_signable`, async () => {
        const extra =
          status === 'void'
            ? { voided_at: '2026-12-01T00:00:00Z', voided_by: 'zjak@example.test', void_reason: 'Spam' }
            : {};
        const id = await insertProposal(db, { status, ...extra });
        expect(await sign(db, id)).toBe('not_signable');
      });
    }
    it('past expires_at → expired', async () => {
      const id = await insertProposal(db, { expires_at: '2026-12-01T00:00:00Z' });
      expect(await sign(db, id)).toBe('expired');
      expect(await fulfilmentCount(db, id)).toBe(0);
    });
    it('unknown token → not_found', async () => {
      const res = await db.query<{ outcome: string }>(
        `select * from public.sign_proposal('nope', 'essentials', '[]', 'A B', 'typed', 'x', null, 'Biz', '2026.4', now())`,
      );
      expect(res.rows[0].outcome).toBe('not_found');
    });
  });

  describe('reviews: supersede, roll-forward, carry-over', () => {
    it('supersedes the old plan, rolls effective_from forward, carries verified_at and the root', async () => {
      const oldId = await insertProposal(db, {
        status: 'signed',
        verified_at: '2026-11-01T00:00:00Z',
        verified_by: 'zjak@example.test',
      });
      const newId = await insertProposal(db, {
        kind: 'review',
        supersedes_id: oldId,
        effective_from: '2026-12-01',
      });
      expect(await sign(db, newId, { at: '2026-12-05T09:00:00Z' })).toBe('signed');
      const row = await get(db, newId);
      expect(row).toMatchObject({
        status: 'signed',
        effective_from: '2027-01-01',
        verified_by: 'zjak@example.test',
        plan_root_id: oldId,
      });
      expect(row.verified_at).not.toBeNull();
      expect(await get(db, oldId)).toMatchObject({ status: 'superseded', superseded_by_id: newId });
    });

    it('a new client’s first signature stays unverified', async () => {
      const id = await insertProposal(db);
      expect(await sign(db, id)).toBe('signed');
      expect(await get(db, id)).toMatchObject({ verified_at: null, verified_by: null });
    });

    for (const oldStatus of ['superseded', 'expired', 'void']) {
      it(`refuses when the old plan is '${oldStatus}' → plan_not_in_force, nothing written`, async () => {
        const extra =
          oldStatus === 'void'
            ? { voided_at: '2026-12-01T00:00:00Z', voided_by: 'zjak@example.test', void_reason: 'Spam' }
            : {};
        const oldId = await insertProposal(db, { status: oldStatus, ...extra });
        const newId = await insertProposal(db, { kind: 'review', supersedes_id: oldId });
        expect(await sign(db, newId)).toBe('plan_not_in_force');
        expect(await get(db, newId)).toMatchObject({ status: 'sent', signed_at: null });
        expect(await fulfilmentCount(db, newId)).toBe(0);
      });
    }

    it('is atomic: if the fulfilment insert fails, neither row changes', async () => {
      const oldId = await insertProposal(db, { status: 'signed' });
      const newId = await insertProposal(db, { kind: 'review', supersedes_id: oldId });
      await db.exec(`
        create function public.fail_fulfilment() returns trigger language plpgsql
          as $$ begin raise exception 'boom'; end $$;
        create trigger fail_fulfilment before insert on public.proposal_fulfilment
          for each row execute function public.fail_fulfilment();
      `);
      try {
        await expect(sign(db, newId)).rejects.toThrow(/boom/);
      } finally {
        await db.exec('drop trigger fail_fulfilment on public.proposal_fulfilment; drop function public.fail_fulfilment();');
      }
      expect(await get(db, oldId)).toMatchObject({ status: 'signed', superseded_by_id: null });
      expect(await get(db, newId)).toMatchObject({ status: 'sent', signed_at: null });
    });
  });

  describe('void_proposal', () => {
    it('voids a signed plan and keeps the row as evidence', async () => {
      const id = await insertProposal(db);
      await sign(db, id);
      expect(await voidIt(db, id)).toMatchObject({ outcome: 'void', reinstated_id: null });
      expect(await get(db, id)).toMatchObject({
        status: 'void',
        void_reason: 'Spam signature',
        voided_by: 'zjak@example.test',
        signature_name: 'Test Client',
      });
    });

    it('voiding a signed review re-instates the plan it superseded', async () => {
      const oldId = await insertProposal(db, { status: 'active' });
      const newId = await insertProposal(db, { kind: 'review', supersedes_id: oldId });
      await sign(db, newId);
      expect(await voidIt(db, newId)).toMatchObject({ outcome: 'void', reinstated_id: oldId });
      expect(await get(db, oldId)).toMatchObject({ status: 'signed', superseded_by_id: null });
    });

    it('refuses a plan a newer review has superseded (void the newer one first)', async () => {
      const oldId = await insertProposal(db, { status: 'signed' });
      const newId = await insertProposal(db, { kind: 'review', supersedes_id: oldId });
      await sign(db, newId);
      expect((await voidIt(db, oldId)).outcome).toBe('superseded');
      expect((await get(db, oldId)).status).toBe('superseded');
    });

    it('refuses an unsigned proposal, an unknown id and a missing reason', async () => {
      const id = await insertProposal(db);
      expect((await voidIt(db, id)).outcome).toBe('not_voidable');
      expect((await voidIt(db, '00000000-0000-4000-8000-000000000000')).outcome).toBe('not_found');
      const signed = await insertProposal(db, { status: 'signed' });
      expect((await voidIt(db, signed, '  ')).outcome).toBe('reason_required');
      expect((await get(db, signed)).status).toBe('signed');
    });

    it('a void row must state when, by whom and why', async () => {
      await expect(insertProposal(db, { status: 'void' })).rejects.toThrow(/proposals_void_complete_check/);
    });
  });

  it('keeps the old two-step RPC working for the live Worker', async () => {
    const id = await insertProposal(db, {
      sign_confirm_token: 'confirm-live',
      sign_confirm_expires_at: '2099-01-01T00:00:00Z',
      pending_signature_name: 'Test Client',
      pending_signature_method: 'typed',
      pending_signature_image: 'data:image/png;base64,AA==',
    });
    const res = await db.query('select * from public.commit_proposal_signature($1, $2, $3)', [
      id,
      'confirm-live',
      '2026-12-10T09:00:00Z',
    ]);
    expect(res.rows).toHaveLength(1);
    expect((await get(db, id)).status).toBe('signed');
  });

  it('only service_role may execute the new functions', async () => {
    const res = await db.query<Row>(`
      select has_function_privilege('anon', p.oid, 'execute') as anon,
             has_function_privilege('authenticated', p.oid, 'execute') as auth,
             has_function_privilege('service_role', p.oid, 'execute') as svc
        from pg_proc p where p.proname in ('sign_proposal', 'void_proposal')`);
    expect(res.rows).toHaveLength(2);
    for (const r of res.rows) expect(r).toEqual({ anon: false, auth: false, svc: true });
  });

  it('rolls back cleanly while nothing is void and no options are stored', async () => {
    const fresh = new PGlite();
    try {
      await fresh.exec(FIXTURE);
      await fresh.exec(m004);
      await fresh.exec(m005);
      await fresh.exec(m006);
      await fresh.exec(m008);
      await fresh.exec(rollbackSql());
      const cols = await fresh.query(
        `select 1 from information_schema.columns
          where table_name = 'proposals' and column_name in ('options', 'verified_at', 'plan_root_id')`,
      );
      expect(cols.rows).toHaveLength(0);
      expect((await fresh.query(`select to_regproc('public.sign_proposal') as f`)).rows[0]).toEqual({ f: null });
      // And 008 applies again afterwards.
      await fresh.exec(m008);
    } finally {
      await fresh.close();
    }
  });
});
