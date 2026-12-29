import type { Metadata } from 'next';
import Link from 'next/link';
import { requireInternalPage } from '@/lib/internal/guard';
import { firstOfNextMonth, loadPlanInForce } from '@/lib/internal/staffProposal';
import { logError } from '@/lib/log';
import { currentBandOrdinal, parseAddonToken } from '@/lib/pricing';
import { addonSlugsFromStored, bracketMapFromStored } from '@/lib/portal/proposalJson';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseAnonClient } from '@/lib/supabase/anon';
import { BUILT_PACKAGE_TIER } from '@/config/packageParts';
import { PRICING_ADDONS, addonIncludedInTier } from '@/config/tiers';
import { RenewalPricer } from '@/components/internal/RenewalPricer';
import { ProposalBuilder, type BuilderInitial } from '@/components/internal/ProposalBuilder';
import type { Bracket } from '@/types';

export const metadata: Metadata = { title: 'New proposal' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The internal builder (proposal-journey PR 4, approved by Zjak 2026-12-01):
// from Plans in force → Review, a review of a plan in force, pre-filled. Without
// ?review it is a new client after a call, on the packages built from parts
// (new pricing model, Build 2); an existing client goes through Price a renewal.
export default async function NewProposalPage({
  searchParams,
}: {
  searchParams: Promise<{ review?: string }>;
}) {
  await requireInternalPage();
  const { review } = await searchParams;

  // Public pricing rows: the anon client (the admin client is for proposals).
  // Active rows only: the live policy also lets anon read retired price lists.
  const { data: bracketData, error: bracketErr } = await createSupabaseAnonClient()
    .from('brackets')
    .select('*')
    .in('service_slug', ['accounting', 'bookkeeping', 'payroll'])
    .eq('active', true)
    .order('display_order');
  if (bracketErr) logError('internal.builder_brackets_failed', bracketErr);
  const brackets = ((bracketData ?? []) as Bracket[]).filter((b) => !b.is_enterprise);

  let initial: BuilderInitial = { mode: 'new' };
  let reviewMissing = false;
  let builtPlan = false;
  if (review) {
    const plan = UUID.test(review) ? await loadPlanInForce(createSupabaseAdminClient(), review).catch(() => null) : null;
    if (!plan) {
      reviewMissing = true;
    } else if (plan.tier_slug === BUILT_PACKAGE_TIER) {
      // The review form only knows Basic, Pro and Premium.
      builtPlan = true;
    } else {
      const services = plan.services ?? [];
      const stored = bracketMapFromStored(plan.brackets, plan.id);
      const addons = addonSlugsFromStored(plan.addons, plan.id);
      const map: Record<string, number> = {};
      // A review opens on the current ladder at the plan's band; staff see the price before sending.
      for (const [k, v] of Object.entries(stored)) if (typeof v === 'number') map[k] = currentBandOrdinal(k, v, brackets);
      initial = {
        mode: 'review',
        reviewOf: {
          id: plan.id,
          refNumber: plan.ref_number,
          tierSlug: plan.tier_slug,
          monthlyZAR: Number(plan.monthly_total_zar),
        },
        firstName: plan.first_name,
        lastName: plan.last_name,
        businessName: plan.business_name,
        email: plan.email,
        plan: services.includes('accounting') ? 'accounting' : 'payroll',
        brackets: map,
        needsPayroll: services.includes('payroll'),
        vatRegistered: !addons.some((t) => parseAddonToken(t).slug === 'not-vat-registered'),
        // The extras they pay for today (not scope flags or ones the package includes).
        addons: addons.filter((t) => {
          const a = PRICING_ADDONS.find((x) => x.slug === parseAddonToken(t).slug);
          return !!a && !a.scopeFlag && !a.hidden && !addonIncludedInTier(a, plan.tier_slug);
        }),
      };
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">
          {initial.mode === 'review' ? `Review: ${initial.businessName}` : 'New proposal'}
        </h1>
        <p className="text-sm text-muted-foreground">
          {initial.mode === 'review'
            ? `Replaces ${initial.reviewOf?.refNumber ?? 'the plan in force'} when the client signs; until then it stays in force.`
            : 'For a new client, after a call. Preview first: nothing is saved or sent until you press Send.'}
        </p>
      </div>
      {builtPlan ? (
        <p className="rounded-lg border border-border p-4 text-sm">
          This client is on a package built from parts. Use{' '}
          <Link href="/internal-tools/renewal" className="text-primary underline underline-offset-2">
            Price a renewal
          </Link>{' '}
          instead.
        </p>
      ) : reviewMissing ? (
        <p className="rounded-lg border border-border p-4 text-sm">
          That plan is no longer in force.{' '}
          <Link href="/internal-tools" className="text-primary underline underline-offset-2">
            Back to Plans in force
          </Link>
        </p>
      ) : bracketErr || brackets.length === 0 ? (
        <p className="rounded-lg border border-border p-4 text-sm">Could not load the price ladder. Refresh to try again.</p>
      ) : initial.mode === 'new' ? (
        <RenewalPricer newClient brackets={brackets} earliestStart={firstOfNextMonth(new Date())} />
      ) : (
        <ProposalBuilder brackets={brackets} initial={initial} earliestStart={firstOfNextMonth(new Date())} />
      )}
    </div>
  );
}
