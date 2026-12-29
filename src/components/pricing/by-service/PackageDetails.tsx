'use client';

import { useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface DetailRow {
  name: string;
  detail?: string;
  /** Empty for a row that only heads its parts. */
  when: string;
  parts?: { name: string; detail: string; when: string }[];
  /** What stays outside this row, in plain words. */
  note?: string;
}
export interface DetailGroup {
  title: string;
  rows: DetailRow[];
}
export interface LeftOut {
  name: string;
  detail: string;
  onAdd: () => void;
}

/** The live site's comparison table, for one package: every item, what it means and how often it happens. */
export function PackageDetails({ groups, leftOut }: { groups: DetailGroup[]; leftOut: LeftOut[] }) {
  // Open on a desktop, as on the live site. Closed on a phone, where it is several screens long.
  // The finished package is never rendered on the server, so the window is there.
  const [open, setOpen] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card">
      <h3>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="package-details"
          className="tier-compare-toggle flex w-full items-center justify-between gap-3 px-5 py-4 text-left focus:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:px-8"
        >
          <span>
            <span className="block font-semibold">See everything in your package</span>
            <span className="mt-0.5 block text-sm font-normal text-muted-foreground">
              What each part covers and how often we do it.
            </span>
          </span>
          <ChevronDown
            aria-hidden
            className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
          />
        </button>
      </h3>
      <div id="package-details" hidden={!open} className="border-t border-border">
        <table className="details-table">
          <thead>
            <tr>
              <th scope="col">What’s included</th>
              <th scope="col">How often</th>
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.title}>
              <tr className="details-group">
                <th scope="rowgroup" colSpan={2}>
                  {g.title}
                </th>
              </tr>
              {g.rows.map((row) => [
                <tr key={row.name} className={cn(row.parts && 'has-parts')}>
                  <th scope="row" colSpan={row.when ? 1 : 2}>
                    {row.name}
                    {row.detail && <span className="details-text">{row.detail}</span>}
                  </th>
                  {row.when && <td>{row.when}</td>}
                </tr>,
                ...(row.parts ?? []).map((part) => (
                  <tr key={`${row.name}-${part.name}`} className="details-part">
                    <th scope="row">
                      {part.name}
                      <span className="details-text">{part.detail}</span>
                    </th>
                    <td>{part.when}</td>
                  </tr>
                )),
                row.note && (
                  <tr key={`${row.name}-note`} className="details-part">
                    <td colSpan={2} className="details-note">
                      {row.note}
                    </td>
                  </tr>
                ),
              ])}
            </tbody>
          ))}
          {leftOut.length > 0 && (
            <tbody>
              <tr className="details-group">
                <th scope="rowgroup" colSpan={2}>
                  Not in your package
                </th>
              </tr>
              {leftOut.map((x) => (
                <tr key={x.name} className="is-out">
                  <th scope="row">
                    {x.name}
                    <span className="details-text">{x.detail}</span>
                  </th>
                  <td>
                    <button type="button" onClick={x.onAdd} aria-label={`Add ${x.name}`} className="details-add">
                      <Plus aria-hidden className="h-3.5 w-3.5" /> Add
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          )}
        </table>
      </div>
    </section>
  );
}
