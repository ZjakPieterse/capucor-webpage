import type { NextRequest } from 'next/server';
import { siteConfig } from '@/config/site';
import { CONSENT_LANGUAGE, CONSENT_VERSION } from '@/lib/consent';
import { sendEmail } from '@/lib/email/sendEmail';
import { guardInternalApi } from '@/lib/internal/guard';
import { actorFor } from '@/lib/internal/planActions';
import {
  MAX_BUILDER_BODY_BYTES,
  StaffProposalSchema,
  prepareStaffProposal,
} from '@/lib/internal/staffProposal';
import { proposalUrlFor, staffClientMessage, staffOwnerMessage } from '@/lib/internal/staffProposalEmail';
import { dbErrorSummary, logError } from '@/lib/log';
import { readJsonBody } from '@/lib/readJsonBody';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { generateOpaqueToken } from '@/lib/token';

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

  // 1. A review already out for this plan is withdrawn (status superseded;
  //    linked to the new one below). The unique index allows one open review.
  let withdrawn: { id: string; status: 'sent' | 'viewed' } | null = null;
  if (p.reviewed) {
    const { data: open, error: oErr } = await admin
      .from('proposals')
      .select('id, status')
      .eq('supersedes_id', p.reviewed.id)
      .in('status', ['sent', 'viewed'])
      .maybeSingle();
    const { data: changed, error: wErr } = open
      ? await admin
          .from('proposals')
          .update({ status: 'superseded' })
          .eq('id', open.id)
          .eq('status', open.status)
          .select('id')
      : { data: [], error: null };
    if (oErr || wErr) {
      console.error('[INTERNAL] withdraw open review error:', dbErrorSummary(oErr ?? wErr));
      return Response.json({ error: 'Could not withdraw the review already out. Try again.' }, { status: 500 });
    }
    // Signed (or changed) between the read and the withdraw: stop, send nothing.
    if (open && (changed ?? []).length === 0) {
      return Response.json(
        { error: 'The review already out changed while sending (it may just have been signed). Refresh Plans in force.' },
        { status: 409 },
      );
    }
    if (open) withdrawn = { id: open.id, status: open.status as 'sent' | 'viewed' };
  }
  const withdrawnId = withdrawn?.id ?? null;

  // 2. The proposal row. No lead row: the prospect called (Zjak tells them on
  //    the call a proposal is coming; the email carries the privacy line).
  const token = generateOpaqueToken();
  const { data: inserted, error: insErr } = await admin
    .from('proposals')
    .insert({
      ...p.row,
      token,
      status: 'sent',
      consent_version: CONSENT_VERSION,
      consent_language: CONSENT_LANGUAGE,
      // Staff's own address and browser are not the client's: not recorded.
      ip_address: null,
      user_agent: null,
    })
    .select('id, ref_number')
    .single();
  if (insErr || !inserted) {
    console.error('[INTERNAL] staff proposal insert error:', dbErrorSummary(insErr));
    // Put the withdrawn review back, so a failed send changes nothing.
    if (withdrawn) {
      const { error } = await admin
        .from('proposals')
        .update({ status: withdrawn.status })
        .eq('id', withdrawn.id)
        .eq('status', 'superseded')
        .is('superseded_by_id', null);
      if (error) logError('internal.withdrawn_review_restore_failed', error);
    }
    return Response.json({ error: 'Could not save the proposal. Nothing was sent. Try again.' }, { status: 500 });
  }
  const proposalId = inserted.id;
  const refNumber = inserted.ref_number ?? null;

  // 3. Bookkeeping that must not block the send: link the withdrawn review,
  //    log the review.
  if (withdrawnId) {
    const { error } = await admin.from('proposals').update({ superseded_by_id: proposalId }).eq('id', withdrawnId);
    if (error) logError('internal.withdrawn_review_link_failed', error);
  }
  if (p.reviewed) {
    const { error } = await admin
      .from('plan_reviews')
      .insert({ proposal_id: p.reviewed.id, outcome: 'proposal_sent', new_proposal_id: proposalId });
    if (error) logError('internal.plan_review_log_failed', error);
  }

  // 4. Email: client, then the owner's copy.
  const proposalUrl = proposalUrlFor(token);
  const client = staffClientMessage(p, { refNumber, proposalUrl });
  const delivery = await sendEmail({
    sourceType: 'proposal',
    sourceId: proposalId,
    eventType: 'proposal.created_client',
    idempotencyKey: `capucor_web_proposal_created_client_${proposalId}`,
    adminClient: admin,
    message: {
      from: siteConfig.email.sender,
      replyTo: siteConfig.email.replyTo,
      to: p.row.email,
      subject: client.subject,
      html: client.html,
    },
  });

  const ownerEmail = process.env.OWNER_NOTIFICATION_EMAIL;
  if (ownerEmail) {
    const owner = staffOwnerMessage(p, { refNumber, proposalUrl, clientDeliveryStatus: delivery.deliveryStatus });
    await sendEmail({
      sourceType: 'proposal',
      sourceId: proposalId,
      eventType: 'proposal.created_owner',
      idempotencyKey: `capucor_web_proposal_created_owner_${proposalId}`,
      adminClient: admin,
      message: { from: siteConfig.email.senderWebsite, to: ownerEmail, subject: owner.subject, text: owner.text },
    });
  }

  return Response.json({
    ok: true,
    refNumber,
    deliveryStatus: delivery.deliveryStatus,
    expiresAt: p.row.expires_at,
    withdrawn: withdrawnId !== null,
  });
}
