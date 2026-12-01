-- ════════════════════════════════════════════════════════════════════════════
-- 009_plan_settings.sql — review cadence per client chain (M2)
-- ════════════════════════════════════════════════════════════════════════════
--
-- WHAT IT CHANGES
--   1. New table plan_settings, one row per client chain, keyed by
--      proposals.plan_root_id (008: the first proposal of the chain, carried
--      by every review that replaces it):
--        plan_root_id    uuid  primary key → proposals(id), on delete cascade
--        cadence         text  'annual' (default) | 'quarterly'
--        next_review_on  date  null = the default (see below)
--        updated_at      timestamptz
--        updated_by      text  staff email from Cloudflare Access
--      RLS on, no policies; service_role only (as plan_reviews, 004).
--   Nothing else is touched: no proposals column, function or existing row.
--
-- DEFAULTS LIVE IN CODE, NOT HERE (Zjak, 2026-12-01, PR 4 decision 6). With no
-- row, or next_review_on null, Plans in force shows: annual → 1 March of the
-- coming year; quarterly → 3 months after the plan was signed. A row is only
-- written when staff change the cadence or the date on internal.capucor.com.
--
-- WHY. Decision 2026-11-30 (proposal-journey): every client has an annual
-- review in one firm-wide round from 1 March, quarterly where selected. The
-- repo has no client entity, only proposal rows, and each signed review
-- supersedes the last; keying by plan_root_id lets the setting survive every
-- supersede while the signed rows stay unchanged.
--
-- ORDER. Apply BEFORE the code that reads plan_settings (web PR 4) deploys:
-- Plans in force reads it on every load. The live Worker never touches it.
-- Then on the dev box: npm run db:types.
--
-- Apply by hand in the Supabase SQL editor, as one run. An agent never applies a
-- production migration (docs/database.md). The statements are one transaction:
-- any failure rolls everything back.

-- ── PRE-FLIGHT (read-only; run each statement separately) ───────────────────
--
-- 1. The table does not exist yet; 008's plan_root_id does.
--
-- select to_regclass('public.plan_settings');
-- select count(*) from information_schema.columns
--  where table_schema = 'public' and table_name = 'proposals' and column_name = 'plan_root_id';
-- -- Expect NULL, then 1. Anything else: stop; the guard below aborts.

begin;

-- Run-once guard (and 008 must be in place).
do $$
begin
  if to_regclass('public.plan_settings') is not null then
    raise exception '009: public.plan_settings already exists; this migration has run.';
  end if;
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'proposals' and column_name = 'plan_root_id'
  ) then
    raise exception '009: proposals.plan_root_id is missing; apply 008 first.';
  end if;
end $$;

create table public.plan_settings (
  plan_root_id   uuid primary key references public.proposals(id) on delete cascade,
  cadence        text not null default 'annual',
  next_review_on date,
  updated_at     timestamptz not null default now(),
  updated_by     text,
  constraint plan_settings_cadence_check check (cadence in ('annual', 'quarterly')),
  constraint plan_settings_updated_by_check check (
    updated_by is null or (updated_by = btrim(updated_by) and char_length(updated_by) between 3 and 254)
  )
);

alter table public.plan_settings enable row level security;
revoke all on table public.plan_settings from public, anon, authenticated;
grant select, insert, update, delete on table public.plan_settings to service_role;

comment on table public.plan_settings is
  'Service-role-only review cadence per client chain, keyed by proposals.plan_root_id (survives every supersede). Edited on internal.capucor.com only. No row = annual, next review from the code default. 009.';
comment on column public.plan_settings.cadence is
  '''annual'' (every client, the 1 March round) or ''quarterly'' (selected clients, as well). 009.';
comment on column public.plan_settings.next_review_on is
  'Next review date set by staff; null = the code default (annual: 1 March of the coming year; quarterly: signed + 3 months). 009.';

-- Final guard: everything is in place.
do $$
begin
  if to_regclass('public.plan_settings') is null
     or not exists (
       select 1 from pg_class c
        where c.oid = 'public.plan_settings'::regclass and c.relrowsecurity
     ) then
    raise exception '009: not everything is in place; rolled back.';
  end if;
end $$;

commit;

-- ── VERIFY (read-only) ───────────────────────────────────────────────────────
--
-- 1. The table, empty, RLS on.
--
-- select count(*) from public.plan_settings;
-- select relrowsecurity from pg_class where oid = 'public.plan_settings'::regclass;
-- -- Expect 0, then true.
--
-- 2. service_role only.
--
-- select has_table_privilege('service_role', 'public.plan_settings', 'insert') as svc,
--        has_table_privilege('anon', 'public.plan_settings', 'select') as anon,
--        has_table_privilege('authenticated', 'public.plan_settings', 'select') as auth;
-- -- Expect true, false, false.
--
-- Then, on the dev box: `npm run db:types` (unset SUPABASE_ACCESS_TOKEN for the
-- command if it fails with Unauthorized). Expect plan_settings in
-- src/types/db.ts; commit it with web PR 4.
--
-- ── ROLL BACK ────────────────────────────────────────────────────────────────
-- Only after rolling the web code back to a version that does not read
-- plan_settings. It drops every cadence and review date staff have set
-- (count them first):
--
-- select count(*) from public.plan_settings;
--
-- Then, in one run:
--
-- begin;
-- drop table public.plan_settings;
-- commit;
