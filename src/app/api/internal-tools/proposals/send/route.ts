import type { NextRequest } from 'next/server';
import { guardInternalApi } from '@/lib/internal/guard';
import { issueStaffProposal } from '@/lib/internal/issueStaffProposal';
import { actorFor } from '@/lib/internal/planActions';
import {
  MAX_BUILDER_BODY_BYTES,
  StaffProposalSchema,
  prepareStaffProposal,
} from '@/lib/internal/staffProposal';
import { dbErrorSummary, logError } from '@/lib/log';
import { readJsonBody } from '@/lib/readJsonBody';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

// POST /api/internal-tools/proposals/send — issues the proposal Zjak just
// previewed (PR 4): re-prices from the ladder (the browser sends answers,
// never prices), stores the frozen options with issued_by, recommended_tier
// and the note, 21-day expiry, and emails it through sendEmail with the same
// builders the retry runner uses. A review withdraws one already open for the
// same plan (004 allows one open review per plan) and is logged in
// plan_reviews. Like /api/proposals, the response carries no proposal link.
export async function POST(req: NextRequest) {
  const gate = await guardInternalApi(req);
  if (gate instanceof Response) return gate;

  const read = await readJsonBody(req, MAX_BUILDER_BODY_BYTES);
  if (!read.ok) return Response.json({ error: read.error }, { status: read.status });
  const parsed = StaffProposalSchema.safeParse(read.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return Response.json({ error: issue?.message ?? 'Invalid request.', field: issue?.path.join('.') }, { status: 422 });
  }

  const admin = createSupabaseAdminClient();
  const prepared = await prepareStaffProposal(admin, parsed.data, actorFor(gate.email), new Date()).catch(
    (error: unknown) => {
      logError('internal.proposal_prepare_failed', error);
      return { ok: false as const, error: 'Could not price the proposal. Try again.', status: 500 };
    },
  );
  if (!prepared.ok) return Response.json({ error: prepared.error }, { status: prepared.status });
  const p = prepared.prepared;

  // A review already out for this plan is withdrawn (004 allows one open
  // review per plan).
  let open: { id: string; status: 'sent' | 'viewed' } | null = null;
  if (p.reviewed) {
    const { data, error } = await admin
      .from('proposals')
      .select('id, status')
      .eq('supersedes_id', p.reviewed.id)
      .in('status', ['sent', 'viewed'])
      .maybeSingle();
    if (error) {
      console.error('[INTERNAL] withdraw open review error:', dbErrorSummary(error));
      return Response.json({ error: 'Could not withdraw the review already out. Try again.' }, { status: 500 });
    }
    if (data) open = { id: data.id, status: data.status as 'sent' | 'viewed' };
  }

  const issued = await issueStaffProposal(admin, p, open);
  if (!issued.ok) return Response.json({ error: issued.error }, { status: issued.status });
  return Response.json(issued);
}
