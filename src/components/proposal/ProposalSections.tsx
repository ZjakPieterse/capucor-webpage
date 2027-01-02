import { Check, X } from 'lucide-react';
import { ProposalLogo } from '@/components/proposal/ProposalLogo';
import type { AllowanceRow } from '@/lib/proposalContent';
import type { TermsBlock } from '@/config/proposalTerms';
import { cn, formatZAR } from '@/lib/utils';

// Building blocks for the proposal document: plain components with no state,
// rendered inside the choose-and-sign page (ProposalSteps) and nowhere
// server-only. The paper reads as a formal document (Zjak 2026-12-12: the
// review page looked cheap): numbered sections with the number in a left
// gutter, one heading size, quiet hairlines and a tinted total.

/** A numbered section of the paper: "01" in the gutter, the heading beside it. */
export function DocSection({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: React.ReactNode;
}) {
  // No aria-label: the h3 names the section, so it is not announced twice.
  return (
    <section className="doc-section">
      <span aria-hidden className="doc-section-number">
        {String(number).padStart(2, '0')}
      </span>
      <div className="min-w-0">
        <h3 className="doc-section-title">{title}</h3>
        {children}
      </div>
    </section>
  );
}

/** A sub-heading inside a section ("What's included"). */
export function SubLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn('mb-3 text-[13.5px] font-semibold text-foreground', className)}>{children}</p>;
}

function Tick() {
  return (
    <span aria-hidden className="doc-tick">
      <Check className="h-3 w-3" strokeWidth={3} />
    </span>
  );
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
  built = null,
}: {
  businessName: string;
  firstName: string;
  lastName: string;
  tierName?: string | null;
  refNumber: string | null;
  sentAt: string | null;
  expiresAt: string | null;
  version: number;
  /** A package built from parts leads with its name, "Built for" and what it was priced on. */
  built?: { chips: string[]; builtFor: boolean; legalName: string } | null;
}) {
  const facts = [
    built
      ? !built.builtFor || built.legalName !== businessName
        ? { label: 'Client', value: built.legalName }
        : null
      : tierName
        ? { label: 'Package', value: tierName }
        : null,
    sentAt ? { label: 'Prepared', value: dateZA(sentAt) } : null,
    expiresAt ? { label: 'Valid until', value: dateZA(expiresAt) } : null,
  ].filter((f): f is { label: string; value: string } => f !== null);

  return (
    <header className="doc-header">
      <div className="flex items-start justify-between gap-4">
        <ProposalLogo className="shrink-0" />
        {refNumber && (
          <div className="shrink-0 text-right text-[12.5px] leading-relaxed text-muted-foreground">
            <p>
              Reference <span className="font-mono font-semibold text-foreground">{refNumber}</span>
            </p>
            {version > 1 && <p>Revision {version}</p>}
          </div>
        )}
      </div>

      <p className="mt-9 text-[13px] font-medium text-muted-foreground sm:mt-11">Proposal &amp; engagement for</p>
      <p className="mt-1.5 text-[26px] font-semibold leading-tight tracking-tight text-[#00175f] sm:text-[32px]">
        {built ? tierName : businessName}
      </p>
      {built && (
        <>
          {built.builtFor && <p className="mt-1.5 text-base font-medium text-foreground">Built for {businessName}</p>}
          <ul className="mt-4 flex flex-wrap gap-2">
            {built.chips.map((chip) => (
              <li key={chip} className="rounded-full border border-border bg-card px-3 py-1 text-[13px] text-muted-foreground">
                {chip}
              </li>
            ))}
          </ul>
        </>
      )}
      <p className={cn('text-sm text-muted-foreground', built ? 'mt-4' : 'mt-2')}>
        Prepared for {firstName} {lastName}, by Capucor Business Solutions
      </p>

      {facts.length > 0 && (
        <dl className="doc-facts">
          {facts.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </header>
  );
}

export function ScheduleOfServices({
  inclusions,
  fairUsage,
  allowanceNote,
  outOfScope,
}: {
  inclusions: string[];
  fairUsage: AllowanceRow[];
  allowanceNote: string;
  outOfScope: string[];
}) {
  return (
    <>
      <SubLabel>What&apos;s included</SubLabel>
      <ul className="grid gap-x-8 gap-y-2.5 sm:grid-cols-2">
        {inclusions.map((text) => (
          <li key={text} className="flex items-start gap-2.5 text-[15px] leading-snug text-foreground">
            <Tick />
            <span>{text}</span>
          </li>
        ))}
      </ul>

      {fairUsage.length > 0 && (
        <>
          <SubLabel className="mt-8">Your allowances</SubLabel>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {fairUsage.map((f) => (
              <li key={f.slug} className="px-4 py-3.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[14.5px] font-semibold">{f.name}</span>
                  {f.bracketLabel && (
                    <span className="shrink-0 rounded-full bg-primary/[0.06] px-2.5 py-0.5 text-xs font-medium text-primary">
                      {f.bracketLabel}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{f.allowance}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">{allowanceNote}</p>
        </>
      )}

      <SubLabel className="mt-8">What&apos;s not included</SubLabel>
      <ul className="grid gap-x-8 gap-y-2.5 sm:grid-cols-2">
        {outOfScope.map((text) => (
          <li key={text} className="flex items-start gap-2.5 text-[15px] leading-snug text-foreground">
            <span aria-hidden className="doc-tick is-out">
              <X className="h-3 w-3" strokeWidth={3} />
            </span>
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
        Anything not listed above is out of scope until we&apos;ve quoted it and you&apos;ve accepted an
        updated proposal.
      </p>
    </>
  );
}

/** What each service costs, on dotted lines. Shared with the calculator's overview. */
export function FeeLines({ lines }: { lines: { slug: string; name: string; label?: string | null; price: number }[] }) {
  return (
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
  );
}

export function FeeTotal({ amount }: { amount: number }) {
  return (
    <div className="doc-total">
      <div className="min-w-0">
        <p className="font-semibold text-foreground">Total monthly charge</p>
        <p className="mt-0.5 text-[12.5px] text-muted-foreground">
          Billed monthly in advance · cancel any time with 30 days&apos; notice
        </p>
      </div>
      <span className="whitespace-nowrap text-[26px] font-bold tracking-tight text-[#00175f] tabular-nums sm:text-[30px]">
        {formatZAR(amount)}
      </span>
    </div>
  );
}

export function FeesNotes({ notes }: { notes: string[] }) {
  return (
    <ul className="doc-notes">
      {notes.map((n) => (
        <li key={n}>{n}</li>
      ))}
    </ul>
  );
}

export function FeeChangesSection({ text }: { text: string }) {
  return <p className="doc-body">{text}</p>;
}

export function ResponsibilitiesSection({ ours, yours }: { ours: string[]; yours: string[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {[
        { who: "We'll", items: ours },
        { who: "You'll", items: yours },
      ].map(({ who, items }) => (
        <div key={who} className="rounded-xl bg-[#f6f8fb] p-4 sm:p-5">
          <SubLabel>{who}</SubLabel>
          <ul className="space-y-2.5">
            {items.map((t) => (
              <li key={t} className="flex items-start gap-2.5 text-[15px] leading-snug text-foreground">
                <Tick />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Shared renderer for engagement-terms blocks (proposal inline + /terms page). */
export function TermsBlocks({ blocks }: { blocks: TermsBlock[] }) {
  return (
    <div className="space-y-6">
      {blocks.map((block) => (
        <div key={block.id}>
          <h4 className="text-[15px] font-semibold text-foreground">{block.heading}</h4>
          {block.paragraphs.map((p, i) => (
            <p key={i} className="doc-body mt-1.5">
              {p}
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}
