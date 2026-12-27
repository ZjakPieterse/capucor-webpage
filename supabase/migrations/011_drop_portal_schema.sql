-- ════════════════════════════════════════════════════════════════════════════
-- 011_drop_portal_schema.sql — the retired client portal leaves the database
-- ════════════════════════════════════════════════════════════════════════════
--
-- WHAT IT CHANGES
--   Drops everything the capucor.app portal left in the shared Supabase project:
--     - on proposals: the internal_select_proposals policy and the unused
--       client_org_id column (with its foreign key and index);
--     - 54 portal tables, with their own policies, triggers and indexes;
--     - 55 portal functions;
--     - the 5 portal sign-in users in auth.users (identities and sessions cascade).
--   Keeps the 12 tables and 11 functions docs/database.md lists as owned here,
--   set_updated_at() included. The only stored value that goes from a kept table is
--   client_org_id, set on 14 of the 49 proposals and read by nothing. No kept row is
--   deleted, and no price, function or grant changes.
--
-- WHY. The portal was retired on 2026-12-22 and its Worker deleted on 2026-12-27.
-- Nothing on capucor.com reads any of this: there is no sign-in on this site, and
-- internal.capucor.com sits behind Cloudflare Access, not Supabase Auth.
--
-- HOW THE LISTS WERE BUILT. From the live catalogue (2026-12-27), minus the owned
-- objects. The first guard compares the database with these lists again and stops
-- if anything was added, removed or renamed since.
--
-- ⛔ BACKUP FIRST. This deletes data. Apply only straight after a green run of the
-- nightly backup job, started by hand.
--
-- Apply by hand in the Supabase SQL editor, as one run. An agent never applies a
-- production migration (docs/database.md). The statements are one transaction:
-- any failure rolls everything back.

-- ── PRE-FLIGHT (read-only; run each statement separately) ───────────────────
--
-- 1. Tables and functions in public.
--
-- select (select count(*) from pg_tables where schemaname = 'public') as tables,
--        (select count(*) from pg_proc where pronamespace = 'public'::regnamespace) as functions,
--        (select count(*) from auth.users) as users;
-- -- Expect 66, 66, 5.
--
-- 2. What hangs on proposals.client_org_id.
--
-- select pg_describe_object(classid, objid, objsubid)
--   from pg_depend
--  where refobjid = 'public.proposals'::regclass
--    and refobjsubid = (select attnum from pg_attribute
--                        where attrelid = 'public.proposals'::regclass and attname = 'client_org_id');
-- -- Expect the foreign key, its index and the internal_select_proposals policy only.
--
-- 3. Row counts to compare after the run.
--
-- select (select count(*) from public.leads) as leads,
--        (select count(*) from public.proposals) as proposals,
--        (select count(*) from public.proposal_fulfilment) as fulfilment,
--        (select count(*) from public.email_deliveries) as deliveries,
--        (select count(*) from public.brackets) as brackets,
--        (select count(*) from public.testimonials) as testimonials;

begin;

-- Fail rather than queue behind live traffic: proposals is locked for a moment.
set local lock_timeout = '5s';

-- Guard: the database must hold exactly the objects this file was written against.
do $$
declare
  v_keep_tables text[] := array[
    'brackets', 'data_requests', 'email_deliveries', 'leads', 'plan_reviews', 'plan_settings',
    'proposal_fulfilment', 'proposal_ref_counters', 'proposals', 'services', 'testimonials',
    'tiers'
  ];
  v_drop_tables text[] := array[
    'approvals', 'audit_events', 'change_records', 'client_entitlements',
    'client_manual_fact_keys', 'client_manual_facts', 'client_org_members', 'client_orgs',
    'client_owners', 'contact_email_org_claims', 'contact_emails', 'contact_phones',
    'contacts', 'digital_employee_capability_grants', 'digital_employees', 'entities',
    'entity_contacts', 'entity_ref_counters', 'entity_statutory_periods', 'financial_accounts',
    'gmail_sync_state', 'inbound_documents', 'inbound_messages', 'internal_users', 'invoices',
    'job_due_date_changes', 'jobs', 'karbon_tasks_cache', 'knowledge_override_targets',
    'knowledge_overrides', 'outbound_request_emails', 'people', 'practice_services',
    'request_cycles', 'request_item_matches', 'request_items', 'service_assignments',
    'service_slug_map', 'shop_orders', 'shop_products', 'staff_capabilities',
    'staff_client_grants', 'staff_role_capabilities', 'staff_roles', 'staff_todos',
    'subscriptions', 'tier_inclusions', 'work_allocations', 'work_blockers', 'work_events',
    'work_item_commitment_changes', 'work_items', 'work_tasks', 'xero_snapshot_cache'
  ];
  v_keep_functions text[] := array[
    'claim_proposal_fulfilment_stage', 'commit_proposal_signature',
    'finish_proposal_fulfilment_stage', 'next_proposal_ref', 'proposal_ref_for',
    'proposals_set_plan_root', 'proposals_set_ref', 'set_updated_at', 'sign_proposal',
    'sync_proposal_fulfilment_email', 'void_proposal'
  ];
  v_diff text;
  v_users int;
begin
  select string_agg(coalesce(l.t, e.t), ', ') into v_diff
    from (select tablename::text as t from pg_tables where schemaname = 'public') l
    full join (select unnest(v_keep_tables || v_drop_tables) as t) e on e.t = l.t
   where l.t is null or e.t is null;
  if v_diff is not null then
    raise exception '011: the tables in public are not the expected 66 (%); nothing changed.', v_diff;
  end if;

  -- The drops below name every portal function; this catches one they do not name.
  select count(*)::text into v_diff
    from pg_proc where pronamespace = 'public'::regnamespace
     and not (proname = any (v_keep_functions));
  if v_diff <> '55' then
    raise exception '011: expected 55 portal functions, found %; nothing changed.', v_diff;
  end if;

  select count(*) into v_users from auth.users;
  if v_users <> 5 then
    raise exception '011: expected 5 portal sign-in users, found %; nothing changed.', v_users;
  end if;
end $$;

-- 1. Cut the links from the sales funnel to the portal.
drop policy internal_select_proposals on public.proposals;
alter table public.proposals drop column client_org_id;

-- 2. The portal's tables, in one statement so they may refer to each other.
--    RESTRICT (the default): fails, and rolls back, if anything kept depends on one.
drop table
  public.approvals, public.audit_events, public.change_records, public.client_entitlements,
  public.client_manual_fact_keys, public.client_manual_facts, public.client_org_members,
  public.client_orgs, public.client_owners, public.contact_email_org_claims,
  public.contact_emails, public.contact_phones, public.contacts,
  public.digital_employee_capability_grants, public.digital_employees, public.entities,
  public.entity_contacts, public.entity_ref_counters, public.entity_statutory_periods,
  public.financial_accounts, public.gmail_sync_state, public.inbound_documents,
  public.inbound_messages, public.internal_users, public.invoices, public.job_due_date_changes,
  public.jobs, public.karbon_tasks_cache, public.knowledge_override_targets,
  public.knowledge_overrides, public.outbound_request_emails, public.people,
  public.practice_services, public.request_cycles, public.request_item_matches,
  public.request_items, public.service_assignments, public.service_slug_map,
  public.shop_orders, public.shop_products, public.staff_capabilities,
  public.staff_client_grants, public.staff_role_capabilities, public.staff_roles,
  public.staff_todos, public.subscriptions, public.tier_inclusions, public.work_allocations,
  public.work_blockers, public.work_events, public.work_item_commitment_changes,
  public.work_items, public.work_tasks, public.xero_snapshot_cache;

-- 3. The portal's functions. RESTRICT again.
drop function
  public.active_staff_managers(uuid),
  public.add_staff_member(text,text,text,text,text,boolean,text,uuid[],text),
  public.approvals_maintain_open_count(),
  public.approvals_reject_invalid_mutation(),
  public.bulk_add_service_assignments(text,text,text,jsonb),
  public.bulk_update_entities(text,text,text,jsonb),
  public.change_context(text,text),
  public.client_manual_facts_validate_value(),
  public.client_owners_set_org(),
  public.complete_work_item(uuid,uuid,text),
  public.current_staff_id(uuid),
  public.decide_request_item_match(uuid,text,text),
  public.decide_work_item_approval(uuid,uuid,text,uuid),
  public.digital_employee_grants_record_changes(),
  public.digital_employees_freeze_agent_ref(),
  public.digital_employees_record_changes(),
  public.ensure_default_entity(),
  public.entities_freeze_ref(),
  public.entities_record_statutory_changes(),
  public.entities_set_ref(),
  public.entities_sync_statutory_period(),
  public.entity_statutory_captured(smallint,smallint,boolean,text,boolean,boolean,boolean,boolean),
  public.grant_client_access(text,text,text,uuid,boolean,uuid,text),
  public.has_capability(uuid,text),
  public.has_client_access(uuid,uuid),
  public.internal_users_record_changes(),
  public.is_internal(uuid),
  public.is_internal_admin(uuid),
  public.is_org_member(uuid),
  public.job_due_date_changes_reject_mutation(),
  public.knowledge_overrides_validate(),
  public.next_entity_ref(),
  public.next_work_ref(),
  public.normalise_entity_drive_inheritance(),
  public.open_work_blocker(uuid,uuid,text,text,uuid,uuid,text,date,uuid,text,integer),
  public.request_work_item_approval(uuid,uuid,uuid,uuid,text,text),
  public.resolve_work_blocker(uuid,uuid,uuid,text,integer),
  public.revoke_client_access(text,text,text,uuid,uuid),
  public.save_entity_change(uuid,text,text,text,boolean,boolean,text,text,boolean,boolean,text,boolean,text,text,text,smallint,smallint,text,date,text,text,text,text,date,text,text,text,text),
  public.service_assignments_record_changes(),
  public.set_job_due_date_with_history(uuid,uuid,date,text,uuid),
  public.set_org_from_entity(),
  public.set_service_assignments(uuid,text,text,text,jsonb),
  public.set_staff_active(text,text,text,uuid,boolean),
  public.set_staff_role(text,text,text,uuid,text),
  public.set_work_allocation(uuid,uuid,uuid,uuid,date,integer,uuid,integer,integer),
  public.set_work_item_commitment(uuid,uuid,date,text,text,uuid,integer),
  public.staff_client_grants_record_changes(),
  public.sync_person_email_org_claims(),
  public.work_event_detail_is_valid(jsonb),
  public.work_events_reject_mutation(),
  public.work_events_validate_entity_client_org(),
  public.work_item_commitment_changes_reject_mutation(),
  public.work_items_freeze_ref(),
  public.work_items_set_ref();

-- 4. The portal's sign-in users.
delete from auth.users;

-- Final guard: exactly the owned objects are left.
do $$
begin
  if (select count(*) from pg_tables where schemaname = 'public') <> 12
     or (select count(*) from pg_proc where pronamespace = 'public'::regnamespace) <> 11
     or exists (select 1 from auth.users)
     or exists (select 1 from pg_policies where schemaname = 'public' and qual ~ 'is_internal|has_client_access')
  then
    raise exception '011: something other than the owned objects survived; rolled back.';
  end if;
end $$;

commit;

-- ── VERIFY (read-only) ───────────────────────────────────────────────────────
--
-- select (select string_agg(tablename, ' ' order by tablename) from pg_tables where schemaname = 'public') as tables,
--        (select string_agg(proname, ' ' order by proname) from pg_proc where pronamespace = 'public'::regnamespace) as functions,
--        (select count(*) from auth.users) as users,
--        (select count(*) from auth.identities) as identities;
-- -- Expect 12 tables, 11 functions, 0 and 0.
--
-- Run pre-flight 3 again: every count must be the same as before.
--
-- Then, on the dev box: `npm run db:types`. Expect src/types/db.ts to lose the
-- portal tables and functions and proposals.client_org_id, and nothing else.

-- ── ROLL BACK ────────────────────────────────────────────────────────────────
--
-- None in SQL: the tables and their rows are gone. Nothing on capucor.com needs
-- them, so a site problem after this migration is not fixed by bringing them back.
-- If a portal row is ever needed, read it from the backup taken just before the
-- run (backups expire: 90 days as a workflow artifact, about 185 days in storage).
-- The portal's own table definitions are in the owner's private archive.
