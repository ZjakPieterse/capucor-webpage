// The internal builder (proposal-journey PR 4, screens approved by Zjak
// 2026-12-01): a proposal Zjak issues on internal.capucor.com for a prospect
// who phoned, a legacy client keyed in once, or a review of a plan in force.
//
// Prices come from the ladder only (no overrides, 2026-10-15 #3): every
// package is priced from live brackets by priceProposalOptions and frozen in
// proposals.options, exactly as the public calculator does. Staff-issued
// proposals stay open 21 days (decision item 18). Nothing is sent unseen: the
// preview route runs prepareStaffProposal and renders the email; the send
// route runs it again and sends.
import 'server-only';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/types/db';
import { PAYROLL_ONLY_TIER, TIER_ORDER } from '@/config/tiers';
import { effectiveAddons } from '@/lib/calculatorFlow';
import { coreServiceError, parseAddonToken, payrollOnlyError } from '@/lib/pricing';
import { priceProposalOptions } from '@/lib/proposalPricing';
import {
  STAFF_PROPOSAL_TTL_DAYS,
  createdEmailContent,
  createdEmailRowFields,
  optionMonthly,
  type ProposalOption,
} from '@/lib/proposalOptions';
import { IN_FORCE_STATUSES } from '@/lib/internal/plansInForce';
import { alreadySigned, renewalsForLetter } from '@/lib/internal/sameLetter';

/** Generous: contact, a handful of bands and tokens, a 600-character note. */
export const MAX_BUILDER_BODY_BYTES = 8 * 1024;

export const PERSONAL_NOTE_MAX = 600;

const PACKAGE = z.enum(['basic', 'pro', 'premium']);
// Ordinals are (price-list version × 1000) + band: payroll v1 1000–1100, v2 2000+.
const band = z.number().int().nonnegative().max(9999).optional();

export const StaffProposalSchema = z
  .object({
    mode: z.enum(['new', 'legacy', 'review']),
    /** review: the plan in force this proposal replaces when signed. */
    reviewOf: z.string().uuid('Invalid plan.').optional(),
    firstName: z.string().trim().min(1, 'First name is required').max(80),
    lastName: z.string().trim().min(1, 'Surname is required').max(80),
    businessName: z.string().trim().min(2, 'Business name is required').max(120),
    email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
    plan: z.enum(['accounting', 'payroll']),
    brackets: z.object({ accounting: band, bookkeeping: band, payroll: band }).strict(),
    needsPayroll: z.boolean().optional(),
    vatRegistered: z.boolean().optional(),
    addons: z
      .array(z.string().regex(/^[a-z0-9-]+(:\d{1,2})?$/, 'Invalid extra'))
      .max(10)
      .default([]),
    tiers: z.array(PACKAGE).max(3).default([]),
    recommendedTier: PACKAGE.nullable().optional(),
    personalNote: z.string().trim().max(PERSONAL_NOTE_MAX, `Keep the note under ${PERSONAL_NOTE_MAX} characters`).optional(),
    legacy: z
      .object({
        currentTier: z.enum(['basic', 'pro', 'premium', 'payroll-only', 'other']),
        currentMonthlyZar: z.number().nonnegative().max(1_000_000),
        engagementRef: z.string().trim().min(2, 'Add the engagement-letter reference').max(120),
      })
      .strict()
      .optional(),
    /** The 1st of the month the fee starts (legacy and review). */
    effectiveFrom: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])-01$/, 'The fee starts on the 1st of a month')
      .optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.mode === 'review' && !v.reviewOf) {
      ctx.addIssue({ code: 'custom', path: ['reviewOf'], message: 'Choose the plan to review.' });
    }
    if (v.mode === 'legacy' && !v.legacy) {
      ctx.addIssue({ code: 'custom', path: ['legacy'], message: 'Add the current package, fee and engagement letter.' });
    }
    if (v.plan === 'accounting' && v.tiers.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['tiers'], message: 'Tick at least one package.' });
    }
    if (v.recommendedTier && !v.tiers.includes(v.recommendedTier)) {
      ctx.addIssue({ code: 'custom', path: ['recommendedTier'], message: 'Recommend a package you are offering.' });
    }
  });

export type StaffProposalInput = z.infer<typeof StaffProposalSchema>;

// SA is UTC+2 all year: SA calendar maths is UTC maths on a shifted clock.
const SAST_MS = 2 * 60 * 60 * 1000;

/** "2027-01-01": the 1st of the month after `now`, on the SA calendar. */
export function firstOfNextMonth(now: Date): string {
  const sa = new Date(now.getTime() + SAST_MS);
  return new Date(Date.UTC(sa.getUTCFullYear(), sa.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
}

/** The plan a review replaces, as the builder needs it. */
export type ReviewedPlan = {
  id: string;
  ref_number: string | null;
  first_name: string;
  last_name: string;
  business_name: string;
  email: string;
  services: string[];
  brackets: Json;
  tier_slug: string;
  addons: Json;
  monthly_total_zar: number;
};

export async function loadPlanInForce(
  admin: SupabaseClient<Database>,
  id: string,
): Promise<ReviewedPlan | null> {
  const { data, error } = await admin
    .from('proposals')
    .select(
      'id, ref_number, first_name, last_name, business_name, email, services, brackets, tier_slug, addons, monthly_total_zar',
    )
    .eq('id', id)
    .in('status', [...IN_FORCE_STATUSES])
    .is('superseded_by_id', null)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** The insert payload, less the token and the generated columns. */
export type StaffProposalRow = {
  kind: 'new' | 'review';
  first_name: string;
  last_name: string;
  business_name: string;
  email: string;
  services: string[];
  brackets: Record<string, number>;
  tier_slug: string;
  addons: string[];
  options: ProposalOption[];
  monthly_total_zar: number;
  vat_zar: number;
  total_charge_zar: number;
  recommended_tier: string | null;
  issued_by: string;
  personal_note: string | null;
  supersedes_id: string | null;
  replaces_legacy_ref: string | null;
  previous_monthly_zar: number | null;
  effective_from: string | null;
  sent_at: string;
  expires_at: string;
};

export type Prepared = {
  row: StaffProposalRow;
  /** The "Proposal emailed" fields (snapshot + row), for the preview and the send. */
  email: ReturnType<typeof createdEmailContent> & ReturnType<typeof createdEmailRowFields>;
  reviewed: ReviewedPlan | null;
};

export type PrepareResult = { ok: true; prepared: Prepared } | { ok: false; error: string; status: number };

/**
 * Validates the builder's answers and prices every package from the ladder.
 * Writes nothing: the preview shows the result, the send route inserts it.
 */
export async function prepareStaffProposal(
  admin: SupabaseClient<Database>,
  input: StaffProposalInput,
  issuedBy: string,
  now: Date,
): Promise<PrepareResult> {
  const payrollOnly = input.plan === 'payroll';

  let reviewed: ReviewedPlan | null = null;
  if (input.mode === 'review') {
    reviewed = await loadPlanInForce(admin, input.reviewOf!);
    if (!reviewed) {
      return { ok: false, error: 'That plan is no longer in force. Refresh Plans in force.', status: 409 };
    }
  }

  // The services and bands, as the calculator derives them.
  const brackets: Record<string, number> = {};
  const services: string[] = [];
  if (payrollOnly) {
    if (typeof input.brackets.payroll === 'number') brackets.payroll = input.brackets.payroll;
    services.push('payroll');
  } else {
    for (const slug of ['accounting', 'bookkeeping'] as const) {
      const v = input.brackets[slug];
      if (typeof v === 'number') {
        brackets[slug] = v;
        services.push(slug);
      }
    }
    if (input.needsPayroll && typeof input.brackets.payroll === 'number') {
      brackets.payroll = input.brackets.payroll;
      services.push('payroll');
    }
  }
  const scopeError = payrollOnly ? payrollOnlyError(services, brackets) : coreServiceError(services, brackets);
  if (scopeError) return { ok: false, error: scopeError, status: 422 };

  // A VAT No adds the scope flag; Dext is no longer offered (as /api/proposals).
  const addons = effectiveAddons(
    input.addons.filter((t) => parseAddonToken(t).slug !== 'dext'),
    { needsAccounting: !payrollOnly, vatRegistered: input.vatRegistered ?? null },
  );

  // Payroll only is always one option (spec §2).
  const tierSlugs = payrollOnly ? [PAYROLL_ONLY_TIER] : TIER_ORDER.filter((t) => input.tiers.includes(t as never));
  const recommendedTier = payrollOnly ? null : (input.recommendedTier ?? null);
  const currentSlug =
    input.mode === 'review' ? reviewed!.tier_slug : input.mode === 'legacy' ? input.legacy!.currentTier : null;
  const currentTier = currentSlug && tierSlugs.includes(currentSlug) ? currentSlug : null;
  // Opens on Recommended, else the current package, else the first (decision 1).
  const preselectedTier = recommendedTier ?? currentTier ?? tierSlugs[0]!;

  // A review or legacy client states its start date (004 requires one): a 1st,
  // never before the month after sending (decision 4).
  let effectiveFrom: string | null = null;
  if (input.mode !== 'new') {
    const earliest = firstOfNextMonth(now);
    effectiveFrom = input.effectiveFrom ?? earliest;
    if (effectiveFrom < earliest) {
      return { ok: false, error: `The fee can start on ${earliest} at the earliest.`, status: 422 };
    }
    // At most 15 months ahead (the builder's list); a hand-made request gets no further.
    const [ey, em] = earliest.split('-').map(Number);
    const latest = new Date(Date.UTC(ey!, em! - 1 + 14, 1)).toISOString().slice(0, 10);
    if (effectiveFrom > latest) {
      return { ok: false, error: `The fee can start on ${latest} at the latest.`, status: 422 };
    }
  }

  // One renewal per client (B5), whichever staff screen sent the first.
  if (input.mode === 'legacy') {
    const { signed, open } = await renewalsForLetter(admin, input.legacy!.engagementRef, now);
    if (signed) return { ok: false, error: alreadySigned(signed.ref_number), status: 409 };
    if (open[0]) {
      return {
        ok: false,
        error: `A renewal (${open[0].ref_number ?? 'no reference'}) is already open for that engagement letter. Nothing was sent.`,
        status: 409,
      };
    }
  }

  const priced = await priceProposalOptions(admin, {
    services,
    brackets,
    tierSlugs,
    preselectedTier,
    addons,
    recommendedTier,
    currentTier,
  });
  if (!priced.ok) return { ok: false, error: priced.error, status: priced.status };
  const { options, stored: preselected } = priced;
  const monthly = optionMonthly(preselected, preselected.default_addons);

  const row: StaffProposalRow = {
    kind: input.mode === 'new' ? 'new' : 'review',
    first_name: input.firstName,
    last_name: input.lastName,
    business_name: input.businessName,
    email: input.email,
    services,
    brackets,
    tier_slug: preselected.tier_slug,
    addons: preselected.default_addons,
    options,
    monthly_total_zar: monthly,
    // Capucor is not VAT-registered: the configured price is the all-in price.
    vat_zar: 0,
    total_charge_zar: monthly,
    recommended_tier: recommendedTier,
    issued_by: issuedBy,
    personal_note: input.personalNote ? input.personalNote : null,
    supersedes_id: reviewed?.id ?? null,
    replaces_legacy_ref: input.mode === 'legacy' ? input.legacy!.engagementRef : null,
    previous_monthly_zar:
      input.mode === 'review'
        ? Number(reviewed!.monthly_total_zar)
        : input.mode === 'legacy'
          ? input.legacy!.currentMonthlyZar
          : null,
    effective_from: effectiveFrom,
    sent_at: now.toISOString(),
    expires_at: new Date(now.getTime() + STAFF_PROPOSAL_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString(),
  };

  return {
    ok: true,
    prepared: {
      row,
      email: { ...createdEmailContent(options), ...createdEmailRowFields(row) },
      reviewed,
    },
  };
}
