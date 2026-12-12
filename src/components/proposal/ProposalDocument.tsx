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
  summary = false,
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
  /**
   * The top of the paper only (Accept and sign screen, decision item 6, Zjak
   * 2026-12-12): reference and date, who it is for, the lines, the total and
   * the billing line. Review shows the whole paper, every part open.
   */
  summary?: boolean;
}) {
  const paymentBlock = PROPOSAL_TERMS.find((b) => b.id === 'payment');
  const inlineIds = INLINE_TERM_IDS as readonly string[];
  const inlineTerms = proposalTermsFor(tierSlug).filter((b) => inlineIds.includes(b.id));

  return (
    <article className="document-paper overflow-hidden rounded-[14px] border border-border bg-card shadow-[0_1px_2px_#0f172a0f,0_20px_50px_-24px_#0f172a40]">
      <DocumentHeader {...header} tierName={tierName} />

      {/* Your fees: dotted lines to the total, then the notes and the first
          payment, all open (decision 1). */}
      <section aria-label="Your fees" className="px-5 pb-5 pt-5 sm:px-7">
        <SectionHeading>Your fees</SectionHeading>
        <ul>
          {lines.map((item) => (
            <li key={item.slug} className="flex items-baseline gap-2 py-1.5 text-[15px]">
              <span className="min-w-0">
                {item.name}
                {item.label ? <span className="text-muted-foreground"> · {item.label}</span> : null}
              </span>
              <span aria-hidden className="min-w-4 flex-1 -translate-y-1 border-b-[1.5px] border-dotted border-slate-300" />
              <span className="whitespace-nowrap font-semibold tabular-nums">{formatZAR(item.price)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex items-baseline justify-between gap-3 border-t-[1.5px] border-foreground pt-3">
          <span className="font-semibold">Total monthly charge</span>
          <span className="whitespace-nowrap text-2xl font-bold tracking-tight tabular-nums">{formatZAR(monthly)}</span>
        </div>
        <p className="mt-2 text-[12.5px] text-muted-foreground">
          Billed monthly in advance · cancel any time with 30 days&apos; notice
        </p>
        {!summary && <FeesNotes tierSlug={tierSlug} />}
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
      </section>

      {!summary && (
      <div className="divide-y divide-border border-t border-border [&>*]:px-5 [&>*]:py-6 sm:[&>*]:px-7">
        <ScheduleOfServices inclusions={inclusions} fairUsage={fairUsage} outOfScope={outOfScope} />

        <FeeChangesSection />

        <ResponsibilitiesSection {...responsibilitiesFor(tierSlug)} />

        {/* Fees and payment. Bank details are arranged directly at
            onboarding, never captured on the site. */}
        {paymentBlock && (
          <div>
            <SectionHeading>{paymentBlock.heading}</SectionHeading>
            {paymentBlock.paragraphs.map((p, i) => (
              <p key={i} className="mt-1.5 text-[15px] leading-relaxed text-foreground">
                {p}
              </p>
            ))}
          </div>
        )}

        <div>
          <SectionHeading>Terms</SectionHeading>
          <TermsBlocks blocks={inlineTerms} />
          <p className="mt-5 text-sm text-muted-foreground">
            These are the key points. Read the{' '}
            <Link href="/terms/engagement" className="text-primary underline underline-offset-2" target="_blank">
              full engagement terms
            </Link>
            . Signing accepts them in full.
          </p>
        </div>
      </div>
      )}
    </article>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-3 text-[15px] font-semibold text-foreground">{children}</h3>;
}
