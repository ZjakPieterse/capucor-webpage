import { Check, X, RefreshCw } from 'lucide-react';
import { ProposalLogo } from '@/components/proposal/ProposalLogo';
import type { FairUsageLine } from '@/lib/schedule';
import { feesNotesFor, type TermsBlock } from '@/config/proposalTerms';
import { ALLOWANCE_CHANGE_NOTE } from '@/config/serviceScope';

// Building blocks for the proposal document: plain components with no state,
// rendered inside the choose-and-sign page (ProposalChooser) and nowhere
// server-only.

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-3 text-[15px] font-semibold text-foreground">{children}</h3>;
}

// South African calendar day, so "Valid until" matches the proposal email.
const dateZA = (iso: string) =>
  new Date(iso).toLocaleDateString('en-ZA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Johannesburg',
  });

export function DocumentHeader({
  businessName,
  firstName,
  lastName,
  tierName,
  refNumber,
  sentAt,
  expiresAt,
  version,
}: {
  businessName: string;
  firstName: string;
  lastName: string;
  tierName?: string | null;
  refNumber: string | null;
  sentAt: string | null;
  expiresAt: string | null;
  version: number;
}) {
  return (
    <div className="border-b border-border">
      <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-5 sm:px-7">
        <ProposalLogo className="shrink-0" />
        {refNumber && (
          <div className="shrink-0 text-right text-[12.5px] text-muted-foreground">
            <p>
              Reference <span className="font-mono font-semibold text-foreground">{refNumber}</span>
            </p>
            {version > 1 && <p>Revision {version}</p>}
            {sentAt && <p>Prepared {dateZA(sentAt)}</p>}
          </div>
        )}
      </div>
      <div className="px-5 pb-5 pt-5 sm:px-7">
        <p className="text-xs font-semibold text-muted-foreground">Proposal &amp; engagement for:</p>
        <p className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">{businessName}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Prepared for {firstName} {lastName}, by Capucor Business Solutions
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
          {tierName && (
            <span className="inline-flex items-center rounded-md border border-primary/20 bg-primary/[0.06] px-2.5 py-1 font-semibold text-primary">
              {tierName} package
            </span>
          )}
          {!refNumber && sentAt && <span>Prepared {dateZA(sentAt)}</span>}
          {expiresAt && <span>Valid until {dateZA(expiresAt)}</span>}
        </div>
      </div>
    </div>
  );
}

export function ScheduleOfServices({
  inclusions,
  fairUsage,
  outOfScope,
}: {
  inclusions: string[];
  fairUsage: FairUsageLine[];
  outOfScope: string[];
}) {
  return (
    <div>
      <SectionLabel>Schedule of services</SectionLabel>

      <p className="mb-2 text-sm font-semibold text-foreground">What&apos;s included</p>
      <ul className="mb-5 space-y-2">
        {inclusions.map((text) => (
          <li key={text} className="flex items-start gap-2 text-base text-foreground">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>{text}</span>
          </li>
        ))}
      </ul>

      {fairUsage.length > 0 && (
        <>
          <p className="mb-2 text-sm font-semibold text-foreground">Your allowances</p>
          <ul className="mb-3 space-y-3">
            {fairUsage.map((f) => (
              <li key={f.slug} className="rounded-lg border border-border bg-card/40 p-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium">{f.name}</span>
                  {f.bracketLabel && (
                    <span className="shrink-0 text-xs font-medium text-primary">{f.bracketLabel}</span>
                  )}
                </div>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{f.allowance}</p>
              </li>
            ))}
          </ul>
          <p className="mb-5 text-xs leading-relaxed text-muted-foreground">{ALLOWANCE_CHANGE_NOTE}</p>
        </>
      )}

      <p className="mb-2 text-sm font-semibold text-foreground">What&apos;s not included</p>
      <ul className="space-y-2">
        {outOfScope.map((text) => (
          <li key={text} className="flex items-start gap-2 text-base text-foreground">
            <X className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/70" />
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        Anything not listed above is out of scope until we&apos;ve quoted it and you&apos;ve accepted an
        updated proposal.
      </p>
    </div>
  );
}

export function FeesNotes({ tierSlug }: { tierSlug: string }) {
  return (
    <ul className="mt-3 space-y-1.5">
      {feesNotesFor(tierSlug).map((n) => (
        <li key={n} className="text-xs leading-relaxed text-muted-foreground">
          · {n}
        </li>
      ))}
    </ul>
  );
}

export function FeeChangesSection() {
  return (
    <div>
      <SectionLabel>How your fee stays fair</SectionLabel>
      <div className="flex items-start gap-2.5">
        <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p className="text-base leading-relaxed text-foreground">
          We review your engagement at least once a year, and quarterly where we agree it, against your
          rolling average over the last 3 to 12 months. One busy month won&apos;t move your price and a quiet one won&apos;t count against you.
          Any change applies from the next billing cycle and is never back-dated.
        </p>
      </div>
    </div>
  );
}

export function ResponsibilitiesSection({ ours, yours }: { ours: string[]; yours: string[] }) {
  return (
    <div>
      <SectionLabel>What each of us does</SectionLabel>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <p className="mb-2 text-sm font-semibold text-foreground">We&apos;ll</p>
          <ul className="space-y-2">
            {ours.map((t) => (
              <li key={t} className="flex items-start gap-2 text-base text-foreground">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold text-foreground">You&apos;ll</p>
          <ul className="space-y-2">
            {yours.map((t) => (
              <li key={t} className="flex items-start gap-2 text-base text-foreground">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** Shared renderer for engagement-terms blocks (proposal inline + /terms page). */
export function TermsBlocks({ blocks }: { blocks: TermsBlock[] }) {
  return (
    <div className="space-y-5">
      {blocks.map((block) => (
        <div key={block.id}>
          <h4 className="text-base font-semibold">{block.heading}</h4>
          {block.paragraphs.map((p, i) => (
            <p key={i} className="mt-1.5 text-base leading-relaxed text-foreground">
              {p}
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}
