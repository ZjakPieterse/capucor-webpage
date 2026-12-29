// Small rules shared by /pricing and the staff builder. Pure, no React.

import { parseAddonToken } from '@/lib/pricing';
import type { CalculatorAnswers, CalculatorPlan } from '@/types';

/** Reads ?plan=accounting|payroll; anything else is no plan. */
export function parsePlan(value: string | null | undefined): CalculatorPlan | null {
  return value === 'accounting' || value === 'payroll' ? value : null;
}

/**
 * The add-on tokens a selection carries once the answers are applied: a VAT No
 * adds the scope flag that hides VAT201, a VAT Yes adds the R 150 VAT admin fee
 * (2026-12-07; an unanswered VAT question adds neither), and the payroll-only package carries
 * none (no add-ons, and no VAT question on that path). Answer-driven tokens the visitor could
 * not have chosen are stripped first, so only the answers decide them; that
 * includes the retired `xero-invoicing` token, which nothing adds any more
 * (decision 2026-10-06). Used by the staff builder only, for the Basic, Pro
 * and Premium packages.
 */
export function effectiveAddons(
  selectedAddons: string[],
  answers: Pick<CalculatorAnswers, 'vatRegistered'> & Partial<Pick<CalculatorAnswers, 'needsAccounting'>>,
): string[] {
  if (answers.needsAccounting === false) return [];
  const out = selectedAddons.filter((t) => !ANSWER_ADDON_SLUGS.has(parseAddonToken(t).slug));
  if (answers.vatRegistered === false) out.push('not-vat-registered');
  if (answers.vatRegistered === true) out.push('vat-admin');
  return out;
}

export const ANSWER_ADDON_SLUGS: ReadonlySet<string> = new Set(['xero-invoicing', 'not-vat-registered', 'vat-admin']);
