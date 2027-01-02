-- ════════════════════════════════════════════════════════════════════════════
-- 012_xero_included.sql — price list v3: Xero included (Zjak, 2027-01-02)
-- ════════════════════════════════════════════════════════════════════════════
--
-- Locked by src/__tests__/migration-012-xero-included.test.ts.
--
-- WHAT IT CHANGES (data only; no table, column, policy or function):
--   1. Inserts a new ladder at ordinal 3000 + n for accounting (26 rows) and
--      bookkeeping (60). Label, display_order and is_enterprise are copied from
--      the v2 row of the same band, so every band boundary stays:
--        accounting  R850 for band 1, +R250 a band (top R6 850)
--        bookkeeping R850 for band 1, +R200 a band (top R12 450)
--        Dormant (band 0) keeps its v2 prices; it is not sold.
--        pro_price and premium_price keep the v2 rule (× 1.4 and × 2.25, up to
--        the next R10). Only the staff review of a plan signed on the old
--        packages reads them.
--   2. Retires the v2 accounting and bookkeeping rows (active = false). Their
--      prices are untouched. Payroll does not change and stays on 2000 + n.
--
-- The R450 Xero upgrade was never in this table: the code that goes with this
-- file no longer charges it.
--
-- WHY NEW ROWS, NOT EDITS: see 010. Proposals already sent keep their frozen
-- snapshot, or price from the retired rows, exactly as before.
--
-- ORDER.
-- 1. Merge, then cancel the running retry job (cron-reconcile-deliveries.yml)
--    and start it again. It runs from master, reads old and new proposals, and
--    a run started on the older code would give up on a new one for good.
-- 2. Deploy the code. It refuses to price accounting from v2, so until step 3
--    /pricing shows "unavailable": never R1 500 with Xero free, and never
--    R1 700 plus R450. Staff can
--    still send payroll on its own.
-- 3. Run this file straight after the deploy is live.
-- 4. Refresh the cached pages:
--    POST https://capucor.com/api/revalidate?secret=<REVALIDATE_SECRET>
--    Then look at /pricing. If it still says "unavailable", dispatch the same
--    deploy again: in December 2026 (010) only a redeploy cleared the cache.
-- Anyone on a stale page who sends an accounting package is asked to reload.
--
-- Apply by hand in the Supabase SQL editor, as one run. An agent never applies
-- a production migration (docs/database.md). One transaction: any failure rolls
-- everything back.

-- ── PRE-FLIGHT (read-only) ──────────────────────────────────────────────────
--
-- select service_slug, count(*), min(ordinal), max(ordinal), min(basic_price), max(basic_price)
--   from public.brackets where active group by service_slug order by 1;
-- -- Expect accounting 26 | 2000 | 2025 | 600 | 6750 · bookkeeping 60 | 2000 | 2059 | 0 | 12350
-- --        payroll 101 | 2000 | 2100 | 250 | 8370

begin;

do $$
begin
  if exists (select 1 from public.brackets where ordinal >= 3000) then
    raise exception 'v3 ladder: already there. To switch back to it, swap the active flags (see ROLL BACK)';
  end if;
  if (select count(*) from public.brackets where active and service_slug = 'accounting' and ordinal between 2000 and 2025) <> 26
     or (select count(*) from public.brackets where active and service_slug = 'bookkeeping' and ordinal between 2000 and 2059) <> 60
     or (select count(*) from public.brackets where active and service_slug in ('accounting', 'bookkeeping')) <> 86 then
    raise exception 'v3 ladder: the live list is not v2 as expected. Nothing changed';
  end if;
end $$;

insert into public.brackets
  (service_slug, ordinal, label, is_enterprise, display_order, active,
   basic_price, pro_price, premium_price)
select v2.service_slug, v2.ordinal + 1000, v2.label, v2.is_enterprise, v2.display_order, true,
       p.basic,
       case when v2.ordinal = 2000 then v2.pro_price else ceil(p.basic * 1.4 / 10) * 10 end,
       case when v2.ordinal = 2000 then v2.premium_price else ceil(p.basic * 2.25 / 10) * 10 end
  from public.brackets v2
 cross join lateral (
   select case
            when v2.ordinal = 2000 then v2.basic_price
            when v2.service_slug = 'accounting' then 850 + 250 * (v2.ordinal - 2001)
            else 850 + 200 * (v2.ordinal - 2001)
          end as basic
 ) p
 where v2.active and v2.service_slug in ('accounting', 'bookkeeping');

update public.brackets set active = false
 where service_slug in ('accounting', 'bookkeeping') and ordinal between 2000 and 2999;

commit;

-- ── VERIFY ──────────────────────────────────────────────────────────────────
--
-- select service_slug, count(*), min(ordinal), max(ordinal), min(basic_price) filter (where ordinal % 1000 = 1) as first_band, max(basic_price)
--   from public.brackets where active group by service_slug order by 1;
-- -- Expect accounting 26 | 3000 | 3025 | 850 | 6850 · bookkeeping 60 | 3000 | 3059 | 850 | 12450
-- --        payroll 101 | 2000 | 2100 | 450 | 8370
--
-- ── ROLL BACK ───────────────────────────────────────────────────────────────
--
-- begin;
-- update public.brackets set active = false
--  where service_slug in ('accounting', 'bookkeeping') and ordinal between 3000 and 3999;
-- update public.brackets set active = true
--  where service_slug in ('accounting', 'bookkeeping') and ordinal between 2000 and 2999;
-- commit;
--
-- Keep the v3 rows; never delete them. To switch back to v3, swap the two flags.
-- ⚠️ The data goes back with the code, data FIRST: run this, then
-- `wrangler rollback`. The other way round charges v3 fees plus R450.
-- ⚠️ Only while the new code has sent NO proposal at all, on any price list,
-- payroll alone and renewals included. Older code reads those as damaged and
-- blocks signing. Check first; it must be 0:
--   select count(*) from public.proposals where options->0->'built'->>'v' = '2';
-- Not 0: do not roll the code back. Fix forward. Payroll alone can still be
-- sent meanwhile, so count again right before `wrangler rollback`.
-- Then refresh the cached pages as in ORDER step 4.
