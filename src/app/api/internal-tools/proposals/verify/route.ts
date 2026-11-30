import type { NextRequest } from 'next/server';
import { guardInternalApi } from '@/lib/internal/guard';
import { actorFor, MAX_ACTION_BODY_BYTES, verifyPlan, VerifyPlanSchema } from '@/lib/internal/planActions';
import { logError } from '@/lib/log';
import { readJsonBody } from '@/lib/readJsonBody';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

// POST /api/internal-tools/proposals/verify  { proposalId }
// Onboarding has checked CIPC and identity: mark the plan verified.
export async function POST(req: NextRequest) {
  const gate = await guardInternalApi(req);
  if (gate instanceof Response) return gate;

  const read = await readJsonBody(req, MAX_ACTION_BODY_BYTES);
  if (!read.ok) return Response.json({ error: read.error }, { status: read.status });
  const parsed = VerifyPlanSchema.safeParse(read.body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? 'Invalid request.' }, { status: 422 });
  }

  try {
    const outcome = await verifyPlan(createSupabaseAdminClient(), parsed.data.proposalId, actorFor(gate.email));
    if (outcome !== 'verified') {
      return Response.json(
        { error: 'Not verified: the plan is not in force, or is already verified. Refresh the page.' },
        { status: 409 },
      );
    }
    return Response.json({ ok: true });
  } catch (error) {
    logError('internal.verify_plan_failed', error);
    return Response.json({ error: 'Could not verify. Try again.' }, { status: 500 });
  }
}
