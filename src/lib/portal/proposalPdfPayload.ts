import { tierDisplayName } from '@/config/tiers';
import { buildFairUsage, outOfScopeItems } from '@/lib/schedule';
import { proposalContent } from '@/lib/proposalContent';
import type { ProposalOption } from '@/lib/proposalOptions';
import { renderProposalDocumentHtml } from '@/lib/proposal/renderProposalDocumentHtml';
import type { Bracket, BracketValue, Service } from '@/types';

export interface SignedProposalPdfSource {
  id: string;
  ref_number: string | null;
  version: number;
  first_name: string;
  last_name: string;
  business_name: string;
  services: string[];
  brackets: Record<string, number>;
  tier_slug: string;
  /** Add-on tokens; a not-VAT-registered scope flag hides VAT201. Older callers omit it. */
  addons?: string[] | null;
  sent_at: string | null;
  expires_at: string | null;
  signed_at: string | null;
  signature_name: string | null;
  signature_method: string | null;
  signature_image: string | null;
  signature_ip: string | null;
  /** 004/005 columns. Older callers omit them; the PDF then leaves them out. */
  effective_from?: string | null;
  client_legal_name?: string | null;
  client_registration_number?: string | null;
  client_registered_address?: string | null;
  signer_authority_confirmed?: boolean | null;
  terms_version?: string | null;
  /** 'review' marks a renewal. */
  kind?: string | null;
}

export interface SignedProposalPdfPayload {
  filename: string;
  html: string;
}

/**
 * The Drive file name: `YYYY-MM-DD - <business name> - <ref> - signed proposal.pdf`,
 * dated by the SIGNING day in SAST (decision 2026-10-07). South Africa has no
 * daylight saving, so SAST is a fixed UTC+2 and needs no time-zone database.
 * The ref segment is left out for the older rows that have none.
 */
export function signedProposalFilename(row: {
  signed_at: string | null;
  business_name: string;
  ref_number: string | null;
}): string {
  const signed = row.signed_at ? new Date(row.signed_at) : new Date();
  const sastDate = new Date(signed.getTime() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return [sastDate, row.business_name.trim(), row.ref_number, 'signed proposal.pdf']
    .filter(Boolean)
    .join(' - ');
}

/**
 * Pure legal-document rendering boundary. All database/provider work stays in
 * the callers.
 */
export function buildSignedProposalPdfPayload(
  row: SignedProposalPdfSource,
  catalogue: { services: Service[]; brackets: Bracket[] },
  priced: {
    lineItems: { name: string; label: string | null; price: number }[];
    totalChargeZAR: number;
  },
  /** The signed option from the frozen snapshot; null on a row sent before options. */
  signedOption: ProposalOption | null = null,
): SignedProposalPdfPayload {
  const selectedBrackets = row.brackets as Record<string, BracketValue>;
  const content = proposalContent({
    option: signedOption ?? {
      tier_slug: row.tier_slug,
      base_monthly_zar: 0,
      vat_rate: 0,
      line_items: [],
      addon_prices: {},
      default_addons: [],
    },
    addons: row.addons ?? [],
    services: row.services,
    fairUsage: buildFairUsage(row.services, selectedBrackets, catalogue.brackets, row.tier_slug, row.terms_version),
    outOfScope: outOfScopeItems(row.services, catalogue.services, row.terms_version),
    termsVersion: row.terms_version ?? null,
  });
  const html = renderProposalDocumentHtml({
    businessName: row.business_name,
    firstName: row.first_name,
    lastName: row.last_name,
    tierName: tierDisplayName(row.tier_slug),
    tierSlug: row.tier_slug,
    refNumber: row.ref_number,
    version: row.version,
    sentAt: row.sent_at,
    expiresAt: row.expires_at,
    // Dated from the signature, as the signing page showed it that day (F23).
    firstDebitFrom: row.signed_at ?? row.sent_at,
    effectiveFrom: row.effective_from ?? null,
    signedAt: row.signed_at,
    clientLegalName: row.client_legal_name ?? null,
    clientRegistrationNumber: row.client_registration_number ?? null,
    clientRegisteredAddress: row.client_registered_address ?? null,
    signerAuthorityConfirmed: row.signer_authority_confirmed === true,
    termsVersion: row.terms_version ?? null,
    signatureName: row.signature_name,
    signatureMethod: row.signature_method,
    signatureImage: row.signature_image,
    signatureIp: row.signature_ip,
    renewal: row.kind === 'review',
    content,
    inclusions: content.inclusions,
    fairUsage: content.allowances,
    outOfScope: content.outOfScope,
    lineItems: priced.lineItems,
    totalChargeZAR: priced.totalChargeZAR,
  });

  return {
    filename: signedProposalFilename(row),
    html,
  };
}
