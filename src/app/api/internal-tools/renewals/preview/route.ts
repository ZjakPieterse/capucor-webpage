import type { NextRequest } from 'next/server';
import { guardInternalApi } from '@/lib/internal/guard';
import { BuiltRenewalSchema, prepareBuiltRenewal } from '@/lib/internal/builtRenewal';
import { actorFor } from '@/lib/internal/planActions';
import { MAX_BUILDER_BODY_BYTES } from '@/lib/internal/staffProposal';
import { staffClientMessage } from '@/lib/internal/staffProposalEmail';
import { logError } from '@/lib/log';
import { readJsonBody } from '@/lib/readJsonBody';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

// POST /api/internal-tools/renewals/preview: the renewal, or a new client's
// proposal, exactly as the client will get it, priced and worded on the server. Writes and sends nothing.
export async function POST(req: NextRequest) {
  const gate = await guardInternalApi(req);
  if (gate instanceof Response) return gate;

  const read = await readJsonBody(req, MAX_BUILDER_BODY_BYTES);
  if (!read.ok) return Response.json({ error: read.error }, { status: read.status });
  const parsed = BuiltRenewalSchema.safeParse(read.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return Response.json({ error: issue?.message ?? 'Invalid request.', field: issue?.path.join('.') }, { status: 422 });
  }

  try {
    const result = await prepareBuiltRenewal(createSupabaseAdminClient(), parsed.data, actorFor(gate.email), new Date());
    if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
    const { prepared: p, option, open, fingerprint } = result;
    const message = staffClientMessage(p, { refNumber: null, proposalUrl: '#preview' });
    return Response.json({
      ok: true,
      fingerprint,
      subject: message.subject,
      html: message.html,
      to: p.row.email,
      sentAt: p.row.sent_at,
      expiresAt: p.row.expires_at,
      effectiveFrom: p.row.effective_from,
      open: open && { id: open.id, refNumber: open.refNumber },
      option,
    });
  } catch (error) {
    logError('internal.renewal_preview_failed', error);
    return Response.json({ error: 'Could not build the preview. Try again.' }, { status: 500 });
  }
}
