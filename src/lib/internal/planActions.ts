import 'server-only';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/db';

// Staff actions on a plan in force (proposal-journey PR 1, safeguards Zjak
// confirmed 2026-11-30). There is no verification at signing, so:
//   Verify — onboarding has checked CIPC and the signer's identity. Unverified
//            plans stay out of the renewal round (PR 5).
//   Void   — a spam or mistaken signature ("Didn't sign this? Reply and we'll
//            cancel it"). The row stays as evidence; a voided review hands the
//            client back the plan it replaced (void_proposal, migration 008).

export const MAX_ACTION_BODY_BYTES = 4 * 1024;

const uuid = z.string().uuid('Invalid plan.');

export const VerifyPlanSchema = z.object({ proposalId: uuid });

export const VoidPlanSchema = z.object({
  proposalId: uuid,
  reason: z
    .string()
    .trim()
    .min(3, 'Say why, in a few words.')
    .max(500, 'Keep the reason under 500 characters.'),
});

/** Who did it, for verified_by / voided_by (both need 3+ characters). */
export function actorFor(email: string | null): string {
  return email && email.trim().length >= 3 ? email.trim() : 'internal (service token)';
}

export type VerifyOutcome = 'verified' | 'not_found_or_not_in_force';

export async function verifyPlan(
  admin: SupabaseClient<Database>,
  proposalId: string,
  actor: string,
): Promise<VerifyOutcome> {
  const { data, error } = await admin
    .from('proposals')
    .update({ verified_at: new Date().toISOString(), verified_by: actor })
    .eq('id', proposalId)
    .in('status', ['signed', 'active'])
    .is('superseded_by_id', null)
    .is('verified_at', null)
    .select('id');
  if (error) throw error;
  return data && data.length === 1 ? 'verified' : 'not_found_or_not_in_force';
}

export const VOID_REFUSALS: Record<string, string> = {
  not_found: 'That plan no longer exists.',
  not_voidable: 'Only a signed plan can be voided.',
  superseded: 'A newer review replaced this plan. Void the newer one first.',
  reason_required: 'Say why, in a few words.',
};

export async function voidPlan(
  admin: SupabaseClient<Database>,
  proposalId: string,
  reason: string,
  actor: string,
): Promise<{ outcome: string; reinstatedId: string | null }> {
  const { data, error } = await admin.rpc('void_proposal', {
    p_proposal_id: proposalId,
    p_reason: reason,
    p_voided_by: actor,
    p_voided_at: new Date().toISOString(),
  });
  if (error) throw error;
  const row = data?.[0];
  if (!row) throw new Error('void_proposal returned no row');
  return { outcome: row.outcome, reinstatedId: row.reinstated_id ?? null };
}
