// Freezes a package built from parts into the one option its proposal stores:
// priced by the engine, worded by builtPackageWording, and read back once with
// the same strict check every later reader uses (readOptions).

import { BUILT_PACKAGE_TIER } from '@/config/packageParts';
import { TERMS_VERSION } from '@/config/proposalTerms';
import { PAYROLL_ONLY_TIER, PRICING_ADDONS } from '@/config/tiers';
import {
  BUILT_MODEL,
  builtExtraTokens,
  builtFeeLine,
  builtWording,
  type BuiltChoices,
} from '@/lib/builtPackageWording';
import { priceBuiltPackage, type PackageBracket } from '@/lib/packagePricing';
import { formatBandLabel } from '@/lib/pricing';
import { readOptions, type BuiltOption } from '@/lib/proposalOptions';

export interface BuiltExtrasChosen {
  prioritySupport: boolean;
  kpiPulse: boolean;
  personalTaxPeople: number;
}

const EXTRAS = new Set(['priority-support', 'kpi-pulse', 'personal-tax']);

export function buildOption(
  choices: BuiltChoices,
  chosen: BuiltExtrasChosen,
  brackets: (PackageBracket & { label: string })[],
  startDay: string | null,
): { ok: true; option: BuiltOption } | { ok: false; error: string } {
  if (choices.withoutPrioritySupport && chosen.prioritySupport) {
    return { ok: false, error: 'Priority support is not available yet. Please reload the page and choose again.' };
  }
  const priced = priceBuiltPackage({ accounting: choices.accounting, payroll: choices.payroll, ...chosen }, brackets);
  if (!priced.ok) return priced;

  const label = (slug: string, ordinal: number | undefined) =>
    formatBandLabel(slug, brackets.find((b) => b.service_slug === slug && b.ordinal === ordinal)?.label ?? null) ?? undefined;
  const bands = {
    revenue: label('accounting', choices.accounting?.revenueOrdinal),
    transactions: label('bookkeeping', choices.accounting?.transactionsOrdinal),
    employees: label('payroll', choices.payroll?.employeesOrdinal),
  };

  // Every extra on offer is priced now, chosen or not, so the client can switch
  // one on later without today's price list (T4). The engine prices only the
  // chosen ones; the figures are the same add-on list.
  const extraPrice = (token: string) => {
    const [slug, count] = token.split(':');
    return PRICING_ADDONS.find((a) => a.slug === slug)!.priceZAR * Number(count ?? 1);
  };
  const option = {
    tier_slug: choices.accounting ? BUILT_PACKAGE_TIER : PAYROLL_ONLY_TIER,
    base_monthly_zar: priced.baseMonthlyZAR,
    vat_rate: 0,
    // Service parts only: the engine's lines hold the chosen extras too, and
    // saving those would charge them twice (B3).
    line_items: priced.lines
      .filter((l) => !EXTRAS.has(l.slug))
      .map((l) => ({ slug: l.slug, name: builtFeeLine(l.slug, choices, bands), bracket_label: null, price_zar: l.price })),
    addon_prices: Object.fromEntries(builtExtraTokens(choices).map((t) => [t, extraPrice(t)])),
    default_addons: Object.keys(priced.addonPrices),
    preselected: true,
    terms_version: TERMS_VERSION,
    model: BUILT_MODEL,
    built: choices,
    wording: builtWording(choices, bands, startDay),
  };
  const read = readOptions([option]);
  if (read.kind !== 'ok') return { ok: false, error: 'This package could not be put together. Nothing was sent.' };
  return { ok: true, option: read.options[0] as BuiltOption };
}
