import type { NextRequest } from 'next/server';
import { BUILT_RENEWAL_SENDING } from '@/config/renewalSending';
import { guardInternalApi } from '@/lib/internal/guard';
import { BuiltRenewalSchema, prepareBuiltRenewal } from '@/lib/internal/builtRenewal';
import { issueStaffProposal } from '@/lib/internal/issueStaffProposal';
import { actorFor } from '@/lib/internal/planActions';
import { MAX_BUILDER_BODY_BYTES } from '@/lib/internal/staffProposal';
import { logError } from '@/lib/log';
import { readJsonBody } from '@/lib/readJsonBody';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

// POST /api/internal-tools/renewals/send: prepares the renewal again and sends
// it only if it is exactly what was previewed (B4). The response carries no
// proposal link.
export async function POST(req: NextRequest) {
  const gate = await guardInternalApi(req);
  if (gate instanceof Response) return gate;
  if (!BUILT_RENEWAL_SENDING) {
    return Response.json({ error: 'Sending is switched off. Nothing was sent.' }, { status: 403 });
  }

  const read = await readJsonBody(req, MAX_BUILDER_BODY_BYTES);
  if (!read.ok) return Response.json({ error: read.error }, { status: read.status });
  const parsed = BuiltRenewalSchema.safeParse(read.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return Response.json({ error: issue?.message ?? 'Invalid request.', field: issue?.path.join('.') }, { status: 422 });
  }

  try {
    const admin = createSupabaseAdminClient();
    const result = await prepareBuiltRenewal(admin, parsed.data, actorFor(gate.email), new Date());
    if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
    if (parsed.data.fingerprint !== result.fingerprint) {
      return Response.json(
        { error: 'Something changed since the preview. Nothing was sent. Preview it again.' },
        { status: 409 },
      );
    }
    if (result.open && parsed.data.withdraw !== result.open.id) {
      return Response.json(
        { error: `A ${parsed.data.kind === 'new' ? 'proposal' : 'renewal'} is already open for this client (${result.open.refNumber ?? 'no reference'}). Nothing was sent.` },
        { status: 409 },
      );
    }
    const issued = await issueStaffProposal(admin, result.prepared, result.open);
    if (!issued.ok) return Response.json({ error: issued.error }, { status: issued.status });
    return Response.json(issued);
  } catch (error) {
    logError('internal.renewal_send_failed', error);
    return Response.json({ error: 'Something went wrong while sending. Preview it again: if it did go out, the preview says one is already open.' }, { status: 500 });
  }
}
