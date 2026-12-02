/**
 * POST /api/proposals
 *
 * Activate-modal endpoint for the pricing calculator. Ignition-style: instead
 * of sending the visitor to a payment page, we capture light contact details,
 * store them as a lead, and generate a PROPOSAL from the selected package that
 * is emailed to the client (to review + sign) and copied to a central Capucor
 * inbox for reference.
 *
 * Flow:
 *   1. Rate-limit per IP (its own bucket, not shared with /api/leads).
 *   2. Validate body with ProposalRequestSchema.
 *   3. Price every package offered server-side from the live `brackets` table
 *      (the client payload is config only, so it cannot tamper) and freeze it
 *      in proposals.options: Basic, Pro and Premium with the visitor's own
 *      pre-selected, or payroll only alone (proposal-journey PR 3).
 *   4. Insert a lead (contact captured & stored) and a proposals row carrying
 *      an opaque token. Both go through the service-role admin client.
 *   5. Email the proposal link to the client + a reference copy to the owner.
 *
 * Premium is signable like any package since PR 3 (reversing 2026-10-15 #6).
 * The response carries no proposal link: it reaches the visitor only by email
 * (Zjak, 2026-12-01), a light check that whoever signs can read that inbox.
 *
 * The client chooses a package, ticks extras and signs at /proposal/<token>. Signing is the engagement
 * letter and stops at `signed` + the signed PDF in Drive (web-standalone
 * phase 3) — there is no on-site payment step and no portal record; collection
 * is set up by hand (EFT until Paysoft Flow is switched on).
 */

import { dbErrorSummary } from '@/lib/log';
import { NextRequest, NextResponse } from 'next/server';
import { ProposalRequestSchema } from '@/lib/validations';
import { readJsonBody } from '@/lib/readJsonBody';
import { checkRateLimit } from '@/lib/rate-limit';
import { getClientIp } from '@/lib/getClientIp';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { priceProposalOptions } from '@/lib/proposalPricing';
import { createdEmailContent, optionMonthly } from '@/lib/proposalOptions';
import { generateOpaqueToken } from '@/lib/token';
import { CONSENT_VERSION, CONSENT_LANGUAGE } from '@/lib/consent';
import { siteConfig } from '@/config/site';
import { PAYROLL_ONLY_TIER, PROPOSAL_TIER_SLUGS, RECOMMENDED_TIER, TIER_ORDER } from '@/config/tiers';
import { effectiveAddons } from '@/lib/calculatorFlow';
import { coreServiceError, parseAddonToken, payrollOnlyError } from '@/lib/pricing';
import { sendEmail } from '@/lib/email/sendEmail';
import {
  renderCreatedProposalClientEmail,
  renderCreatedProposalOwnerText,
} from '@/lib/email/messages.mjs';

const PROPOSAL_TTL_DAYS = 7;

// Its own bucket. Creating a proposal writes rows and sends two emails, so it
// keeps the standard allowance rather than the roomier signing one.
const RATE_LIMIT_KEY = 'proposal-create';

// A service selection, its bracket map, a tier slug, up to 5 add-ons and four
// short contact fields. ProposalRequestSchema puts no maximum on `services`, so
// the byte cap is what actually bounds that array.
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

  // 4. Zod validation
  const parsed = ProposalRequestSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ error: issue.message, field: issue.path.join('.') }, { status: 422 });
  }

  // Only a package the calculator offers. Before the payroll-only package
  // (2026-10-18) any slug priced at Basic; now an unknown one is refused.
  // No package is the E4 accounting plan: nothing pre-selected, Pro
  // recommended, the client chooses while signing (Zjak, 2026-12-02).
  if (parsed.data.tierSlug !== undefined && !PROPOSAL_TIER_SLUGS.includes(parsed.data.tierSlug)) {
    return NextResponse.json({ error: 'Choose a package', field: 'tierSlug' }, { status: 422 });
  }
  const payrollOnly = parsed.data.tierSlug === PAYROLL_ONLY_TIER;

  // A payroll-only proposal and its lead keep only the headcount: a revenue
  // band or VAT answer left from the package path is not stored.
  const input = payrollOnly
    ? {
        ...parsed.data,
        brackets:
          parsed.data.brackets.payroll === undefined ? {} : { payroll: parsed.data.brackets.payroll },
        answers: undefined,
      }
    : parsed.data;

  // Every package, Premium included, is a signable proposal (proposal-journey
  // PR 3, reversing 2026-10-15 #6: the fit check moves to onboarding). A stale
  // page's 'accept' or 'request' intent is stored and treated as 'send': the
  // proposal is only ever emailed (Zjak, 2026-12-01).

  // Monthly accounting (accounting plus bookkeeping) is in every package (F30),
  // except the payroll-only package, which is payroll and nothing else
  // (Zjak, 2026-10-18).
  const scopeError = payrollOnly
    ? payrollOnlyError(input.services, input.brackets)
    : coreServiceError(input.services, input.brackets);
  if (scopeError) {
    return NextResponse.json({ error: scopeError, field: 'services' }, { status: 422 });
  }

  // No revenue gate: every band is self-serve, only Premium starts with a call
  // (full-site audit decision 1, 2026-10-13).

  // The answers, not the client's add-on list, decide the answer-driven tokens:
  // a VAT No adds the flag that hides VAT201. Any such token the client sent is
  // replaced, which also strips the retired Xero invoicing charge.
  // Dext is no longer offered (tweaks round 1, 2026-10-06), so a stale page
  // cannot add it; proposals already carrying the token still price as sent.
  // The payroll-only package carries no add-ons and no VAT flag.
  const offeredAddons = input.addons.filter((t) => parseAddonToken(t).slug !== 'dext');
  const addons = effectiveAddons(offeredAddons, {
    needsAccounting: !payrollOnly,
    vatRegistered: input.answers?.vatRegistered ?? null,
  });

  const admin = createSupabaseAdminClient();

  // 5. Price every package offered from the live brackets (anti-tamper) and
  //    freeze it (proposal-journey PR 3): Basic, Pro and Premium for the
  //    accounting plan, the visitor's own pre-selected; payroll only is a
  //    single option. The single-package columns hold the pre-selected option,
  //    so every existing reader still works; signing overwrites them with the
  //    chosen one inside sign_proposal.
  const priced = await priceProposalOptions(admin, {
    services: input.services,
    brackets: input.brackets,
    tierSlugs: payrollOnly ? [PAYROLL_ONLY_TIER] : [...TIER_ORDER],
    preselectedTier: input.tierSlug ?? null,
    recommendedTier: input.tierSlug === undefined ? RECOMMENDED_TIER : null,
    addons,
  });
  if (!priced.ok) {
    return NextResponse.json({ error: priced.error }, { status: priced.status });
  }
  // The single-package columns hold the pre-selected option, or with nothing
  // pre-selected the recommended one, until signing overwrites them.
  const { options, stored: preselected } = priced;
  const addonSlugs = preselected.default_addons;
  const monthlyTotalZAR = optionMonthly(preselected, addonSlugs);
  // Capucor is not VAT-registered: the configured price is the all-in price.
  const vatZAR = 0;
  const totalChargeZAR = monthlyTotalZAR;
  const email = createdEmailContent(options);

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
          services: input.services,
          brackets: input.brackets,
          tier: input.tierSlug ?? null,
          addons: addonSlugs,
          // The VAT answer (it also sets the not-VAT-registered flag above) and
          // the review-step action, for Capucor's reference. A stale page may
          // still send the withdrawn Xero-invoicing answer; it is not stored.
          ...(input.answers?.vatRegistered !== undefined && {
            answers: { vatRegistered: input.answers.vatRegistered },
          }),
          ...(input.intent && { intent: input.intent }),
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
        services: input.services,
        brackets: input.brackets,
        tier_slug: preselected.tier_slug,
        addons: addonSlugs,
        recommended_tier: input.tierSlug === undefined ? RECOMMENDED_TIER : null,
        // Frozen pricing for every package offered (008 header shape).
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
