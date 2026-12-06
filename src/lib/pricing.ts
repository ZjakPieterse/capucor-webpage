// Web-owned since 2026-10-07 (web-standalone phase 2). Keep pricing.test.ts
// passing.
//
// ⚠️ The retry runner (scripts/reconcile-deliveries.mjs) imports this file
// under plain Node, which strips the types but resolves no `@/` alias. So
// runtime imports here stay relative with a `.ts` extension (only `import type`
// may use `@/`), and only erasable TypeScript is allowed (no enums or
// namespaces). src/__tests__/reconcile-proposal-lines.test.ts loads the runner
// under plain Node to hold this.

import { PRICING_ADDONS, addonIncludedInTier, tierDisplayName, type PricingAddon } from '../config/tiers.ts';
import type { Bracket, BracketValue, Service } from '@/types';

// Basic, and any other slug, prices at the Basic column: the payroll-only
// package is payroll at its Basic price, the flat rate it has in every package.
export function bracketPrice(
  bracket: Pick<Bracket, 'basic_price' | 'pro_price' | 'premium_price'>,
  tierSlug: string
): number {
  if (tierSlug === 'pro')     return bracket.pro_price;
  if (tierSlug === 'premium') return bracket.premium_price;
  return bracket.basic_price;
}

export function monthlyTotal(
  selectedSlugs: string[],
  bracketSelections: Record<string, BracketValue>,
  tierSlug: string,
  allBrackets: Pick<Bracket, 'service_slug' | 'ordinal' | 'basic_price' | 'pro_price' | 'premium_price'>[]
): number {
  return selectedSlugs.reduce((sum, slug) => {
    const sel = bracketSelections[slug];
    if (sel === 'enterprise' || sel === undefined) return sum;
    const b = allBrackets.find((x) => x.service_slug === slug && x.ordinal === sel);
    return b ? sum + bracketPrice(b, tierSlug) : sum;
  }, 0);
}

export interface ProposalLineItem {
  slug: string;
  name: string;
  label: string | null;
  price: number;
}

// ── The core service ─────────────────────────────────────────────────────────
//
// Accounting and bookkeeping are the core of every package (calculator-v2).
// Proposals store and price them as two services on their own ladders, and
// every surface lists them as two lines, Accounting and Bookkeeping (Zjak,
// 2026-12-01: "shown separately everywhere"; this replaces the one "Monthly
// accounting" line of the 2026-10-06 decision). Proposals sent before keep
// their frozen one-line snapshot.

export const CORE_SERVICE_SLUGS = ['accounting', 'bookkeeping'] as const;

/**
 * Null when the selection carries the core service (accounting and
 * bookkeeping, each with a priced bracket), else the message to show.
 * /api/proposals refuses a proposal without it.
 */
export function coreServiceError(
  services: string[],
  brackets: Record<string, BracketValue>,
): string | null {
  const missing = CORE_SERVICE_SLUGS.some(
    (slug) => !services.includes(slug) || typeof brackets[slug] !== 'number',
  );
  return missing
    ? 'Monthly accounting (a revenue band and a transaction band) is part of every package. Choose both to continue.'
    : null;
}

/**
 * Null when the selection is a valid payroll-only proposal (payroll alone,
 * with a priced headcount), else the message to show. /api/proposals refuses
 * the payroll-only package with anything else in it (2026-10-18).
 */
export function payrollOnlyError(
  services: string[],
  brackets: Record<string, BracketValue>,
): string | null {
  const ok = services.length === 1 && services[0] === 'payroll' && typeof brackets.payroll === 'number';
  return ok ? null : 'Payroll on its own needs only payroll and a number of employees.';
}

// "10 Mil – 15 Mil" → "R10m to R15m"; "350 Mil+" → "R350m+"; "0 – 1 Mil" → "R0 to R1m".
function revenueBand(label: string): string {
  if (/^dormant$/i.test(label.trim())) return 'Dormant';
  const amount = (s: string) => {
    const m = s.trim().match(/^([\d.]+)\s*(Mil)?\s*(\+)?$/i);
    return m ? `R${m[1]}${m[2] ? 'm' : ''}${m[3] ?? ''}` : null;
  };
  const parts = label.split(/\s*[–-]\s*/);
  const formatted = parts.map(amount);
  if (formatted.some((p) => p === null)) return label;
  return formatted.join(' to ');
}

/**
 * A price list is issued at ordinal (version × 1000) + band, band 0 being the
 * dormant row (October accounting and bookkeeping at 0+n, payroll at 1000+n; the
 * 2026-12-06 reset at 2000+n). Maps a stored ordinal to the active row of the
 * same band, so a staff review opens on the current ladder. No match: unchanged.
 */
export function currentBandOrdinal(
  serviceSlug: string,
  ordinal: number,
  activeBrackets: Pick<Bracket, 'service_slug' | 'ordinal'>[],
): number {
  const band = ordinal % 1000;
  return activeBrackets.find((b) => b.service_slug === serviceSlug && b.ordinal % 1000 === band)?.ordinal ?? ordinal;
}

/**
 * A bracket label in plain form for the client (F17, October 2026 review).
 * The rows in `brackets.label` stay as they are; this only changes display.
 * Unrecognised labels pass through unchanged.
 */
export function formatBandLabel(serviceSlug: string, label: string | null): string | null {
  if (!label) return label;
  const raw = label.trim();
  if (serviceSlug === 'accounting') return revenueBand(raw);
  if (serviceSlug === 'bookkeeping') {
    if (/^dormant$/i.test(raw)) return 'no transactions';
    const m = raw.match(/^up to\s+([\d,]+)$/i);
    return m ? `up to ${Number(m[1]!.replace(/,/g, '')).toLocaleString('en-US')} transactions` : raw;
  }
  if (serviceSlug === 'payroll') {
    const m = raw.match(/^employees:\s*(\d+)$/i);
    if (m) return `${m[1]} ${m[1] === '1' ? 'employee' : 'employees'}`;
  }
  return raw;
}

// One priced line per selected service, for the proposal summary, email, and
// proposal page. Enterprise / unconfigured selections are skipped (they carry
// no self-serve price). Shares its price source with monthlyTotal so the lines
// always sum to the displayed total. Accounting and Bookkeeping come first, in
// that order, then the rest as selected, so every surface lists the lines alike
// whatever order the services arrive in.
export function buildLineItems(
  selectedSlugs: string[],
  bracketSelections: Record<string, BracketValue>,
  tierSlug: string,
  services: Pick<Service, 'slug' | 'name'>[],
  allBrackets: Pick<Bracket, 'service_slug' | 'ordinal' | 'label' | 'basic_price' | 'pro_price' | 'premium_price'>[]
): ProposalLineItem[] {
  const items: ProposalLineItem[] = [];
  const core = CORE_SERVICE_SLUGS as readonly string[];
  const ordered = [
    ...core.filter((slug) => selectedSlugs.includes(slug)),
    ...selectedSlugs.filter((slug) => !core.includes(slug)),
  ];
  for (const slug of ordered) {
    const sel = bracketSelections[slug];
    if (sel === 'enterprise' || sel === undefined) continue;
    const bracket = allBrackets.find((x) => x.service_slug === slug && x.ordinal === sel);
    if (!bracket) continue;
    items.push({
      slug,
      name: services.find((s) => s.slug === slug)?.name ?? slug,
      label: formatBandLabel(slug, bracket.label ?? null),
      price: bracketPrice(bracket, tierSlug),
    });
  }
  return items;
}

// ── Add-on tokens ────────────────────────────────────────────────────────────
//
// proposals.addons stores one token per add-on: the slug, or "slug:count" for a
// per-unit add-on (e.g. "personal-tax:3"). A token with no count, or a count
// that is not a whole number of at least 1, reads as 1 — so every row written
// before counts existed still prices exactly as it did.

export interface AddonSelection {
  addon: PricingAddon;
  quantity: number;
}

export function parseAddonToken(token: string): { slug: string; quantity: number } {
  const [slug = '', count] = token.split(':');
  const n = count === undefined ? 1 : Number(count);
  return { slug, quantity: Number.isInteger(n) && n >= 1 ? n : 1 };
}

/** The token for an add-on and count: "slug:count" for a per-unit add-on, else the slug. */
export function addonToken(slug: string, quantity = 1): string {
  const addon = PRICING_ADDONS.find((a) => a.slug === slug);
  return addon?.unit ? `${slug}:${quantity}` : slug;
}

// Whitelisted selections from a token list, one per add-on, in PRICING_ADDONS
// order. Unknown slugs drop; a repeated slug keeps its largest count; a
// per-unit count is capped at the add-on's max and a flat add-on is always 1.
export function resolveAddons(tokens: string[]): AddonSelection[] {
  const counts = new Map<string, number>();
  for (const token of tokens) {
    const { slug, quantity } = parseAddonToken(token);
    counts.set(slug, Math.max(counts.get(slug) ?? 0, quantity));
  }
  const out: AddonSelection[] = [];
  for (const addon of PRICING_ADDONS) {
    const q = counts.get(addon.slug);
    if (q === undefined) continue;
    out.push({ addon, quantity: addon.unit ? Math.min(q, addon.unit.max) : 1 });
  }
  return out;
}

// The add-on tokens a proposal carries for a package: the selected ones on the
// PRICING_ADDONS whitelist, plus every offered add-on the package includes (Dext
// from Pro up). A hidden add-on the package includes is dropped (the Xero
// invoicing charge, retired 2026-10-06, means nothing from Pro up); a scope
// flag is always kept.
export function addonsForTier(selectedAddons: string[], tierSlug: string): string[] {
  const selected = new Map(resolveAddons(selectedAddons).map((s) => [s.addon.slug, s.quantity]));
  const out: string[] = [];
  for (const addon of PRICING_ADDONS) {
    const included = addonIncludedInTier(addon, tierSlug);
    const q = selected.get(addon.slug);
    if (q !== undefined) {
      if (addon.hidden && !addon.scopeFlag && included) continue;
      out.push(addonToken(addon.slug, q));
    } else if (included && !addon.hidden) {
      out.push(addon.slug);
    }
  }
  return out;
}

// Monthly price of one add-on selection on a package: price × count, or 0 when
// the package includes it.
function selectionPrice({ addon, quantity }: AddonSelection, tierSlug: string): number {
  return addonIncludedInTier(addon, tierSlug) ? 0 : addon.priceZAR * quantity;
}

// Monthly total of the selected add-ons, folded ones included. An add-on the
// package includes costs nothing. Unknown slugs are ignored — PRICING_ADDONS
// doubles as the whitelist.
export function addonTotal(selectedAddons: string[], tierSlug: string): number {
  return resolveAddons(selectedAddons).reduce((sum, s) => sum + selectionPrice(s, tierSlug), 0);
}

// One line per add-on, appended after the service lines in the proposal
// summary, email, and proposal page. An add-on the package includes shows at
// R 0.00 with an "Included in <package>" label; a per-unit add-on shows its
// count; one with a `chargedLabel` (Dext on Basic) shows that when charged.
// Scope flags and folded add-ons (see foldAddonsIntoLines) get no line.
export function buildAddonLineItems(selectedAddons: string[], tierSlug: string): ProposalLineItem[] {
  const items: ProposalLineItem[] = [];
  for (const sel of resolveAddons(selectedAddons)) {
    const { addon, quantity } = sel;
    if (addon.scopeFlag || addon.foldIntoService) continue;
    const included = addonIncludedInTier(addon, tierSlug);
    const count = addon.unit ? `${quantity} ${quantity === 1 ? addon.unit.singular : addon.unit.plural}` : null;
    items.push({
      slug: addon.slug,
      name: addon.name,
      label: included ? `Included in ${tierDisplayName(tierSlug)}` : (count ?? addon.chargedLabel ?? null),
      price: selectionPrice(sel, tierSlug),
    });
  }
  return items;
}

// Adds each folded add-on's price into the line of the service it folds into
// (the retired Xero invoicing charge into Accounting on Basic, on proposals
// sent before 2026-10-06), so the lines still sum
// to the total without a separate line. If that service has no line, the
// add-on gets its own line rather than vanishing from the breakdown.
export function foldAddonsIntoLines(
  lines: ProposalLineItem[],
  selectedAddons: string[],
  tierSlug: string,
): ProposalLineItem[] {
  const out = lines.map((l) => ({ ...l }));
  for (const sel of resolveAddons(selectedAddons)) {
    const target = sel.addon.foldIntoService;
    const price = selectionPrice(sel, tierSlug);
    if (!target || price === 0) continue;
    const line = out.find((l) => l.slug === target);
    if (line) {
      line.price += price;
    } else {
      out.push({ slug: sel.addon.slug, name: sel.addon.name, label: null, price });
    }
  }
  return out;
}

function titleCase(slug: string): string {
  return slug
    .split(/[-_]/)
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(' ');
}

// Every line a proposal shows, in order: the service lines (a folded add-on
// priced inside its service; accounting and bookkeeping as their own lines),
// then one line per add-on. `addonSlugs` is the package's
// token list (addonsForTier). The one source for the first proposal email, the
// proposal page, signing and the PDF (all via priceProposalSelection) and the
// retried proposal emails (scripts/reconcile-deliveries.mjs), so every surface
// lists the same lines and they sum to the total.
export function buildProposalLineItems(
  services: string[],
  bracketSelections: Record<string, BracketValue>,
  tierSlug: string,
  addonSlugs: string[],
  allBrackets: Pick<Bracket, 'service_slug' | 'ordinal' | 'label' | 'basic_price' | 'pro_price' | 'premium_price'>[]
): ProposalLineItem[] {
  const serviceCatalogue = services.map((slug) => ({ slug, name: titleCase(slug) }));
  const serviceLines = buildLineItems(services, bracketSelections, tierSlug, serviceCatalogue, allBrackets);
  return [
    ...foldAddonsIntoLines(serviceLines, addonSlugs, tierSlug),
    ...buildAddonLineItems(addonSlugs, tierSlug),
  ];
}

/** True when the add-on tokens mark the business as not VAT-registered. */
export function notVatRegistered(selectedAddons: string[]): boolean {
  return resolveAddons(selectedAddons).some((s) => s.addon.slug === 'not-vat-registered');
}

export function hasEnterpriseService(
  selectedSlugs: string[],
  brackets: Record<string, BracketValue>
): boolean {
  return selectedSlugs.some((slug) => brackets[slug] === 'enterprise');
}

