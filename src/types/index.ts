// 'not_required' is the explicit opt-out a visitor picks in the calculator's
// scope step for a service they don't need. Pricing math only ever counts
// numeric values, so it (like 'enterprise') never contributes to a total.
export type BracketValue = number | 'enterprise' | 'not_required';

export interface Service {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  bracket_unit_label: string;
  display_order: number;
  active: boolean;
  created_at: string;
}

export interface Bracket {
  id: string;
  service_slug: string;
  ordinal: number;
  label: string;
  is_enterprise: boolean;
  display_order: number;
  active: boolean;
  basic_price: number;
  pro_price: number;
  premium_price: number;
}

export interface Tier {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  multiplier: number;
  display_order: number;
  active: boolean;
}

export interface Testimonial {
  id: string;
  name: string;
  role: string | null;
  business: string | null;
  quote: string;
  avatar_url: string | null;
  display_order: number;
  active: boolean;
  created_at: string;
}

export interface PricingData {
  services: Service[];
  brackets: Bracket[];
  tiers: Tier[];
}

// One screen per value (calculator-v2 wizard); the order is in
// lib/calculatorFlow.ts.
export type CalculatorStep =
  // The choice of two calculators (proposal-journey §1, 2026-11-30).
  | 'plan'
  | 'revenue'
  | 'transactions'
  | 'vat'
  | 'payroll'
  | 'employees'
  | 'package'
  | 'addons'
  | 'review';

// The two calculators /pricing opens on (proposal-journey §1). Stored as
// answers.needsAccounting (true = accounting), which the server already reads.
export type CalculatorPlan = 'accounting' | 'payroll';

// Answers that change no price. needsAccounting records the plan card chosen
// (true = Monthly accounting, false = Payroll only; 2026-11-30); VAT hides VAT201 from the schedule; payroll
// decides whether the headcount is asked. They travel to /api/proposals and
// are stored in leads.config for Capucor's reference.
export interface CalculatorAnswers {
  needsAccounting: boolean | null;
  vatRegistered: boolean | null;
  needsPayroll: boolean | null;
}

export interface PricingState {
  step: CalculatorStep;
  // Derived: accounting and bookkeeping once their brackets are chosen (core is
  // mandatory), plus payroll only on a payroll "Yes" with a headcount. Kept in
  // state so every consumer (tiers step, totals, proposal payload) reads one
  // shape; the hook maintains it.
  selectedServices: Set<string>;
  selectedBrackets: Record<string, BracketValue>;
  answers: CalculatorAnswers;
  selectedTier: string | null;
  // Optional flat-fee add-ons (PRICING_ADDONS slugs), chosen in the add-ons step.
  selectedAddons: string[];
}

// No SubscriptionStatus / SubscriptionSummary here: they described the portal's
// billing view (removed 2026-08-02). Signing writes no portal record.

export interface LeadPayload {
  source:
    | 'signup'
    | 'quote'
    | 'enterprise'
    | 'contact'
    | 'call'
    | 'proposal'
    | 'roi'
    | 'lead_magnet';
  name: string;
  email: string;
  business?: string;
  phone?: string;
  message?: string;
  config?: Record<string, unknown>;
  website?: string;
}

// No shared ProposalRow here: it described the row as read by the old
// /internal surfaces (removed 2026-08-02). app/proposal/[token]/page.tsx keeps its own narrower local interface of
// the same name for the columns the signing document actually renders.
