# The domain seam, and the operational rules that sit on it

> This repo is capucor.com: the site and the whole sales funnel, on one Cloudflare Worker. Since web-standalone (2026-10-07) it depends on no other repository. The client portal on capucor.app was retired on 2026-12-22 and nothing here links to it. This page covers the hostnames **plus four operational contracts that were filed under it**: the web contract manifest, the scheduled workflows, the request-body caps, and the email delivery adapter.
>
> **Signing stops at `signed` + the signed PDF in Drive**: nothing in this repo writes a portal table, and failed sends are retried from this repo.
>
> Extracted from `AGENTS.md` on 2026-09-03 (EH-02); rewritten for web-standalone phase 5 on 2026-10-07.
>
> Canonical agent instructions: [`../AGENTS.md`](../AGENTS.md).

---

## Domain seam — capucor.com only

| Domain | Worker | Owns |
|--------|--------|------|
| **capucor.com** + www | `capucor-web` (this repo) | Marketing + the whole sales funnel: `/`, service pages, `/pricing`, `/privacy`, `/terms/*`, `/resources/*`, **and `/proposal/*`** (the signing document). Indexable — all canonicals, sitemap, OG |
| **internal.capucor.com** | `capucor-web` (this repo) | Staff-only proposal tool (plan reviews), behind Cloudflare Access. Rewritten onto `app/(internal)/internal-tools/`. Never indexed |
| capucor.app + www | none (Cloudflare redirect rules) | The retired client portal's domain. It redirects to capucor.com and must stay registered: proposal links in old emails use `capucor.app/proposal/…` |

There is no login, client portal or onboarding in this repo, and none is to be added here. The one
staff area is internal.capucor.com (decision 2026-10-15, plan-review-tool), below.

### internal.capucor.com — the staff-only host

- **Edge:** a Cloudflare Access application (email PIN, Zjak only) covers the whole hostname. It
  must exist **before** the hostname is attached to the Worker.
- **Routing:** `next.config.ts` rewrites the host onto `/internal-tools/*` (`app/(internal)/`),
  leaving `/_next/*`, `/api/*` and dotted static paths alone, and adds `X-Robots-Tag: noindex`.
  ⛔ **No `proxy.ts`/`middleware.ts`**: OpenNext 1.20 marks Node proxy on Cloudflare experimental,
  and it would sit in front of every public page.
- **Gate, in every route:** pages and layouts `await requireInternalPage()`; handlers under
  `app/api/internal-tools/` start with `const gate = await guardInternalApi(req)` and return
  it when it is a `Response` (otherwise it carries the Access email for audit columns)
  (`src/lib/internal/guard.ts`). Any other host → **404**; missing or invalid
  `Cf-Access-Jwt-Assertion` (RS256 against the team JWKS, issuer and AUD from env) → **403**;
  Access env unset → 403 (fails closed). `internal-routes-guarded.test.ts` fails if a route
  skips the gate.
- ⚠️ **The Access JWT is the security boundary, not the host check.** OpenNext copies a
  client-sent `X-Forwarded-Host` over `host`, so a capucor.com visitor can make the host check
  pass. They get 403, never the page, because they cannot produce a JWT signed by our Access team
  for our AUD. The 404 only keeps the routes out of sight. Never relax the JWT check because of it.
- **Data:** proposals via the admin client only; public pricing tables still via the anon client.
- **What is on it** (proposal-journey PR 4): Plans in force (Verify, Review, Void; review cadence and next review date, `plan_settings`, 009) and **New proposal** (`/internal-tools/new`): a new client after a call, on the packages built from parts (the Price a renewal screen with `newClient`, `kind = 'new'`), or a review of a plan in force on Basic, Pro and Premium (`?review=<id>`). The review: Ladder prices only, via `priceProposalOptions`; staff-issued proposals carry `issued_by`, `recommended_tier`, `personal_note` and expire after 21 days. Preview (`/api/internal-tools/proposals/preview`) writes nothing; Send (`…/send`) re-prices, stores and emails with the same builders the retry runner uses (`createdEmailRowFields` + `createdEmailContent`), withdraws a review already open for the plan and never returns the proposal link. **Renewals** (PR 5): any `kind = 'review'` proposal is a renewal; its email and page read "Your updated plan" with today's fee beside each new one (`createdEmailRowFields` carries `renewal` and `previousMonthlyZAR`), reminders go on day 7 and 14 (`proposal.reminder_day7_client` / `…day14_client`, rebuilt by the retry runner and closed unsent with `renewal_closed` once the renewal is no longer open), and the **Renewals** list at the top of Plans in force (`src/lib/internal/renewalsOut.ts`, read-only, no proposal links) flags an unanswered one "No response: phone". Nothing pauses automatically. A replaced proposal link says when it was replaced and never links the newer one.
- **Price a renewal** (`/internal-tools/renewal`): today's fee beside a full and a lighter option, built from parts with
  `priceBuiltPackage` (`src/lib/internal/renewalPricing.ts`), then preview and send the option in use
  (`/api/internal-tools/renewals/{preview,send}`, `src/lib/internal/builtRenewal.ts`). The send prepares it again and refuses
  if the fingerprint differs from the preview, or a renewal with the same engagement-letter reference is open or signed.
  ⚠️ Sending is behind `BUILT_RENEWAL_SENDING` (`src/config/renewalSending.ts`): on; set it to `false`
  and deploy to stop sending. Dormant bands are not offered.
- **A package built from parts** is one frozen option (`tier_slug` `custom`, or `payroll-only` with `model`): its choices,
  prices and every word the client reads are stored in `proposals.options` (`builtOption.ts`, `builtPackageWording.ts`).
  Read stored options with `readOptions`, never `parseOptions`: a damaged built package must block, not fall back to
  another package. Page and PDF both take their text from `proposalContent.ts`, under the terms version it was sent with.
- **Scope guard:** proposals and plan reviews only. Whether it becomes the operating-model
  "cockpit" is an open decision in the owner's workspace — don't grow it into PM software.

Local preview: `next dev` on the dev box, requests with `Host: internal.capucor.com`, and a
local JWKS via `CF_ACCESS_CERTS_URL` (honoured only under `next dev`, i.e. `NODE_ENV=development`).

### Redirects

`next.config.ts` redirects `www.capucor.com` to the apex and nothing else. The old portal paths
(`/portal`, `/login`, `/internal`, `/onboarding`, `/client-portal`) are 404s since 2026-12-22. ⛔ Never
point a path at capucor.app: that domain redirects here, so it would loop.

### Rules that still hold

- **`siteConfig.url` does not exist.** Use `siteConfig.marketingUrl` (`src/config/site.ts`,
  overridable via `NEXT_PUBLIC_MARKETING_URL`).
- **Never add an `/api/*` host redirect.** A 301 on a POST downgrades it to GET and drops the body.
  This repo's API is single-host, so there is nothing to route — but the trap is still there
  for anyone who adds a rule later.
- **The funnel stays here in full**, including `/proposal/*`, `/api/proposals/sign`, the signed
  PDF and the retry runner.
- **Signing is one step** (proposal-journey PR 1, 2026-11-30): `/api/proposals/sign` commits
  through the `sign_proposal` RPC (migration 008). There is no confirm email and no identity
  check at signing; onboarding verifies, and staff Verify or Void a plan on internal.capucor.com.
  `/proposal/confirm/[ctoken]` only sends old confirm links back to the proposal.
- **Options proposals and the email-only link** (PR 3, 2026-12-01): `/api/proposals` freezes
  every package offered in `proposals.options` and **never returns the proposal link** — it
  reaches the visitor only by email (a light check that the signer reads that inbox). Do not
  add it back to the response or the success panel. The page, sign route, signed PDF, Worker
  emails and the retry runner all read the snapshot through `src/lib/proposalOptions.ts`, never
  live brackets (rows with `options` null keep the old re-pricing path).

`wrangler dev` **does not run on the Windows dev box** (wrangler 4.84 dies with
`std::terminate()` on a bundle that deploys fine), so the old local host-faking recipe is
unavailable. Verify the table with `curl -sI` against the deployed Worker instead:

```bash
curl -sI https://www.capucor.com/pricing # 308 → https://capucor.com/pricing
curl -sI https://capucor.com/pricing     # 200 — never redirected
```

### Schema — what is left

**This repo owns the funnel schema** ([`database.md`](database.md)), and signing writes no portal
table: fulfilment is pdf → client email → owner email. The few objects that still cross into the
portal's tables until os-sunset are listed under "Links across the line" in
[`database.md`](database.md). A change to a portal table cannot break signing here.

### The web contract — `contracts/web-contract.json`

Since 2026-10-07 (web-standalone phase 2) this repo's invariants live in one **web-owned** manifest,
checked by `npm test` (`src/__tests__/web-contract.test.ts`). It
replaced an older cross-repo contract; nothing in it is compared with another repository.

- **Exact pins** — Next, `@opennextjs/cloudflare` and Wrangler move together; React,
  supabase-js and resend are pinned exact too; Node matches in `.nvmrc` and `ci.yml`.
- **Written rules** — `AGENTS.md` and `docs/database.md` say no agent applies a migration;
  `AGENTS.md` and `docs/deploy.md` say production deploys by manual dispatch.
- **Schema ownership** — the funnel baseline exists and its first statement raises.

`src/lib/pricing.ts`, `src/lib/proposalPricing.ts`, `src/config/tiers.ts`,
`src/lib/email/messages.mjs` and `src/types/db.ts` are this repo's own files; change them here
only. Copies elsewhere are not kept in step.

### Scheduled workflows

This repo runs four scheduled workflows — the POPIA retention prune (daily; leads, unsigned proposals, data requests and email delivery records, see `src/lib/retention.ts`), the proposal expiry
(daily), the renewal reminders (`cron-renewal-reminders.yml`, 08:00 and 12:00 SAST; day 7 and
day 14 of every open renewal, each sent once, see `src/lib/renewalReminders.ts`) and the fulfilment/email retry runner (`cron-reconcile-deliveries.yml`, every ten
minutes in weekday business hours and hourly otherwise; see the email section below). GitHub
emails the owner when a run fails. The retry runner's reads of what is due and what is on record are
tried three times (a `::warning::` in the log each time) before the run fails. A read that fails while
an email is being rebuilt reschedules that email (six attempts in all), like a provider failure.

- ⚠️ **No watchdog: a cron that stops silently is not detected, with one exception below.** The
  watchdog (`watchdog.yml`, with its cron, deploy-drift and CI-silence checks) was removed on
  2026-10-08: its push-time checks were mostly false alarms, and production deploys already
  verify themselves in `deploy.yml`.
- **The 60-day auto-disable is caught by the retry runner.** GitHub disables every schedule in a
  public repo after 60 days without activity. From 45 days without a commit, every retry run logs
  an error saying so, and the hourly-cron and dispatched runs fail on it (a few emails a day, not
  one per run); push any commit to `master` to reset it.

### Cloudflare

capucor.com + www are bound to the `capucor-web` Worker. The binding is managed in the dashboard,
not in `wrangler.jsonc` (which declares no `routes`), so a deploy from here cannot claim another
Worker's hostname.

⚠️ **Never delete the capucor.com zone or any of its DNS records.** Several are load-bearing for
services beyond this website, and removing them breaks those services silently while the sites keep
looking fine. Which records, and what each one carries, is kept out of this public repository on purpose (ADR 0010 part 3, 2026-08-20) and recorded in the owner's private workspace (Capucor wiki, `systems/capucor-com`).

### Request bodies are capped — never call `req.json()` in a route handler

**Read the body with `readJsonBody(req, MAX_BODY_BYTES)`** from
[`src/lib/readJsonBody.ts`](../src/lib/readJsonBody.ts), with a per-route `MAX_BODY_BYTES` constant
beside the route's `RATE_LIMIT_KEY`. All six body-reading routes here do.

⚠️ **`await req.json()` is unbounded — never introduce it in a route handler.**
`route-body-bounds.test.ts` pins the behaviour, including that the refusal happens before any
Supabase or email work. Routes that read **no** body need no cap; don't add one for symmetry.

⚠️ **`/api/proposals/sign` has three nested bounds and the order is deliberate.** Read the reasoning
before changing any of them — getting the order wrong degrades a real signer's error message.

The measurements behind these bounds, and why the nesting order matters, are kept out of this public repository on purpose (ADR 0010 part 3, 2026-08-20) and recorded in the owner's private workspace (Capucor wiki, `systems/capucor-com`).

### Email delivery contract

Every transactional send in the Worker goes through [`src/lib/email/sendEmail.ts`](../src/lib/email/sendEmail.ts).
Do not construct `Resend` or call `resend.emails.send()` anywhere else; the retry runner below is
the only other sender, and it follows the same contract. The adapter requires a
stable business-event idempotency key, bounds the provider call, checks both returned errors and
thrown failures, and returns `accepted` only with a provider message id. `accepted` means the
provider accepted the API request, not that the recipient opened or even received it. Never log a
link token or idempotency key, and never write a sent timestamp from a `pending` result.

The adapter persists one `email_deliveries` row **before** calling Resend, claims it with a
60-second lease, and passes the same globally unique key to the provider. Returned errors, thrown
transport failures, timeouts and missing provider configuration become `retry_scheduled`; repeated
or concurrent requests load the existing event instead of creating another provider message. A
stale processing lease is reclaimable with the same provider key. Callers must supply a UUID source
(`lead`, `data_request` or `proposal`) and a dotted event type;
store no subject, body, snippet, recipient link token or other message content in the operational
table.

**Retries run in this repo** (since web-standalone phase 3, 2026-10-07); nothing else retries
funnel emails.
[`cron-reconcile-deliveries.yml`](../.github/workflows/cron-reconcile-deliveries.yml) runs
[`scripts/reconcile-deliveries.mjs`](../scripts/reconcile-deliveries.mjs) every ten minutes in
weekday business hours (08:05–17:55 SAST, restored 2026-10-13) and hourly otherwise. It is a
zero-dependency GitHub Action, not a Worker route, because Workers Free allows 10 ms CPU and 50
subrequests per request.

- **Business-hours loop (2026-10-17).** GitHub drops most scheduled runs (10–17 October: 45 of
  ~470 started, with gaps of up to four hours), but never stops a job that has started. So a run
  that starts in weekday business hours stays up and runs the script every ten minutes until
  18:00 SAST or for 5 h 30 min, whichever is first. The ten-minute crons are only triggers: the
  first one GitHub honours starts the loop; a run that finds an earlier run still in progress
  does a single pass. Outside the loop window (weekdays 02:00–18:00 SAST since 2 Nov, see
  below) every run is a single pass (hourly at :17). A failed
  pass ends the run at once, so GitHub emails within minutes; the next trigger starts a fresh
  loop. Two runs that start together can both loop (queued runs are not listed as in progress);
  that is safe, only wasteful, and both end by 18:00 SAST.
  `workflow_dispatch` takes an optional `loop_minutes` to force a short loop for testing. The
  workflow has no concurrency group (a queued run would wait behind the loop); overlapping passes
  are safe because every item is claimed by compare-and-swap with a lease.
- **Handover and early start (2026-11-02).** The loop still left 2–4 h gaps (26–30 Oct: no
  pass before 11:42 SAST on one day; a 2 h 18 min afternoon gap after a loop's cap on another).
  Now a loop that stops at its 5 h 30 min cap before 18:00 SAST dispatches its successor
  (`after_run` = its run id, so the successor does not mistake it for a running loop; needs
  `actions: write`), and on weekdays the loop window opens at 02:00 SAST (00:00 UTC) instead of
  08:00: GitHub started at least one hourly run between 02:00 and 08:00 SAST on 10 of 11 weekdays
  19 Oct–2 Nov, so the chain is usually up before the working day; on other days the 08:05
  triggers start it as before. Night passes are harmless. If a
  handover dispatch fails, the triggers restart the loop as before.

- **PDF timeouts.** The Worker waits up to 25 s for the Apps Script archive
  (`PDF_ARCHIVE_TIMEOUT_MS`; successful archives take 6–7 s, and 8 s proved too tight on
  2026-10-13) and 10 s for the read-back (`PDF_FETCH_TIMEOUT_MS`). Waiting on a fetch is not
  CPU time, so only the signer's spinner pays. There is no in-request retry: the script finishes
  after an abort and holds its lock, so a second call only queues behind the first. The runner's
  bridges wait longer than the Worker call behind them (40 s and 15 s) and less than the 60 s
  stage lease; `reconcile-schedule.test.ts` pins both orderings and the schedule.

- It first advances due signed-proposal fulfilment (pdf → client email → owner email). The PDF is
  rendered by the Worker: the runner calls `/api/internal/proposal-fulfilment/pdf` with an HMAC
  over `timestamp.proposalId` keyed by the service-role key
  (`src/lib/portal/reconciliationAuth.ts`), so the Apps Script secret never leaves the Worker.
- It then resends due deliveries of this repo's sources only (`lead`, `data_request`,
  `proposal`), rebuilding each message from its source row through the dependency-free
  [`src/lib/email/messages.mjs`](../src/lib/email/messages.mjs) and reusing the ORIGINAL
  idempotency key. The two "signed" emails are built whole there
  (`buildSignedClientMessage` / `buildSignedOwnerMessage`), so the Worker's first attempt and a
  retry send the same request; `reconcile-deliveries.test.ts` checks it. That holds only while
  both senders pass the same row fields: the package (`tier_slug`, `addons`, `total_charge_zar`),
  `signature_name` ("Signed by" in the owner email) and, for a renewal (`kind = 'review'`),
  `effective_from` and `previous_monthly_zar` (renewal steps, "Renewal signed: … update
  billing" and the fee change; proposal-journey PR 6). The Worker gets them from the re-read in
  `src/lib/portal/signProposal.ts`, the runner from its select in `buildProposalMessage`; add a
  field to both. Signed client subjects carry the reference.
- **A retried proposal email lists the first send's lines** (2026-10-18; before, it dropped every
  add-on but Dext). The runner imports `buildProposalLineItems` and `addonsForTier` straight from
  `src/lib/pricing.ts` (and `tierDisplayName` from `src/config/tiers.ts`); Node strips the types,
  so there is still no `npm ci`. Those two files therefore keep to relative `.ts` imports and
  erasable TypeScript. `reconcile-proposal-lines.test.ts` checks both the match and the plain-Node
  load.
- **The client's "That's signed" email attaches the signed PDF** (audit decision, 2026-10-13).
  Both senders read the archived file back from Drive through the Apps Script `fetch` action —
  the Worker directly (`fetchSignedProposalPdf`), the runner through
  `/api/internal/proposal-fulfilment/pdf-file`, signed over `timestamp.pdf-file.proposalId` so an
  archive signature cannot read a file. Nothing new is stored. A PDF that cannot be read never holds
  the email back: it goes without, logged as `proposal_fulfilment.client_pdf_missing` (Worker) or
  `pdf_attachment=missing` (runner). Because Resend refuses a key reused with a different body
  (409 `invalid_idempotent_request`), the runner retries a with-PDF send once without it, and waits
  a run when it has no PDF to offer. The email and the signed page also link
  `/resources/onboarding-checklist`.
- Six attempts, then `permanently_failed`; an ambiguous attempt older than 23 hours (outside
  Resend's 24-hour idempotency window) also fails permanently rather than risk a duplicate.
- A run fails only for what **that run** failed permanently (GitHub then emails); older permanent
  failures are listed as warnings, so one stuck row cannot keep the job red.
- ⚠️ **This repository is public, so the runner's logs are public.** It logs ids, event types,
  counts and error codes only — never a recipient, a link token, a message body or a provider
  error message. Keep it that way.
- ⚠️ The runner runs from `master`, the Worker from the last deploy. Deploy soon after merging a
  change to `messages.mjs`, `pricing.ts` or `tiers.ts`, or a retry can send different content
  under the original key.
