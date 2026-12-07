// Pure navigation and derivation rules for the /pricing calculator. No React,
// so the rules are unit-tested directly (src/__tests__/calculator-flow.test.ts).

import { CORE_SERVICE_SLUGS, parseAddonToken } from '@/lib/pricing';
import { PAYROLL_ONLY_TIER } from '@/config/tiers';
import type { BracketValue, CalculatorAnswers, CalculatorPlan, CalculatorStep } from '@/types';

// Build-a-plan E4 (Zjak, 2026-12-02): three screens. "How can we help?"
// (two plan tiles), then your business on one form (dropdowns and switches,
// no prices), then your packages (Basic, Pro and Premium side by side, or
// the one Payroll card). No package is chosen on the site: the visitor emails
// themselves the proposal and chooses and signs there, with any extras.
export const FIRST_STEP: CalculatorStep = 'plan';

export const STEP_ORDER: readonly CalculatorStep[] = ['plan', 'business', 'packages'];

interface FlowState {
  selectedBrackets: Record<string, BracketValue>;
  answers: CalculatorAnswers;
}

/** The plan a selection is on, or null before a tile is chosen. */
export function planOf(answers: Pick<CalculatorAnswers, 'needsAccounting'>): CalculatorPlan | null {
  if (answers.needsAccounting === null) return null;
  return answers.needsAccounting ? 'accounting' : 'payroll';
}

/** Reads ?plan=accounting|payroll; anything else is no plan. */
export function parsePlan(value: string | null | undefined): CalculatorPlan | null {
  return value === 'accounting' || value === 'payroll' ? value : null;
}

/**
 * The answers once a plan tile is chosen. Payroll only is the payroll Yes.
 * Monthly accounting starts both switches ON (VAT registered, Payroll; Zjak,
 * 2026-12-02: the visitor switches off what they don't need) and keeps a
 * switch as it was if the accounting form was filled before.
 */
export function answersForPlan(plan: CalculatorPlan, answers: CalculatorAnswers): CalculatorAnswers {
  if (plan === 'payroll') return { ...answers, needsAccounting: false, needsPayroll: true };
  const wasAccounting = answers.needsAccounting === true;
  return {
    ...answers,
    needsAccounting: true,
    vatRegistered: answers.vatRegistered ?? true,
    needsPayroll: wasAccounting ? (answers.needsPayroll ?? true) : true,
  };
}

/** True on the payroll-only path: the visitor chose the Payroll only tile. */
export function isPayrollOnly(answers: Pick<CalculatorAnswers, 'needsAccounting'>): boolean {
  return answers.needsAccounting === false;
}

/**
 * The services a selection prices. Core (accounting, bookkeeping) is in once
 * its bracket is chosen, unless the visitor is on Payroll only; payroll only
 * with the switch on and a headcount. A switch turned off drops payroll even
 * when a headcount is still remembered.
 */
export function deriveServices(
  selectedBrackets: Record<string, BracketValue>,
  answers: Pick<CalculatorAnswers, 'needsAccounting' | 'needsPayroll'>,
): Set<string> {
  const out = new Set<string>();
  if (!isPayrollOnly(answers)) {
    for (const slug of CORE_SERVICE_SLUGS) {
      if (typeof selectedBrackets[slug] === 'number') out.add(slug);
    }
  }
  if (answers.needsPayroll === true && typeof selectedBrackets.payroll === 'number') {
    out.add('payroll');
  }
  return out;
}

/**
 * True when every answer the business form asks is given: revenue and
 * transactions on Monthly accounting, plus a headcount with Payroll on; a
 * headcount alone on Payroll only. Guards the packages screen.
 */
export function scopeComplete(s: FlowState): boolean {
  const { answers, selectedBrackets } = s;
  const employees = typeof selectedBrackets.payroll === 'number';
  if (answers.needsAccounting === null) return false;
  if (isPayrollOnly(answers)) return answers.needsPayroll === true && employees;
  return (
    typeof selectedBrackets.accounting === 'number' &&
    typeof selectedBrackets.bookkeeping === 'number' &&
    (answers.needsPayroll !== true || employees)
  );
}

/** True when the current screen is answered and its next button may advance. */
export function canProceed(step: CalculatorStep, s: FlowState): boolean {
  switch (step) {
    case 'plan':
      return s.answers.needsAccounting !== null;
    case 'business':
      return scopeComplete(s);
    case 'packages':
      return false;
  }
}

/** The screen after `step`. */
export function nextStep(step: CalculatorStep): CalculatorStep {
  return STEP_ORDER[Math.min(STEP_ORDER.indexOf(step) + 1, STEP_ORDER.length - 1)]!;
}

/** The screen before `step`. */
export function prevStep(step: CalculatorStep): CalculatorStep {
  return STEP_ORDER[Math.max(STEP_ORDER.indexOf(step) - 1, 0)]!;
}

/**
 * How full the progress bar is on `step`, from 0 to 1: a third per screen,
 * full on the packages (the E4 mock-up, 2026-12-02).
 */
export function progressFraction(step: CalculatorStep): number {
  return (STEP_ORDER.indexOf(step) + 1) / STEP_ORDER.length;
}

/** Where `step` sits, for the "Step 2 of 3" live region (audit A14). */
export function stepPosition(step: CalculatorStep): { index: number; total: number } {
  return { index: STEP_ORDER.indexOf(step) + 1, total: STEP_ORDER.length };
}

/**
 * The package the proposal request names: the payroll-only package on that
 * path, else none (E4: Basic, Pro and Premium all go in the proposal, with
 * nothing pre-selected).
 */
export function proposalTier(answers: Pick<CalculatorAnswers, 'needsAccounting'>): string | undefined {
  return isPayrollOnly(answers) ? PAYROLL_ONLY_TIER : undefined;
}

/**
 * The add-on tokens a selection carries once the answers are applied: a VAT No
 * adds the scope flag that hides VAT201, a VAT Yes adds the R 150 VAT admin fee
 * (2026-12-07; an unanswered VAT question adds neither), and the payroll-only package carries
 * none (no add-ons, and no VAT question on that path). Answer-driven tokens the visitor could
 * not have chosen are stripped first, so only the answers decide them; that
 * includes the retired `xero-invoicing` token, which nothing adds any more
 * (decision 2026-10-06). /api/proposals applies the same rule server-side.
 * The calculator chooses no add-ons since E4 (they are ticked in the
 * proposal), so it passes an empty list; the staff builder passes its own.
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
