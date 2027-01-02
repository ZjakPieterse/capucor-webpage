import { BookOpen, Calculator, MessageCircle, Users } from 'lucide-react';
import { DocSection, FeeLines, FeeTotal, SubLabel } from '@/components/proposal/ProposalSections';
import { ProposalLogo } from '@/components/proposal/ProposalLogo';
import {
  clientDuties,
  feeLineName,
  feeReview,
  feeStart,
  packageBasis,
  packageLimits,
  packageName,
  serviceGroups,
  type PackageBands,
  type ScopeNote,
} from '@/lib/packagePlain';
import type { CalculatorState } from '@/lib/calculatorPackage';
import type { PackageLineSlug } from '@/lib/packagePricing';
import { CHECK_COPY } from '@/config/packageBuilderCopy';

const GROUP_ICONS = { accounting: Calculator, books: BookOpen, payroll: Users, support: MessageCircle };

/**
 * The package on paper, before the visitor asks for the proposal: the proposal
 * document's own look and parts (components/proposal/ProposalSections.tsx), in
 * plain words. Nothing is signed or accepted here.
 */
export function PackageOverview({
  state,
  bands,
  total,
  lines,
}: {
  state: CalculatorState;
  bands: PackageBands;
  total: number;
  lines: { slug: PackageLineSlug; price: number }[];
}) {
  const columns = CHECK_COPY.columns;
  return (
    <article className="document-paper overflow-hidden rounded-[18px] border border-border bg-card">
      <header className="doc-header">
        <div className="flex items-center justify-between gap-4">
          <ProposalLogo linked={false} className="shrink-0" />
          <p className="text-right text-[13px] text-muted-foreground">{CHECK_COPY.label}</p>
        </div>
        <h2 className="mt-7 text-[26px] font-semibold leading-tight tracking-tight text-[#00175f] sm:mt-9 sm:text-[32px]">
          {packageName(state)}
        </h2>
        <ul className="mt-4 flex flex-wrap gap-2">
          {packageBasis(state, bands).map((chip) => (
            <li key={chip} className="rounded-full border border-border bg-card px-3 py-1 text-[13px] text-muted-foreground">
              {chip}
            </li>
          ))}
        </ul>
      </header>

      <DocSection number={1} title={CHECK_COPY.fee}>
        <FeeLines lines={lines.map((line) => ({ ...line, name: feeLineName(line.slug, state, bands.employees) }))} />
        <FeeTotal amount={total} />
        <p className="mt-4 text-[13px] text-muted-foreground">{feeStart(state)} {CHECK_COPY.feeNote}</p>
      </DocSection>

      <DocSection number={2} title={CHECK_COPY.schedule}>
        {/* The roles keep this a table for screen readers when a phone lays it out as blocks. */}
        <table role="table" className="doc-table" aria-label={CHECK_COPY.schedule}>
          <thead role="rowgroup">
            <tr role="row">
              <th role="columnheader" scope="col">{columns.service}</th>
              <th role="columnheader" scope="col">{columns.what}</th>
              <th role="columnheader" scope="col">{columns.when}</th>
            </tr>
          </thead>
          {serviceGroups(state, bands).map((group) => {
            const Icon = GROUP_ICONS[group.id];
            return (
              <tbody key={group.id} role="rowgroup">
                <tr role="row" className="doc-table-group">
                  <th role="rowheader" scope="rowgroup" colSpan={3}>
                    <span>
                      <Icon aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.75} />
                      {group.title}
                    </span>
                  </th>
                </tr>
                {group.rows.map((row) => (
                  <tr key={row.title} role="row">
                    <th role="rowheader" scope="row">{row.title}</th>
                    <td role="cell">{row.what}</td>
                    <td role="cell" className="doc-table-when">
                      <span className="doc-table-label">{columns.when}: </span>
                      {row.when}
                    </td>
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
        <div className="doc-aside">
          <h4 className="text-[13.5px] font-semibold">{CHECK_COPY.feeReview}</h4>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{feeReview(state)}</p>
        </div>
      </DocSection>

      <DocSection number={3} title={CHECK_COPY.duties}>
        <Notes notes={clientDuties(state)} />
      </DocSection>

      <DocSection number={4} title={CHECK_COPY.limits}>
        {packageLimits(state).map((group) => (
          <div key={group.title} className="doc-note-group">
            <SubLabel className="mb-1">{group.title}</SubLabel>
            <Notes notes={group.notes} />
          </div>
        ))}
        <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">{CHECK_COPY.limitsNote}</p>
      </DocSection>
    </article>
  );
}

function Notes({ notes }: { notes: ScopeNote[] }) {
  return (
    <dl className="doc-rows">
      {notes.map((note) => (
        <div key={note.title}>
          <dt>{note.title}</dt>
          <dd>{note.body}</dd>
        </div>
      ))}
    </dl>
  );
}
