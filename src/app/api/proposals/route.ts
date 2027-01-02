/**
 * POST /api/proposals
 *
 * The form behind "Send my proposal" on /pricing. It takes the visitor's
 * answers about one package built from parts, stores them as a lead, and emails
 * the client a proposal to review and sign, with a copy to Capucor.
 *
 * Flow:
 *   1. Rate-limit per IP (its own bucket, not shared with /api/leads).
 *   2. Validate the body with ProposalRequestSchema. It holds answers, never a
 *      price.
 *   3. Price the package from the live `brackets` table and freeze it, with all
 *      its wording, in proposals.options (buildOption, lib/builtOption.ts).
 *   4. Insert a lead and a proposals row carrying an opaque token, both through
 *      the service-role admin client.
 *   5. Email the proposal link to the client + a reference copy to the owner.
 *
 * The response carries no proposal link: it reaches the visitor only by email
 * (Zjak, 2026-12-01), a light check that whoever signs can read that inbox.
 *
 * The client can switch extras on or off and signs at /proposal/<token>.
 * Signing is the engagement letter and stops at `signed` + the signed PDF in
 * Drive: there is no on-site payment step and no portal record; collection is
 * set up by hand (EFT until Paysoft Flow is switched on).
 */

import { dbErrorSummary, logError } from '@/lib/log';
import { NextRequest, NextResponse } from 'next/server';
import { ProposalRequestSchema } from '@/lib/validations';
import { readJsonBody } from '@/lib/readJsonBody';
import { checkRateLimit } from '@/lib/rate-limit';
import { getClientIp } from '@/lib/getClientIp';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { RETIRED_BAND_ERROR } from '@/lib/proposalPricing';
import { buildOption } from '@/lib/builtOption';
import { onSale } from '@/lib/packagePricing';
import { LEGAL_FORM_NOT_ASKED } from '@/lib/builtPackageWording';
import { createdEmailContent, optionMonthly } from '@/lib/proposalOptions';
import { generateOpaqueToken } from '@/lib/token';
import { CONSENT_VERSION, CONSENT_LANGUAGE } from '@/lib/consent';
import { siteConfig } from '@/config/site';
import { PRIORITY_SUPPORT_FOR_NEW_CLIENTS } from '@/config/packageParts';
import { sendEmail } from '@/lib/email/sendEmail';
import {
  renderCreatedProposalClientEmail,
  renderCreatedProposalOwnerText,
} from '@/lib/email/messages.mjs';

const PROPOSAL_TTL_DAYS = 7;

// Its own bucket. Creating a proposal writes rows and sends two emails, so it
// keeps the standard allowance rather than the roomier signing one.
const RATE_LIMIT_KEY = 'proposal-create';

// A dozen answers and four short contact fields.
const MAX_BODY_BYTES = 16 * 1024;

export async function POST(req: NextRequest) {
  // 1. Per-IP rate limit
  const ip = getClientIp(req.headers);

  const { allowed, retryAfter } = await checkRateLimit(ip, { key: RATE_LIMIT_KEY });
  if (!allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please try again in a few minutes.' },
      { status: 429, headers: { 'Retry-After': String(retryAfter) } },
    );
  }

  // 2. Parse body, under a hard byte cap
  const read = await readJsonBody(req, MAX_BODY_BYTES);
  if (!read.ok) {
    return NextResponse.json({ error: read.error }, { status: read.status });
  }
  const body = read.body;

  // 3. Honeypot — silently succeed for bots, do not persist
  if (body && typeof body === 'object' && 'website' in body && (body as Record<string, unknown>).website) {
    return NextResponse.json({ ok: true });
  }

  // A page loaded before the packages built from parts went live still posts
  // Basic, Pro or Premium. Those are no longer sold: ask for a reload.
  if (body && typeof body === 'object' && 'brackets' in body) {
    return NextResponse.json({ error: RETIRED_BAND_ERROR }, { status: 409 });
  }

  // 4. Zod validation
  const parsed = ProposalRequestSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return NextResponse.json({ error: issue.message, field: issue.path.join('.') }, { status: 422 });
  }
  const input = parsed.data;
  const { accounting, payroll } = input;
  // Weekly books left the calculator on 2026-12-31. Only a page opened before
  // that still sends them.
  if (accounting?.processing === 'weekly') {
    return NextResponse.json({ error: RETIRED_BAND_ERROR }, { status: 409 });
  }
  if (!accounting && !payroll) {
    return NextResponse.json({ error: 'Choose accounting, payroll or both.' }, { status: 422 });
  }

  const admin = createSupabaseAdminClient();

  // 5. Price the package from the live brackets (anti-tamper) and freeze it.
  //    Anything it cannot price is refused, never guessed.
  const { data: rows, error: bracketError } = await admin
    .from('brackets')
    .select('service_slug, ordinal, label, basic_price, active')
    .in('service_slug', ['accounting', 'bookkeeping', 'payroll'])
    .eq('active', true);
  if (bracketError || !rows?.length) {
    logError('proposals.brackets_failed', bracketError ?? new Error('No prices returned'));
    return NextResponse.json({ error: 'Could not price your proposal. Please try again.' }, { status: 500 });
  }
  const live = (slug: string, ordinal: number | undefined) =>
    ordinal === undefined || (onSale(slug, ordinal) && rows.some((b) => b.service_slug === slug && b.ordinal === ordinal));
  if (
    !live('accounting', accounting?.revenueOrdinal) ||
    !live('bookkeeping', accounting?.transactionsOrdinal) ||
    !live('payroll', payroll?.employeesOrdinal)
  ) {
    return NextResponse.json({ error: RETIRED_BAND_ERROR }, { status: 409 });
  }
  const built = buildOption(
    {
      v: 2,
      // Not asked here: onboarding agrees it, and it never changes the fee.
      accounting: accounting && { ...accounting, xeroInvoicing: null },
      payroll,
      // The business named in the proposal is the party bound (Zjak,
      // 2026-11-07); onboarding checks its registered details.
      party: { legalForm: LEGAL_FORM_NOT_ASKED, legalName: input.businessName },
      ...(!PRIORITY_SUPPORT_FOR_NEW_CLIENTS && { withoutPrioritySupport: true as const }),
    },
    {
      prioritySupport: input.prioritySupport,
      kpiPulse: input.kpiPulse,
      personalTaxPeople: input.personalTaxPeople,
    },
    rows.map((b) => ({ ...b, basic_price: Number(b.basic_price) })),
    null,
  );
  if (!built.ok) return NextResponse.json({ error: built.error }, { status: 422 });
  const { option } = built;
  const options = [option];
  const addonSlugs = option.default_addons;
  const monthlyTotalZAR = optionMonthly(option, addonSlugs);
  // Capucor is not VAT-registered: the configured price is the all-in price.
  const vatZAR = 0;
  const totalChargeZAR = monthlyTotalZAR;
  const email = createdEmailContent(options);
  const brackets: Record<string, number> = {
    ...(accounting && { accounting: accounting.revenueOrdinal, bookkeeping: accounting.transactionsOrdinal }),
    ...(payroll && { payroll: payroll.employeesOrdinal }),
  };
  const services = Object.keys(brackets);

  // 6. Persist — lead first (so the contact lands in the existing pipeline),
  //    then the proposal row linked to it.
  const fullName = `${input.firstName} ${input.lastName}`.trim();
  const nowIso = new Date().toISOString();

  let leadId: string | null = null;
  try {
    const { data: leadRow, error: leadErr } = await admin
      .from('leads')
      .insert({
        source: 'proposal',
        name: fullName,
        business: input.businessName,
        email: input.email,
        config: {
          services,
          brackets,
          tier: option.tier_slug,
          addons: addonSlugs,
          // What they chose, for Capucor's reference.
          answers: { accounting, payroll },
        },
        // Privacy notice v2: no consent asked; the version records the notice shown.
        consent_version: CONSENT_VERSION,
        consent_language: CONSENT_LANGUAGE,
      })
      .select('id')
      .single();

    if (leadErr) throw leadErr;
    leadId = (leadRow?.id as string) ?? null;
  } catch (err) {
    console.error('[PROPOSALS] lead insert error:', dbErrorSummary(err));
    return NextResponse.json({ error: 'Could not save your details. Please try again.' }, { status: 500 });
  }

  const token = generateOpaqueToken();
  const expiresAt = new Date(Date.now() + PROPOSAL_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

  // Human-readable reference (FT-YYYYMMNNNN, yearly count, since migration 007) assigned by the DB trigger on
  // insert — read it back for the emails.
  let proposalId: string | null = null;
  let refNumber: string | null = null;
  try {
    const { data: propRow, error: propErr } = await admin
      .from('proposals')
      .insert({
        token,
        lead_id: leadId,
        first_name: input.firstName,
        last_name: input.lastName,
        business_name: input.businessName,
        email: input.email,
        services,
        brackets,
        tier_slug: option.tier_slug,
        addons: addonSlugs,
        recommended_tier: null,
        // The package, its price and its wording, frozen.
        options,
        monthly_total_zar: monthlyTotalZAR,
        vat_zar: vatZAR,
        total_charge_zar: totalChargeZAR,
        status: 'sent',
        consent_version: CONSENT_VERSION,
        consent_language: CONSENT_LANGUAGE,
        ip_address: ip === 'unknown' ? null : ip,
        user_agent: req.headers.get('user-agent') ?? null,
        sent_at: nowIso,
        expires_at: expiresAt,
      })
      .select('id, ref_number')
      .single();

    if (propErr) throw propErr;
    proposalId = (propRow?.id as string) ?? null;
    refNumber = (propRow?.ref_number as string) ?? null;
    if (!proposalId) throw new Error('Proposal insert did not return an id.');
  } catch (err) {
    console.error('[PROPOSALS] proposal insert error:', dbErrorSummary(err));
    return NextResponse.json({ error: 'Could not generate your proposal. Please try again.' }, { status: 500 });
  }

  // 7. Email the proposal link to the client + a reference copy to the owner.
  //    Non-fatal — the proposal row is already persisted.
  const proposalUrl = `${siteConfig.marketingUrl}/proposal/${token}`;
  const ownerEmail = process.env.OWNER_NOTIFICATION_EMAIL;

  const clientDelivery = await sendEmail({
    sourceType: 'proposal',
    sourceId: proposalId,
    eventType: 'proposal.created_client',
    idempotencyKey: `capucor_web_proposal_created_client_${proposalId}`,
    adminClient: admin,
    message: {
      from: siteConfig.email.sender,
      replyTo: siteConfig.email.replyTo,
      to: input.email,
      subject: refNumber ? `Your Capucor proposal (${refNumber}) is ready` : 'Your Capucor proposal is ready',
      html: renderCreatedProposalClientEmail({
        ...email,
        firstName: input.firstName,
        businessName: input.businessName,
        refNumber,
        proposalUrl,
        firstDebitFrom: nowIso,
        expiresAt,
      }),
    },
  });
  const deliveryStatus = clientDelivery.deliveryStatus;

  if (ownerEmail) {
    await sendEmail({
      sourceType: 'proposal',
      sourceId: proposalId,
      eventType: 'proposal.created_owner',
      idempotencyKey: `capucor_web_proposal_created_owner_${proposalId}`,
      adminClient: admin,
      message: {
        from: siteConfig.email.senderWebsite,
        to: ownerEmail,
        subject: `New proposal: ${input.businessName}${refNumber ? ` (${refNumber})` : ''}`,
        text: renderCreatedProposalOwnerText({
          refNumber,
          fullName,
          businessName: input.businessName,
          email: input.email,
          clientDeliveryStatus: deliveryStatus,
          options: email.options,
          lineItems: email.lineItems,
          totalChargeZAR: email.totalChargeZAR,
          proposalUrl,
        }),
      },
    });
  }

  // Local dev only: the log would put personal information in Workers Logs.
  if (clientDelivery.errorCode === 'missing_api_key' && process.env.NODE_ENV !== 'production') {
    console.log(`[PROPOSAL] business=${input.businessName} email=${input.email} url=${proposalUrl}`);
  }

  // The proposal link is NOT returned (Zjak, 2026-12-01): it only ever reaches
  // the visitor by email, so every signature comes from someone who can read
  // that inbox. The confirmation screen shows the validity date.
  return NextResponse.json({ ok: true, deliveryStatus, expiresAt });
}
