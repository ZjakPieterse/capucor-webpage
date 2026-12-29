import Link from 'next/link';
import {
  DocSection,
  DocumentHeader,
  ScheduleOfServices,
  FeesNotes,
  FeeChangesSection,
  ResponsibilitiesSection,
  TermsBlocks,
} from '@/components/proposal/ProposalSections';
import { INLINE_TERM_IDS } from '@/config/proposalTerms';
import type { ProposalLineItem } from '@/lib/pricing';
import type { ProposalContent } from '@/lib/proposalContent';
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
  tierName,
  lines,
  monthly,
  content,
  legalName = null,
  firstPayment,
  renewalStart,
  summary = false,
}: {
  header: DocumentHeaderData;
  tierName: string;
  lines: ProposalLineItem[];
  monthly: number;
  /** Every binding word, for this package and these extras. */
  content: ProposalContent;
  /** The contracting party of a package built from parts. */
  legalName?: string | null;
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
  const paymentBlock = content.terms.find((b) => b.id === 'payment');
  const inlineIds = INLINE_TERM_IDS as readonly string[];
  const inlineTerms = content.terms.filter((b) => inlineIds.includes(b.id));

  // Numbered in reading order; the summary (Accept and sign) shows only 01.
  const sections = [
    {
      title: 'Schedule of services',
      node: (
        <ScheduleOfServices
          inclusions={content.inclusions}
          fairUsage={content.allowances}
          allowanceNote={content.allowanceNote}
          outOfScope={content.outOfScope}
        />
      ),
    },
    { title: 'How your fee stays fair', node: <FeeChangesSection text={content.feeStaysFair} /> },
    { title: 'What each of us does', node: <ResponsibilitiesSection ours={content.ours} yours={content.yours} /> },
    // Fees and payment. Bank details are arranged directly at onboarding,
    // never captured on the site.
    ...(paymentBlock
      ? [
          {
            title: paymentBlock.heading,
            node: (
              <div className="space-y-2">
                {paymentBlock.paragraphs.map((p, i) => (
                  <p key={i} className="doc-body">
                    {p}
                  </p>
                ))}
              </div>
            ),
          },
        ]
      : []),
    {
      title: 'Terms',
      node: (
        <>
          <TermsBlocks blocks={inlineTerms} />
          <p className="mt-6 border-t border-border pt-5 text-sm text-muted-foreground">
            These are the key points. Read the{' '}
            <Link href={content.termsHref} className="text-primary underline underline-offset-2" target="_blank">
              full engagement terms
            </Link>
            . Signing accepts them in full.
          </p>
        </>
      ),
    },
  ];

  return (
    <article className="document-paper overflow-hidden rounded-[18px] border border-border bg-card shadow-[0_1px_2px_#0f172a0f,0_24px_60px_-28px_#0f172a40]">
      <DocumentHeader
        {...header}
        tierName={tierName}
        built={content.built && { ...content.built, legalName: legalName ?? header.businessName }}
      />

      {/* Your fees: dotted lines to the total, then the notes and the first
          payment, all open (decision 1). */}
      <DocSection number={1} title="Your fees">
        <ul>
          {lines.map((item) => (
            <li key={item.slug} className="flex items-baseline gap-2 py-2 text-[15px]">
              <span className="min-w-0">
                {item.name}
                {item.label ? <span className="text-muted-foreground"> · {item.label}</span> : null}
              </span>
              <span aria-hidden className="min-w-4 flex-1 -translate-y-1 border-b border-dotted border-slate-300" />
              <span className="whitespace-nowrap font-medium tabular-nums">{formatZAR(item.price)}</span>
            </li>
          ))}
        </ul>
        <div className="doc-total">
          <div className="min-w-0">
            <p className="font-semibold text-foreground">Total monthly charge</p>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">
              Billed monthly in advance · cancel any time with 30 days&apos; notice
            </p>
          </div>
          <span className="whitespace-nowrap text-[26px] font-bold tracking-tight text-[#00175f] tabular-nums sm:text-[30px]">
            {formatZAR(monthly)}
          </span>
        </div>
        {/* A renewal built from parts says when its fee starts in the first note. */}
        {renewalStart ? (
          content.built ? null : <p className="mt-4 text-[13px] text-muted-foreground">
            Your new fee starts on <span className="font-medium text-foreground">{renewalStart}</span>. Until then,
            your current plan and fee stay as they are.
          </p>
        ) : (
          <p className="mt-4 text-[13px] text-muted-foreground">
            First payment due: <span className="font-medium text-foreground">{firstPayment.date}</span>
            {firstPayment.note && ` ${firstPayment.note}`}
          </p>
        )}
        {(!summary || (content.built && renewalStart)) && <FeesNotes notes={summary ? content.feeNotes.slice(0, 1) : content.feeNotes} />}
      </DocSection>

      {!summary &&
        sections.map((s, i) => (
          <DocSection key={s.title} number={i + 2} title={s.title}>
            {s.node}
          </DocSection>
        ))}
    </article>
  );
}
