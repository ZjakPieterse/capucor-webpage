import type { Metadata } from 'next';
import { requireInternalPage } from '@/lib/internal/guard';
import { renewalDates } from '@/lib/internal/renewalPricing';
import { logError } from '@/lib/log';
import { createSupabaseAnonClient } from '@/lib/supabase/anon';
import { RenewalPricer } from '@/components/internal/RenewalPricer';
import type { Bracket } from '@/types';

export const metadata: Metadata = { title: 'Price a renewal' };

// Prices a renewal from parts (Zjak, 2026-12-28): today's fee beside a full and
// a lighter option. The one in use is then previewed and sent (Build 1); nothing
// is stored before it is sent.
export default async function PriceRenewalPage() {
  await requireInternalPage();

  // Public pricing rows: the anon client. Active rows only: the live policy also
  // lets anon read retired price lists.
  const { data, error } = await createSupabaseAnonClient()
    .from('brackets')
    .select('*')
    .in('service_slug', ['accounting', 'bookkeeping', 'payroll'])
    .eq('active', true)
    .order('display_order');
  if (error) logError('internal.renewal_brackets_failed', error);
  const brackets = (data ?? []) as Bracket[];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Price a renewal</h1>
        <p className="text-sm text-muted-foreground">
          Work out the fee with the client, then preview and send the option you agree on. Nothing is saved until you send
          it, and it clears when you leave the page.
        </p>
      </div>
      {error || brackets.length === 0 ? (
        <p className="rounded-lg border border-border p-4 text-sm">Could not load the price ladder. Refresh to try again.</p>
      ) : (
        <RenewalPricer brackets={brackets} earliestStart={renewalDates(new Date()).earliestStart} />
      )}
    </div>
  );
}
