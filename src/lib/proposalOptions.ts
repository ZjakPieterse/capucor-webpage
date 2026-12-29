// Options proposals (proposal-journey PR 3, decision 2026-11-30): one proposal
// carries 1-3 priced packages for the same answers, frozen at send in
// proposals.options (shape in supabase/migrations/008_one_step_signing.sql).
// The client chooses the package and ticks extras while signing; the
// sign_proposal RPC prices the choice from this snapshot, never from live
// brackets, and every renderer (page, PDF, emails, retry runner) reads it too.
//
// ⚠️ The retry runner (scripts/reconcile-deliveries.mjs) imports this file
// under plain Node: runtime imports stay relative with a `.ts` extension and
// only erasable TypeScript is allowed (see the note at the top of pricing.ts).

import { PAYROLL_ONLY_TIER, PRICING_ADDONS, addonIncludedInTier, isAnswerAddon, tierDisplayName } from '../config/tiers.ts';
import { addonTotal, addonsForTier, parseAddonToken, resolveAddons, type ProposalLineItem } from './pricing.ts';
import { isRenewal } from './renewals.ts';
import { BUILT_PACKAGE_TIER } from '../config/packageParts.ts';
import { EARLIER_TERMS_VERSION, holdsTerms } from '../config/proposalTerms.ts';
import {
  BUILT_MODEL,
  builtExtraTokens,
  builtLineSlugs,
  isBuiltChoices,
  isBuiltWording,
  type BuiltChoices,
  type BuiltWording,
} from './builtPackageWording.ts';

/** One frozen service line (excl. add-ons): what the PDF and emails list. */
// Type aliases, not interfaces, so a snapshot is assignable to the generated
// `Json` column type without a cast.
export type OptionLineItem = {
  slug: string;
  name: string;
  bracket_label: string | null;
  price_zar: number;
};

/** One priced package, as stored in proposals.options. */
export type ProposalOption = {
  tier_slug: string;
  /** Services only, excl. add-ons and VAT. */
  base_monthly_zar: number;
  /** 0 while Capucor is not VAT-registered. */
  vat_rate: number;
  line_items: OptionLineItem[];
  /** Every add-on token offered on this package, at this package's price (0 when included). */
  addon_prices: Record<string, number>;
  /** The tokens ticked when the proposal opens: the visitor's picks for this package. */
  default_addons: string[];
  /**
   * The package the page opens on. Calculator: the visitor's own, marked "Your
   * choice". Staff-issued (PR 4): the Recommended one, else the client's
   * current package, else the first, with no "Your choice" badge.
   */
  preselected?: boolean;
  /** Staff marked it "Recommended" (internal builder, PR 4). */
  recommended?: boolean;
  /** The client's package today (a review or a legacy client): "Your current package". */
  current?: boolean;
  /** The engagement terms it was sent with. Absent on everything sent before 2027.1. */
  terms_version?: string;
  /**
   * A package built from parts (2026-12-29): the marker, what the client chose
   * and the frozen wording. All three or none; anything else is damaged.
   */
  model?: typeof BUILT_MODEL;
  built?: BuiltChoices;
  wording?: BuiltWording;
};

/** An option of a package built from parts, with everything it needs. */
export type BuiltOption = ProposalOption & { model: typeof BUILT_MODEL; built: BuiltChoices; wording: BuiltWording };

export function isBuiltOption(option: ProposalOption): option is BuiltOption {
  return option.model === BUILT_MODEL;
}

/** The engagement terms a proposal is shown and signed under: the ones it was sent with. */
export function optionTermsVersion(option: Pick<ProposalOption, 'terms_version'> | null | undefined): string {
  return option?.terms_version ?? EARLIER_TERMS_VERSION;
}

/**
 * Who signs the personal note on a staff-issued proposal. internal.capucor.com
 * is Zjak's alone (Access policy; widening it is out of scope, proposal-journey
 * spec), so the note is his.
 */
export const STAFF_NOTE_FROM = 'Zjak Pieterse';

/** Staff-issued proposals stay open 21 days (decision 2026-11-30 item 18); the calculator's 7. */
export const STAFF_PROPOSAL_TTL_DAYS = 21;

/**
 * The "Proposal emailed" fields that come from the row rather than the
 * snapshot: the staff-issued wording and note, a review's start date and, for
 * a renewal (PR 5), today's fee. The
 * Worker and the retry runner both spread this, so a retry rebuilds the same
 * email (reconcile-deliveries.mjs selects these columns).
 */
export function createdEmailRowFields(row: {
  issued_by?: string | null;
  personal_note?: string | null;
  effective_from?: string | null;
  kind?: string | null;
  previous_monthly_zar?: number | string | null;
}): {
  staffIssued: boolean;
  personalNote: string | null;
  noteFrom: string | null;
  effectiveFrom: string | null;
  /** A renewal (PR 5): "Your updated plan", today's fee beside each new one. */
  renewal: boolean;
  previousMonthlyZAR: number | null;
} {
  const staffIssued = !!row.issued_by;
  const note = staffIssued && row.personal_note ? row.personal_note : null;
  const renewal = isRenewal(row);
  const previous = row.previous_monthly_zar;
  return {
    staffIssued,
    personalNote: note,
    noteFrom: note ? STAFF_NOTE_FROM : null,
    effectiveFrom: row.effective_from ?? null,
    renewal,
    previousMonthlyZAR: renewal && previous !== null && previous !== undefined ? Number(previous) : null,
  };
}

// The extras a client can tick on the proposal page: every add-on offered on
// the add-ons step (not hidden), each per-unit add-on at every count from 1 to
// its max. Scope flags (not VAT-registered) come from the answers, not a tick.
export function offeredAddonTokens(): string[] {
  const out: string[] = [];
  for (const addon of PRICING_ADDONS) {
    if (addon.hidden || addon.scopeFlag) continue;
    if (addon.unit) {
      for (let n = 1; n <= addon.unit.max; n++) out.push(`${addon.slug}:${n}`);
    } else {
      out.push(addon.slug);
    }
  }
  return out;
}

/** The add-on price list for one package: every offered token plus the given fixed ones. */
export function addonPricesFor(tierSlug: string, fixedTokens: string[] = []): Record<string, number> {
  const prices: Record<string, number> = {};
  for (const token of [...offeredAddonTokens(), ...fixedTokens]) {
    prices[token] = addonTotal([token], tierSlug);
  }
  return prices;
}

/** The tokens a client cannot untick on this package: answer-driven tokens and add-ons it includes. */
export function fixedAddonTokens(option: Pick<ProposalOption, 'tier_slug' | 'default_addons' | 'model'>): string[] {
  if (option.model === BUILT_MODEL) return []; // every extra is the client's own choice
  return option.default_addons.filter((token) => {
    const addon = PRICING_ADDONS.find((a) => a.slug === parseAddonToken(token).slug);
    return !!addon && (isAnswerAddon(addon) || addonIncludedInTier(addon, option.tier_slug));
  });
}

/**
 * The add-on tokens to sign for a chosen package: the client's ticks, kept
 * only where the snapshot prices them, plus the package's fixed tokens, in
 * the canonical order (addonsForTier). Never trusts the client to keep a scope
 * flag or an included add-on.
 */
export function normaliseChosenAddons(option: ProposalOption, chosen: string[]): string[] {
  if (isBuiltOption(option)) return builtOrder(option, chosen);
  const fixed = fixedAddonTokens(option);
  const priced = chosen.filter((token) => typeof option.addon_prices[token] === 'number');
  return addonsForTier([...priced, ...fixed], option.tier_slug).filter(
    (token) => typeof option.addon_prices[token] === 'number',
  );
}

/** A built package's extras in its own order, one entry for each extra. */
function builtOrder(option: BuiltOption, chosen: string[]): string[] {
  const seen = new Set<string>();
  return builtExtraTokens(option.built).filter((token) => {
    const slug = token.split(':')[0]!;
    if (!chosen.includes(token) || seen.has(slug)) return false;
    seen.add(slug);
    return true;
  });
}

/**
 * The extras to sign on a built package, or null when the request holds
 * anything the proposal does not offer, or one extra twice. Signing refuses
 * then: it never drops or corrects what the client asked for.
 */
export function builtAddonsToSign(option: BuiltOption, chosen: string[]): string[] | null {
  const addons = builtOrder(option, chosen);
  return addons.length === chosen.length && new Set(chosen).size === chosen.length ? addons : null;
}

/** The monthly fee for a package and its ticked add-ons, from the snapshot (as sign_proposal computes it). */
export function optionMonthly(option: ProposalOption, addons: string[]): number {
  let total = Number(option.base_monthly_zar);
  for (const token of addons) {
    const price = option.addon_prices[token];
    if (typeof price === 'number') total += price;
  }
  return Math.round(total * 100) / 100;
}

/**
 * Every line a package shows, from the snapshot: its frozen service lines,
 * then one line per ticked add-on (name from config, price from the snapshot;
 * an included add-on reads "Included in <package>", a per-unit one its count).
 * Scope flags get no line. Sums to optionMonthly.
 */
export function optionLineItems(option: ProposalOption, addons: string[]): ProposalLineItem[] {
  const lines: ProposalLineItem[] = option.line_items.map((line) => ({
    slug: line.slug,
    name: line.name,
    label: line.bracket_label,
    price: Number(line.price_zar),
  }));
  if (isBuiltOption(option)) {
    for (const token of builtOrder(option, addons)) {
      const slug = token.split(':')[0]!;
      lines.push({ slug, name: option.wording.extraLines[token]!.fee, label: null, price: option.addon_prices[token]! });
    }
    return lines;
  }
  for (const { addon, quantity } of resolveAddons(addons)) {
    if (addon.scopeFlag) continue;
    const token = addon.unit ? `${addon.slug}:${quantity}` : addon.slug;
    const price = option.addon_prices[token];
    if (typeof price !== 'number') continue;
    // A folded add-on (the VAT admin fee) is priced inside its service's line,
    // so the lines still sum to optionMonthly; with no such line, its own line.
    if (addon.foldIntoService) {
      const target = lines.find((l) => l.slug === addon.foldIntoService);
      if (target) target.price += price;
      else if (price !== 0) lines.push({ slug: addon.slug, name: addon.name, label: null, price });
      continue;
    }
    const included = addonIncludedInTier(addon, option.tier_slug);
    const count = addon.unit ? `${quantity} ${quantity === 1 ? addon.unit.singular : addon.unit.plural}` : null;
    lines.push({
      slug: addon.slug,
      name: addon.name,
      label: included ? `Included in ${tierDisplayName(option.tier_slug)}` : count,
      price,
    });
  }
  return lines;
}

/** The paid add-ons a package carries, for the signed emails ("Personal tax returns (3 people)"). */
export function addonSummary(addons: string[], tierSlug: string): string[] {
  return resolveAddons(addonsForTier(addons, tierSlug))
    .filter(({ addon }) => !addon.scopeFlag && !addon.foldIntoService && !addonIncludedInTier(addon, tierSlug))
    .map(({ addon, quantity }) =>
      addon.unit ? `${addon.name} (${quantity} ${quantity === 1 ? addon.unit.singular : addon.unit.plural})` : addon.name,
    );
}

/** The pre-selected package: the one marked preselected, else the first. */
export function preselectedOption(options: ProposalOption[]): ProposalOption {
  return options.find((o) => o.preselected) ?? options[0]!;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * proposals.options as read from the database, in three answers:
 * - ok: the frozen packages;
 * - none: a row sent before options existed (or a malformed one of that time;
 *   the RPC then refuses any choice), so callers use the stored package;
 * - damaged: a package built from parts with anything missing or out of step.
 *   It must not be shown, signed, printed or emailed: falling back to the
 *   stored package would show it with Basic's schedule (B2).
 *
 * Payroll on its own has the same slug in both models, so two more signs count
 * there: a renewal with no list at all (every renewal stores one), and extras
 * with a price, which today's Payroll package never has.
 */
export type StoredOptions =
  | { kind: 'ok'; options: ProposalOption[] }
  | { kind: 'none' }
  | { kind: 'damaged' };

export function readOptions(value: unknown, tierSlug?: string | null, proposalKind?: string | null): StoredOptions {
  const list: unknown[] = Array.isArray(value) ? value : value ? [value] : [];
  const builtRow =
    tierSlug === BUILT_PACKAGE_TIER ||
    (tierSlug === PAYROLL_ONLY_TIER && proposalKind === 'review' && list.length === 0) ||
    list.some((o) => {
      if (!o || typeof o !== 'object') return false;
      const { tier_slug: slug, addon_prices: prices } = o as Record<string, unknown>;
      return (
        'model' in o ||
        'built' in o ||
        'wording' in o ||
        slug === BUILT_PACKAGE_TIER ||
        (slug === PAYROLL_ONLY_TIER && !!prices && typeof prices === 'object' && Object.keys(prices).length > 0)
      );
    });
  if (builtRow) {
    const option = Array.isArray(value) && value.length === 1 ? parseBuiltOption(value[0]) : null;
    if (!option || (tierSlug && tierSlug !== option.tier_slug)) return { kind: 'damaged' };
    return { kind: 'ok', options: [option] };
  }
  const options = parseOptions(value);
  return options ? { kind: 'ok', options } : { kind: 'none' };
}

/** One package built from parts, or null unless every field is there and the figures agree. */
function parseBuiltOption(raw: unknown): BuiltOption | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (o.model !== BUILT_MODEL || !holdsTerms(o.terms_version) || !isBuiltChoices(o.built)) return null;
  const built = o.built;
  const slug = built.accounting ? BUILT_PACKAGE_TIER : PAYROLL_ONLY_TIER;
  if (o.tier_slug !== slug || !isNumber(o.base_monthly_zar) || o.base_monthly_zar <= 0 || o.vat_rate !== 0) return null;

  // The service lines, exactly the ones the choices call for, adding up to the base.
  const wanted = builtLineSlugs(built);
  if (!Array.isArray(o.line_items) || o.line_items.length !== wanted.length) return null;
  const lines: OptionLineItem[] = [];
  for (const [i, l] of (o.line_items as Record<string, unknown>[]).entries()) {
    if (!l || l.slug !== wanted[i] || typeof l.name !== 'string' || !l.name || !isNumber(l.price_zar) || l.price_zar < 0) {
      return null;
    }
    lines.push({ slug: wanted[i]!, name: l.name, bracket_label: null, price_zar: l.price_zar });
  }
  const cents = (n: number) => Math.round(n * 100);
  if (cents(lines.reduce((sum, l) => sum + l.price_zar, 0)) !== cents(o.base_monthly_zar)) return null;

  // A price for every extra on offer, and for nothing else.
  const tokens = builtExtraTokens(built);
  const prices = o.addon_prices as Record<string, unknown> | null;
  if (!prices || typeof prices !== 'object' || Array.isArray(prices)) return null;
  if (Object.keys(prices).length !== tokens.length) return null;
  if (!tokens.every((t) => isNumber(prices[t]) && (prices[t] as number) > 0)) return null;
  if (!isBuiltWording(o.wording, tokens)) return null;

  const option: BuiltOption = {
    tier_slug: slug,
    base_monthly_zar: o.base_monthly_zar,
    vat_rate: 0,
    line_items: lines,
    addon_prices: prices as Record<string, number>,
    default_addons: [],
    preselected: true,
    terms_version: o.terms_version,
    model: BUILT_MODEL,
    built,
    wording: o.wording,
  };
  const picks = o.default_addons;
  if (!Array.isArray(picks) || !picks.every((t) => typeof t === 'string')) return null;
  const ordered = builtAddonsToSign(option, picks);
  return ordered && { ...option, default_addons: ordered };
}

/** Today's packages from proposals.options, or null. Built packages: readOptions. */
export function parseOptions(value: unknown): ProposalOption[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 3) return null;
  const out: ProposalOption[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    if (typeof o.tier_slug !== 'string' || !isNumber(o.base_monthly_zar)) return null;
    const prices: Record<string, number> = {};
    if (o.addon_prices && typeof o.addon_prices === 'object' && !Array.isArray(o.addon_prices)) {
      for (const [k, v] of Object.entries(o.addon_prices as Record<string, unknown>)) {
        if (isNumber(v)) prices[k] = v;
      }
    }
    const lines: OptionLineItem[] = [];
    if (Array.isArray(o.line_items)) {
      for (const l of o.line_items) {
        if (!l || typeof l !== 'object') continue;
        const line = l as Record<string, unknown>;
        if (typeof line.name !== 'string' || !isNumber(line.price_zar)) continue;
        lines.push({
          slug: typeof line.slug === 'string' ? line.slug : line.name,
          name: line.name,
          bracket_label: typeof line.bracket_label === 'string' ? line.bracket_label : null,
          price_zar: line.price_zar,
        });
      }
    }
    out.push({
      tier_slug: o.tier_slug,
      base_monthly_zar: o.base_monthly_zar,
      vat_rate: isNumber(o.vat_rate) ? o.vat_rate : 0,
      line_items: lines,
      addon_prices: prices,
      default_addons: Array.isArray(o.default_addons)
        ? o.default_addons.filter((t): t is string => typeof t === 'string')
        : [],
      ...(o.preselected === true && { preselected: true }),
      ...(o.recommended === true && { recommended: true }),
      ...(o.current === true && { current: true }),
      ...(typeof o.terms_version === 'string' && { terms_version: o.terms_version }),
    });
  }
  return out;
}

/**
 * What the "Proposal emailed" client and owner emails show for an options
 * proposal: every package at its opening monthly fee (its default ticks), the
 * pre-selected one marked, and the pre-selected package's lines and total.
 * The Worker's first send and the retry runner both build from this, so a
 * retried email matches the first one even after the row is signed.
 */
export function createdEmailContent(options: ProposalOption[]): {
  options: { tierName: string; monthlyZAR: number; preselected: boolean; recommended: boolean; current: boolean }[];
  lineItems: ProposalLineItem[];
  totalChargeZAR: number;
  extrasIncluded: boolean;
  /** A package built from parts: which opening the renewal email uses. */
  built?: { payrollOnly: boolean };
} {
  const pre = preselectedOption(options);
  return {
    options: options.map((o) => ({
      tierName: tierDisplayName(o.tier_slug),
      monthlyZAR: optionMonthly(o, o.default_addons),
      // Nothing is marked on a proposal sent with nothing pre-selected
      // (build-a-plan E4, Zjak 2026-12-02); preselectedOption falls back to
      // the first package only for the lines below.
      preselected: o === pre && (o.preselected === true || options.length === 1),
      recommended: o.recommended === true,
      current: o.current === true,
    })),
    ...(isBuiltOption(pre) && { built: { payrollOnly: pre.built.accounting === null } }),
    lineItems: optionLineItems(pre, pre.default_addons),
    totalChargeZAR: optionMonthly(pre, pre.default_addons),
    // Only extras the visitor chose; the VAT admin fee comes from an answer.
    extrasIncluded: options.some((o) =>
      o.default_addons.some((t) => {
        const addon = PRICING_ADDONS.find((a) => a.slug === parseAddonToken(t).slug);
        return !!addon && !isAnswerAddon(addon) && (o.addon_prices[t] ?? 0) > 0;
      }),
    ),
  };
}
