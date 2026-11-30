-- ════════════════════════════════════════════════════════════════════════════
-- 008_one_step_signing.sql — one-step signing, safeguards, options groundwork (M1)
-- ════════════════════════════════════════════════════════════════════════════
--
-- WHAT IT CHANGES
--   1. proposals gains nullable columns (no existing data is changed, except the
--      plan_root_id backfill in 3):
--        options          jsonb   the priced packages offered (1-3), frozen at
--                                 send. Written from PR 3; null on every row
--                                 before it (see "OPTIONS SHAPE" below).
--        recommended_tier text    the option staff marked "Recommended" (PR 4).
--        issued_by        text    staff email for a staff-issued proposal (PR 4);
--                                 null for the public calculator.
--        personal_note    text    optional note from staff to the prospect (PR 4).
--        verified_at      timestamptz  set by staff once onboarding has checked
--        verified_by      text         CIPC and identity. Unverified plans stay
--                                 out of the renewal round (PR 5).
--        plan_root_id     uuid    the first proposal of a client's chain: a new
--                                 proposal is its own root; a review copies its
--                                 predecessor's root. Keys plan_settings (M2).
--        voided_at        timestamptz  set with status 'void' by void_proposal:
--        voided_by        text         a spam or mistaken signature, kept as
--        void_reason      text         evidence.
--   2. status 'void': proposals_status_check is dropped and re-created with it,
--      plus a check that a void row states when, by whom and why.
--   3. plan_root_id: backfilled by walking supersedes_id back to the first row of
--      each chain; a BEFORE INSERT trigger fills it on every new row, so the
--      current insert code needs no change.
--   4. New RPC sign_proposal: the whole signature in ONE transaction, found by
--      the proposal token (no confirm email, no pending signature). See below.
--   5. New RPC void_proposal: voids a signed plan and re-instates the plan it
--      superseded, in one transaction.
--   Nothing is dropped. commit_proposal_signature and the pending_signature_* /
--   sign_confirm_* columns stay for the Worker that is live while this is
--   applied; they go in a later cleanup migration (M3).
--
-- sign_proposal(p_token, p_tier_slug, p_addons, p_signature_name,
--               p_signature_method, p_signature_image, p_signature_ip,
--               p_client_legal_name, p_terms_version, p_signed_at)
--   returns one row (proposal_id, outcome). outcome 'signed' means committed;
--   anything else is a refusal and NOTHING was written:
--     not_found | already_signed | not_signable | expired | invalid_choice |
--     plan_not_in_force
--   In order, it:
--     a. locks the proposal by token; refuses unless status is sent/viewed and
--        expires_at (if set) is not before p_signed_at;
--     b. validates the choice. options IS NULL (every row sent before PR 3):
--        p_tier_slug must equal tier_slug and p_addons must equal the stored
--        addons as a set; the stored fee stands. options set: p_tier_slug must
--        name one option, every add-on must be priced in that option, and the
--        fee is computed from the FROZEN snapshot, never from live brackets;
--     c. when supersedes_id is set, locks the old plan (new → old, as 004) and
--        refuses unless it is still in force (signed/active, not superseded);
--     d. rolls effective_from forward when signed on or after it (SA time; 004);
--     e. writes the chosen option, the signature, client_legal_name,
--        signer_authority_confirmed = true and terms_version (satisfying
--        proposals_signer_authority_complete_check, 005/006), clears any
--        pending signature and confirm token, carries verified_at/verified_by
--        and plan_root_id from the superseded plan, and sets 'signed';
--     f. supersedes the old plan;
--     g. inserts the proposal_fulfilment row (PDF → client email → owner email).
--
-- void_proposal(p_proposal_id, p_reason, p_voided_by, p_voided_at)
--   returns one row (proposal_id, outcome, reinstated_id). outcome 'void' means
--   committed; else not_found | not_voidable | superseded | reason_required.
--   Only a signed or active plan that nothing has superseded can be voided
--   (void the newer review first). If it superseded a plan, that plan goes back
--   to 'signed' with superseded_by_id cleared (its old status is not stored;
--   'signed' and 'active' both count as in force), so a client never silently
--   drops out of Plans in force.
--
-- OPTIONS SHAPE (PR 3 writes it; this RPC reads it). A JSON array of 1-3:
--   { "tier_slug": "growth",
--     "base_monthly_zar": 4250.00,          -- excl. add-ons, excl. VAT
--     "vat_rate": 0,                        -- 0 while not VAT-registered
--     "line_items": [ { "name": …, "bracket_label": …, "price_zar": … } ],
--     "addon_prices": { "dext": 250.00 } }  -- every add-on offered, this tier's price
--   monthly_total_zar = base_monthly_zar + Σ addon_prices[chosen];
--   vat_zar = round(monthly × vat_rate, 2); total = monthly + vat.
--
-- WHY. Decision 2026-11-30 (proposal-journey): signing must not wait for a link
-- emailed to the signer; there is no verification at signing and identity is
-- checked at onboarding. The safeguards that replace the confirm email:
-- the "Didn't sign this? Reply and we'll cancel it" line on the signed email,
-- verified_at (unverified plans stay out of the renewal round) and Void.
-- Zjak confirmed all three on 2026-11-30.
--
-- APPLIED 2026-11-30 by Zjak (verify 1, 2 and 4 checked; statuses: declined 1,
-- expired 32, signed 1, superseded 1).
--
-- ORDER. Apply BEFORE the code that calls sign_proposal (web PR 1) deploys. The
-- live Worker is unaffected: it still calls commit_proposal_signature (kept),
-- never writes the new columns, and every new row gets plan_root_id from the
-- trigger. Then on the dev box: npm run db:types.
--
-- Apply by hand in the Supabase SQL editor, as one run. An agent never applies a
-- production migration (docs/database.md). The statements are one transaction:
-- any failure rolls everything back.

-- ── PRE-FLIGHT (read-only; run each statement separately) ───────────────────
--
-- 1. The new columns and functions do not exist yet.
--
-- select column_name from information_schema.columns
--  where table_schema = 'public' and table_name = 'proposals'
--    and column_name in ('options', 'recommended_tier', 'issued_by', 'personal_note',
--                        'verified_at', 'verified_by', 'plan_root_id',
--                        'voided_at', 'voided_by', 'void_reason');
-- select to_regproc('public.sign_proposal'), to_regproc('public.void_proposal');
-- -- Expect 0 rows, then NULL, NULL. Anything else: stop; the guard below aborts.
--
-- 2. The status check is the one 008 replaces (no 'void' yet).
--
-- select pg_get_constraintdef(oid) from pg_constraint
--  where conname = 'proposals_status_check';
-- -- Expect one row listing sent, viewed, signed, paid, active, expired,
-- -- declined, superseded.
--
-- 3. No chain is circular (the backfill walks supersedes_id).
--
-- with recursive walk as (
--   select id, supersedes_id, array[id] as path from public.proposals
--   union all
--   select w.id, p.supersedes_id, w.path || p.id
--     from walk w join public.proposals p on p.id = w.supersedes_id
--    where not p.id = any(w.path)
-- )
-- select count(*) from walk w join public.proposals p on p.id = w.supersedes_id
--  where p.id = any(w.path);
-- -- Expect 0.
--
-- 4. Every proposal by status, and the chains on record (compare with verify 3).
--
-- select status, count(*) from public.proposals group by 1 order by 1;
-- select count(*) from public.proposals where supersedes_id is not null;
-- -- 2026-10-15: one superseded row on record (an old portal revision).

begin;

-- Run-once guard.
do $$
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'proposals'
       and column_name in ('options', 'verified_at', 'plan_root_id', 'void_reason')
  ) or to_regproc('public.sign_proposal') is not null
    or to_regproc('public.void_proposal') is not null then
    raise exception '008: a one-step signing column or function already exists; this migration has run.';
  end if;
end $$;

-- 1. New proposals columns.
alter table public.proposals
  add column options          jsonb,
  add column recommended_tier text,
  add column issued_by        text,
  add column personal_note    text,
  add column verified_at      timestamptz,
  add column verified_by      text,
  add column plan_root_id     uuid references public.proposals(id) on delete set null,
  add column voided_at        timestamptz,
  add column voided_by        text,
  add column void_reason      text;

alter table public.proposals
  add constraint proposals_options_shape_check check (
    options is null
    or (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 1 and 3)
  ),
  add constraint proposals_recommended_tier_check check (
    recommended_tier is null or recommended_tier = btrim(recommended_tier) and recommended_tier <> ''
  ),
  add constraint proposals_issued_by_check check (
    issued_by is null or (issued_by = btrim(issued_by) and char_length(issued_by) between 3 and 254)
  ),
  add constraint proposals_personal_note_check check (
    personal_note is null or char_length(personal_note) between 1 and 2000
  ),
  add constraint proposals_verified_check check (
    (verified_at is null) = (verified_by is null)
  ),
  add constraint proposals_verified_by_check check (
    verified_by is null or (verified_by = btrim(verified_by) and char_length(verified_by) between 3 and 254)
  ),
  add constraint proposals_void_reason_check check (
    void_reason is null
    or (void_reason = btrim(void_reason) and char_length(void_reason) between 3 and 500)
  ),
  add constraint proposals_voided_by_check check (
    voided_by is null or (voided_by = btrim(voided_by) and char_length(voided_by) between 3 and 254)
  );

-- 2. Status 'void', and a void row says when, by whom and why.
alter table public.proposals
  drop constraint proposals_status_check,
  add constraint proposals_status_check check (status in (
    'sent', 'viewed', 'signed', 'paid', 'active', 'expired', 'declined', 'superseded', 'void'
  )),
  add constraint proposals_void_complete_check check (
    status <> 'void'
    or (voided_at is not null and voided_by is not null and void_reason is not null)
  );

create index proposals_plan_root_id_idx on public.proposals (plan_root_id);

comment on column public.proposals.options is
  'Priced packages offered (1-3), frozen at send: [{tier_slug, base_monthly_zar, vat_rate, line_items, addon_prices}]. Null before PR 3: tier_slug is then the only option. sign_proposal prices from it, never from live brackets. 008.';
comment on column public.proposals.recommended_tier is
  'The option staff marked Recommended (internal builder). 008.';
comment on column public.proposals.issued_by is
  'Staff email that issued the proposal on internal.capucor.com; null for the public calculator. 008.';
comment on column public.proposals.personal_note is
  'Optional note from staff to the prospect, shown on the proposal. 008.';
comment on column public.proposals.verified_at is
  'Set by staff once onboarding has checked CIPC and identity (no verification at signing, decision 2026-11-30). Unverified plans stay out of the renewal round. sign_proposal carries it from the superseded plan. 008.';
comment on column public.proposals.verified_by is
  'Staff email that set verified_at. 008.';
comment on column public.proposals.plan_root_id is
  'First proposal of the client''s chain: a new proposal is its own root, a review copies its predecessor''s. Filled by trigger; backfilled by 008.';
comment on column public.proposals.void_reason is
  'Why staff voided this proposal (status void): a spam or mistaken signature. The row stays as evidence. 008.';

-- 3. plan_root_id: backfill, then fill on every insert.
with recursive chain as (
  select id, id as root_id
    from public.proposals
   where supersedes_id is null
  union all
  select p.id, c.root_id
    from public.proposals p
    join chain c on p.supersedes_id = c.id
)
update public.proposals p
   set plan_root_id = c.root_id
  from chain c
 where c.id = p.id;

-- A row whose supersedes_id points at a deleted row (FK set null keeps it null,
-- so none should exist) or that sits in a cycle (pre-flight 3) is its own root.
update public.proposals set plan_root_id = id where plan_root_id is null;

create or replace function public.proposals_set_plan_root()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.plan_root_id is null then
    if new.supersedes_id is not null then
      select coalesce(p.plan_root_id, p.id)
        into new.plan_root_id
        from public.proposals p
       where p.id = new.supersedes_id;
    end if;
    new.plan_root_id := coalesce(new.plan_root_id, new.id);
  end if;
  return new;
end;
$$;
revoke all on function public.proposals_set_plan_root() from public, anon, authenticated;

create trigger proposals_set_plan_root
  before insert on public.proposals
  for each row execute function public.proposals_set_plan_root();

-- 4. sign_proposal: the whole signature in one transaction.
create or replace function public.sign_proposal(
  p_token text,
  p_tier_slug text,
  p_addons jsonb,
  p_signature_name text,
  p_signature_method text,
  p_signature_image text,
  p_signature_ip text,
  p_client_legal_name text,
  p_terms_version text,
  p_signed_at timestamptz
)
returns table (proposal_id uuid, outcome text)
language plpgsql
set search_path = ''
as $$
declare
  v_proposal public.proposals%rowtype;
  v_old public.proposals%rowtype;
  v_option jsonb;
  v_addon text;
  v_monthly numeric(12,2);
  v_vat numeric(12,2);
  v_signed_date date;
  v_effective_from date;
begin
  select p.* into v_proposal
    from public.proposals p
   where p.token = p_token
   for update;

  if not found then
    return query select null::uuid, 'not_found'::text;
    return;
  end if;
  if v_proposal.status in ('signed', 'paid', 'active') then
    return query select v_proposal.id, 'already_signed'::text;
    return;
  end if;
  if v_proposal.status not in ('sent', 'viewed') then
    return query select v_proposal.id, 'not_signable'::text;
    return;
  end if;
  if v_proposal.expires_at is not null and v_proposal.expires_at < p_signed_at then
    return query select v_proposal.id, 'expired'::text;
    return;
  end if;

  -- The choice: a JSON array of distinct add-on slugs.
  if p_tier_slug is null
     or p_addons is null
     or jsonb_typeof(p_addons) <> 'array'
     or exists (select 1 from jsonb_array_elements(p_addons) e where jsonb_typeof(e) <> 'string')
     or (select count(*) from jsonb_array_elements_text(p_addons))
        <> (select count(distinct e) from jsonb_array_elements_text(p_addons) e) then
    return query select v_proposal.id, 'invalid_choice'::text;
    return;
  end if;

  if v_proposal.options is null then
    -- Sent before options existed: the stored package is the only option and
    -- its stored fee stands.
    if p_tier_slug <> v_proposal.tier_slug
       or exists (
         select e from jsonb_array_elements_text(p_addons) e
         except
         select e from jsonb_array_elements_text(coalesce(v_proposal.addons, '[]'::jsonb)) e
       )
       or exists (
         select e from jsonb_array_elements_text(coalesce(v_proposal.addons, '[]'::jsonb)) e
         except
         select e from jsonb_array_elements_text(p_addons) e
       ) then
      return query select v_proposal.id, 'invalid_choice'::text;
      return;
    end if;
    v_monthly := v_proposal.monthly_total_zar;
    v_vat := v_proposal.vat_zar;
  else
    select o into v_option
      from jsonb_array_elements(v_proposal.options) o
     where o->>'tier_slug' = p_tier_slug
     limit 1;
    if v_option is null
       or jsonb_typeof(v_option->'base_monthly_zar') <> 'number' then
      return query select v_proposal.id, 'invalid_choice'::text;
      return;
    end if;
    v_monthly := (v_option->>'base_monthly_zar')::numeric;
    for v_addon in select e from jsonb_array_elements_text(p_addons) e loop
      if jsonb_typeof(v_option->'addon_prices'->v_addon) is distinct from 'number' then
        return query select v_proposal.id, 'invalid_choice'::text;
        return;
      end if;
      v_monthly := v_monthly + (v_option->'addon_prices'->>v_addon)::numeric;
    end loop;
    v_vat := round(v_monthly * coalesce((v_option->>'vat_rate')::numeric, 0), 2);
  end if;

  -- 004: the plan this proposal replaces must still be in force. Locked after
  -- the new row (always new → old), so two reviews of one plan serialise.
  if v_proposal.supersedes_id is not null then
    select p.* into v_old
      from public.proposals p
     where p.id = v_proposal.supersedes_id
     for update;

    if not found
       or v_old.status not in ('signed', 'active')
       or v_old.superseded_by_id is not null then
      return query select v_proposal.id, 'plan_not_in_force'::text;
      return;
    end if;
  end if;

  -- 004: never back-dated. Signed on or after the start date → next 1st.
  v_signed_date := (p_signed_at at time zone 'Africa/Johannesburg')::date;
  v_effective_from := v_proposal.effective_from;
  if v_effective_from is not null and v_signed_date >= v_effective_from then
    v_effective_from := (date_trunc('month', v_signed_date::timestamp) + interval '1 month')::date;
  end if;

  update public.proposals
     set status = 'signed',
         signed_at = p_signed_at,
         effective_from = v_effective_from,
         tier_slug = p_tier_slug,
         addons = p_addons,
         monthly_total_zar = v_monthly,
         vat_zar = v_vat,
         total_charge_zar = v_monthly + v_vat,
         signature_name = p_signature_name,
         signature_method = p_signature_method,
         signature_image = p_signature_image,
         signature_ip = nullif(btrim(p_signature_ip), ''),  -- '' = unknown
         client_legal_name = p_client_legal_name,
         client_registration_number = null,
         client_registered_address = null,
         signer_authority_confirmed = true,
         terms_version = p_terms_version,
         pending_signature_name = null,
         pending_signature_method = null,
         pending_signature_image = null,
         pending_signature_ip = null,
         sign_confirm_token = null,
         sign_confirm_expires_at = null,
         -- A renewed client stays verified; a review keeps the client's chain.
         verified_at = coalesce(v_proposal.verified_at, v_old.verified_at),
         verified_by = case
                         when v_proposal.verified_at is not null then v_proposal.verified_by
                         else v_old.verified_by
                       end,
         plan_root_id = coalesce(v_old.plan_root_id, v_proposal.plan_root_id, v_proposal.id)
   where id = v_proposal.id;

  if v_proposal.supersedes_id is not null then
    update public.proposals
       set status = 'superseded',
           superseded_by_id = v_proposal.id
     where id = v_old.id;
  end if;

  insert into public.proposal_fulfilment (proposal_id, next_attempt_at)
  values (v_proposal.id, p_signed_at)
  on conflict on constraint proposal_fulfilment_pkey do nothing;

  return query select v_proposal.id, 'signed'::text;
end;
$$;
revoke all on function public.sign_proposal(text, text, jsonb, text, text, text, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.sign_proposal(text, text, jsonb, text, text, text, text, text, text, timestamptz)
  to service_role;
comment on function public.sign_proposal(text, text, jsonb, text, text, text, text, text, text, timestamptz) is
  'Service-role-only one-step signature (decision 2026-11-30): validates the choice against options (or the stored package when options is null), writes it with the signature, rolls effective_from forward, supersedes the replaced plan, carries verified_at and plan_root_id, and creates the fulfilment row, in one transaction. Returns (proposal_id, outcome). 008.';

-- 5. void_proposal: a spam or mistaken signature, kept as evidence.
create or replace function public.void_proposal(
  p_proposal_id uuid,
  p_reason text,
  p_voided_by text,
  p_voided_at timestamptz
)
returns table (proposal_id uuid, outcome text, reinstated_id uuid)
language plpgsql
set search_path = ''
as $$
declare
  v_proposal public.proposals%rowtype;
  v_reinstated uuid;
begin
  if p_reason is null or char_length(btrim(p_reason)) < 3
     or p_voided_by is null or char_length(btrim(p_voided_by)) < 3 then
    return query select p_proposal_id, 'reason_required'::text, null::uuid;
    return;
  end if;

  select p.* into v_proposal
    from public.proposals p
   where p.id = p_proposal_id
   for update;

  if not found then
    return query select p_proposal_id, 'not_found'::text, null::uuid;
    return;
  end if;
  if v_proposal.superseded_by_id is not null then
    return query select v_proposal.id, 'superseded'::text, null::uuid;
    return;
  end if;
  if v_proposal.status not in ('signed', 'active') then
    return query select v_proposal.id, 'not_voidable'::text, null::uuid;
    return;
  end if;

  update public.proposals
     set status = 'void',
         voided_at = p_voided_at,
         voided_by = btrim(p_voided_by),
         void_reason = btrim(p_reason)
   where id = v_proposal.id;

  -- Re-instate the plan this one superseded (locked new → old, as signing).
  if v_proposal.supersedes_id is not null then
    update public.proposals
       set status = 'signed',
           superseded_by_id = null
     where id = v_proposal.supersedes_id
       and status = 'superseded'
       and superseded_by_id = v_proposal.id
    returning id into v_reinstated;
  end if;

  return query select v_proposal.id, 'void'::text, v_reinstated;
end;
$$;
revoke all on function public.void_proposal(uuid, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.void_proposal(uuid, text, text, timestamptz)
  to service_role;
comment on function public.void_proposal(uuid, text, text, timestamptz) is
  'Service-role-only: voids a signed or active plan nothing has superseded, keeping the row as evidence, and re-instates the plan it superseded as signed, in one transaction. Returns (proposal_id, outcome, reinstated_id). 008.';

-- Final guard: everything is in place.
do $$
begin
  if to_regprocedure('public.sign_proposal(text,text,jsonb,text,text,text,text,text,text,timestamptz)') is null
     or to_regprocedure('public.void_proposal(uuid,text,text,timestamptz)') is null
     or to_regprocedure('public.commit_proposal_signature(uuid,text,timestamptz)') is null
     or exists (select 1 from public.proposals where plan_root_id is null)
     or not exists (
       select 1 from pg_constraint
        where conname = 'proposals_status_check'
          and pg_get_constraintdef(oid) like '%void%'
     ) then
    raise exception '008: not everything is in place; rolled back.';
  end if;
end $$;

commit;

-- ── VERIFY (read-only) ───────────────────────────────────────────────────────
--
-- 1. Ten new columns, all nullable.
--
-- select column_name, data_type, is_nullable
--   from information_schema.columns
--  where table_schema = 'public' and table_name = 'proposals'
--    and column_name in ('options', 'recommended_tier', 'issued_by', 'personal_note',
--                        'verified_at', 'verified_by', 'plan_root_id',
--                        'voided_at', 'voided_by', 'void_reason')
--  order by column_name;
-- -- Expect 10 rows, is_nullable YES.
--
-- 2. Every row has a root; chains share one.
--
-- select count(*) filter (where plan_root_id is null) as no_root,
--        count(*) filter (where plan_root_id = id) as own_root,
--        count(*) filter (where plan_root_id <> id) as in_a_chain
--   from public.proposals;
-- -- Expect no_root 0; in_a_chain = the supersedes_id count from pre-flight 4.
--
-- 3. Statuses unchanged (compare with pre-flight 4).
--
-- select status, count(*) from public.proposals group by 1 order by 1;
--
-- 4. Both functions are service-role only; the old one is still there.
--
-- select p.proname,
--        has_function_privilege('service_role', p.oid, 'execute') as svc_exec,
--        has_function_privilege('anon', p.oid, 'execute') as anon_exec,
--        has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
--   from pg_proc p
--  where p.oid in (
--    to_regprocedure('public.sign_proposal(text,text,jsonb,text,text,text,text,text,text,timestamptz)'),
--    to_regprocedure('public.void_proposal(uuid,text,text,timestamptz)'),
--    to_regprocedure('public.commit_proposal_signature(uuid,text,timestamptz)'));
-- -- Expect 3 rows: true, false, false.
--
-- Then, on the dev box: `npm run db:types` (unset SUPABASE_ACCESS_TOKEN for the
-- command if it fails with Unauthorized). Expect the ten new proposals columns
-- and the two functions in src/types/db.ts; commit it with web PR 1.
--
-- ── ROLL BACK ────────────────────────────────────────────────────────────────
-- Only after rolling the web code back to a version that does not call
-- sign_proposal, and only while no row is 'void' and no options are stored
-- (expect 0, then 0):
--
-- select count(*) from public.proposals where status = 'void';
-- select count(*) from public.proposals where options is not null;
--
-- Then, in one run:
--
-- begin;
-- drop function public.void_proposal(uuid, text, text, timestamptz);
-- drop function public.sign_proposal(text, text, jsonb, text, text, text, text, text, text, timestamptz);
-- drop trigger proposals_set_plan_root on public.proposals;
-- drop function public.proposals_set_plan_root();
-- drop index public.proposals_plan_root_id_idx;
-- alter table public.proposals
--   drop constraint proposals_void_complete_check,
--   drop constraint proposals_status_check,
--   add constraint proposals_status_check check (status in (
--     'sent', 'viewed', 'signed', 'paid', 'active', 'expired', 'declined', 'superseded'
--   )),
--   drop constraint proposals_options_shape_check,
--   drop constraint proposals_recommended_tier_check,
--   drop constraint proposals_issued_by_check,
--   drop constraint proposals_personal_note_check,
--   drop constraint proposals_verified_check,
--   drop constraint proposals_verified_by_check,
--   drop constraint proposals_void_reason_check,
--   drop constraint proposals_voided_by_check,
--   drop column options,
--   drop column recommended_tier,
--   drop column issued_by,
--   drop column personal_note,
--   drop column verified_at,
--   drop column verified_by,
--   drop column plan_root_id,
--   drop column voided_at,
--   drop column voided_by,
--   drop column void_reason;
-- commit;
--
-- ⚠️ The roll back DROPS funnel columns: tell Zjak, since capucor-os's
-- schema-drift check would need them in DROPPED_BY_CAPUCOR_WEBPAGE
-- (docs/database.md, "Links across the line").
