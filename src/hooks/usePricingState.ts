'use client';

import { useCallback, useEffect, useState } from 'react';
import { FIRST_STEP, answersForPlan, canProceed, deriveServices, nextStep, prevStep } from '@/lib/calculatorFlow';
import type { CalculatorAnswers, CalculatorPlan, CalculatorStep, PricingState } from '@/types';

// Drafts were kept in browser storage until tweaks round 1 (2026-10-06): the
// calculator now remembers nothing across a refresh, Back to another page or a
// new visit. The keys are still cleared so no old draft lingers.
const LEGACY_STORAGE_KEYS = ['capucor.pricing.draft.v4', 'capucor.pricing.draft.v3'];

const EMPTY_ANSWERS: CalculatorAnswers = {
  needsAccounting: null,
  vatRegistered: null,
  needsPayroll: null,
};

const DEFAULT_STATE: PricingState = {
  step: FIRST_STEP,
  selectedServices: new Set(),
  selectedBrackets: {},
  answers: EMPTY_ANSWERS,
};

/** Removes any draft an earlier version of the calculator left behind. */
export function clearPricingDraft() {
  if (typeof window === 'undefined') return;
  for (const key of LEGACY_STORAGE_KEYS) {
    try {
      window.sessionStorage.removeItem(key);
      window.localStorage.removeItem(key);
    } catch {
      /* Storage may be unavailable; nothing to clear. */
    }
  }
}

// The calculator's state (build-a-plan E4, 2026-12-02). One form holds every
// answer, so Back keeps what the visitor set (the E4 mock-up); there is no
// per-screen revert any more.
export function usePricingState() {
  const [state, setState] = useState<PricingState>(DEFAULT_STATE);

  // True once the details form has been submitted and a proposal created.
  // Any change clears it.
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    clearPricingDraft();
  }, []);

  const update = useCallback((fn: (s: PricingState) => PricingState) => {
    setCompleted(false);
    setState(fn);
  }, []);

  const markCompleted = useCallback(() => setCompleted(true), []);

  /** On to the next screen, only when this one is answered. */
  const goNext = useCallback(() => {
    setState((s) => (canProceed(s.step, s) ? { ...s, step: nextStep(s.step) } : s));
  }, []);

  const goBack = useCallback(() => {
    setCompleted(false);
    setState((s) => ({ ...s, step: prevStep(s.step) }));
  }, []);

  /** Straight to a screen (an answer chip returns to the business form). */
  const setStep = useCallback((step: CalculatorStep) => setState((s) => ({ ...s, step })), []);

  // Revenue, transactions and employees. Core is mandatory, so there is no
  // "Not required" value here.
  const setBracket = useCallback(
    (slug: string, value: number) =>
      update((s) => {
        const selectedBrackets = { ...s.selectedBrackets, [slug]: value };
        return { ...s, selectedBrackets, selectedServices: deriveServices(selectedBrackets, s.answers) };
      }),
    [update],
  );

  // The VAT registered and Payroll switches.
  const setAnswer = useCallback(
    (key: 'vatRegistered' | 'needsPayroll', value: boolean) =>
      update((s) => {
        const answers = { ...s.answers, [key]: value };
        return { ...s, answers, selectedServices: deriveServices(s.selectedBrackets, answers) };
      }),
    [update],
  );

  // A plan tile (or ?plan=): sets the plan and opens the business form.
  const choosePlan = useCallback(
    (plan: CalculatorPlan) =>
      update((s) => {
        const answers = answersForPlan(plan, s.answers);
        return {
          ...s,
          answers,
          selectedServices: deriveServices(s.selectedBrackets, answers),
          step: 'business',
        };
      }),
    [update],
  );

  return {
    state,
    completed,
    markCompleted,
    goNext,
    goBack,
    setStep,
    choosePlan,
    setBracket,
    setAnswer,
    canProceedCurrent: canProceed(state.step, state),
  };
}
