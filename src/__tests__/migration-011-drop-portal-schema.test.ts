/**
 * Migration 011 (the retired portal leaves the database) run against real
 * Postgres (PGlite, in-process), as 004 and 008 are.
 *
 * The fixture is the whole live funnel: 000_baseline_funnel.sql (minus its
 * never-apply tripwire) and 001-009 as they were applied. The portal's own
 * tables and functions are empty stand-ins named from 011's drop lists: their
 * definitions are not in this repo. Nothing here touches the live database.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterEach, describe, expect, it } from 'vitest';

const MIGRATIONS = join(process.cwd(), 'supabase', 'migrations');
const read = (f: string) => readFileSync(join(MIGRATIONS, f), 'utf8');
const m011 = read('011_drop_portal_schema.sql');

/** docs/database.md, "What this repo owns". */
const OWNED_TABLES = [
  'brackets', 'data_requests', 'email_deliveries', 'leads', 'plan_reviews', 'plan_settings',
  'proposal_fulfilment', 'proposal_ref_counters', 'proposals', 'services', 'testimonials', 'tiers',
];
const OWNED_FUNCTIONS = [
  'claim_proposal_fulfilment_stage', 'commit_proposal_signature', 'finish_proposal_fulfilment_stage',
  'next_proposal_ref', 'proposal_ref_for', 'proposals_set_plan_root', 'proposals_set_ref',
  'set_updated_at', 'sign_proposal', 'sync_proposal_fulfilment_email', 'void_proposal',
];

function between(start: string, end: string): string {
  const i = m011.indexOf(start);
  const j = m011.indexOf(end, i);
  if (i < 0 || j < 0) throw new Error(`011 block not found: ${start}`);
  return m011.slice(i + start.length, j);
}
const portalTables = [...between('\ndrop table\n', ';').matchAll(/public\.(\w+)/g)].map((m) => m[1]);
const portalFunctions = between('\ndrop function\n', ';')
  .split('\n')
  .map((l) => l.trim().replace(/,$/, ''));

const standIns = [
  ...portalTables.map((t) => `create table public.${t} (id uuid primary key default gen_random_uuid());`),
  ...portalFunctions.map((sig) => `create function ${sig} returns boolean language sql stable as 'select false';`),
].join('\n');

const funnel = [
  read('000_baseline_funnel.sql').replace(/do \$\$ begin\s+raise exception '000_baseline[\s\S]*?end \$\$;/, ''),
  ...readdirSync(MIGRATIONS).filter((f) => /^00[1-9]_/.test(f)).sort().map(read),
];

async function liveLikeDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text);
    create function auth.uid() returns uuid language sql stable as 'select null::uuid';
    insert into auth.users (email) select 'u' || g || '@example.test' from generate_series(1, 5) g;
    ${standIns}
  `);
  for (const sql of funnel) await db.exec(sql);
  await db.exec(`
    insert into public.client_orgs default values;
    insert into public.proposals (token, first_name, last_name, business_name, email, services, brackets,
                                  tier_slug, monthly_total_zar, vat_zar, total_charge_zar, status, client_org_id)
    select 'tok-1-xxxxxxxxxxxxxxxx', 'Test', 'Client', 'Biz', 'c@example.test', '{monthly-accounting}', '{}',
           'essentials', 1000, 0, 1000, 'sent', id from public.client_orgs;
  `);
  return db;
}

const names = async (db: PGlite, sql: string) =>
  (await db.query<{ n: string }>(sql)).rows.map((r) => r.n);
const tables = (db: PGlite) =>
  names(db, `select tablename::text as n from pg_tables where schemaname = 'public' order by 1`);
const functions = (db: PGlite) =>
  names(db, `select proname::text as n from pg_proc where pronamespace = 'public'::regnamespace order by 1`);

describe('migration 011: drop the portal schema', { timeout: 60_000 }, () => {
  let db: PGlite;
  afterEach(async () => {
    await db.close();
  });

  it('leaves exactly the owned tables and functions, no users, and a funnel that still signs', async () => {
    db = await liveLikeDb();
    await db.exec(m011);

    expect(await tables(db)).toEqual(OWNED_TABLES);
    expect(await functions(db)).toEqual(OWNED_FUNCTIONS);
    expect((await db.query('select 1 from auth.users')).rows).toHaveLength(0);

    // The proposal that pointed at a portal client is still there and can be signed.
    const signed = await db.query<{ outcome: string }>(
      `select * from public.sign_proposal('tok-1-xxxxxxxxxxxxxxxx', 'essentials', '[]'::jsonb, 'Test Client', 'typed',
         'data:image/png;base64,AA==', '10.0.0.1', 'Biz Legal', '2026.4', now())`,
    );
    expect(signed.rows[0].outcome).toBe('signed');
    expect((await db.query('select 1 from public.proposal_fulfilment')).rows).toHaveLength(1);

    // The public forms still write as anon.
    await db.exec(`grant insert on public.data_requests to anon; set role anon;
      insert into public.data_requests (email, request_type, token, token_expires_at)
      values ('t@example.test', 'access', 'req-1', now()); reset role;`);
  });

  it.each([
    ['a table it was not written against', 'create table public.surprise (id int)', /surprise/],
    ['a function it was not written against', `create function public.surprise() returns int language sql as 'select 1'`, /55 portal functions, found 56/],
    ['a sign-in user it was not written against', `insert into auth.users (email) values ('new@example.test')`, /found 6/],
    ['a kept object that needs a portal table', 'alter table public.leads add column org uuid references public.client_orgs(id)', /depend/],
  ])('changes nothing when it finds %s', async (_what, extra, error) => {
    db = await liveLikeDb();
    await db.exec(extra);
    const before = [await tables(db), await functions(db)];

    await expect(db.exec(m011)).rejects.toThrow(error);
    await db.exec('rollback');

    expect([await tables(db), await functions(db)]).toEqual(before);
    expect((await db.query('select 1 from public.proposals where client_org_id is not null')).rows).toHaveLength(1);
  });
});
