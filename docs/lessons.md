# Build lessons

Lessons from building this site that no test or rule elsewhere in the repo covers. One bullet each: what to do, then
what happened. **When a test, a CI step or another doc starts covering a lesson, delete it here.**

## React and forms

- **Give buttons that swap roles in the same slot distinct `key`s** (2026-12-12). "Continue to sign" (`type="button"`) and
  "Accept and sign" (`type="submit"`) shared a slot, so React reused the DOM node. It became a submit button during the
  click, and the form tried to submit on arrival. Check, with the API stubbed, that arriving on a form screen sends nothing.
- **A submit button that sits outside its form must bring the first error into view and focus its field** (2026-12-12, #250).
  With the button in the sticky bottom bar, the error showed below the screen and the tap seemed to do nothing. Test the
  blocked path at phone height, not only a valid one.
- **Pass rendered elements (`icon: <Icon />`), not components, from server to client components** (2026-12-07, #245).
  `next dev` rendered it; only the production build failed. Run `npm run build:cf:offline` whenever a component moves
  between server and client.
- **Server-rendered content must be final in the HTML; animate only what the browser draws after an action** (2026-10-26).
  A page with `initial: opacity 0` stayed blank for visitors with reduced motion. Preview with reduced motion on before
  shipping any motion.

## CSS and layout

- **Before deleting a component's CSS, grep every class it defines** (2026-12-06, #227, fixed in #229). A class still used
  by another component went with it, and the headline lost its accent live.
- **Check a capped headline at 1920 px in real Chrome** (2026-12-05). Above about 1430 px the font and the column both stop
  growing, and a line wrapped live. An emulated 1440 px viewport hid it, because its scrollbar took 15 px.
- **Scope phone layouts that may be printed as `screen and (max-width: …)`** (2026-12-05). An A4 page is 794 px wide, so a
  `(max-width: 899px)` layout printed instead of the A4 one. Count the PDF pages after every print.
- **Grep `docs/` before restoring or removing a visual rule** (2026-12-12, #253). Missing hairlines looked like an oversight
  but were a recorded owner's choice. Say so when a change reverses an earlier decision.

## Prices and data

- **A price change must reach every place that computes a price** (2026-12-07, #242). The staff builder's guide prices missed
  a new fee because they are computed on the client. Grep for callers of `priceBuiltPackage`, `monthlyTotal` and
  `addonTotal`, and name each one in the review brief.
- **A job that deletes rows must check foreign keys and the Workers subrequest cap** (2026-11-06, #198). Grep
  `references public.`, batch every `.in()` at 100, and keep a run well under 50 calls.
- **Database mocks should honour the select list** (2026-12-01). A mock that returns the whole row hides a forgotten column.

## Local checks and CI

- **Tests and `build:cf:offline` do not type-check; run `npx tsc --noEmit` before a PR** (2026-12-01). CI runs it too.
  Ignore stale `.next/dev` errors.
- **Don't run the full test suite beside lint, `tsc` or another test run** (2026-12-28, #262). The `migration-*.test.ts` files
  hit their time limits. Rerun a timed-out file alone before calling it a fault.
- **Preview with `npm run dev`, not `next dev --webpack`** (2026-12-29). The content security policy blocks webpack's dev
  scripts, so pages show but no button works.
- **Restart the dev server when CSS edits don't show in a worktree** (2026-10-18). It can serve a stale `globals.css`.
- **Open every PR against `master`** (2026-12-02, #218 to #223). CI doesn't run on a PR stacked on another branch, nor when
  GitHub retargets it, and deleting the base branch can close it. For a stack, retarget the next PR before deleting its
  base, then merge `origin/master` into it and push to start CI.
