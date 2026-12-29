import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { SignedMoment } from '@/components/proposal/SignedMoment';
import { ProposalLogo } from '@/components/proposal/ProposalLogo';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseAnonClient } from '@/lib/supabase/anon';
import { checkRateLimit } from '@/lib/rate-limit';
import { getClientIp } from '@/lib/getClientIp';
import { ProposalSteps, type ChooserOption } from '@/components/proposal/ProposalSteps';
import { ProposalNavbar } from '@/components/proposal/ProposalNavbar';
import { STEP_LABELS, stepsFor } from '@/lib/proposalThread';
import { Button } from '@/components/ui/button';
import { buildFairUsage, outOfScopeItems } from '@/lib/schedule';
import { isBuiltOption, optionTermsVersion, readOptions } from '@/lib/proposalOptions';
import { logError } from '@/lib/log';
import { pricedForChips } from '@/lib/pricedFor';
import { priceProposalSelection } from '@/lib/proposalPricing';
import { siteConfig } from '@/config/site';
import { firstPaymentDue } from '@/lib/utils';
import { isRenewal } from '@/lib/renewals';
import { formatDateSast, renewalSignedSteps } from '@/lib/email/messages.mjs';
import { addonSlugsFromStored, bracketMapFromStored } from '@/lib/portal/proposalJson';
import type { Json } from '@/types/db';
import type { Bracket, BracketValue, Service } from '@/types';

export const metadata: Metadata = {
  title: 'Your proposal',
  robots: { index: false, follow: false },
};

type ProposalRaw = Omit<ProposalRow, 'brackets' | 'addons'> & {
  brackets: Json;
  addons: Json;
};

interface ProposalRow {
  id: string;
  ref_number: string | null;
  version: number;
  first_name: string;
  last_name: string;
  business_name: string;
  email: string;
  services: string[];
  brackets: Record<string, number>;
  tier_slug: string;
  addons: string[] | null;
  monthly_total_zar: number;
  vat_zar: number;
  total_charge_zar: number;
  status: string;
  sent_at: string | null;
  expires_at: string | null;
  signed_at: string | null;
  signature_name: string | null;
  signature_method: string | null;
  signature_image: string | null;
  effective_from: string | null;
  signed_email_sent_at: string | null;
  /** The frozen packages (PR 3); null on a row sent before options. */
  options: Json;
  /** Staff-issued (PR 4): the issuer's email, and their optional note. */
  issued_by: string | null;
  personal_note: string | null;
  /** 'review' = a renewal (PR 5): "Your updated plan", today's fee beside each new one. */
  kind: string;
  previous_monthly_zar: number | null;
}

const SIGNED_STATUSES = new Set(['signed', 'paid', 'active']);

type LoadResult =
  | { ok: true; row: ProposalRow }
  | { ok: false; reason: UnavailableReason; refNumber?: string | null; replacedOn?: string | null };

type UnavailableReason = 'invalid' | 'expired' | 'expired_renewal' | 'replaced' | 'plan_replaced' | 'void' | 'error' | 'damaged' | 'ratelimited';

// Token-gated lookup + freshness check + Ignition-style "viewed" tracking. Kept
// out of the component body so its time/side-effect calls don't trip the
// react-hooks purity rule (server component bodies are linted as render).
async function loadProposal(token: string): Promise<LoadResult> {
  if (!token || token.length < 16) return { ok: false, reason: 'invalid' };

  // No anon RLS policy — read through the service-role admin client.
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from('proposals')
    .select(
      'id, ref_number, version, first_name, last_name, business_name, email, services, brackets, tier_slug, addons, monthly_total_zar, vat_zar, total_charge_zar, status, sent_at, expires_at, signed_at, signature_name, signature_method, signature_image, effective_from, signed_email_sent_at, options, issued_by, personal_note, kind, previous_monthly_zar, superseded_by_id',
    )
    .eq('token', token)
    .maybeSingle();

  if (error) {
    console.error('[proposal] lookup error', error);
    return { ok: false, reason: 'error' };
  }
  if (!data) return { ok: false, reason: 'invalid' };
  // The two `jsonb` columns arrive as `Json`; everything else is checked
  // against the schema by this assignment. See lib/portal/proposalJson.ts.
  const { superseded_by_id: supersededById, ...rest } = data;
  const raw: ProposalRaw = rest;
  const row: ProposalRow = {
    ...raw,
    brackets: bracketMapFromStored(raw.brackets, raw.id),
    addons: addonSlugsFromStored(raw.addons, raw.id),
  };

  const now = Date.now();
  // Only pre-signature proposals expire. Once signed, the link stays valid so
  // the client can revisit their accepted proposal regardless of expires_at.
  const isPreSigned = row.status === 'sent' || row.status === 'viewed';
  const expired =
    row.status === 'expired' ||
    (isPreSigned && !!row.expires_at && new Date(row.expires_at).getTime() < now);
  if (expired) {
    if (isPreSigned) {
      // Only while still open: a signature that landed since the read stands (B7).
      await admin.from('proposals').update({ status: 'expired' }).eq('id', row.id).in('status', ['sent', 'viewed']);
    }
    // A renewal that expired leaves the old plan in force (spec §5, "Expired (review)").
    return { ok: false, reason: isRenewal(row) ? 'expired_renewal' : 'expired', refNumber: row.ref_number };
  }

  // Replaced (PR 5, approved by Zjak 2026-12-01): an unsigned renewal withdrawn
  // by a newer one says when the newer one was emailed; a signed plan replaced
  // by a signed renewal says when that was signed. No link to the newer
  // proposal: signing happens only from the link in its own email (item 22).
  if (row.status === 'superseded') {
    let replacedOn: string | null = null;
    if (supersededById) {
      const { data: newer } = await admin
        .from('proposals')
        .select('sent_at, signed_at')
        .eq('id', supersededById)
        .maybeSingle();
      replacedOn = (row.signed_at ? newer?.signed_at : newer?.sent_at) ?? null;
    }
    return {
      ok: false,
      reason: row.signed_at ? 'plan_replaced' : 'replaced',
      refNumber: row.ref_number,
      replacedOn,
    };
  }
  // Voided by staff (a spam or mistaken signature, migration 008): never show
  // the sign form or the signed moment again.
  if (row.status === 'void') return { ok: false, reason: 'void' };

  // First open: flag the proposal as viewed.
  if (row.status === 'sent') {
    await admin
      .from('proposals')
      .update({ status: 'viewed', viewed_at: new Date(now).toISOString() })
      .eq('id', row.id)
      .eq('status', 'sent');
  }

  return { ok: true, row };
}

export default async function ProposalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  // View rate-limit (defense-in-depth). A separate, generous bucket so it never
  // collides with the 10/10-min sign/leads bucket or throttles a normal re-read;
  // it just caps abusive scraping of the token URL.
  const h = await headers();
  const ip = getClientIp(h);
  const { allowed } = await checkRateLimit(ip, { key: 'pview', limit: 40 });
  if (!allowed) {
    return <ProposalUnavailable reason="ratelimited" />;
  }

  const result = await loadProposal(token);
  if (!result.ok) {
    return (
      <ProposalUnavailable
        reason={result.reason}
        refNumber={result.refNumber ?? null}
        replacedOn={result.replacedOn ?? null}
      />
    );
  }
  const row = result.row;

  // Once signed, the public token view is intentionally minimal: a leaked link
  // must not expose the full document, fees, or the signature image (those live
  // in the owner email and the signed PDF in Drive). Just confirm
  // acceptance and say what happens next.
  if (SIGNED_STATUSES.has(row.status)) {
    // The navbar stays on the signed page, every step done (proposal steps
    // item 2, Zjak 2026-12-12): the steps this proposal had.
    const stored = readOptions(row.options, row.tier_slug, row.kind);
    const signedOptions = (stored.kind === 'ok' ? stored.options : []).map((option) => ({ option }));
    const signedChoice = signedOptions.find((o) => o.option.tier_slug === row.tier_slug) ?? null;
    const signedSteps = signedOptions.length
      ? stepsFor(signedOptions, signedChoice)
      : stepsFor([{ option: { tier_slug: row.tier_slug, base_monthly_zar: 0, vat_rate: 0, line_items: [], addon_prices: {}, default_addons: [] }, locked: true }], null);
    return (
      <>
      <ProposalNavbar labels={signedSteps.map((s) => STEP_LABELS[s])} current={signedSteps.length - 1} signed />
      <div className="mx-auto max-w-4xl px-6 pb-16 pt-10 sm:pt-14 lg:pb-24">
        <SignedConfirmation row={row} />
        <p className="mt-6 text-center text-xs text-muted-foreground">
          Questions? Reply to your proposal email or{' '}
          <Link href="/contact" className="text-primary underline underline-offset-2">
            get in touch
          </Link>
          .
        </p>
      </div>
      </>
    );
  }

  // Before anything is shown: a package built from parts that does not read
  // back in full is not shown at all, never as another package (B2).
  const stored = readOptions(row.options, row.tier_slug, row.kind);
  if (stored.kind === 'damaged') {
    logError('proposal.options_damaged', new Error('The stored package could not be read'), { proposalId: row.id });
    return <ProposalUnavailable reason="damaged" refNumber={row.ref_number} />;
  }

  // ⚠️ BRACKETS ARE READ WITH THE SERVICE ROLE, NOT `anon`. They give the
  // allowance labels, and a proposal sent before a price-list change still
  // points at retired (inactive) rows, which the anon RLS policy hides. This
  // page is a server component; the key never ships. Services stay anon +
  // active (names only). No fee on this page comes from the brackets: an
  // options proposal shows its frozen snapshot, and a row sent before options
  // re-prices its stored selection exactly as it always has.
  const admin = createSupabaseAdminClient();
  const [servicesRes, bracketsRes] = await Promise.all([
    createSupabaseAnonClient().from('services').select('*').eq('active', true).order('display_order'),
    admin.from('brackets').select('*').order('display_order'),
  ]);
  const services = (servicesRes.data ?? []) as Service[];
  const brackets = (bracketsRes.data ?? []) as Bracket[];
  const selectedBrackets = row.brackets as Record<string, BracketValue>;

  // The packages on offer. A row sent before options (PR 3) has one: its
  // stored package and fee, with its lines re-priced as before and its extras
  // fixed (sign_proposal signs the stored package for such a row).
  let chooserOptions: ChooserOption[];
  const options = stored.kind === 'ok' ? stored.options : null;
  const termsVersion = optionTermsVersion(options?.[0]);
  const built = options && isBuiltOption(options[0]!) ? options[0].built : null;
  if (options) {
    chooserOptions = options.map((option) => ({
      option,
      fairUsage: built
        ? []
        : buildFairUsage(row.services, selectedBrackets, brackets, option.tier_slug, option.terms_version),
    }));
  } else {
    const priced = await priceProposalSelection(admin, {
      services: row.services,
      brackets: row.brackets,
      tierSlug: row.tier_slug,
      addons: row.addons ?? [],
    });
    const lines = priced.ok ? priced.data.lineItems : [];
    chooserOptions = [
      {
        locked: true,
        fairUsage: buildFairUsage(row.services, selectedBrackets, brackets, row.tier_slug),
        option: {
          tier_slug: row.tier_slug,
          base_monthly_zar: Number(row.monthly_total_zar),
          vat_rate: 0,
          line_items: lines.map((l) => ({ slug: l.slug, name: l.name, bracket_label: l.label, price_zar: l.price })),
          addon_prices: {},
          default_addons: row.addons ?? [],
          preselected: true,
        },
      },
    ];
  }

  // "Priced for" chips (decision 4, Zjak 2026-12-02): only what the row
  // stores — its services, bracket answers and the not-VAT-registered flag.
  const pricedFor = pricedForChips({
    services: row.services,
    selectedBrackets: selectedBrackets,
    brackets,
    addons: [...(row.addons ?? []), ...(options?.[0]?.default_addons ?? [])],
  });

  // One anchor for the first payment (gap row 15): the signing day in SA time.
  // Unsigned, that is today, so the date is stated for signing this month, as
  // the proposal email does; the signed PDF dates it from the real signature
  // with the same helper. A plan review's effective_from wins while ahead.
  const firstPayment = firstPaymentDue(undefined, row.effective_from);
  const firstDebitDate = firstPayment.toLocaleDateString('en-ZA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const fromSigningMonth = firstPayment.toISOString().slice(0, 10) !== row.effective_from;
  // The day before the 1st is in the signing month.
  const signingMonth = new Date(firstPayment.getTime() - 24 * 60 * 60 * 1000).toLocaleDateString('en-ZA', {
    month: 'long',
    timeZone: 'UTC',
  });

  const renewal = isRenewal(row)
    ? {
        previousMonthly: row.previous_monthly_zar === null ? null : Number(row.previous_monthly_zar),
        // The 1st the new fee starts: effective_from while ahead, else
        // the 1st after signing (sign_proposal rolls it the same way).
        startDate: firstDebitDate,
      }
    : null;
  const staffIssued = !!row.issued_by;

  return (
    // The separate screens (decision 2026-12-12): the navbar, one screen and
    // the bottom bar, in ProposalSteps.
    <ProposalSteps
        options={chooserOptions}
        header={{
          businessName: row.business_name,
          firstName: row.first_name,
          lastName: row.last_name,
          refNumber: row.ref_number,
          sentAt: row.sent_at,
          expiresAt: row.expires_at,
          version: row.version,
        }}
        services={row.services}
        outOfScope={outOfScopeItems(row.services, services, termsVersion)}
        firstPayment={{
          date: firstDebitDate,
          note: fromSigningMonth ? `if you sign in ${signingMonth} (the 1st of the month after you sign)` : null,
        }}
        token={token}
        defaultName={`${row.first_name} ${row.last_name}`.trim()}
        staffIssued={staffIssued}
        pricedFor={pricedFor}
        renewal={renewal}
        letter={{
          firstName: row.first_name,
          businessName: row.business_name,
          // Staff's note opens the letter, word for word (item 3).
          note: staffIssued && row.personal_note ? row.personal_note : null,
          staffIssued,
          renewal: renewal ? { startDate: renewal.startDate } : null,
          built:
            built && row.expires_at
              ? { signBy: formatDateSast(row.expires_at), payrollOnly: built.accounting === null }
              : null,
        }}
        validUntil={row.expires_at ? formatDateSast(row.expires_at) : null}
      />
  );
}

function SignedConfirmation({ row }: { row: ProposalRow }) {
  // In SAST, like the emails: the Worker runs in UTC, so a signature between
  // 00:00 and 02:00 SAST showed the day before (N7).
  const signedOn = row.signed_at ? formatDateSast(row.signed_at) : null;

  // The signed moment: the same view as right after signing (the booking
  // card, the next steps and the checklist button). Title approved by Zjak
  // 2026-12-12.
  return (
    <SignedMoment
      title={isRenewal(row) ? 'Your updated plan is signed' : `Welcome to Capucor, ${row.first_name}`}
      detail={
        signedOn
          ? `Signed${row.signature_name ? ` by ${row.signature_name}` : ''} on ${signedOn}`
          : null
      }
      deliveryPending={!row.signed_email_sent_at}
      renewalSteps={isRenewal(row) ? renewalSignedSteps(row.total_charge_zar, row.effective_from) : undefined}
    />
  );
}

// "Ask for a fresh proposal": an email to the team with the old reference in
// the subject, so we can find what they were sent (proposal-journey F9).
function freshProposalMailto(refNumber: string | null): string {
  const subject = refNumber
    ? `Please send a fresh proposal (${refNumber})`
    : 'Please send a fresh proposal';
  return `mailto:${siteConfig.email.contact}?subject=${encodeURIComponent(subject)}`;
}

function resendMailto(refNumber: string | null): string {
  const subject = refNumber
    ? `Please resend my latest proposal (${refNumber})`
    : 'Please resend my latest proposal';
  return `mailto:${siteConfig.email.contact}?subject=${encodeURIComponent(subject)}`;
}

// A signed plan's replaced link: a question about the plan now in force, with
// the old reference so we can find it (N6, Zjak 2026-12-01).
function planQuestionMailto(refNumber: string | null): string {
  const subject = refNumber
    ? `Question about my updated plan (${refNumber})`
    : 'Question about my updated plan';
  return `mailto:${siteConfig.email.contact}?subject=${encodeURIComponent(subject)}`;
}

function ProposalUnavailable({
  reason,
  refNumber = null,
  replacedOn = null,
}: {
  reason: UnavailableReason;
  refNumber?: string | null;
  replacedOn?: string | null;
}) {
  // Non-breaking spaces keep the date on one line ("on 1 December 2026"), so
  // the title never ends a line on a lone "1" at phone width (N6).
  const on = replacedOn ? ` on\u00a0${formatDateSast(replacedOn).replace(/ /g, '\u00a0')}` : '';
  const copy: Record<typeof reason, { title: string; body: string }> = {
    invalid: {
      title: 'Proposal not found',
      body: 'We don’t recognise this proposal link. Check the link in your proposal email, or get a new price on our pricing page and we’ll send you a new proposal.',
    },
    expired: {
      title: 'This proposal has expired',
      body: 'Ask us and we’ll send a new one.',
    },
    expired_renewal: {
      title: 'This proposal has expired',
      body: 'Your current plan continues unchanged. Ask us and we’ll send a new one.',
    },
    replaced: {
      title: `This proposal was replaced${on}`,
      body: replacedOn
        ? 'We emailed you a newer one that day. Use the link in that email to choose and sign.'
        : 'We emailed you a newer one. Use the link in that email to choose and sign.',
    },
    plan_replaced: {
      title: `This plan was replaced${on}`,
      body: replacedOn
        ? 'You signed your updated plan that day. Your signed copy is in your inbox.'
        : 'You signed your updated plan. Your signed copy is in your inbox.',
    },
    void: {
      title: 'This proposal was cancelled',
      body: 'We cancelled this proposal, so it can no longer be signed. If that’s unexpected, email us and we’ll help.',
    },
    ratelimited: {
      title: 'Please try again shortly',
      body: 'This proposal was opened a lot in a short time. Wait a few minutes and refresh.',
    },
    error: {
      title: 'Something went wrong',
      body: 'We could not load this proposal. Please try again in a moment.',
    },
    // The sign step's words for the same case; no public prices for a client
    // who is already on a plan.
    damaged: {
      title: 'Something went wrong',
      body: 'Something is wrong with this proposal, so it can’t be signed. Reply to your proposal email and we’ll sort it out.',
    },
  };
  const { title, body } = copy[reason];

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 text-center">
      {/* The layout has no header: the logo brands every unavailable state (N3). */}
      <ProposalLogo className="mb-8" />
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{body}</p>
      {/* A second route for someone whose link is gone (design review G3):
          a call or an email, beside a new price. */}
      {reason === 'replaced' ? (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button nativeButton={false} render={<a href={resendMailto(refNumber)} />}>
            Ask us to resend it
          </Button>
        </div>
      ) : reason === 'plan_replaced' ? (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button nativeButton={false} render={<a href={planQuestionMailto(refNumber)} />}>
            Email us
          </Button>
        </div>
      ) : reason === 'damaged' ? null : reason === 'expired' || reason === 'expired_renewal' ? (
        // Expired: the client already chose a package, so the first action is
        // asking for a new copy (spec §5, F9).
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button nativeButton={false} render={<a href={freshProposalMailto(refNumber)} />}>
            Ask for a fresh proposal
          </Button>
          {/* A renewal client is already on a plan: no public calculator
              (PR 6 live test, F4, Zjak 2026-12-01). */}
          {reason === 'expired' && (
            <Button nativeButton={false} variant="outline" render={<Link href="/pricing" />}>
              Get a new price
            </Button>
          )}
        </div>
      ) : (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button nativeButton={false} render={<Link href="/pricing" />}>
            See your price
          </Button>
          <Button nativeButton={false} variant="outline" render={<Link href={siteConfig.links.fitCall} />}>
            Book a call
          </Button>
        </div>
      )}
      {/* The replaced-plan state's button already emails us (N6). */}
      {reason !== 'plan_replaced' && (
        <p className="mt-4 text-xs text-muted-foreground">
          Or email us at{' '}
          <a href={`mailto:${siteConfig.email.contact}`} className="text-foreground underline underline-offset-2">
            {siteConfig.email.contact}
          </a>
        </p>
      )}
    </div>
  );
}
