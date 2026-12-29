// One renewal per client (B5), on both staff screens. An engagement-letter
// reference is typed by hand each time, so it is matched in code, ignoring
// capitals and spaces.
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/db';
import { normaliseLegacyRef } from '@/lib/renewals';

/** The signed renewal and the ones still open for signing, for one engagement letter. */
export async function renewalsForLetter(admin: SupabaseClient<Database>, engagementRef: string, now: Date) {
  const { data, error } = await admin
    .from('proposals')
    .select('id, status, ref_number, expires_at, signed_at, replaces_legacy_ref')
    .eq('kind', 'review')
    .not('replaces_legacy_ref', 'is', null)
    .in('status', ['sent', 'viewed', 'signed', 'paid', 'active', 'superseded']);
  if (error) throw error;
  const ref = normaliseLegacyRef(engagementRef);
  const same = (data ?? []).filter((r) => normaliseLegacyRef(r.replaces_legacy_ref!) === ref);
  return {
    signed: same.find((r) => r.signed_at) ?? null,
    open: same.filter(
      (r) =>
        (r.status === 'sent' || r.status === 'viewed') && (!r.expires_at || new Date(r.expires_at).getTime() > now.getTime()),
    ),
  };
}

export const alreadySigned = (refNumber: string | null) =>
  `This client has already signed a renewal (${refNumber ?? 'no reference'}) for that engagement letter.`;
