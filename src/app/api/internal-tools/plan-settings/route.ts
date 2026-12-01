import type { NextRequest } from 'next/server';
import { guardInternalApi } from '@/lib/internal/guard';
import { actorFor, MAX_ACTION_BODY_BYTES } from '@/lib/internal/planActions';
import { PlanSettingsSchema, savePlanSettings } from '@/lib/internal/planSettings';
import { logError } from '@/lib/log';
import { readJsonBody } from '@/lib/readJsonBody';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

// POST /api/internal-tools/plan-settings  { planRootId, cadence, nextReviewOn }
// Sets a client's review cadence and next review date (migration 009).
export async function POST(req: NextRequest) {
  const gate = await guardInternalApi(req);
  if (gate instanceof Response) return gate;

  const read = await readJsonBody(req, MAX_ACTION_BODY_BYTES);
  if (!read.ok) return Response.json({ error: read.error }, { status: read.status });
  const parsed = PlanSettingsSchema.safeParse(read.body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? 'Invalid request.' }, { status: 422 });
  }

  try {
    const outcome = await savePlanSettings(createSupabaseAdminClient(), parsed.data, actorFor(gate.email));
    if (outcome !== 'saved') {
      return Response.json({ error: 'That plan is no longer in force. Refresh the page.' }, { status: 409 });
    }
    return Response.json({ ok: true });
  } catch (error) {
    logError('internal.plan_settings_failed', error);
    return Response.json({ error: 'Could not save. Try again.' }, { status: 500 });
  }
}
