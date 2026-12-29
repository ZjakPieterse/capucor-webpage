/**
 * POST /api/proposals/sign  —  one-step signing
 *
 * The signer types/draws/uploads a signature at /proposal/<token>; the client
 * normalises it to a PNG data URL and posts it here, and THIS request commits
 * it (proposal-journey PR 1, decision 2026-11-30): there is no confirm email
 * and no verification at signing. Identity and business details are checked at
 * onboarding, where staff mark the plan verified on internal.capucor.com. The
 * safeguards that replace the confirm email: the "Didn't sign this? Reply to
 * this email and we'll cancel it" line on the signed email, verified_at, and
 * the Void action on internal.
 *
 * Flow:
 *   1. Rate-limit per IP (its own, roomier bucket — see RATE_LIMIT_KEY below).
 *   2. Honeypot → silently succeed for bots.
 *   3. Validate body with SignProposalSchema + a decoded byte-size check.
 *   4. Look up the proposal by its opaque token (service-role admin client; no
 *      anon RLS). Guard on status — only `sent`/`viewed` can be signed.
 *   5. sign_proposal (migration 008) commits the chosen package (an options
 *      proposal: the signer's pick, priced from the frozen snapshot; an older
 *      row: its stored package), the signature and the fulfilment row in one
 *      transaction.
 *   6. The signed PDF and the two "signed" emails (lib/portal/fulfilment.ts),
 *      resumable by the retry runner.
 */

import { NextRequest, NextResponse } from 'next/server';
import { SignProposalSchema, MAX_SIGNATURE_BYTES } from '@/lib/validations';
import { readJsonBody } from '@/lib/readJsonBody';
import { checkRateLimit } from '@/lib/rate-limit';
import { getClientIp } from '@/lib/getClientIp';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { boundPartyName } from '@/lib/proposal/boundPartyName';
import { addonSlugsFromStored } from '@/lib/portal/proposalJson';
import { signProposal, type SignRefusal } from '@/lib/portal/signProposal';
import { EARLIER_TERMS_VERSION } from '@/config/proposalTerms';
import {
  builtAddonsToSign,
  isBuiltOption,
  normaliseChosenAddons,
  optionMonthly,
  optionTermsVersion,
  readOptions,
} from '@/lib/proposalOptions';
import { logError } from '@/lib/log';
import type { Json } from '@/types/db';

// Signing is the money path and must be the most generous bucket, not the most
// contended one. Several signers behind a single office NAT share one IP, and a
// signer who redraws a signature retries here. The opaque proposal token is the
// real gate; this limit only stops someone hammering the endpoint.
const RATE_LIMIT_KEY = 'proposal-sign';
const SIGN_LIMIT = 30;

// The one route here with a genuinely large legitimate body: the signature PNG
// arrives as a base64 data URL that SignProposalSchema caps at 750,000 chars.
// This is the OUTERMOST of three nested bounds and must stay the loosest of the
// three, so the inner two are what a real oversized signature lands on and the
// signer gets "your signature image is too large" rather than a bare 413:
//   1 MB raw body  >  750,000 schema chars  >  512 KB decoded (MAX_SIGNATURE_BYTES).
const MAX_BODY_BYTES = 1024 * 1024;

interface ProposalSignRow {
  id: string;
  token: string;
  ref_number: string | null;
  first_name: string;
  last_name: string;
  business_name: string;
  email: string;
  status: string;
  expires_at: string | null;
  tier_slug: string;
  addons: Json;
  options: Json;
  total_charge_zar: number;
  kind: string | null;
  effective_from: string | null;
  previous_monthly_zar: number | null;
}

// What the signer reads when sign_proposal refuses. Nothing was written.
const REFUSAL_RESPONSES: Record<SignRefusal, { status: number; error: string }> = {
  not_found: { status: 404, error: 'Proposal not found.' },
  already_signed: { status: 409, error: 'This proposal has already been signed.' },
  not_signable: { status: 409, error: 'This proposal can no longer be signed.' },
  expired: { status: 410, error: 'This proposal has expired. Please request a fresh one.' },
  invalid_choice: {
    status: 409,
    error: 'This proposal has changed since you opened it. Please refresh the page and sign again.',
  },
  plan_not_in_force: {
    status: 409,
    error: 'The plan this proposal replaces has already changed. Reply to your proposal email and we’ll sort it out.',
  },
};

// Decoded byte length of a base64 data URL, computed from the string length so
// we never materialise the whole binary. (length * 3 / 4) minus padding bytes.
function decodedByteLength(dataUrl: string): number {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  if (!base64) return 0;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

export async function POST(req: NextRequest) {
  // 1. Per-IP rate limit
  const ip = getClientIp(req.headers);

  const { allowed, retryAfter } = await checkRateLimit(ip, {
    key: RATE_LIMIT_KEY,
    limit: SIGN_LIMIT,
  });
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
  const parsed = SignProposalSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ error: issue.message, field: issue.path.join('.') }, { status: 422 });
  }
  const input = parsed.data;

  // 5. Hard byte-size guard (the zod char cap is intentionally looser).
  if (decodedByteLength(input.imageDataUrl) > MAX_SIGNATURE_BYTES) {
    return NextResponse.json({ error: 'Your signature image is too large.', field: 'imageDataUrl' }, { status: 422 });
  }

  const admin = createSupabaseAdminClient();

  // 6. Look up the proposal by token.
  let row: ProposalSignRow;
  try {
    const { data, error } = await admin
      .from('proposals')
      .select('id, token, ref_number, first_name, last_name, business_name, email, status, expires_at, tier_slug, addons, options, total_charge_zar, kind, effective_from, previous_monthly_zar')
      .eq('token', input.token)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: 'Proposal not found.' }, { status: 404 });
    }
    row = data;
  } catch (err) {
    console.error('[PROPOSALS/SIGN] lookup error:', err);
    return NextResponse.json({ error: 'Could not load this proposal. Please try again.' }, { status: 500 });
  }

  // 7. Status guards, for a clear message before the RPC (which repeats them
  //    under a row lock).
  const expired = row.status === 'expired' || (!!row.expires_at && new Date(row.expires_at).getTime() < Date.now());
  if (expired) {
    return NextResponse.json({ error: REFUSAL_RESPONSES.expired.error }, { status: 410 });
  }
  if (row.status === 'signed' || row.status === 'paid' || row.status === 'active') {
    return NextResponse.json({ error: REFUSAL_RESPONSES.already_signed.error }, { status: 409 });
  }
  if (row.status !== 'sent' && row.status !== 'viewed') {
    return NextResponse.json({ error: REFUSAL_RESPONSES.not_signable.error }, { status: 409 });
  }

  // 8. The choice. An options proposal (PR 3) signs the package and extras the
  //    signer picked, kept to what the frozen snapshot prices (scope flags and
  //    included add-ons always ride along); sign_proposal prices it from the
  //    snapshot and refuses anything else. A row sent before options, or a page
  //    loaded before PR 3 (no tierSlug), signs the stored package.
  const stored = readOptions(row.options, row.tier_slug, row.kind);
  if (stored.kind === 'damaged') {
    logError('proposal_sign.options_damaged', new Error('The stored package could not be read'), { proposalId: row.id });
    return NextResponse.json(
      { error: 'Something is wrong with this proposal, so it can’t be signed. Reply to your proposal email and we’ll sort it out.' },
      { status: 409 },
    );
  }
  const options = stored.kind === 'ok' ? stored.options : null;
  let clientName = row.business_name;
  // The terms the proposal was sent with, never the live version (B1).
  let termsVersion: string = EARLIER_TERMS_VERSION;
  let tierSlug = row.tier_slug;
  let addons = addonSlugsFromStored(row.addons, row.id);
  let expectedTotalZAR = Number(row.total_charge_zar);
  if (options) {
    // A proposal sent with nothing pre-selected (build-a-plan E4, Zjak
    // 2026-12-02) stores a placeholder package until signing: the signer must
    // name the package, never fall back to the stored one.
    const mustChoose = options.length > 1 && !options.some((o) => o.preselected);
    const option = options.find(
      (o) => o.tier_slug === (input.tierSlug ?? (mustChoose ? undefined : row.tier_slug)),
    );
    if (!option) {
      return NextResponse.json(
        { error: REFUSAL_RESPONSES.invalid_choice.error },
        { status: REFUSAL_RESPONSES.invalid_choice.status },
      );
    }
    tierSlug = option.tier_slug;
    termsVersion = optionTermsVersion(option);
    if (isBuiltOption(option)) {
      // Built from parts: the page always names the package and its extras.
      // Anything not on offer is refused, never dropped (test 6).
      const chosen = input.tierSlug && input.addons ? builtAddonsToSign(option, input.addons) : null;
      if (!chosen) {
        return NextResponse.json(
          { error: REFUSAL_RESPONSES.invalid_choice.error },
          { status: REFUSAL_RESPONSES.invalid_choice.status },
        );
      }
      addons = chosen;
      clientName = option.built.party.legalName;
    } else {
      addons = normaliseChosenAddons(option, input.addons ?? (input.tierSlug ? option.default_addons : addons));
    }
    expectedTotalZAR = optionMonthly(option, addons);
  }

  // 9. Commit.
  //    Who signs for whom, on which terms (005): the business named in the
  //    proposal is the party bound (Zjak, 2026-11-07); onboarding checks the
  //    registered name and number against CIPC.
  const result = await signProposal(
    admin,
    {
      id: row.id,
      token: row.token,
      ref_number: row.ref_number,
      email: row.email,
      first_name: row.first_name,
      last_name: row.last_name,
      business_name: row.business_name,
      kind: row.kind,
      effective_from: row.effective_from,
      previous_monthly_zar: row.previous_monthly_zar,
    },
    {
      token: input.token,
      tierSlug,
      addons,
      signatureName: input.signatureName,
      method: input.method,
      imageDataUrl: input.imageDataUrl,
      ip: ip === 'unknown' ? '' : ip,
      clientLegalName: boundPartyName(clientName, input.signatureName),
      termsVersion,
      expectedTotalZAR,
    },
  );

  if (!result.ok) {
    if (result.outcome === 'error') {
      return NextResponse.json({ error: 'Could not record your signature. Please try again.' }, { status: 500 });
    }
    const refusal = REFUSAL_RESPONSES[result.outcome];
    return NextResponse.json({ error: refusal.error }, { status: refusal.status });
  }

  return NextResponse.json({
    ok: true,
    signedAt: result.signedAt,
    deliveryStatus: result.deliveryStatus,
  });
}
