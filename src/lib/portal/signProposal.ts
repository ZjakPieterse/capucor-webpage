// One-step signing (proposal-journey PR 1; decision 2026-11-30: no confirm
// email, identity is checked at onboarding). The sign_proposal RPC (migration
// 008) validates the choice, commits the signature, supersedes a replaced plan
// and creates the durable fulfilment record in ONE transaction. The signed PDF
// and the two "signed" emails are then attempted synchronously and stay
// resumable by the retry runner (scripts/reconcile-deliveries.mjs).

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/db';
import { processProposalFulfilment, type ProposalForFulfilment } from '@/lib/portal/fulfilment';
import type { DeliveryStatus } from '@/lib/email/sendEmail';

export type SignRefusal =
  | 'not_found'
  | 'already_signed'
  | 'not_signable'
  | 'expired'
  | 'invalid_choice'
  | 'plan_not_in_force';

export type SignResult =
  | { ok: true; signedAt: string; deliveryStatus: DeliveryStatus }
  | { ok: false; outcome: SignRefusal | 'error' };

export interface SignInput {
  token: string;
  tierSlug: string;
  addons: string[];
  signatureName: string;
  method: 'typed' | 'drawn' | 'uploaded';
  imageDataUrl: string;
  /** '' when unknown; the RPC stores null. */
  ip: string;
  clientLegalName: string;
  termsVersion: string;
  /** The fee the RPC will compute for this choice; used only if the read-back fails. */
  expectedTotalZAR?: number;
}

const REFUSALS = new Set<string>([
  'not_found',
  'already_signed',
  'not_signable',
  'expired',
  'invalid_choice',
  'plan_not_in_force',
]);

export async function signProposal(
  admin: SupabaseClient<Database>,
  proposal: ProposalForFulfilment,
  input: SignInput,
): Promise<SignResult> {
  const signedAt = new Date().toISOString();
  try {
    const { data, error } = await admin.rpc('sign_proposal', {
      p_token: input.token,
      p_tier_slug: input.tierSlug,
      p_addons: input.addons,
      p_signature_name: input.signatureName,
      p_signature_method: input.method,
      p_signature_image: input.imageDataUrl,
      p_signature_ip: input.ip,
      p_client_legal_name: input.clientLegalName,
      p_terms_version: input.termsVersion,
      p_signed_at: signedAt,
    });
    if (error) throw error;
    const outcome = data?.[0]?.outcome;
    if (outcome !== 'signed') {
      if (outcome && REFUSALS.has(outcome)) return { ok: false, outcome: outcome as SignRefusal };
      throw new Error(`sign_proposal returned ${outcome ?? 'no row'}`);
    }
  } catch (error) {
    console.error('[PROPOSALS/SIGN] atomic commit error:', error);
    return { ok: false, outcome: 'error' };
  }

  // The package the RPC actually wrote (it prices the choice from the frozen
  // snapshot) and the name it recorded, plus the renewal fields, so the
  // signed emails are exactly what the retry runner would build from the row
  // (PR 6 verifier: the Worker path lacked kind, effective_from,
  // previous_monthly_zar and signature_name). A failed read falls back to
  // what was sent and what the route read before signing.
  let signedPackage: Pick<
    ProposalForFulfilment,
    'tier_slug' | 'addons' | 'total_charge_zar' | 'signature_name'
  > & Partial<Pick<ProposalForFulfilment, 'kind' | 'effective_from' | 'previous_monthly_zar' | 'options'>> = {
    tier_slug: input.tierSlug,
    addons: input.addons,
    total_charge_zar: input.expectedTotalZAR ?? null,
    signature_name: input.signatureName,
  };
  try {
    const { data } = await admin
      .from('proposals')
      .select('tier_slug, addons, total_charge_zar, signature_name, kind, effective_from, previous_monthly_zar, options')
      .eq('id', proposal.id)
      .maybeSingle();
    if (data) signedPackage = data;
  } catch (error) {
    console.error('[PROPOSALS/SIGN] signed package read failed:', error);
  }

  const fulfilment = await processProposalFulfilment(admin, { ...proposal, ...signedPackage }, signedAt);
  return { ok: true, signedAt, deliveryStatus: fulfilment.deliveryStatus };
}
