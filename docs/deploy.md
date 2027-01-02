# Build and deploy — capucor.com

> How this repo is built for Cloudflare Workers and how it reaches production.
>
> ⛔ **Read the deployment rules before deploying.** They are hard-won and load-bearing — ignoring them has taken production down. Extracted from `AGENTS.md` on 2026-09-03 (EH-02); the words are unchanged.
>
> Canonical agent instructions: [`../AGENTS.md`](../AGENTS.md).

---

## Build & Deploy (Cloudflare)

```bash
npm run build:cf     # Build for Cloudflare Workers
npm run build:cf:offline  # The same build, with NO credentials — see below
npm run preview:cf   # Build and run local Cloudflare preview
npm run deploy:cf    # Build and deploy to Cloudflare Workers (see deploy rules below)
```

The Cloudflare target is configured in `wrangler.jsonc` and `open-next.config.ts`.

### ⚠️ Deployment & operational rules (read before deploying)

These are hard-won and load-bearing — ignoring them has taken production down:

- **Deploy to prod by MANUAL DISPATCH ONLY.** `.github/workflows/deploy.yml` runs the
  secrets-driven `build:cf` + `wrangler deploy` on Ubuntu. It triggers on `workflow_dispatch`
  alone and refuses to run unless you type `deploy` into its `confirm` input.
- **Merging to `master` no longer ships anything.** `ci.yml` validates and stops; it has no deploy
  step and must never get one. A merged fix is NOT a shipped fix here any more, so someone has to
  remember to dispatch the deploy. This is deliberate (ADR 0010 part 1, extending ADR 0003 to this
  repo) and it removed an unattended path from merge to a live surface handling signed engagements
  and debit-order mandates.
- **NEVER run `npm run deploy:cf` from the Windows dev box.** OpenNext's Windows build produces
  a runtime-broken worker (`ChunkLoadError` on every server route). If a bad deploy ships,
  recover with **`wrangler rollback`**. ⚠️ Not to a version from before the calculator
  on one page (`feat/calculator-one-page`, 2026-12-31): its payroll proposals store no pay cycle, which older code reads as
  damaged and blocks signing. Fix forward. ⚠️ The same holds for Xero included (`feat/xero-included`, January 2027) once it has
  sent any proposal, payroll alone included: the check and the order are under ROLL BACK in `012_xero_included.sql`.
- **The build is pinned to webpack** (`next build --webpack`), not Turbopack — OpenNext-for-
  Cloudflare cannot bundle a Turbopack build into a working worker.
- **The coupled runtime is pinned exact:** Next.js / `eslint-config-next` **16.4.1**,
  `@opennextjs/cloudflare` **1.20.13** and Wrangler **4.151.0** (all three moved together 2026-10-26 to clear the
  critical RCE advisories GHSA-2464-fhr4-w9xw and GHSA-673q-mjm6-r5xr; Wrangler 4.151.0 also brings Miniflare's
  `sharp` to 0.35.5. ⛔ **An open-ended OpenNext peer range is NOT proof of support:** Next 16.4.1 alone on
  OpenNext 1.20.8, whose `>=16.3.8` range admitted it, built cleanly and passed every local and CI check, then threw
  Cloudflare error 1101 on every route in production and was rolled back after ~5 min. Next 16.4 support first
  shipped in OpenNext 1.20.12. For a new Next **minor**, read the OpenNext release notes, not the peer range.)
  Before that: 16.3.8 / 1.20.8 / 4.143.1 (Next and OpenNext moved together 2026-10-08 to clear
  the critical `next/og` RCE advisory and every other Next < 16.3.8 alert — 1.20.8 is the first OpenNext whose peer range
  names `>=16.3.8`; before that 16.3.4 / 1.20.6, moved together 2026-09-04, AE-04; previously 16.3.0 / 1.20.2 / 4.86.0). Wrangler alone then moved 4.129.0 → 4.131.0 on 2026-09-11 (EH-12) to clear the sharp advisory GHSA-rgj7-g3m4-5g8c (libheif, sharp < 0.35.4) reached through `miniflare`; OpenNext 1.20.6’s `^4.125.0` peer range already admitted 4.131.0, so Next and OpenNext did NOT have to move with it. Wrangler alone moved again 4.131.0 → 4.143.1 on 2026-10-08 — the first release whose Miniflare pins `undici` 7.29.1 — to clear six undici advisories; same reasoning. `sharp` stayed at 0.35.4 (Miniflare pinned it exact through Wrangler 4.148.0) until Wrangler 4.151.0 brought it to 0.35.5 on 2026-10-26. Move them together and verify a full `build:cf`; a caret on
  OpenNext previously allowed a clean install to select an adapter whose Next peer range the app
  did not satisfy.
  **The peer ranges are now tight in BOTH directions:** OpenNext 1.20.13 requires Next `>=16.4.1`
  *and* Wrangler `^4.148.0`, where 1.20.2 accepted Wrangler `^4.86.0`. Bumping Wrangler for a
  security fix therefore drags OpenNext, and OpenNext drags Next.
  ⚠️ Wrangler 4.151.0 depends on a `miniflare@5.x` pre-release (beta). That is what Cloudflare ships on the
  `latest` tag, not something we opted into; Miniflare is the LOCAL simulator behind
  `wrangler dev` and `preview:cf`, and `wrangler deploy` does not run it.
- **No edge-runtime routes.** Cloudflare Workers are already edge; do not add
  `export const runtime = 'edge'` (it breaks the OpenNext bundle — e.g. `/api/og` had it removed).
- **ISR caching:** `/` and `/pricing` are cached for 1 hour (`export const revalidate = 3600`).
  It takes three OpenNext overrides in `open-next.config.ts`, and **each defaults to a silent no-op**:
  the KV incremental cache (stores pages, binding `NEXT_INC_CACHE_KV`), the KV tag cache (records
  `revalidatePath`, binding `NEXT_TAG_CACHE_KV`, the same KV namespace) and the memory queue
  (regenerates a page after its hour, through the `WORKER_SELF_REFERENCE` service binding, i.e. this
  Worker calling itself). None is a new paid resource. Until 2026-12-06 only the first was set, so
  `/api/revalidate` answered 200 and changed nothing, and a stale page was served until the next
  deploy (a new build ID empties the cache). `src/__tests__/revalidate-route.test.ts` locks the wiring.
  **After editing pricing in Supabase:** `POST /api/revalidate?secret=<REVALIDATE_SECRET>` (GET also
  works for browser use). It revalidates the bare paths `/` and `/pricing`; ⚠️ never add the
  `'page'` type: the pages sit in the `(site)` route group, so `revalidatePath('/pricing', 'page')`
  writes a tag the page never carries. KV is eventually consistent, so allow **up to ~60 s**.
  **Live check** (run after the first deploy of this wiring, and whenever a price change matters):
  1. `curl -sD- -o /dev/null https://capucor.com/pricing | grep -i x-nextjs-cache`, twice: the second
     shows `HIT` (right after a deploy the first is `MISS`, since the cache starts empty).
  2. Call the revalidate endpoint above; it returns `revalidated: true`, `paths: ["/", "/pricing"]` and a
     `timestamp`.
  3. Wait ~60 s and repeat step 1: the first response is `MISS` (a fresh render, so the new
     prices), the next `HIT` again. Still `HIT` with the old figures after two minutes means
     revalidation is broken: re-dispatch `deploy.yml` (a new build clears the cache) and look again.
  Time-based refresh, unprompted: a request after the hour gets `STALE` and queues a regeneration;
  a later request gets the new page. The visitor who triggers it waits for that
  regeneration (the queue awaits the self-request, 10 s timeout). Do not add `revalidate` to
  `/proposal/[token]`, as it mutates status on view.
  If the pricing tables cannot be read at runtime, `/pricing` throws so ISR keeps the last good
  page (a cold miss shows `(site)/pricing/error.tsx`); only the build prerender renders the
  fallback. That split reads a Next internal (`lib/pricing/isBuildPrerender.ts`), so recheck it on a
  Next upgrade; `pricing-isr.test.ts` fails if it moves.
- Prod smoke-check: `curl -sD- -o /dev/null https://capucor.com/pricing | grep -i content-security-policy`
  should show the Supabase host in `connect-src`. `deploy.yml` runs this same check post-deploy.
  **Don't point it at capucor.app** — that is a different Worker, so it would report that Worker's
  health, not this deploy's.

---

## Proving a Cloudflare build without credentials

> **Added 2026-09-04 (AE-03).** Everything above the `Deployment & operational rules` heading
> is the extracted `AGENTS.md` text; this section is new work.

```bash
npm run build:cf:offline    # the whole OpenNext/Cloudflare build, no credentials involved
```

`npm run build:cf` reads `.env.local` on the dev box, so the credential-restricted sandbox that
does most of the engineering here could never run it. That left the **most fragile step in this
stack** — OpenNext bundling a Next build into a working worker — with no local proof at all: a
dependency bump or a `next.config.ts` edit could only be found to break the bundle after it was
pushed.

[`scripts/build-cf-offline.mjs`](../scripts/build-cf-offline.mjs) closes that without relaxing the
boundary. It copies the tree into a disposable OS-temp snapshot, runs `npm ci` and `build:cf`
there with obviously-synthetic `.invalid` placeholder values, and deletes the snapshot on success
**and** on failure.

**Three independent guards keep credentials out**, because one of them failing silently is exactly
the shape of bug that matters:

1. **Structural** — the copy set is `git ls-files --cached --others --exclude-standard`. `.gitignore`
   already excludes `.env*`, so those are excluded by construction rather than by a list somebody
   has to keep current.
2. **Explicit** — a deny-filter drops dotenv, `.dev.vars`, `.npmrc` and key material by name anyway,
   including the tracked `.env.example`.
3. **Asserted** — the snapshot is walked before *and* after the build and the run **fails** if any
   dotenv-shaped file is present.

The child environment is scrubbed too: every credential-shaped variable name is deleted before the
placeholders are set, so an exported `SUPABASE_SERVICE_ROLE_KEY` cannot ride past the file guards.

### ⚠️ What it proves, and what it does not

- **It proves build compatibility.** The tree still compiles, bundles and packages into a worker.
- **It proves nothing about production.** Not configuration, not real secrets, not Worker bindings,
  not live behaviour. The values are fake, so the artefact is **not deployable** — and a Windows
  build is runtime-broken regardless (see the deploy rules above). `build:cf` in
  `.github/workflows/deploy.yml`, with real repository secrets, is still the only build that ships.
- **It needs the npm registry**, because it runs `npm ci` in the snapshot. "Offline" here means
  *credential-free*, not *network-free*.
- **The client-bundle half of its final assertion is skipped in this repository, correctly.** This
  repo has no browser Supabase client (no login here since 2026-08-02), so nothing here inlines the
  Supabase URL into the client bundle — the same fact that removed the client-asset grep from this
  repo's `deploy.yml`. The check arms itself if `src/lib/supabase/client.ts` ever appears. The
  server-bundle half always runs, because `next.config.ts` bakes the Supabase URL
  into the CSP.
- **The static build logs three failed `[pricing]` fetches.** That is the placeholder Supabase host
  refusing to resolve, which is the point of using a reserved `.invalid` domain. The page falls
  back and the build completes; it is not a regression.

---

## Knowing which commit production is serving

> **Added 2026-09-04 (AE-05).**

The **signed** `/api/health` response carries `release`: the full git SHA the running bundle was
built from. The **public** response is unchanged and still exactly `{ ok, app }` — repository
state is not something anonymous callers get.

`next.config.ts` defines `process.env.CAPUCOR_RELEASE` into the **server** webpack compilation
only, so the SHA is a literal in the compiled worker. It is deliberately **not** a Worker secret:
a secret is set by hand and can be edited to say anything, which would make the check a statement
about the dashboard rather than about the artefact that was uploaded.

`deploy.yml` uses it twice:

| When | Gate |
| --- | --- |
| **Before deploying** | The SHA must be in `.open-next/server-functions` **and absent from `.open-next/assets`**. A leak into the public assets refuses the deploy. |
| **After deploying** | Signs a health request and fails the run unless the returned `release` equals the SHA just shipped. The verdict lives in [`scripts/release-provenance.mjs`](../scripts/release-provenance.mjs) so every case has a unit test. |

All three post-deploy steps are conditioned on the deploy having succeeded rather than on the
step above them, so **the first failure no longer skips the rest** — the incident where that
matters is precisely the one with several faults at once.

### ⚠️ What this proves

That the expected revision was serving **immediately after that deploy**. It does **not**
continuously detect a later rollback: nothing re-asks the question after the deploy.

### ⚠️ A hand-run `npm run deploy:cf` now reports `release: "unknown"`

Nothing outside `deploy.yml` sets `CAPUCOR_RELEASE`, so a laptop deploy produces a worker that
cannot say what it is. That is the **right** outcome — it makes the laptop deploy this page
already forbids visibly distinguishable from a real one — but do not read `unknown` as a bug in
the injection without checking how the running bundle was built.

> ⛔ **This supersedes the suggestion above** of comparing the two Workers by CSS/chunk hash on
> their `*.workers.dev` URLs. That was a proxy for "which build is this?"; the signed
> `release` field answers it directly, and exactly.

### Rehearsing it locally

```bash
npm run build:cf:offline
```

The credential-free build sets a synthetic release and asserts both halves of the pre-deploy gate
— present in the server bundle, absent from the public assets. So a broken injection is caught on
the dev box rather than by capucor-web's first production dispatch.

## Dependency exposure — what is left, and what would clear it

> **Measured 2026-09-04 (AE-06), after removing `shadcn`.** Re-measure before trusting these
> numbers; they move on their own as upstream publishes advisories.

| | `npm audit` findings | Dependabot open alerts |
| --- | ---: | ---: |
| After AE-04 (2026-09-04) | 13 (0 critical, 7 high) | 39 |
| After AE-06 (2026-09-04) | **7** (0 critical, 4 high) | **9 expected** |

134 packages left the lockfile with `shadcn` — `@modelcontextprotocol/sdk` and its whole subtree.

### ⛔ `shadcn` was never only a CLI, and that is why it took a vendoring

AE-04 measured the exposure correctly and then mis-stated the cost of removal:

> `shadcn` is a **scaffolding CLI** — it generates component files and is never imported by
> application code.

**Corrected 2026-09-04.** The first half was true; the second was not. `src/app/globals.css`
carried `@import "shadcn/tailwind.css";` — a build-time resolution into `node_modules/shadcn`.
Deleting the devDependency without touching that line does not degrade quietly, it **hard-fails
the build**:

```
Failed to compile.
Syntax error: tailwindcss: src/app/globals.css
Can't resolve 'shadcn/tailwind.css' in '…/src/app'
```

That file defines six custom variants nothing else defines: `data-open` and `data-closed`
(`dialog.tsx`, `select.tsx`), `data-checked` (`checkbox.tsx`), `data-disabled` (`select.tsx`), and
`data-horizontal` / `data-vertical` (`separator.tsx`). The last two are the quietest of the six —
Tailwind's native `data-*` shorthand would read a bare `data-horizontal:` as `[data-horizontal]`,
an attribute Base UI never sets, so losing the definition would silently unstyle the divider rather
than error.
The sibling portal repo hit exactly this on 2026-08-19 and resolved it the same way.

**The CSS is now vendored into `src/app/globals.css`**, in a commented block — the first 95 lines of
`shadcn@4.21.0`'s `dist/tailwind.css`, which are unchanged from `4.4.0`.

#### What the vendoring cost, measured rather than assumed

The emitted stylesheet was diffed before and after. `105,090 → 104,190 bytes`, and **the entire
900-byte delta is dead declarations**: eight `@property` rules for `--scroll-fade-*` and
`--shimmer-*`, their `@layer properties` fallbacks, and one `prefers-reduced-motion` rule for
`.shimmer`. Those are the `scroll-fade` and `shimmer` utilities `shadcn` added between `4.4.0` and
`4.21.0`, and **nothing in this repository uses either family** — a repo-wide grep for those
strings returns only the vendored block itself and this page. Every other byte of the 105 KB
stylesheet is unchanged.

> ⚠️ **Do not type a live utility class name into prose in this repository.** Tailwind v4 detects
> its own sources, and that sweep reaches `docs/**/*.md` — a class name written on a page like this
> one is a candidate exactly like one written in a component. Measured 2026-09-04: an earlier draft
> of this section named the vendored scrollbar-hiding utility literally, and put 105 bytes of it
> into the production stylesheet. That is why it is described rather than named here. The
> `scroll-fade` and `shimmer` names above are safe **only because this change deleted their
> definitions**; re-vendor a newer block and they stop being safe.

> ⚠️ That is a CSS-output proof, not a browser one. No screenshot or live probe was taken for
> AE-06 — the byte diff was judged the stronger evidence for this specific question, since it
> covers every rule rather than the states someone thought to open — including the three variants
> that are NOT in the vendored block at all (`data-placeholder` in `select.tsx`,
> `data-starting-style` and `data-ending-style` in `sheet.tsx`), whose emitted rules are byte-for-byte
> unchanged, confirming Tailwind resolves them natively. The same vendored block was visually verified
> in the sibling portal repo on 2026-08-19.

### 💡 Adding a shadcn component now

`components.json` **stays** — it is the CLI's configuration file, not a dependency of it, and it
still names the `base-nova` style, the `neutral` base colour, the `lucide` icon library and the
`@/components/ui` alias. Use the CLI without pinning it:

```bash
npx shadcn@latest add <component>
```

Then, before committing, **re-check the vendored block.** Compare `src/app/globals.css`'s vendored section against the
`dist/tailwind.css` of whatever version `npx` just fetched. A new component may rely on a
variant or utility added upstream since `4.21.0`, and nothing here will tell you it is missing —
Tailwind drops an unknown variant silently. This is the upstream-drift seam the block's comment
describes.

### What remains, and the trigger that would clear each

All of them are `development` scope — build and tooling, never a deployed Worker.

The two instruments count differently and both numbers are given deliberately: **Dependabot reports
9 advisories across 6 packages**, and **`npm audit` reports 7 findings across 7 packages** — it adds
`body-parser` (low, via `express`), which Dependabot does not raise here. Advisory counts below are
Dependabot's.

| Direct dependency | Advisories | Reaches |
| --- | ---: | --- |
| `eslint` | 3 | `js-yaml`, through `@eslint/eslintrc` |
| `@opennextjs/cloudflare` | 4 | `brace-expansion` (2), `qs`, `form-data` — through `@opennextjs/aws` → `express` and `@node-minify/core` → `glob` |
| `eslint-config-next` | 2 | `@babel/core` and `browserslist`, through `eslint-plugin-react-hooks` |

⚠️ **`browserslist` does not leave with `shadcn`.** AE-04 attributed it to the CLI, and it *was*
reachable that way — but `eslint-config-next` → `eslint-plugin-react-hooks` → `@babel/core` reaches
the same resolved copy. Verified with `npm ls browserslist --all` after removal. So the expected
Dependabot clearance is **30 of 39, not 31**.

**The trigger for each is an upstream release**, not a change here. Do not add package overrides to
force a transitive version: an override that silently disagrees with what a package actually
imports buys a green dashboard and a harder debugging session.
