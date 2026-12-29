/**
 * Server-side, anti-tamper pricing for a proposal selection.
 *
 * The client only ever sends config (services / brackets / tier / add-ons).
 * Prices come from the live `brackets` table here, so the client cannot tamper
 * with them. The consumers are /api/proposals (create) and the signing flow.
 *
 * Web-owned since 2026-10-07 (web-standalone phase 2), as are ./pricing.ts and
 * ../config/tiers.ts.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/db';
import {
  monthlyTotal,
  addonTotal,
  addonsForTier,
  buildProposalLineItems,
  parseAddonToken,
  type ProposalLineItem,
} from '@/lib/pricing';
import { addonPricesFor, type ProposalOption } from '@/lib/proposalOptions';
import { TERMS_VERSION } from '@/config/proposalTerms';
import { PAYROLL_ONLY_TIER, PRICING_ADDONS, isAnswerAddon } from '@/config/tiers';
import { logError } from '@/lib/log';
import type { Bracket } from '@/types';

type BracketRow = Pick<
  Bracket,
  'service_slug' | 'ordinal' | 'label' | 'basic_price' | 'pro_price' | 'premium_price'
> & { active?: boolean };

/** Shown when a new proposal names a band from a retired price list (stale page). */
export const RETIRED_BAND_ERROR = 'Our prices have been updated. Please reload the page and choose again.';

export interface ProposalSelectionInput {
  services: string[];
  brackets: Record<string, number>;
  tierSlug: string;
  addons: string[];
}

export interface PricedSelection {
  addonSlugs: string[];
  lineItems: ProposalLineItem[];
  monthlyTotalZAR: number;
  vatZAR: number;
  totalChargeZAR: number;
}

export type PriceResult =
  | { ok: true; data: PricedSelection }
  | { ok: false; error: string; status: number };

async function fetchBracketRows(
  admin: SupabaseClient<Database>,
  services: string[],
): Promise<BracketRow[] | null> {
  try {
    const { data, error } = await admin
      .from('brackets')
      .select('service_slug, ordinal, label, basic_price, pro_price, premium_price, active')
      .in('service_slug', services);

    if (error || !data) throw error ?? new Error('Brackets fetch returned no rows');
    return data;
  } catch (err) {
    logError('pricing.brackets_fetch_failed', err, { services });
    return null;
  }
}

export interface OptionsInput {
  services: string[];
  brackets: Record<string, number>;
  /** The packages to offer, in display order (Basic, Pro, Premium; or payroll-only alone). */
  tierSlugs: string[];
  /**
   * The package the proposal opens on. Must be one of tierSlugs when given.
   * Null: nothing is pre-selected and the client must choose (build-a-plan
   * E4, Zjak 2026-12-02); then recommendedTier is required.
   */
  preselectedTier: string | null;
  /** The visitor's add-on tokens (incl. answer-driven scope flags). */
  addons: string[];
  /** Staff builder (PR 4): the package marked Recommended, if any. */
  recommendedTier?: string | null;
  /** Staff builder (PR 4): the client's package today (review or legacy), if offered. */
  currentTier?: string | null;
}

export type OptionsResult =
  | {
      ok: true;
      options: ProposalOption[];
      /**
       * The option the single-package columns (tier_slug, addons, totals)
       * hold until signing overwrites them with the client's choice: the
       * pre-selected one, else the recommended one.
       */
      stored: ProposalOption;
    }
  | { ok: false; error: string; status: number };

/**
 * Prices every package offered on an options proposal from the live brackets,
 * once, at send (proposal-journey PR 3). Each option carries its frozen
 * service lines, base fee, the price of every offered add-on on that package
 * and the visitor's picks as its default ticks; the visitor's package is
 * marked preselected. From here on nothing re-prices it: the page, signing,
 * the PDF and the emails read the snapshot.
 */
export async function priceProposalOptions(
  admin: SupabaseClient<Database>,
  input: OptionsInput,
): Promise<OptionsResult> {
  const bracketRows = await fetchBracketRows(admin, input.services);
  if (!bracketRows) {
    return { ok: false, error: 'Could not price your proposal. Please try again.', status: 500 };
  }
  // A NEW proposal prices from the current price list only (ladder reset,
  // 2026-12-06): a band from a retired list (a cached calculator page, or a
  // crafted request), or one with no row at all, is refused, never frozen at
  // an old price or silently dropped. Re-pricing a stored proposal
  // (priceProposalSelection) still reads retired rows.
  const retired = input.services.some((slug) => {
    const sel = input.brackets[slug];
    if (typeof sel !== 'number') return false;
    const row = bracketRows.find((b) => b.service_slug === slug && b.ordinal === sel);
    return !row || row.active === false;
  });
  if (retired) return { ok: false, error: RETIRED_BAND_ERROR, status: 409 };

  // Answer-driven tokens (the not-VAT-registered flag, the VAT admin fee)
  // travel with every option, priced and fixed.
  const flags = input.addons.filter((t) => {
    const addon = PRICING_ADDONS.find((a) => a.slug === parseAddonToken(t).slug);
    return !!addon && isAnswerAddon(addon);
  });

  const options: ProposalOption[] = [];
  for (const tierSlug of input.tierSlugs) {
    const base = monthlyTotal(input.services, input.brackets, tierSlug, bracketRows);
    if (base <= 0) {
      return {
        ok: false,
        error: 'No priced services in your selection. Please pick at least one regular bracket.',
        status: 422,
      };
    }
    // Service lines only: the add-on lines are built from addon_prices when a
    // surface renders the chosen ticks (optionLineItems).
    const lines = buildProposalLineItems(input.services, input.brackets, tierSlug, [], bracketRows);
    // Payroll only is payroll and nothing else (Zjak, 2026-10-18; PR 3 layout:
    // "one package and no extras"): it prices no add-on and no scope flag, so
    // the page shows no extras and the sign route drops any token.
    const addonPrices = tierSlug === PAYROLL_ONLY_TIER ? {} : addonPricesFor(tierSlug, flags);
    const defaults = addonsForTier(input.addons, tierSlug).filter((t) => typeof addonPrices[t] === 'number');
    options.push({
      tier_slug: tierSlug,
      base_monthly_zar: base,
      vat_rate: 0,
      line_items: lines.map((l) => ({ slug: l.slug, name: l.name, bracket_label: l.label, price_zar: l.price })),
      addon_prices: addonPrices,
      default_addons: defaults,
      terms_version: TERMS_VERSION,
      ...(tierSlug === input.preselectedTier && { preselected: true }),
      ...(tierSlug === input.recommendedTier && { recommended: true }),
      ...(tierSlug === input.currentTier && { current: true }),
    });
  }
  const stored =
    input.preselectedTier === null
      ? options.find((o) => o.recommended)
      : options.find((o) => o.preselected);
  if (!stored) return { ok: false, error: 'Choose a package', status: 422 };
  return { ok: true, options, stored };
}

export async function priceProposalSelection(
  admin: SupabaseClient<Database>,
  input: ProposalSelectionInput,
): Promise<PriceResult> {
  const bracketRows = await fetchBracketRows(admin, input.services);
  if (!bracketRows) {
    return { ok: false, error: 'Could not price your proposal. Please try again.', status: 500 };
  }

  // Add-ons: whitelist against the shared config before pricing, and add any
  // the package includes. The bracket total alone must clear the > 0 guard —
  // an add-on can't carry a proposal.
  const addonSlugs = addonsForTier(input.addons, input.tierSlug);

  const bracketTotalZAR = monthlyTotal(input.services, input.brackets, input.tierSlug, bracketRows);
  if (bracketTotalZAR <= 0) {
    return {
      ok: false,
      error: 'No priced services in your selection. Please pick at least one regular bracket.',
      status: 422,
    };
  }

  const monthlyTotalZAR = bracketTotalZAR + addonTotal(addonSlugs, input.tierSlug);
  // The configured price is the final, all-in monthly price. Capucor is not
  // VAT-registered, so no VAT is added and the site records no VAT split.
  const vatZAR = 0;
  const totalChargeZAR = monthlyTotalZAR;

  // A folded add-on (the retired Xero invoicing charge, on proposals sent
  // before 2026-10-06) is priced inside its service line, and accounting and
  // bookkeeping are their own lines on every surface (Zjak, 2026-12-01). The
  // lines still sum to the total. The retry runner builds the same lines.
  const lineItems = buildProposalLineItems(input.services, input.brackets, input.tierSlug, addonSlugs, bracketRows);

  return {
    ok: true,
    data: { addonSlugs, lineItems, monthlyTotalZAR, vatZAR, totalChargeZAR },
  };
}
