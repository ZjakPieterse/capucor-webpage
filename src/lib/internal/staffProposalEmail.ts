// The "Proposal emailed" messages for a staff-issued proposal (PR 4). Built
// with the same builders as the calculator's and the retry runner's
// (messages.mjs), from the same fields (createdEmailContent +
// createdEmailRowFields), so a retried email matches the first send and the
// preview matches both.
import 'server-only';
import { siteConfig } from '@/config/site';
import {
  createdClientSubject,
  renderCreatedProposalClientEmail,
  renderCreatedProposalOwnerText,
} from '@/lib/email/messages.mjs';
import type { Prepared } from '@/lib/internal/staffProposal';

export function staffClientMessage(
  p: Prepared,
  ctx: { refNumber: string | null; proposalUrl: string },
): { subject: string; html: string } {
  return {
    subject: createdClientSubject(ctx.refNumber, p.email.renewal),
    html: renderCreatedProposalClientEmail({
      ...p.email,
      firstName: p.row.first_name,
      businessName: p.row.business_name,
      refNumber: ctx.refNumber,
      proposalUrl: ctx.proposalUrl,
      firstDebitFrom: p.row.sent_at,
      expiresAt: p.row.expires_at,
    }),
  };
}

export function staffOwnerMessage(
  p: Prepared,
  ctx: { refNumber: string | null; proposalUrl: string; clientDeliveryStatus: string },
): { subject: string; text: string } {
  return {
    subject: `${p.email.renewal ? 'Renewal sent' : 'New proposal'}: ${p.row.business_name}${ctx.refNumber ? ` (${ctx.refNumber})` : ''}`,
    text: renderCreatedProposalOwnerText({
      ...p.email,
      refNumber: ctx.refNumber,
      fullName: `${p.row.first_name} ${p.row.last_name}`.trim(),
      businessName: p.row.business_name,
      email: p.row.email,
      clientDeliveryStatus: ctx.clientDeliveryStatus,
      proposalUrl: ctx.proposalUrl,
    }),
  };
}

export const proposalUrlFor = (token: string) => `${siteConfig.marketingUrl}/proposal/${token}`;
