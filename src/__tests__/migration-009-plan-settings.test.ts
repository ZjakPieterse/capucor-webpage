/**
 * Migration 009 (plan_settings, M2) run against real Postgres (PGlite,
 * in-process), as 008 is: the baseline proposals table, then 004, 005, 006 and
 * 008 as applied in production, then 009 exactly as Zjak will paste it.
 * Nothing here touches the live database.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const MIGRATIONS = join(process.cwd(), 'supabase', 'migrations');
const read = (f: string) => readFileSync(join(MIGRATIONS, f), 'utf8');
const baseline = read('000_baseline_funnel.sql');
const m009 = read('009_plan_settings.sql');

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
  const lines = m009.slice(m009.indexOf('── ROLL BACK')).split('\n').slice(1);
  const all = lines.filter((l) => l.startsWith('-- ')).map((l) => l.slice(3));
  const begin = all.indexOf('begin;');
  return all.slice(begin, all.indexOf('commit;', begin) + 1).join('\n');
}

let seq = 0;
async function insertProposal(db: PGlite, over: Record<string, unknown> = {}): Promise<string> {
  seq += 1;
  const row: Record<string, unknown> = {
    token: `tok-${seq}-xxxxxxxxxxxxxxxx`,
    first_name: 'Test',
    last_name: 'Client',
    business_name: `Biz ${seq}`,
    email: `c${seq}@example.test`,
    services: '{accounting}',
    brackets: '{}',
    tier_slug: 'basic',
    monthly_total_zar: 1000,
    vat_zar: 0,
    total_charge_zar: 1000,
    status: 'signed',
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

async function setup(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(FIXTURE);
  for (const f of [
    '004_plan_reviews.sql',
    '005_engagement_letter_capture.sql',
    '006_sign_without_registered_address.sql',
    '008_one_step_signing.sql',
  ]) {
    await db.exec(read(f));
  }
  return db;
}

describe('migration 009: plan_settings', () => {
  let db: PGlite;
  let root: string;

  beforeAll(async () => {
    db = await setup();
    root = await insertProposal(db);
    await db.exec(m009);
  }, 60_000);

  afterAll(async () => {
    await db?.close();
  });

  it('creates the table with RLS on and service_role-only grants', async () => {
    const rls = await db.query<{ relrowsecurity: boolean }>(
      `select relrowsecurity from pg_class where oid = 'public.plan_settings'::regclass`,
    );
    expect(rls.rows[0].relrowsecurity).toBe(true);
    const grants = await db.query<{ svc: boolean; anon: boolean; auth: boolean }>(
      `select has_table_privilege('service_role', 'public.plan_settings', 'insert') as svc,
              has_table_privilege('anon', 'public.plan_settings', 'select') as anon,
              has_table_privilege('authenticated', 'public.plan_settings', 'select') as auth`,
    );
    expect(grants.rows[0]).toEqual({ svc: true, anon: false, auth: false });
  });

  it('defaults to annual with no date', async () => {
    await db.query('insert into public.plan_settings (plan_root_id) values ($1)', [root]);
    const res = await db.query<{ cadence: string; next_review_on: string | null }>(
      'select cadence, next_review_on from public.plan_settings where plan_root_id = $1',
      [root],
    );
    expect(res.rows[0]).toEqual({ cadence: 'annual', next_review_on: null });
  });

  it('accepts quarterly and a date, refuses any other cadence or a blank editor', async () => {
    await db.query(
      `update public.plan_settings set cadence = 'quarterly', next_review_on = '2027-04-09',
              updated_by = 'zjak@example.test' where plan_root_id = $1`,
      [root],
    );
    await expect(
      db.query(`update public.plan_settings set cadence = 'monthly' where plan_root_id = $1`, [root]),
    ).rejects.toThrow(/plan_settings_cadence_check/);
    await expect(
      db.query(`update public.plan_settings set updated_by = ' x' where plan_root_id = $1`, [root]),
    ).rejects.toThrow(/plan_settings_updated_by_check/);
  });

  it('keys by a real proposal: an unknown root is refused, a deleted root takes its row with it', async () => {
    await expect(
      db.query('insert into public.plan_settings (plan_root_id) values ($1)', [
        '00000000-0000-0000-0000-000000000000',
      ]),
    ).rejects.toThrow(/foreign key/);
    const other = await insertProposal(db, { status: 'expired' });
    await db.query('insert into public.plan_settings (plan_root_id) values ($1)', [other]);
    await db.query('delete from public.proposals where id = $1', [other]);
    const left = await db.query('select 1 from public.plan_settings where plan_root_id = $1', [other]);
    expect(left.rows).toHaveLength(0);
  });

  it('a signed review keeps the chain root, so the setting follows the client', async () => {
    const review = await insertProposal(db, {
      status: 'sent',
      kind: 'review',
      supersedes_id: root,
      effective_from: '2027-03-01',
    });
    const r = await db.query<{ plan_root_id: string }>('select plan_root_id from public.proposals where id = $1', [
      review,
    ]);
    expect(r.rows[0].plan_root_id).toBe(root);
  });

  it('refuses to run twice', async () => {
    await expect(db.exec(m009)).rejects.toThrow(/009: public.plan_settings already exists/);
    // The editor rolls the failed run back; so does this.
    await db.exec('rollback;');
  });

  it('the roll back drops the table', async () => {
    await db.exec(rollbackSql());
    const t = await db.query<{ t: string | null }>(`select to_regclass('public.plan_settings')::text as t`);
    expect(t.rows[0].t).toBeNull();
  });
});

describe('migration 009: refuses without 008', () => {
  it('aborts when plan_root_id is missing', async () => {
    const db = new PGlite();
    await db.exec(FIXTURE);
    await expect(db.exec(m009)).rejects.toThrow(/apply 008 first/);
    await db.close();
  }, 60_000);
});
