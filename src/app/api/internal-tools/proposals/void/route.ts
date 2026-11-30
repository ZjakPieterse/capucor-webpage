import type { NextRequest } from 'next/server';
import { guardInternalApi } from '@/lib/internal/guard';
import {
  actorFor,
  MAX_ACTION_BODY_BYTES,
  VOID_REFUSALS,
  voidPlan,
  VoidPlanSchema,
} from '@/lib/internal/planActions';
import { logError } from '@/lib/log';
import { readJsonBody } from '@/lib/readJsonBody';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

// POST /api/internal-tools/proposals/void  { proposalId, reason }
// A spam or mistaken signature: void it, keep the row, re-instate any plan it
// replaced (void_proposal, migration 008).
export async function POST(req: NextRequest) {
  const gate = await guardInternalApi(req);
  if (gate instanceof Response) return gate;

  const read = await readJsonBody(req, MAX_ACTION_BODY_BYTES);
  if (!read.ok) return Response.json({ error: read.error }, { status: read.status });
  const parsed = VoidPlanSchema.safeParse(read.body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? 'Invalid request.' }, { status: 422 });
  }

  try {
    const result = await voidPlan(
      createSupabaseAdminClient(),
      parsed.data.proposalId,
      parsed.data.reason,
      actorFor(gate.email),
    );
    if (result.outcome !== 'void') {
      return Response.json(
        { error: VOID_REFUSALS[result.outcome] ?? 'Could not void this plan.' },
        { status: 409 },
      );
    }
    return Response.json({ ok: true, reinstatedId: result.reinstatedId });
  } catch (error) {
    logError('internal.void_plan_failed', error);
    return Response.json({ error: 'Could not void. Try again.' }, { status: 500 });
  }
}
