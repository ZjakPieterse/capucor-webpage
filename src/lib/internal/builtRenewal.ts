// A package built from parts, sent from "Price a renewal" or, for a new client
// after a call, from "New proposal" (new pricing model, Builds 1 and 2). The browser sends answers, never prices: the preview and the send
// both run prepareBuiltRenewal, and the send refuses when the result is not
// exactly what was previewed (fingerprint, B4).
import 'server-only';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/db';
import { PAY_FREQUENCIES, PRIORITY_SUPPORT_FOR_NEW_CLIENTS, PROCESSING, REVIEW_FREQUENCIES } from '@/config/packageParts';
import { buildOption } from '@/lib/builtOption';
import { LEGAL_FORMS, type BuiltChoices } from '@/lib/builtPackageWording';
import { stableStringify } from '@/lib/email/messages.mjs';
import { PERSONAL_NOTE_MAX, type PrepareResult, type Prepared } from '@/lib/internal/staffProposal';
import { alreadySigned, openNewProposal, renewalsForLetter } from '@/lib/internal/sameLetter';
import { renewalDates } from '@/lib/internal/renewalPricing';
import { createdEmailContent, createdEmailRowFields, optionMonthly, type BuiltOption } from '@/lib/proposalOptions';

const band = z.number().int().positive().max(9999);

export const BuiltRenewalSchema = z
  .object({
    /** new: a client we do not have yet. It has no letter, fee today or start date. */
    kind: z.enum(['review', 'new']).default('review'),
    firstName: z.string().trim().min(1, 'First name is required').max(80),
    lastName: z.string().trim().min(1, 'Surname is required').max(80),
    email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
    /** The name the client trades under. */
    businessName: z.string().trim().min(2, 'Business name is required').max(120),
    legalForm: z.enum(LEGAL_FORMS, { error: 'Choose the legal form.' }),
    /** The contracting party: the registered name, or a sole proprietor's own. */
    legalName: z.string().trim().min(2, 'Add the full legal name').max(160),
    engagementRef: z.string().trim().min(2, 'Add the engagement-letter reference').max(120).optional(),
    currentMonthlyZar: z.number({ error: 'Add the fee today.' }).positive('Add the fee today.').max(1_000_000).optional(),
    effectiveFrom: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/, 'The fee starts on the 1st of a month').optional(),
    personalNote: z.string().trim().max(PERSONAL_NOTE_MAX, `Keep the note under ${PERSONAL_NOTE_MAX} characters`).optional(),
    accounting: z
      .object({
        revenueOrdinal: band,
        transactionsOrdinal: band,
        vatRegistered: z.boolean(),
        /** Asked when they are not registered (B10). */
        mustRegisterVat: z.boolean().optional(),
        /** Asked when they are registered (B10). */
        submitsVat: z.boolean().optional(),
        processing: z.enum(PROCESSING),
        review: z.enum(REVIEW_FREQUENCIES),
        xeroInvoicing: z.boolean().nullable(),
        supplierManagement: z.boolean(),
      })
      .strict()
      .nullable(),
    payroll: z
      .object({ employeesOrdinal: band, frequencies: z.array(z.enum(PAY_FREQUENCIES)).min(1).max(PAY_FREQUENCIES.length) })
      .strict()
      .nullable(),
    prioritySupport: z.boolean(),
    kpiPulse: z.boolean(),
    personalTaxPeople: z.number().int().min(0).max(10),
    /** The open renewal or proposal to this client that this one replaces. */
    withdraw: z.string().uuid().optional(),
    /** Send only: what the preview returned. */
    fingerprint: z.string().max(64).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.kind === 'new') {
      for (const field of ['engagementRef', 'currentMonthlyZar', 'effectiveFrom'] as const) {
        if (v[field] !== undefined) ctx.addIssue({ code: 'custom', path: [field], message: 'A new client has no plan with us yet.' });
      }
      return;
    }
    const needed = [
      ['engagementRef', 'Add the engagement-letter reference'],
      ['currentMonthlyZar', 'Add the fee today.'],
      ['effectiveFrom', 'Choose when the new fee starts.'],
    ] as const;
    for (const [field, message] of needed) {
      if (v[field] === undefined) ctx.addIssue({ code: 'custom', path: [field], message });
    }
    const a = v.accounting;
    if (!a) return;
    const stop = (field: string, message: string) => ctx.addIssue({ code: 'custom', path: ['accounting', field], message });
    if (a.vatRegistered && a.submitsVat !== true) {
      stop(
        'submitsVat',
        a.submitsVat === undefined
          ? 'Say whether we submit their VAT returns.'
          : 'This package includes VAT returns for a VAT-registered client. Agree first who submits them.',
      );
    }
    if (!a.vatRegistered && a.mustRegisterVat !== false) {
      stop(
        'mustRegisterVat',
        a.mustRegisterVat === undefined
          ? 'Say whether they must register for VAT.'
          : 'They must register for VAT first. Then price them as VAT registered.',
      );
    }
  });

export type BuiltRenewalInput = z.infer<typeof BuiltRenewalSchema>;

/** One already out to the same client: a renewal by engagement-letter reference, a new client's by email. */
export type OpenRenewal = { id: string; status: 'sent' | 'viewed'; refNumber: string | null };

type Result =
  | { ok: true; prepared: Prepared; option: BuiltOption; open: OpenRenewal | null; fingerprint: string }
  | Extract<PrepareResult, { ok: false }>;

export async function prepareBuiltRenewal(
  admin: SupabaseClient<Database>,
  input: BuiltRenewalInput,
  issuedBy: string,
  now: Date,
): Promise<Result> {
  const dates = renewalDates(now);
  const isNew = input.kind === 'new';
  // The schema requires these three for a renewal.
  const effectiveFrom = isNew ? null : input.effectiveFrom!;
  if (effectiveFrom !== null && (effectiveFrom < dates.earliestStart || effectiveFrom > dates.latestStart)) {
    return {
      ok: false,
      error: `The new fee can start on ${dates.earliestStart} at the earliest (30 days' notice) and ${dates.latestStart} at the latest.`,
      status: 422,
    };
  }

  const { signed, open: openRows } = isNew
    ? { signed: null, open: await openNewProposal(admin, input.email, now) }
    : await renewalsForLetter(admin, input.engagementRef!, now);
  if (signed) return { ok: false, error: alreadySigned(signed.ref_number), status: 409 };
  if (openRows.length > 1) {
    return { ok: false, error: 'More than one renewal is already open for that engagement letter. Nothing was sent.', status: 409 };
  }
  const open: OpenRenewal | null = openRows[0]
    ? { id: openRows[0].id, status: openRows[0].status as 'sent' | 'viewed', refNumber: openRows[0].ref_number }
    : null;

  const { data: rows, error: bracketError } = await admin
    .from('brackets')
    .select('service_slug, ordinal, label, basic_price, active')
    .in('service_slug', ['accounting', 'bookkeeping', 'payroll'])
    .eq('active', true);
  if (bracketError) throw bracketError;

  const a = input.accounting;
  const choices: BuiltChoices = {
    v: 2,
    accounting: a && {
      revenueOrdinal: a.revenueOrdinal,
      transactionsOrdinal: a.transactionsOrdinal,
      vatRegistered: a.vatRegistered,
      processing: a.processing,
      review: a.review,
      xeroInvoicing: a.xeroInvoicing,
      supplierManagement: a.supplierManagement,
    },
    payroll: input.payroll,
    party: { legalForm: input.legalForm, legalName: input.legalName },
    ...(isNew && !PRIORITY_SUPPORT_FOR_NEW_CLIENTS && { withoutPrioritySupport: true as const }),
  };
  const built = buildOption(
    choices,
    { prioritySupport: input.prioritySupport, kpiPulse: input.kpiPulse, personalTaxPeople: input.personalTaxPeople },
    (rows ?? []).map((b) => ({ ...b, basic_price: Number(b.basic_price) })),
    effectiveFrom,
  );
  if (!built.ok) return { ok: false, error: built.error, status: 422 };
  const { option } = built;
  const monthly = optionMonthly(option, option.default_addons);

  const brackets: Record<string, number> = {
    ...(a && { accounting: a.revenueOrdinal, bookkeeping: a.transactionsOrdinal }),
    ...(input.payroll && { payroll: input.payroll.employeesOrdinal }),
  };
  const row: Prepared['row'] = {
    kind: input.kind,
    first_name: input.firstName,
    last_name: input.lastName,
    business_name: input.businessName,
    email: input.email,
    services: Object.keys(brackets),
    brackets,
    tier_slug: option.tier_slug,
    addons: option.default_addons,
    options: [option],
    monthly_total_zar: monthly,
    vat_zar: 0,
    total_charge_zar: monthly,
    recommended_tier: null,
    issued_by: issuedBy,
    personal_note: input.personalNote ? input.personalNote : null,
    supersedes_id: null,
    replaces_legacy_ref: input.engagementRef ?? null,
    previous_monthly_zar: input.currentMonthlyZar ?? null,
    effective_from: effectiveFrom,
    sent_at: now.toISOString(),
    expires_at: dates.expiresAt,
  };
  const email = { ...createdEmailContent([option]), ...createdEmailRowFields(row) };
  // Everything the client gets except the moment of sending; the renewal it
  // replaces counts too.
  const { sent_at: _sentAt, ...content } = row;
  const fingerprint = createHash('sha256')
    .update(stableStringify({ content, email, open: open?.id ?? null }))
    .digest('hex');
  return { ok: true, prepared: { row, email, reviewed: null }, option, open, fingerprint };
}
