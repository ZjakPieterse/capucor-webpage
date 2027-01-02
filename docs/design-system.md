# Design system and UI conventions

> The load-bearing rules for the site's look and feel, with canonical examples cited inline. ⚠️ **Several of these describe silent failures** — hover utilities that never render, a Tailwind shorthand that drops padding, a subgrid row that must be reserved even when empty.
>
> Extracted from `AGENTS.md` on 2026-09-03 (EH-02); the words are unchanged.
>
> Canonical agent instructions: [`../AGENTS.md`](../AGENTS.md).

---

## Design System & UI Conventions

These are the load-bearing rules for the site's look and feel. Follow them for all new
UI work so the front end stays visually consistent. Canonical examples are cited inline.

### Brand rules come first

Brand decisions (logo files, colours, type, card types, the rules below) are owned by the
**Capucor brand guide** in the owner's private workspace (`domains/capucor/wiki/brand/`, named in
prose because a cross-repository link would not resolve). This file owns how the site
implements them. When the two disagree, the brand guide wins and this file or the code is fixed
(Zjak, 2026-10-17). Brand rules adopted 2026-10-17:

- **One accent colour per view.** Cyan (`--primary`) marks "act here" or "look here", never
  decoration.
- **At most one gradient button (`gradient-cta`) per screen-height.** Everything else nearby is
  the outline button or a link.
- **Outline / quiet buttons carry no shadow or glow** (Zjak, 2026-12-01): at rest a plain
  bordered button; on hover only a cyan border and light tint (`.btn-outline-hover`), no lift.
  The cyan drop shadow on `.premium-button` is for filled CTAs only.
- **Section sub-headers stay within two lines on desktop.**
- **No uppercase eyebrow labels** above headings (decided 2026-10-08).
- **What cyan may mark** (design review A1–A3, 2026-10-25): the primary button, focus rings,
  selection (selected answer, package, add-on: border + tick, no glow) and the review step's
  "what you are buying" ticks. Taglines, labels, section headings and marketing or package-card
  ticks (`.svc-check`, `.deck-check`) are neutral. The header's "Book a call" is the outline
  button. Red and amber are for real states only, never decoration.

### Type scale and control sizes (design review 2026-10-25, A4 / I1)

- **One heading scale**, as tokens in `globals.css`: `text-h1` 40 / `text-h2` 36 (section
  headings, via `SectionHeading`) / `text-h3` 22 (card titles) / `text-h4` 17 px; the hero sets
  its own display size. **Titles are `font-semibold`**, never `font-bold` (bold stays for prices).
  A card title never outranks its section heading.
- **Controls are conversion-sized** through the shared variants, not per call site: `Button`
  default 44 px, `lg` 48 px for the primary action of a view (and the buttons in the same row),
  `sm` 36 px only where space is tight; `Input` and `SelectTrigger` 44 px. The internal tool has
  its own controls and keeps 36 px.
- **A disabled primary is neutral** (`.btn-primary:disabled` in `globals.css`), not a dim cyan.
- **Arrows are Lucide icons** (`ArrowRight` / `ArrowLeft`), never the "→" / "←" glyphs.

### Section rhythm

- Standard content sections use `className="premium-section py-14 lg:py-20"`. Hero and the
  final CTA run heavier (`py-20`/`24`/`28`/`36`); match a neighbouring section rather than
  inventing new spacing. Examples: `ProblemCards`, `ServicePillars`,
  `HowItWorks`.
- `.premium-section` (in `globals.css`) is a primitive: it sets `position: relative` and
  isolates its stacking context. **The page is one solid colour** (`--background`, "Midnight",
  Zjak 2026-10-27): no page, section or CTA glows. The homepage is the one exception: it turns
  to light once, at the WHY section (see "Dark to light" below). Cards, buttons and effects (hero orbs,
  cursor glow) keep their own surfaces.
- **Every `premium-section` opens with `<SectionDivider />`** as its first child — a faint
  1px `.premium-divider` gradient hairline pinned to the section's top edge
  (`components/ui/SectionDivider.tsx`). It gives the section boundary its rhythm; do not
  reach for thicker borders, hard rules, or background-color alternation instead. The
  topmost section on a page (the Hero) omits it — nothing above it to separate from. On the
  homepage's light part the divider is a faint navy hairline (`.home-light .premium-divider`),
  hidden above WHY where the dawn is the seam (Zjak 2026-12-12, reversing 2026-12-07: without
  them the light sections read as one flow). Do not
  double up with extra inline `.premium-divider` markers inside a section that already has
  a divider above or below.

### Client portal surfaces — moved out

The portal's design rules (card-based surface, `PORTAL_CARD` / `PORTAL_PANEL`, the shared header
components) left with the code on 2026-08-02 and do not apply here.

**Everything below this line is marketing design guidance and still applies here.** The one portal
rule worth remembering on this side: the app surface deliberately does *not* use the
`premium-section` / `SectionDivider` rhythm — so don't reach for the old portal as a precedent when
building a marketing section.

The exception is `/proposal/*`, which is neither: it's a standalone document with its own bare
layout, no Navbar/Footer and no section rhythm. It lives here and stays here. Each proposal step
is one centred column shared by the content and the bottom bar (`column` in `ProposalSteps`), so
Back's left edge and the main button's right edge are the content's edges (Zjak 2026-12-12);
never narrow the content inside it without narrowing the bar too.

### Hover / interaction states — read before adding any `:hover`

- **Hover styling lives as named CSS classes in `globals.css`, not Tailwind `hover:`
  utilities.** Tailwind v4 + Turbopack does not reliably emit `hover:` utilities here, so
  hover effects written inline silently fail to render. Add a class (e.g. `.feature-card`,
  `.problem-card`, `.service-card`, `.premium-card`) and define its `:hover` in `globals.css`.
- **Gate hover rules with `@media all`, never `@media (hover: hover)`.** Chromium reports
  `hover: none / pointer: coarse` on Windows hybrid touchscreen-laptops even with a mouse
  attached, which kills `(hover: hover)`-gated effects on those machines. See the comment
  at the top of the hover block in `globals.css`. Do not "fix" this to the conventional gate.
- Pair every hover treatment with a press state in the
  `@media (hover: none) and (pointer: coarse)` block so pure-touch devices get `:active`
  tap feedback (short scale-down). Mirror the existing card list there.
- Standard motion easing across hovers, price animation, and reveals is
  `cubic-bezier(0.16, 1, 0.3, 1)`. Reuse it; respect `useReducedMotion` (see `AnimatedPrice`).

### Motion and first paint

- **Animate `transform` and `opacity` only.** `left`/`top`/`height`/`width` animations cost
  layout every frame and count as layout shift; a `filter` animation cannot run on the
  compositor, so it stalls behind hydration. Measured on the hero (2026-10-08): the blurred-in
  headline painted up to 1.9 s after the buttons on a phone. See `HeroReviewExcerpt.tsx` and
  its `.hero-review-*` block in `globals.css`.
- **Above-the-fold copy is final in the server HTML**: no `opacity: 0` or `filter` starting
  frame on a headline or primary button.
- **Section headings fade and lift in as one piece below the fold** (`RevealHeading` /
  `.heading-type`, armed by `RevealObserver`); headings on screen at load are marked revealed first.
  ⚠️ No letter-by-letter type-in and no `filter`: the per-letter blur (Oct–Dec 2026) froze a fresh
  browser for up to 850 ms on first scroll, which Lenis turned into a visible jump (2026-12-12).
- **Decorative gradients cost a GPU freeze the first time they come on screen** (measured
  2026-12-12: CLS 0 and no long tasks, yet 150–850 ms frames on a cold first scroll; the same
  scroll a second time was perfectly smooth). Below the hero, prefer flat colours for card
  surfaces, sheens, lit edges and progress lines. Measure jank cold: a fresh headless Chrome
  profile with `--enable-gpu`, CDP wheel events, frame times from `requestAnimationFrame`.
- **Smooth wheel scrolling is Lenis** (`SmoothScroll` in `app/(site)/layout.tsx`). Touch stays
  native, it is off under reduced motion, and `html.lenis` turns off the CSS `scroll-behavior: smooth`
  so the two don't fight. Anchor jumps are offset 80px for the sticky navbar. ⚠️ **Never call
  `window.scrollTo` / `scrollIntoView` for a page scroll**: Lenis ignores a native scroll while it is
  still easing a wheel scroll, so the page snaps back (calculator steps opened mid-page, 2026-10-27).
  Use `jumpToTop()` / `glideTo(el)` from `src/lib/pageScroll.ts`.
- Never `background-attachment: fixed`: it stops the browser scrolling on the GPU and repaints
  the screen every frame (2026-10-27).
- Word-by-word "scroll-lit" text was tried on section intros and rejected (Zjak, 2026-10-12):
  intros stay plain.
- **Layout that differs by screen size is CSS, not a `matchMedia` switch in React.** The server
  renders the desktop branch, so a JS switch makes phones jump after hydration.
- **The hero visual turns three pages** (`HeroReviewExcerpt`, business-review hero 2026-12-05):
  two pages of a fictional monthly business review (`config/sampleReview.ts`) and the email sent
  with it (the owner's question and our answer; no card overlaps the paper, so phones show the
  same thing). Desktop columns are vertically centred. Plain page background: no photo behind
  it, the background stays uniform (Zjak, 2026-12-05). Every
  5 s the front page lifts and slides behind (transform only) and it loops. It pauses on hover,
  off-screen and in a hidden tab; reduced motion shows page 1 only. No full sample review is
  published and nothing links to one, and there are no page dots or pause button (Zjak,
  2026-12-05: clients must not hold us to an exact report), so it falls short of WCAG 2.2.2's
  pause control by choice. All pages sit in one grid cell so the box never changes height.
  Phones drop page 2's "due" line. Figures are computed, never
  typed; `sample-review.test.ts` checks them. It replaced the looping chaos-to-order story
  (`HeroStory`, deleted 2026-12-05).
- Loops pause off-screen, and phones get a calmer cut rather than a smaller one (no drift, no
  backdrop blur).
- **Cards that stack as you scroll:** reuse `useCardDeck` (`hooks/useCardDeck.ts`) with `.stack-deck` /
  `.stack-card` in `globals.css`.
  It handles centring, equal heights, phones shorter than a card and the dim. Add `.stack-deck-phone` to
  stack on phones only (a grid from `sm` up). Used by `ProblemCards` (phone only). Test phone fits at real browser heights (~660px), not the 812px preset.

### Dark to light (homepage, Zjak 2026-12-07)

- **The homepage turns once.** Dark above (hero to "A rhythm that keeps you in control": the
  problem), light from the WHY section down (the answer); the footer stays dark as the frame.
  Never back to dark in between, and decided for the whole page, not per section.
- **The dawn** (`.home-dawn`): a static, eased many-stop gradient mixed in OKLab so it never shows
  steps. No hairline at its edges. It is wide and gradual, not a band at the seam (outside
  critique, softened 2026-12-11): it starts under the last rhythm step (`--dawn-rise`), crosses an
  empty gap (`--dawn-gap`, the spacer) and reaches the light page only behind the WHY heading
  (`--dawn-tail`). The gradient is the spacer's `::before` at `z-index: -1`, so `.home-light` stays
  transparent down to where the dawn ends; the WHY heading must sit on its near-white end.
- **Light tokens** (`.light-tokens`, the proposal palette): page `#f7f9fc`, white cards with a soft
  navy shadow, navy (`#00175f`) headings. **On light, "act here" is navy with white text**: the
  `gradient-cta` keeps the flagship's lift, shine and shadow in navy (Zjak). Cyan only as thin
  lines (the 90-day line, the closing scene).
- **The navbar follows the page under it** (`data-nav-tone="light"` regions): white glass, navy
  links, `capucor-logo-on-light.png`. The mobile sheet stays dark. On the homepage the light region
  starts after the dawn (from WHY), so the navbar never turns light over the navy gradient.
- **WHY** (`WhySection`): the belief sticks 200 px from the top while the four HOWs pass; the HOWs
  appear one by one once the belief's centre is 60 % down the screen (`MidReveal`), then stay.
- **Your first 90 days** (`NinetyDayJourney`): a day 0–90 line; stage 1 slides in as it enters, the
  stage pins on desktop (1024 × 700 and up) and each stage slides in from the right as the line
  reaches it, its milestones tick at 20/50/80 % of its segment and a Day 30/60/90 flag pops at the
  end. Phones get a vertical line that fills as you read. Stages line up row by row (subgrid).
  Every tick must happen on screen.
- **The closing scene** (`FinalCTA`): no card. A generated Highveld morning sky with the paper
  plane (`public/home/morning-sky.jpg`, Higgsfield, no people or logos), cropped above the tree
  line, warming into gold and dusk where it meets the footer; a gentle scroll-driven parallax
  where supported. The copy sits level with the plane on desktop.
- All of it is transform and opacity only, visible without JavaScript, and still under reduced
  motion (nothing armed, everything shown and ticked).

### Multi-card alignment (pricing, comparison rows)

- Rows of peer cards align their internal rows via CSS subgrid, not hand-tuned heights. The
  grid declares `grid-template-rows: auto auto … 1fr` and each card uses
  `grid-template-rows: subgrid` (see `.pricing-grid-container` / `.pricing-card-item` in
  `globals.css`).
- **Card top edges grow by `transform: scaleX()`, never `left`/`right`.** Check a large price
  (e.g. R 46 900) at 360 px and at 1024 px when changing the calculator's price bar.
- **Always reserve a row even when a card has no content for it** — render an invisible
  placeholder (`h-0 w-0 opacity-0 aria-hidden`) so the subgrid row still exists and the
  cards line up. Content that only some cards carry goes inside a shared row instead, so every list still starts on the same line.

### Tailwind layering gotcha

- **Don't mix responsive shorthand with base side-overrides.** `p-4 sm:p-5 pr-12` silently
  loses the right padding at `sm+` — the `sm:p-5` media-query rule lands later in the cascade
  and resets all four sides. Pair them per breakpoint instead: `p-4 pr-14 sm:p-5 sm:pr-16`.
  (This is how the add-on card's corner toggle ended up overlapping its price.)

### Repeated component treatments

- When a visual element appears on some cards in a set, give it to **all** peers for rhythm;
  vary only the icon and copy, keep the styling byte-identical. No choice in the calculator carries a
  "Recommended" badge (parked by the owner, 2026-12-31).
- **A card with content is an `article`, never a `<button>` wrapping content** (design
  review D2, 2026-10-25): a `<button>` may hold phrasing content only, and its name hides
  everything inside it from screen readers. A selectable card keeps one real button whose
  `::after` covers the card.
- **Calculator (`components/pricing/builder/PackageBuilder.tsx`, owner, 2026-12-31; questions, 2027-01-02):**
  four pages: what they need, their business, the fee, and the package on paper before their details.
  Every page opens with a centred heading and the progress bar (`IntroHeading.tsx`), as wide as the
  page's panel; no step names. One calm panel (`.calc-panel`) holds rows with hairlines between:
  **the question left, its answer right**; answers of two or three words go below the question on a phone.
  No category headings, cards or lines of text under an answer: what a question means is a short text behind its
  info icon (`InfoTooltip`), and the full detail is on the overview (owner, 2027-01-02: "Read more" folds and an
  always-open explanation section were both tried and dropped). Yes/no facts start with neither chosen; extras are
  switches; the headcount stays in view, greyed out, until payroll is a yes;
  two or three options are segments (`Choices.tsx`: cyan outline, light tint, tick). An answer that can't
  be given yet stays in place, muted, with its reason tied to the control (`aria-describedby`).
  The fee has one home per screen size (`Fee.tsx`, owner, 2027-01-02): from 1120 px a card beside the questions that
  stays in view, below that the proposal's bottom bar. It lights up once on each change.
  Every button in the calculator is the homepage's pair: `Button` `lg` with `gradient-cta`, or `variant="outline"`.
  ⛔ No price and no price difference sits on a choice: the fee shows in four categories on the last page alone
  (`feeCategories`: accounting, bookkeeping, payroll, add-ons). The proposal lists every line.
- **Every answer can be changed on the last page** (`SelectionEditor.tsx`, owner, 2027-01-02): each is a button under the
  package's name and opens its own question in a pop-up, with the new total. It uses the same questions as the earlier pages
  (`BusinessFields`, `PackageQuestions`), and nothing changes until it is saved.
- **The last page's way on sits right under the total** (owner, 2027-01-02), above the schedule, and jumps to the details
  form, which is always open below the paper.
- **The last page is the proposal's own paper** (`PackageOverview.tsx`): `.document-paper`, `DocSection`,
  `FeeLines` and `FeeTotal` are shared with the proposal (`ProposalSections.tsx`), so change them for both.
  Its rows (`lib/packagePlain.ts`) must match the
  signed schedule (`lib/builtPackageWording.ts`): change both together. The browser sends answers, never
  prices; `/api/proposals` prices and freezes them. Dropdown lists render in a portal so they sit above the
  buttons. Priority support is offered to new clients while `PRIORITY_SUPPORT_FOR_NEW_CLIENTS`
  (`packageParts.ts`) is on. The button into the fee reads "See my price"; links from the rest of the site
  keep "See your price".

### Price display

- Show the amount and the period (`/month`) on one baseline-aligned row: the period is a
  small `whitespace-nowrap` subtext to the right of the price, never stacked below it and
  never allowed to wrap. The calculator's fee card shows the amount alone, because its title says
  "Your monthly fee" (owner, 2027-01-02); its bottom bar has no title, so it keeps "per month". Use `AnimatedPrice` for ZAR amounts (handles the animated count-up,
  the `R` glyph, tabular nums, and reduced-motion). See `Fee.tsx`.
- Prices read **"R 5 750"**: a space between thousands, no cents (decided 2026-10-13, on
  every surface). Never format a price by hand: use `formatZAR` / `formatZARNumber`
  (`src/lib/utils.ts`), or `formatZAR` in `src/lib/email/messages.mjs` for emails. Both
  spaces are no-break spaces (U+00A0), so a price cannot wrap even without `whitespace-nowrap`.
  The hero's bank statement and slips keep statement style ("R 42 000.00"): they depict
  documents, not Capucor prices.

### Voice & copy (applies to all UI text)

Plain, direct, human. The rules below are the essentials; the **full website guide**
(complete banned-vocab list, ✅/❌ examples, South African specificity, sample copy) lives in
[`docs/voice-and-copy.md`](./voice-and-copy.md) — read it before writing or reviewing
user-visible copy.

⚠️ **Neither this section nor that guide owns Capucor brand voice.** The canonical
cross-product standard is the brand voice-and-content page in the owner's private workspace
(migrated from `capucor-docs/rules/brand-voice-and-content.md`; `capucor-docs` is archived and
read-only). Named in prose — a relative link across repositories would not resolve. It governs shared brand rules; the website guide governs capucor.com implementation
detail only, and loses to the standard on anything shared.

- **Banned vocab:** "best-in-class", "tech-forward", "cutting-edge", "seamless", "leverage",
  "robust", "purpose-built", and similar marketing filler. **Banned structures:** em-dash
  overuse, "not just X, but Y" negative parallelism, triple-repetition ("always …, always …,
  always …" / "no …, no …, no …"). Write what the thing does, not how impressive it is.
  Headings are sentence case.
- **South African specificity is a strength:** SARS, CIPC, EMP201, VAT201, POPIA, SAICA, etc.
  — use the real terms, never soften them into generic equivalents.
- **Apostrophes in JSX text must be `&apos;`.** Raw `'` in literal JSX text content (e.g.
  `<p>You'll see…</p>`) trips the `react/no-unescaped-entities` ESLint rule and breaks CI —
  write `You&apos;ll`. Applies only to literal JSX text; apostrophes inside JS string
  literals (e.g. an array rendered via `{item.body}`) are fine as-is.
