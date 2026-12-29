import type { Metadata } from 'next';
import { tierDisplayName } from '@/config/tiers';
import { requireInternalPage } from '@/lib/internal/guard';
import { logError } from '@/lib/log';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { dayMonth } from '@/lib/renewals';
import { formatZAR } from '@/lib/utils';
import { PlanActions } from '@/components/internal/PlanActions';
import { PlanCadence } from '@/components/internal/PlanCadence';
import { plansInForceQuery, type PlanInForce } from '@/lib/internal/plansInForce';
import { defaultNextReview, loadPlanSettings } from '@/lib/internal/planSettings';
import { loadRenewalsOut } from '@/lib/internal/renewalsOut';
import { RenewalsTable } from '@/components/internal/RenewalsTable';

// absolute: a layout's title template does not apply to a page in its own segment.
export const metadata: Metadata = { title: { absolute: 'Plans in force | Capucor internal' } };

const dateFmt = new Intl.DateTimeFormat('en-ZA', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Africa/Johannesburg',
});

// A plan is in force when it is signed or active (pre-2026-10-07 portal
// provisioning promoted signed plans to 'active') and nothing has superseded
// it (Zjak, 2026-10-15). Verified / Verify / Void (proposal-journey PR 1):
// signing has no identity check, so onboarding verifies; unverified plans stay
// out of the renewal round, and Void answers "Didn't sign this? Reply and
// we'll cancel it". Cadence and next review (PR 4, migration 009): annual by
// default (1 March), quarterly where selected; Review opens the builder.
export default async function PlansInForcePage() {
  await requireInternalPage();

  const admin = createSupabaseAdminClient();
  const { data, error } = await plansInForceQuery(admin);
  if (error) logError('internal.plans_in_force_failed', error);
  const plans: PlanInForce[] = data ?? [];
  const roots = plans.map((p) => p.plan_root_id ?? p.id);
  const settings = await loadPlanSettings(admin, roots);
  if (settings.error) logError('internal.plan_settings_load_failed', settings.error);
  const now = new Date();
  // Renewals (PR 5): open, unanswered ("No response: phone") and
  // recently signed, above the plans.
  const renewals = await loadRenewalsOut(admin, now);
  if (renewals.error) logError('internal.renewals_load_failed', renewals.error);
  const today = new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Plans in force</h1>

      <RenewalsTable renewals={renewals.data} error={!!renewals.error} />

      <div>
        <h2 className="text-lg font-semibold">Plans</h2>
        <p className="text-sm text-muted-foreground">
          {error
            ? 'Could not load plans.'
            : `${plans.length} plans, oldest first. ${plans.filter((p) => !p.verified_at).length} unverified.`}
          {settings.error ? ' Could not load review settings; showing defaults.' : ''}
        </p>
      </div>

      {error ? null : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-3 py-2 font-medium">Ref</th>
                <th className="px-3 py-2 font-medium">Business</th>
                <th className="px-3 py-2 font-medium">Package</th>
                <th className="px-3 py-2 font-medium text-right">Monthly (excl. VAT)</th>
                <th className="px-3 py-2 font-medium">Signed</th>
                <th className="px-3 py-2 font-medium">Review</th>
                <th className="px-3 py-2 font-medium">Verified</th>
                <th className="px-3 py-2 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((p) => {
                const signed = p.signed_at ? new Date(p.signed_at) : null;
                const root = p.plan_root_id ?? p.id;
                const setting = settings.data.get(root);
                const cadence = setting?.cadence ?? 'annual';
                const next = setting?.next_review_on ?? defaultNextReview(cadence, p.signed_at, now);
                return (
                  <tr key={p.id} className="border-t border-border align-top">
                    <td className="px-3 py-2 font-mono whitespace-nowrap">{p.ref_number ?? '—'}</td>
                    <td className="px-3 py-2">{p.business_name}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{tierDisplayName(p.tier_slug)}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                      {formatZAR(Number(p.monthly_total_zar))}
                      {p.effective_from && p.effective_from > today && (
                        <span className="block text-xs text-muted-foreground">starts {dayMonth(p.effective_from)}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{signed ? dateFmt.format(signed) : '—'}</td>
                    <td className="px-3 py-2">
                      <PlanCadence
                        planRootId={root}
                        cadence={cadence}
                        nextReviewOn={next}
                        isDefaultDate={!setting?.next_review_on}
                        due={next !== null && next <= today}
                        business={p.business_name}
                      />
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {p.verified_at ? (
                        dateFmt.format(new Date(p.verified_at))
                      ) : (
                        <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                          Unverified
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <PlanActions proposalId={p.id} verified={!!p.verified_at} business={p.business_name} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
