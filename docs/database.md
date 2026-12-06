# Database — the sales-funnel schema this repo owns

> capucor.com shares **one Supabase project** with the legacy client portal. Since **2026-10-07**
> (web-standalone, phase 1) **this repo owns the sales-funnel schema**; the portal's tables are not
> this repo's and go at os-sunset.
> Picking the wrong Supabase client here causes silent data loss rather than an error.
>
> Canonical agent instructions: [`../AGENTS.md`](../AGENTS.md).

---

## What this repo owns

| Kind | Objects |
|---|---|
| Tables | `leads`, `proposals`, `brackets`, `services`, `tiers`, `testimonials`, `data_requests`, `proposal_fulfilment`, `email_deliveries`, `proposal_ref_counters`, `plan_reviews` (004), `plan_settings` (009) |
| Functions | `sign_proposal` and `void_proposal` (008), `proposals_set_plan_root` (trigger, 008), `commit_proposal_signature` (unused from PR 1; dropped in M3), `claim_proposal_fulfilment_stage`, `finish_proposal_fulfilment_stage`, `sync_proposal_fulfilment_email`, `next_proposal_ref`, `proposals_set_ref` |
| Plus | their triggers, CHECKs, indexes, RLS policies and grants |

The starting state is recorded in
[`supabase/migrations/000_baseline_funnel.sql`](../supabase/migrations/000_baseline_funnel.sql),
consolidated from the funnel's former migrations (001–065, in the portal repo) and cross-checked
column by column against `src/types/db.ts`. ⛔ **That file is a record and is never applied** — everything in it is already
live, and its first statement raises an exception on purpose. Changes since then are this repo's
numbered migrations:

| # | What | Status |
|---|---|---|
| `001_signing_stops_at_signed_pdf.sql` | Drops the `portal` fulfilment stage and `provision_from_signed_proposal` (web-standalone phase 3). Fulfilment is pdf → client_email → owner_email. | Applied 2026-10-07 |
| `002_drop_staff_proposal_rpcs.sql` | Drops `create_proposal_amendment` and `start_proposal_resend` (web-standalone phase 4), after capucor.app's staff proposal tools were removed. | Applied 2026-10-07 |
| `003_drop_legacy_signed_event_types.sql` | `finish_proposal_fulfilment_stage` stops accepting the pre-phase-3 `proposal.portal_ready_client` / `proposal.provisioned_owner` deliveries (web-standalone phase 5). | Applied 2026-10-07 |
| `004_plan_reviews.sql` | Plan reviews (plan-review-tool): `proposals` gains `kind`, `effective_from`, `change_summary`, `replaces_legacy_ref` and `previous_monthly_zar`; new `plan_reviews` log; one open review per plan. `commit_proposal_signature` supersedes the replaced plan on signing (refused unless it is still `signed` or `active`) and rolls `effective_from` forward. Drops nothing. | Applied 2026-10-15 |
| `005_engagement_letter_capture.sql` | Engagement letter (PR B): `proposals` gains `client_legal_name`, `client_registration_number`, `client_registered_address`, `signer_authority_confirmed` and `terms_version`, written by the sign form with the pending signature and shown on the signed PDF. `commit_proposal_signature` unchanged. Drops nothing. | Applied 2026-10-26 |
| `006_sign_without_registered_address.sql` | Sign form stops asking for the registered address (Zjak, 2026-11-06): `proposals_signer_authority_complete_check` no longer requires `client_registered_address`. Column and its format check stay; old rows keep their address. ⚠️ Apply **before** deploying the code that stops sending it. | Applied 2026-11-06 (by Zjak, before #197 deployed) |
| `007_annual_proposal_ref.sql` | Proposal references become `FT-YYYYMMNNNN` (Zjak, 2026-11-07): year and month in SA time, then a 4-digit count that runs for the whole **year** (restarts 1 January; never truncated past 9 999). New `proposal_ref_for(timestamptz)`; `next_proposal_ref()` calls it; yearly `'YYYY'` rows in `proposal_ref_counters`, seeded from this year's monthly counters. Old refs unchanged; nothing dropped. No code depends on it. | Applied 2026-11-07 (by Zjak; 2026 seeded at 40) |
| `008_one_step_signing.sql` | One-step signing (proposal-journey M1, 2026-11-30): new `sign_proposal` RPC commits the signature in one transaction found by the proposal token (validates the choice against `options`, or the stored package when `options` is null; roll-forward, supersede, carries `verified_at` and `plan_root_id`; creates the fulfilment row). New `void_proposal` RPC (status `void`, re-instates a superseded plan). `proposals` gains `options`, `recommended_tier`, `issued_by`, `personal_note`, `verified_at`/`verified_by`, `plan_root_id` (backfilled; trigger on insert) and `voided_at`/`voided_by`/`void_reason`; `proposals_status_check` re-created with `void`. Keeps `commit_proposal_signature` and the confirm columns for the live Worker (dropped in M3). ⚠️ Apply **before** web PR 1 deploys, then `npm run db:types`. | Applied 2026-11-30 (by Zjak; verify: 10 columns, no row without a root, 1 chain, functions service-role only; `npm run db:types` matched the hand-patch exactly) |
| `009_plan_settings.sql` | Review cadence (proposal-journey M2, PR 4): new `plan_settings` table keyed by `proposals.plan_root_id` (`cadence` annual/quarterly, `next_review_on`, `updated_at`/`updated_by`), RLS on, service-role only, cascade-deleted with its root. Defaults live in code (`src/lib/internal/planSettings.ts`): no row = annual, next 1 March; quarterly = signed + 3 months. Touches nothing else. ⚠️ Apply **before** web PR 4 deploys (Plans in force reads it), then `npm run db:types` (`src/types/db.ts` is hand-patched until then). | Applied 2026-12-01 (`db:types` matched) |

⚠️ Since 004, deleting a proposal needs care (only the daily retention prune does, and it keeps every proposal a `plan_reviews` row points at; see `src/lib/retention.ts`): delete its `plan_reviews` rows
first, and a client's review proposals before the plan they supersede. See 004's header.

**Not owned here:** `client_orgs`, `client_org_members`, `subscriptions` and every other portal
table; the RLS helpers `is_internal()` / `has_client_access()`; `tier_inclusions`.
`testimonials` was adopted into the baseline on 2026-10-07: capucor.com is its only reader, and
the portal's nightly backup still copies it until os-sunset.

### Links across the line (until os-sunset)

- `proposals.client_org_id` → `client_orgs(id)`. Written by `provision_from_signed_proposal`
  until migration 001 dropped it; now unused, not dropped.
- capucor-os also writes `email_deliveries` (`outbound_request_emails.delivery_id` points at it),
  so a change to that table must not break capucor-os. This repo's retry runner claims only its
  own sources (`lead`, `data_request`, `proposal`); capucor-os's rows (`request_email`,
  `approval`) are never touched here, and since phase 3 nothing retries them.
- `set_updated_at()` is shared with portal tables. Never drop or rename it from here.
- The staff policy `internal_select_proposals` calls portal helpers. Drop it at os-sunset.
- ⚠️ capucor-os's CI and deploys run a schema-drift check over its own old migrations. A migration
  here that **drops a funnel column** (as `001` did) turns every capucor-os CI run and deploy red
  until that column is added to `DROPPED_BY_CAPUCOR_WEBPAGE` in its
  `scripts/check-schema-drift.mjs`. Tell Zjak in the hand-over when a migration drops a column.

## Writing a migration

1. Write it in **this repo's** `supabase/migrations/`, numbered from `001_…` (the baseline is
   `000`). ⛔ Funnel migrations are written here and nowhere else.
2. Head it with what it changes, why, pre-flight and verify queries, and a rollback — as
   `001` and `002` do.
3. ⚠️ **Price changes are new `brackets` rows, never edits.** Proposals store bracket ordinals and
   re-pricing does not filter on `active`, so editing a live row re-prices every unsigned
   proposal. Issue a new ladder and retire the old rows (see the baseline's `brackets` note).
   Ordinals are **(price-list version × 1000) + band**: October accounting and bookkeeping 0+n,
   payroll v1 1000+n, the 2026-12-06 reset 2000+n (`010`, generated by
   `scripts/pricing-ladder-2026-12.mjs`); the next list is 3000+n. ⚠️ The live anon policy also
   returns retired rows, so a read that offers bands to choose from (calculator, staff builder)
   filters `.eq('active', true)` in code; a read that prices a stored proposal must not.
4. If it changes a function's behaviour, test it against real Postgres:
   `src/__tests__/migration-004-plan-reviews.test.ts` cuts its fixture from the baseline and
   applies the migration file in PGlite (in-process, offline, no credentials). Copy that pattern.
5. Hand it to Zjak. Code that depends on it ships only after Zjak confirms it is applied.

⛔ **ZJAK APPLIES EVERY MIGRATION BY HAND IN THE SUPABASE SQL EDITOR. NO AGENT APPLIES ONE, BY
ANY ROUTE** — not `supabase db push`, not `supabase db query --linked`, not a script. Standing
rule since 2026-08-26.

⛔ **Never use `supabase db push`.** It is not merely disallowed, it is dangerous: the remote
migration ledger stopped being maintained and has drifted from production, so a push would replay
migrations that are already applied — some of them destructive. Repairing the ledger does not
re-open push.

## Types

`src/types/db.ts` is **generated in this repo** (since 2026-10-07, web-standalone phase 2) and is
not pinned or compared with another repository. After Zjak confirms a funnel migration is applied, run
`npm run db:types` and commit the regenerated file with the code that uses it.

- It needs `npx supabase login` on the machine. ⚠️ A `SUPABASE_ACCESS_TOKEN` environment variable
  takes precedence over the login; a stale one fails with `Unauthorized`.
- ⚠️ If the CLI fails, the shell redirect still truncates `src/types/db.ts` and writes an error
  into it — restore it with `git checkout src/types/db.ts`.
- The file covers the whole shared project, portal tables included, so a portal-side migration
  also shows up in the next regeneration. That is expected; commit it.

### Supabase clients — pick the right one (load-bearing)

There are three server-side clients in `src/lib/supabase/`; choosing wrong causes silent data
loss, not an error:

- **`createSupabaseAnonClient()` (`anon.ts`) — for PUBLIC reads.** Cookieless; always runs as the
  `anon` role. Use for the public pricing config (`services`, `brackets`, `tiers`) and
  `testimonials` — on the pricing calculator, homepage packages teaser, proposal view, and
  server-side price math.
- **`createSupabaseServerClient()` (`server.ts`) — for per-user reads.** Cookie-bound; adopts the
  visitor's session role. Used here for lead / data-request inserts.
- **`createSupabaseAdminClient()` (`admin.ts`) — for privileged writes.** Service-role; bypasses
  RLS. Server-only mutations — the signing flow, fulfilment, the crons. Never import into
  browser code.

**There is no browser client in this repo.** Every Supabase call here is server-side. Don't add
one for a marketing feature — if a public page needs data, fetch it in a server component.

⚠️ **The public pricing tables only grant `select to anon`** (no `to authenticated` policy; see
the baseline). Reading them via the cookie-bound server client means a **signed-in** visitor runs
as `authenticated`, matches no policy, and silently gets **zero rows** (no error) — which renders
the calculator unavailable for logged-in users only. Always read public data with
`createSupabaseAnonClient`. There is no way to be signed in *on capucor.com* today; keep the rule
anyway, it costs nothing.
