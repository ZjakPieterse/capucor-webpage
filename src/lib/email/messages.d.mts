export const EMAIL_SENDER: string;
export const WEBSITE_SENDER: string;
export const PRIVACY_SENDER: string;
export const EMAIL_REPLY_TO: string;
export function formatZAR(amount: number): string;
export function formatDateSast(iso: string): string;
export function stableStringify(value: unknown): string;
export function renderLeadOwnerText(data: object): string;
export interface LeadOwnerEmail {
  subject: string;
  text: string;
  replyTo?: string;
}
export function buildLeadOwnerEmail(data: object): LeadOwnerEmail;
export function renderDataRequestConfirmationText(data: object): string;
export function renderDataRequestPendingOwnerText(data: object): string;
export function renderDataRequestConfirmedOwnerText(data: object): string;
export function renderCreatedProposalClientEmail(data: object): string;
export function renderCreatedProposalOwnerText(data: object): string;
export function createdClientSubject(refNumber: string | null, renewal?: boolean): string;
export interface RenewalReminderSource {
  first_name: string;
  business_name: string;
  ref_number: string | null;
  email: string;
  sent_at: string | null;
  effective_from: string | null;
  expires_at: string | null;
}
export function renewalReminderSubject(stage: 'day7' | 'day14', refNumber: string | null): string;
export function renderRenewalReminderEmail(stage: 'day7' | 'day14', p: RenewalReminderSource, proposalUrl: string): string;
export function buildRenewalReminderMessage(
  stage: 'day7' | 'day14',
  p: RenewalReminderSource,
  proposalUrl: string,
): { from: string; replyTo: string; to: string; subject: string; html: string };
export function renderSignedClientEmail(data: object): string;
export function renderSignedOwnerEmail(data: object): string;
export const SIGNED_CLIENT_EVENT: 'proposal.signed_client';
export const SIGNED_OWNER_EVENT: 'proposal.signed_owner';
export function signedClientIdempotencyKey(proposalId: string): string;
export function signedOwnerIdempotencyKey(proposalId: string): string;
export const SIGNED_PDF_MISSING_EVENT: 'proposal.signed_pdf_missing_owner';
export function signedPdfMissingIdempotencyKey(proposalId: string): string;
export function buildSignedPdfMissingMessage(
  p: Pick<SignedProposalSource, 'business_name' | 'ref_number' | 'email'>,
  ownerEmail: string,
): { from: string; to: string; subject: string; text: string };
export function driveFileUrl(fileId: string): string;
export interface SignedProposalSource {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  business_name: string;
  ref_number: string | null;
  signed_at: string;
  proposal_pdf_drive_id: string | null;
  /** 'review' marks a renewal (PR 6 F5–F6); older callers omit these. */
  kind?: string | null;
  previous_monthly_zar?: number | string | null;
  effective_from?: string | null;
  signature_name?: string | null;
  /** The frozen package: says if customer invoicing is still to be agreed. */
  options?: unknown;
}
export function renewalSignedSteps(monthlyZAR: number | string | null | undefined, effectiveFrom: string | null | undefined): string[];
export const RENEWAL_SIGNED_CLOSING: string;
export function signedClientSubject(refNumber: string | null, renewal?: boolean): string;
export interface BuiltEmail {
  from: string;
  replyTo?: string;
  to: string;
  subject: string;
  html: string;
  attachments?: { content: string; filename: string }[];
}
export const ONBOARDING_CHECKLIST_URL: string;
export const ONBOARDING_BOOKING_URL: string;
export const SIGNED_NEXT_STEPS: readonly string[];
export const SIGNED_NOT_YOU_EMAIL: string;
export const SIGNED_COPY_ON_ITS_WAY: string;
export const SIGNED_NOT_YOU_PAGE: string;
export function signedProposalPdfFilename(refNumber: string | null): string;
export function buildSignedClientMessage(
  p: SignedProposalSource,
  pdfBase64?: string | null,
): BuiltEmail;
export function buildSignedOwnerMessage(p: SignedProposalSource, ownerEmail: string): BuiltEmail;
export function renderAmendEmail(data: object): string;
export function renderResendEmail(data: object): string;
export function firstOfNextMonthSast(iso: string): Date;
