// Stores and emails a proposal Zjak has just previewed on
// internal.capucor.com: the one sending path for the New proposal screen and
// for renewals built from parts. Withdraws the open one it replaces, inserts
// the row, then emails the client and the owner through sendEmail with the
// builders the retry runner uses.
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/db';
import { siteConfig } from '@/config/site';
import { CONSENT_LANGUAGE, CONSENT_VERSION } from '@/lib/consent';
import { sendEmail, type DeliveryStatus } from '@/lib/email/sendEmail';
import type { Prepared } from '@/lib/internal/staffProposal';
import { proposalUrlFor, staffClientMessage, staffOwnerMessage } from '@/lib/internal/staffProposalEmail';
import { dbErrorSummary, logError } from '@/lib/log';
import { generateOpaqueToken } from '@/lib/token';

export type IssueResult =
  | { ok: true; refNumber: string | null; deliveryStatus: DeliveryStatus; expiresAt: string; withdrawn: boolean }
  | { ok: false; error: string; status: number };

export async function issueStaffProposal(
  admin: SupabaseClient<Database>,
  p: Prepared,
  /** The open proposal this one replaces, as last read. */
  open: { id: string; status: 'sent' | 'viewed' } | null,
): Promise<IssueResult> {
  // 1. The open one is withdrawn (status superseded; linked to the new one
  //    below), only if it is still as last read.
  if (open) {
    const { data: changed, error: wErr } = await admin
      .from('proposals')
      .update({ status: 'superseded' })
      .eq('id', open.id)
      .eq('status', open.status)
      .select('id');
    if (wErr) {
      console.error('[INTERNAL] withdraw open review error:', dbErrorSummary(wErr));
      return { ok: false, error: 'Could not withdraw the review already out. Try again.', status: 500 };
    }
    // Signed (or changed) between the read and the withdraw: stop, send nothing.
    if ((changed ?? []).length === 0) {
      return {
        ok: false,
        error: 'The review already out changed while sending (it may just have been signed). Refresh Plans in force.',
        status: 409,
      };
    }
  }
  const withdrawn = open;
  const withdrawnId = open?.id ?? null;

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
    return { ok: false, error: 'Could not save the proposal. Nothing was sent. Try again.', status: 500 };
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

  return {
    ok: true,
    refNumber,
    deliveryStatus: delivery.deliveryStatus,
    expiresAt: p.row.expires_at,
    withdrawn: withdrawnId !== null,
  };
}
