import Link from 'next/link';
import {
  DocumentHeader,
  ScheduleOfServices,
  FeesNotes,
  FeeChangesSection,
  ResponsibilitiesSection,
  TermsBlocks,
} from '@/components/proposal/ProposalSections';
import { PROPOSAL_TERMS, INLINE_TERM_IDS, proposalTermsFor, responsibilitiesFor } from '@/config/proposalTerms';
import type { ProposalLineItem } from '@/lib/pricing';
import type { FairUsageLine } from '@/lib/schedule';
import { formatZAR } from '@/lib/utils';

export interface DocumentHeaderData {
  businessName: string;
  firstName: string;
  lastName: string;
  refNumber: string | null;
  sentAt: string | null;
  expiresAt: string | null;
  version: number;
}

// The proposal for the current choice, on paper: what the client signs. Every
// binding word comes from its source (ProposalSections, proposalTerms) and
// every part stays open before signing (decision 1, Zjak 2026-12-02: nothing
// folds; liability drawn to the client's attention, CPA s49).
export function ProposalDocument({
  header,
  tierSlug,
  tierName,
  lines,
  monthly,
  inclusions,
  fairUsage,
  outOfScope,
  firstPayment,
  renewalStart,
}: {
  header: DocumentHeaderData;
  tierSlug: string;
  tierName: string;
  lines: ProposalLineItem[];
  monthly: number;
  inclusions: string[];
  fairUsage: FairUsageLine[];
  outOfScope: string[];
  firstPayment: { date: string; note: string | null };
  /** A renewal: the 1st the new fee starts. */
  renewalStart: string | null;
}) {
  const paymentBlock = PROPOSAL_TERMS.find((b) => b.id === 'payment');
  const inlineIds = INLINE_TERM_IDS as readonly string[];
  const inlineTerms = proposalTermsFor(tierSlug).filter((b) => inlineIds.includes(b.id));

  return (
    <article className="document-paper overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_2px_#0f172a0f,0_20px_50px_-24px_#0f172a40]">
      <DocumentHeader {...header} tierName={tierName} />

      <div className="space-y-8 p-6 sm:p-8 lg:p-10">
        <ScheduleOfServices inclusions={inclusions} fairUsage={fairUsage} outOfScope={outOfScope} />

        <div>
          <p className="mb-3 text-sm font-semibold text-foreground">Your fees</p>
          <div className="rounded-2xl border border-primary/25 bg-primary/[0.04] p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-xs font-semibold text-muted-foreground">Your subscription</p>
              <span className="shrink-0 rounded-md bg-primary/[0.06] px-2.5 py-1 text-xs font-semibold text-foreground">
                {tierName} package
              </span>
            </div>
            <ul className="mb-4 space-y-2">
              {lines.map((item) => (
                <li key={item.slug} className="flex items-start justify-between gap-3 text-base">
                  <span className="min-w-0">
                    {item.name}
                    {item.label ? <span className="text-muted-foreground"> · {item.label}</span> : null}
                  </span>
                  <span className="whitespace-nowrap font-medium tabular-nums">{formatZAR(item.price)}</span>
                </li>
              ))}
            </ul>
            <div className="space-y-1.5 border-t border-primary/20 pt-3 text-base">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 font-semibold">Total monthly charge</span>
                <span className="shrink-0 whitespace-nowrap text-xl font-bold tracking-tight tabular-nums">
                  {formatZAR(monthly)}
                </span>
              </div>
              <p className="pt-1 text-[11px] text-muted-foreground">
                Billed monthly in advance · cancel any time with 30 days&apos; notice
              </p>
            </div>
          </div>
          <FeesNotes tierSlug={tierSlug} />
          {renewalStart ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Your new fee starts on <span className="font-medium text-foreground">{renewalStart}</span>. Your current plan
              continues until you sign.
            </p>
          ) : (
            <p className="mt-3 text-xs text-muted-foreground">
              First payment due: <span className="font-medium text-foreground">{firstPayment.date}</span>
              {firstPayment.note && ` ${firstPayment.note}`}
            </p>
          )}
        </div>

        <FeeChangesSection />

        <ResponsibilitiesSection {...responsibilitiesFor(tierSlug)} />

        {/* Fees and payment. Bank details are arranged directly at
            onboarding, never captured on the site. */}
        {paymentBlock && (
          <div className="rounded-xl border border-border bg-card/40 p-5">
            <h3 className="text-base font-semibold">{paymentBlock.heading}</h3>
            {paymentBlock.paragraphs.map((p, i) => (
              <p key={i} className="mt-1.5 text-base leading-relaxed text-foreground">
                {p}
              </p>
            ))}
          </div>
        )}

        <div>
          <p className="mb-3 text-sm font-semibold text-foreground">Terms</p>
          <TermsBlocks blocks={inlineTerms} />
          <p className="mt-4 text-xs text-muted-foreground">
            These are the key points. Read the{' '}
            <Link href="/terms/engagement" className="text-primary underline underline-offset-2" target="_blank">
              full engagement terms
            </Link>
            . Signing accepts them in full.
          </p>
        </div>
      </div>
    </article>
  );
}
