import { PRICING_ADDONS, type PricingAddon } from '@/config/tiers';
import { parseAddonToken } from '@/lib/pricing';
import { fixedAddonTokens, isBuiltOption, normaliseChosenAddons, type ProposalOption } from '@/lib/proposalOptions';

// The proposal steps (separate screens, Zjak 2026-12-12; the 2 Dec redesign's
// thread before it): which screens a proposal has, where a link opens and what
// signing sends. Pure, so the rules are tested apart from the page. The page
// shows exactly what signing commits: the proposal and the signature are
// worked out from the same selection.

/** The screens, in order. Each is its own browser-history entry (?step=). */
export type ProposalStep = 'welcome' | 'package' | 'extras' | 'review' | 'sign';

export const STEP_ORDER: readonly ProposalStep[] = ['welcome', 'package', 'extras', 'review', 'sign'];

/** The navbar's step names (copy approved by Zjak 2026-12-12). */
export const STEP_LABELS: Record<ProposalStep, string> = {
  welcome: 'Welcome',
  package: 'Package',
  extras: 'Extras',
  review: 'Review',
  sign: 'Sign',
};

/** The extras a client can switch on (every add-on offered on the add-ons step). */
export const CHOOSER_EXTRAS = PRICING_ADDONS.filter((a) => !a.hidden && !a.scopeFlag);

export function extraToken(slug: string, quantity: number): string {
  const addon = PRICING_ADDONS.find((a) => a.slug === slug);
  return addon?.unit ? `${slug}:${quantity}` : slug;
}

/** An extra as the Extras screen shows it. */
export type ExtraOffer = Pick<PricingAddon, 'slug' | 'name' | 'description' | 'unit'>;

/** The extras on offer for a package; none for a row sent before options. A built package has its own list. */
export function extrasOffered(option: ProposalOption, locked = false): ExtraOffer[] {
  if (locked) return [];
  if (isBuiltOption(option)) {
    return option.wording.extras.map(({ slug, name, description, max }) => ({
      slug,
      name,
      description,
      ...(max !== undefined && { unit: { singular: 'person', plural: 'people', max } }),
    }));
  }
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

/**
 * The screens a proposal has (variants, Zjak 2026-12-12): Package only when
 * there is a choice of packages; Extras only when the chosen package offers
 * any (before a choice: when any package does). Payroll only and a row sent
 * before options: Welcome, Review, Sign.
 */
export function stepsFor<T extends { option: ProposalOption; locked?: boolean }>(
  options: T[],
  chosen: T | null,
): ProposalStep[] {
  const choosing = options.length > 1;
  const extras = chosen
    ? extrasOffered(chosen.option, chosen.locked).length > 0
    : options.some((o) => extrasOffered(o.option, o.locked).length > 0);
  return STEP_ORDER.filter((s) => (s === 'package' ? choosing : s === 'extras' ? extras : true));
}

/** Where the page stands: the screen, the package and the ticked extras. */
export interface StepState {
  step: ProposalStep;
  tierSlug: string | null;
  ticks: Record<string, number>;
}

/** The ticks in a ?x= list ("personal-tax:3,category-tracking"): offered extras only, counts in range. */
export function ticksFromParam(param: string, extras: readonly ExtraOffer[] = CHOOSER_EXTRAS): Record<string, number> {
  const out: Record<string, number> = {};
  for (const token of param.split(',')) {
    if (!token) continue;
    const { slug, quantity } = parseAddonToken(token);
    const addon = extras.find((a) => a.slug === slug);
    if (!addon) continue;
    const max = addon.unit?.max ?? 1;
    const n = Number.isFinite(quantity) ? Math.floor(quantity) : 1;
    out[slug] = Math.min(max, Math.max(1, n));
  }
  return out;
}

/**
 * The state a URL asks for (?step=, ?pkg=, ?x=), checked against the
 * proposal, so a reload keeps the step and the choices and a hand-edited link
 * never shows a step without its choice. No ?pkg: the pre-selected package
 * (initialChoice). No ?x: that package's own picks. A step this proposal does
 * not have falls back to Welcome; one past Package before a choice, to Package.
 */
export function readStepState<T extends { option: ProposalOption; locked?: boolean }>(
  params: { get(name: string): string | null },
  options: T[],
): StepState {
  const fromUrl = params.get('pkg');
  const chosen = options.find((o) => o.option.tier_slug === fromUrl) ?? initialChoice(options);
  const x = params.get('x');
  // A built package offers its own extras (T3), so a reload keeps them and the total.
  const offered = chosen && isBuiltOption(chosen.option) ? extrasOffered(chosen.option) : CHOOSER_EXTRAS;
  const ticks = x === null ? initialTicks(chosen?.option ?? null) : ticksFromParam(x, offered);
  const steps = stepsFor(options, chosen);
  const asked = params.get('step') as ProposalStep | null;
  let step: ProposalStep = asked && steps.includes(asked) ? asked : 'welcome';
  if (!chosen && STEP_ORDER.indexOf(step) > STEP_ORDER.indexOf('package')) step = 'package';
  return { step, tierSlug: chosen?.option.tier_slug ?? null, ticks };
}

/** The query for a state, keeping any other parameter the link carries. */
export function stepQuery(current: string, state: StepState): string {
  const params = new URLSearchParams(current);
  params.set('step', state.step);
  if (state.tierSlug) params.set('pkg', state.tierSlug);
  else params.delete('pkg');
  params.set('x', tickedTokens(state.ticks).join(','));
  return `?${params.toString()}`;
}
