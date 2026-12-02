// The /pricing calculator, build-a-plan E4 (Zjak, 2026-12-02): plan tiles →
// your business (one form) → your packages, then the proposal request. The
// pure rules, the prices the package cards show, and the request payload.
import { describe, it, expect } from 'vitest';
import {
  FIRST_STEP,
  answersForPlan,
  canProceed,
  deriveServices,
  effectiveAddons,
  nextStep,
  parsePlan,
  prevStep,
  progressFraction,
  proposalTier,
  scopeComplete,
} from '@/lib/calculatorFlow';
import { packagePrice } from '@/components/pricing/PackagesStep';
import { ProposalRequestSchema } from '@/lib/validations';
import type { Bracket, BracketValue, CalculatorAnswers } from '@/types';

const EMPTY: CalculatorAnswers = { needsAccounting: null, vatRegistered: null, needsPayroll: null };
const accounting = (over: Partial<CalculatorAnswers> = {}) => ({ ...answersForPlan('accounting', EMPTY), ...over });
const payroll = () => answersForPlan('payroll', EMPTY);
const state = (answers: CalculatorAnswers, selectedBrackets: Record<string, BracketValue> = {}) => ({
  answers,
  selectedBrackets,
});

describe('three screens', () => {
  it('opens on the plan tiles and walks plan → business → packages, Back the same way', () => {
    expect(FIRST_STEP).toBe('plan');
    expect(nextStep('plan')).toBe('business');
    expect(nextStep('business')).toBe('packages');
    expect(nextStep('packages')).toBe('packages');
    expect(prevStep('packages')).toBe('business');
    expect(prevStep('business')).toBe('plan');
    expect(prevStep('plan')).toBe('plan');
  });

  it('fills the progress bar a third per screen', () => {
    expect(['plan', 'business', 'packages'].map((s) => progressFraction(s as never))).toEqual([1 / 3, 2 / 3, 1]);
  });

  it('reads ?plan= for the two plans only', () => {
    expect(parsePlan('accounting')).toBe('accounting');
    expect(parsePlan('payroll')).toBe('payroll');
    expect(parsePlan('annual')).toBeNull();
  });
});

describe('plan tiles', () => {
  it('Monthly accounting starts both switches on (Zjak, 2 Dec); Payroll only is the payroll Yes', () => {
    expect(accounting()).toEqual({ needsAccounting: true, vatRegistered: true, needsPayroll: true });
    expect(payroll()).toMatchObject({ needsAccounting: false, needsPayroll: true });
  });

  it('back to accounting keeps Payroll on from Payroll only, and keeps switches the visitor turned off', () => {
    expect(answersForPlan('accounting', payroll()).needsPayroll).toBe(true);
    expect(answersForPlan('accounting', accounting({ needsPayroll: false, vatRegistered: false }))).toMatchObject({
      needsPayroll: false,
      vatRegistered: false,
    });
  });
});

describe('the business form gates the packages', () => {
  it('Monthly accounting needs revenue and transactions; a headcount only with Payroll on', () => {
    expect(canProceed('business', state(accounting({ needsPayroll: false }), { accounting: 3 }))).toBe(false);
    expect(canProceed('business', state(accounting({ needsPayroll: false }), { accounting: 3, bookkeeping: 2 }))).toBe(true);
    // Payroll is on by default, so the headcount is needed until it is switched off.
    expect(canProceed('business', state(accounting(), { accounting: 3, bookkeeping: 2 }))).toBe(false);
    expect(canProceed('business', state(accounting({ needsPayroll: true }), { accounting: 3, bookkeeping: 2 }))).toBe(false);
    expect(
      canProceed('business', state(accounting({ needsPayroll: true }), { accounting: 3, bookkeeping: 2, payroll: 5 })),
    ).toBe(true);
  });

  it('Payroll only needs the headcount alone', () => {
    expect(scopeComplete(state(payroll()))).toBe(false);
    expect(scopeComplete(state(payroll(), { payroll: 5 }))).toBe(true);
  });

  it('no plan, no packages; the packages screen has no next', () => {
    expect(canProceed('plan', state(EMPTY))).toBe(false);
    expect(canProceed('packages', state(accounting(), { accounting: 3, bookkeeping: 2 }))).toBe(false);
  });

  it('Payroll off drops payroll even with a headcount remembered; Payroll only drops core bands', () => {
    const brackets = { accounting: 3, bookkeeping: 2, payroll: 5 };
    expect([...deriveServices(brackets, accounting({ needsPayroll: false }))]).toEqual(['accounting', 'bookkeeping']);
    expect([...deriveServices(brackets, accounting({ needsPayroll: true }))]).toEqual(['accounting', 'bookkeeping', 'payroll']);
    expect([...deriveServices(brackets, payroll())]).toEqual(['payroll']);
  });
});

// Bracket rows as the brackets table holds them (figures here are test data).
const ROWS = [
  { service_slug: 'accounting', ordinal: 3, label: 'R2.5m to R5m', basic_price: 1400, pro_price: 1700, premium_price: 2500 },
  { service_slug: 'bookkeeping', ordinal: 2, label: 'Up to 100', basic_price: 1025, pro_price: 1475, premium_price: 2600 },
  { service_slug: 'payroll', ordinal: 5, label: '5 employees', basic_price: 750, pro_price: 750, premium_price: 750 },
].map((r, i) => ({ id: String(i), is_enterprise: false, active: true, display_order: r.ordinal, ...r })) as unknown as Bracket[];

describe('package card prices (pricing display)', () => {
  it('each package is the sum of its bracket prices, payroll included only when on', () => {
    const sel = { accounting: 3, bookkeeping: 2, payroll: 5 };
    const on = deriveServices(sel, accounting({ needsPayroll: true }));
    const off = deriveServices(sel, accounting({ needsPayroll: false }));
    expect(['basic', 'pro', 'premium'].map((t) => packagePrice(on, sel, t, ROWS, []))).toEqual([3175, 3925, 5850]);
    expect(['basic', 'pro', 'premium'].map((t) => packagePrice(off, sel, t, ROWS, []))).toEqual([2425, 3175, 5100]);
  });

  it('the not-VAT-registered flag is free on every package', () => {
    const sel = { accounting: 3, bookkeeping: 2 };
    const services = deriveServices(sel, accounting());
    const flag = effectiveAddons([], accounting({ vatRegistered: false }));
    expect(flag).toEqual(['not-vat-registered']);
    for (const t of ['basic', 'pro', 'premium']) {
      expect(packagePrice(services, sel, t, ROWS, flag)).toBe(packagePrice(services, sel, t, ROWS, []));
    }
  });

  it('Payroll only is the payroll bracket alone, whatever core band is remembered', () => {
    const sel = { accounting: 3, bookkeeping: 2, payroll: 5 };
    expect(packagePrice(deriveServices(sel, payroll()), sel, 'payroll-only', ROWS, [])).toBe(750);
  });
});

describe('the proposal request (no package chosen on the site)', () => {
  const contact = { firstName: 'Pat', lastName: 'P', businessName: 'Pat Co', email: 'pat@example.com' };

  it('Monthly accounting names no package and sends no add-ons; the VAT No flag comes from the answer', () => {
    const a = accounting({ vatRegistered: false });
    expect(proposalTier(a)).toBeUndefined();
    const body = ProposalRequestSchema.parse({
      services: ['accounting', 'bookkeeping'],
      brackets: { accounting: 3, bookkeeping: 2 },
      tierSlug: proposalTier(a),
      addons: [],
      answers: { vatRegistered: false },
      intent: 'send',
      ...contact,
    });
    expect(body.tierSlug).toBeUndefined();
    expect(body.addons).toEqual([]);
  });

  it('Payroll only names the payroll-only package and carries no add-ons', () => {
    expect(proposalTier(payroll())).toBe('payroll-only');
    expect(effectiveAddons([], { ...payroll(), vatRegistered: false })).toEqual([]);
  });
});
