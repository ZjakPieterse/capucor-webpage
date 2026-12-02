import { PRICING_ADDONS } from '@/config/tiers';
import { parseAddonToken } from '@/lib/pricing';
import { fixedAddonTokens, normaliseChosenAddons, type ProposalOption } from '@/lib/proposalOptions';

// The choose-and-sign thread (redesign, Zjak 2026-12-02): which sections are
// open and what signing sends. Pure, so the rules are tested apart from the
// page. The page shows exactly what signing commits: the proposal and the
// signature are worked out from the same selection.

/** The sections of the thread, in order. Sign opens with the proposal. */
export type ThreadStage = 'choose' | 'extras' | 'proposal';

/** The extras a client can switch on (every add-on offered on the add-ons step). */
export const CHOOSER_EXTRAS = PRICING_ADDONS.filter((a) => !a.hidden && !a.scopeFlag);

export function extraToken(slug: string, quantity: number): string {
  const addon = PRICING_ADDONS.find((a) => a.slug === slug);
  return addon?.unit ? `${slug}:${quantity}` : slug;
}

/** The extras on offer for a package; none for a row sent before options. */
export function extrasOffered(option: ProposalOption, locked = false) {
  if (locked) return [];
  return CHOOSER_EXTRAS.filter((a) => typeof option.addon_prices[extraToken(a.slug, 1)] === 'number');
}

/**
 * The package the page opens on, from the option flags only (never a
 * hard-coded tier): the pre-selected one, or the only one. A calculator
 * proposal sent with nothing pre-selected (E4) opens with no choice.
 */
export function initialChoice<T extends { option: ProposalOption }>(options: T[]): T | null {
  return options.find((o) => o.option.preselected) ?? (options.length === 1 ? options[0]! : null);
}

/**
 * How far the thread is open when the page loads. Nothing chosen: the
 * packages. A choice already made (staff-issued, a renewal, a visitor's own
 * pick before 2 Dec): the next decision, the extras, or the proposal when the
 * package has none. A single package (payroll only, a locked row): open to
 * the proposal, ready to sign (its extras, if any, open above it).
 */
export function initialStage(choosing: boolean, chosen: { option: ProposalOption; locked?: boolean } | null): ThreadStage {
  if (!chosen) return 'choose';
  if (!choosing) return 'proposal';
  if (extrasOffered(chosen.option, chosen.locked).length > 0) return 'extras';
  return 'proposal';
}

/** The ticks a package opens with: the visitor's own picks, without the ones the package includes. */
export function initialTicks(option: ProposalOption | null): Record<string, number> {
  const out: Record<string, number> = {};
  if (!option) return out;
  const fixed = new Set(fixedAddonTokens(option));
  for (const token of option.default_addons) {
    if (fixed.has(token)) continue;
    const { slug, quantity } = parseAddonToken(token);
    out[slug] = quantity;
  }
  return out;
}

/** The ticked extras as tokens. */
export function tickedTokens(ticks: Record<string, number>): string[] {
  return Object.entries(ticks)
    .filter(([, n]) => n > 0)
    .map(([slug, n]) => extraToken(slug, n));
}

/**
 * What signing sends for the visible choice: the package and its add-on
 * tokens, priced by the server from the same frozen snapshot. A locked row
 * signs its stored add-ons.
 */
export function signSelection(
  chosen: { option: ProposalOption; locked?: boolean },
  ticks: Record<string, number>,
): { tierSlug: string; addons: string[] } {
  const { option } = chosen;
  const addons = chosen.locked ? option.default_addons : normaliseChosenAddons(option, tickedTokens(ticks));
  return { tierSlug: option.tier_slug, addons };
}
