import type { NextRequest } from 'next/server';
import { tierDisplayName } from '@/config/tiers';
import { guardInternalApi } from '@/lib/internal/guard';
import { actorFor } from '@/lib/internal/planActions';
import {
  MAX_BUILDER_BODY_BYTES,
  StaffProposalSchema,
  prepareStaffProposal,
} from '@/lib/internal/staffProposal';
import { staffClientMessage } from '@/lib/internal/staffProposalEmail';
import { logError } from '@/lib/log';
import { optionMonthly } from '@/lib/proposalOptions';
import { readJsonBody } from '@/lib/readJsonBody';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

// POST /api/internal-tools/proposals/preview — the builder's answers, priced
// from the ladder and rendered as the client will receive them. Writes
// nothing and sends nothing ("nothing is sent unseen", PR 4).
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

  try {
    const admin = createSupabaseAdminClient();
    const result = await prepareStaffProposal(admin, parsed.data, actorFor(gate.email), new Date());
    if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
    const p = result.prepared;

    // A review already out for this plan is withdrawn when this one is sent.
    let openReview: string | null = null;
    if (p.reviewed) {
      const { data } = await admin
        .from('proposals')
        .select('ref_number')
        .eq('supersedes_id', p.reviewed.id)
        .in('status', ['sent', 'viewed'])
        .maybeSingle();
      if (data) openReview = data.ref_number ?? 'an open review';
    }

    const message = staffClientMessage(p, { refNumber: null, proposalUrl: '#preview' });
    return Response.json({
      ok: true,
      subject: message.subject,
      html: message.html,
      to: p.row.email,
      expiresAt: p.row.expires_at,
      effectiveFrom: p.row.effective_from,
      openReview,
      packages: p.row.options.map((o) => ({
        tierSlug: o.tier_slug,
        tierName: tierDisplayName(o.tier_slug),
        monthlyZAR: optionMonthly(o, o.default_addons),
        preselected: o.preselected === true,
        recommended: o.recommended === true,
        current: o.current === true,
      })),
      personalNote: p.row.personal_note,
    });
  } catch (error) {
    logError('internal.proposal_preview_failed', error);
    return Response.json({ error: 'Could not build the preview. Try again.' }, { status: 500 });
  }
}
