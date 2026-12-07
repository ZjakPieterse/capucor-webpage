'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { PRICING_ADDONS, TIER_ORDER, tierDisplayName } from '@/config/tiers';
import { addonTotal, addonsForTier, monthlyTotal, parseAddonToken } from '@/lib/pricing';
import { effectiveAddons } from '@/lib/calculatorFlow';
import { cn, formatZAR } from '@/lib/utils';
import type { Bracket } from '@/types';

type Mode = 'new' | 'legacy' | 'review';
type Plan = 'accounting' | 'payroll';
type Pkg = 'basic' | 'pro' | 'premium';
type CurrentTier = Pkg | 'payroll-only' | 'other';

export interface BuilderInitial {
  mode: Mode;
  reviewOf?: { id: string; refNumber: string | null; tierSlug: string; monthlyZAR: number };
  firstName?: string;
  lastName?: string;
  businessName?: string;
  email?: string;
  plan?: Plan;
  brackets?: Record<string, number>;
  needsPayroll?: boolean;
  vatRegistered?: boolean;
  addons?: string[];
}

interface PreviewPackage {
  tierSlug: string;
  tierName: string;
  monthlyZAR: number;
  preselected: boolean;
  recommended: boolean;
  current: boolean;
}

interface Preview {
  subject: string;
  html: string;
  to: string;
  expiresAt: string;
  effectiveFrom: string | null;
  openReview: string | null;
  packages: PreviewPackage[];
  personalNote: string | null;
}

interface Sent {
  refNumber: string | null;
  deliveryStatus: 'accepted' | 'pending';
  expiresAt: string;
  withdrawn: boolean;
}

const NOTE_MAX = 600;
const EXTRAS = PRICING_ADDONS.filter((a) => !a.hidden && !a.scopeFlag);

const dayFmt = new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Johannesburg' });
const monthFmt = new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** The 1sts from `earliest` for 15 months, for "Fee starts". */
function startMonths(earliest: string): string[] {
  const [y, m] = earliest.split('-').map(Number);
  return Array.from({ length: 15 }, (_, i) => new Date(Date.UTC(y!, m! - 1 + i, 1)).toISOString().slice(0, 10));
}

const tokenFor = (slug: string, n: number) => (PRICING_ADDONS.find((a) => a.slug === slug)?.unit ? `${slug}:${n}` : slug);

function Field({ label, htmlFor, children, hint }: { label: string; htmlFor: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-xl border border-border p-4 sm:p-6">
      <h2 className="text-base font-semibold">
        {n}. {title}
      </h2>
      {children}
    </section>
  );
}

const selectClass = 'h-9 w-full rounded-lg border border-input-edge bg-input/30 px-2.5 text-sm';

// The internal builder's form (PR 4; layout approved by Zjak 2026-12-01,
// decisions 1, 4 and 5): who it's for → their answers → packages (all ticked,
// one optionally Recommended) → personal note → Preview → Send. Prices here
// are a guide from the same ladder; the preview and the send re-price on the
// server, and any change after a preview needs a fresh preview before Send.
export function ProposalBuilder({
  brackets,
  initial,
  earliestStart,
}: {
  brackets: Bracket[];
  initial: BuilderInitial;
  earliestStart: string;
}) {
  const review = initial.mode === 'review' ? initial.reviewOf : undefined;
  const [mode, setMode] = useState<Mode>(initial.mode);
  const [firstName, setFirstName] = useState(initial.firstName ?? '');
  const [lastName, setLastName] = useState(initial.lastName ?? '');
  const [businessName, setBusinessName] = useState(initial.businessName ?? '');
  const [email, setEmail] = useState(initial.email ?? '');
  const [plan, setPlan] = useState<Plan>(initial.plan ?? 'accounting');
  const [bands, setBands] = useState<Record<string, number | undefined>>(initial.brackets ?? {});
  const [vat, setVat] = useState<boolean>(initial.vatRegistered ?? true);
  const [needsPayroll, setNeedsPayroll] = useState<boolean>(initial.needsPayroll ?? false);
  const [ticks, setTicks] = useState<Record<string, number>>(() => {
    const out: Record<string, number> = {};
    for (const t of initial.addons ?? []) {
      const { slug, quantity } = parseAddonToken(t);
      out[slug] = quantity;
    }
    return out;
  });
  const [tiers, setTiers] = useState<Pkg[]>(['basic', 'pro', 'premium']);
  const [recommended, setRecommended] = useState<Pkg | null>(null);
  const [note, setNote] = useState('');
  const [legacyTier, setLegacyTier] = useState<CurrentTier>('pro');
  const [legacyFee, setLegacyFee] = useState('');
  const [legacyRef, setLegacyRef] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(earliestStart);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);

  // Any change after a preview withdraws it: Send only ever sends what was seen.
  function edit<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v);
      setPreview(null);
      setError(null);
    };
  }

  const payrollOnly = plan === 'payroll';
  const currentTier: string | null = review ? review.tierSlug : mode === 'legacy' ? legacyTier : null;

  const services = useMemo(() => {
    if (payrollOnly) return typeof bands.payroll === 'number' ? ['payroll'] : [];
    const s = (['accounting', 'bookkeeping'] as const).filter((k) => typeof bands[k] === 'number') as string[];
    if (needsPayroll && typeof bands.payroll === 'number') s.push('payroll');
    return s;
  }, [bands, needsPayroll, payrollOnly]);

  const tickedTokens = useMemo(
    () =>
      Object.entries(ticks)
        .filter(([, n]) => n > 0)
        .map(([slug, n]) => tokenFor(slug, n)),
    [ticks],
  );

  // A guide price per package (the server re-prices for the preview), with the
  // answer-driven tokens applied as the server does (the R 150 VAT fee on a Yes).
  function guide(tier: string): number | null {
    const map: Record<string, number> = {};
    for (const s of services) map[s] = bands[s]!;
    const base = monthlyTotal(services, map, tier, brackets);
    if (base <= 0) return null;
    if (payrollOnly) return base;
    const addons = effectiveAddons(tickedTokens, { needsAccounting: true, vatRegistered: vat });
    return base + addonTotal(addonsForTier(addons, tier), tier);
  }

  function body() {
    return {
      mode,
      ...(review && { reviewOf: review.id }),
      firstName,
      lastName,
      businessName,
      email,
      plan,
      brackets: payrollOnly
        ? { payroll: bands.payroll }
        : { accounting: bands.accounting, bookkeeping: bands.bookkeeping, ...(needsPayroll && { payroll: bands.payroll }) },
      ...(!payrollOnly && { needsPayroll, vatRegistered: vat }),
      addons: payrollOnly ? [] : tickedTokens,
      tiers: payrollOnly ? [] : tiers,
      recommendedTier: payrollOnly ? null : recommended,
      ...(note.trim() && { personalNote: note.trim() }),
      ...(mode === 'legacy' && {
        legacy: { currentTier: legacyTier, currentMonthlyZar: Number(legacyFee), engagementRef: legacyRef.trim() },
      }),
      ...(mode !== 'new' && { effectiveFrom }),
    };
  }

  async function post(path: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body()),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? 'Something went wrong. Try again.');
      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
      return null;
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="space-y-4 rounded-xl border border-border p-6">
        <h2 className="text-lg font-semibold">
          {sent.deliveryStatus === 'accepted' ? 'Proposal sent' : 'Proposal saved; the email is queued'}
        </h2>
        <p className="text-sm">
          {sent.refNumber ?? 'The proposal'} went to {email}. It is valid until {dayFmt.format(new Date(sent.expiresAt))}.
          {sent.deliveryStatus === 'pending' &&
            ' The email provider did not confirm it yet; the retry runner sends it within the hour.'}
          {sent.withdrawn && ' The review that was already out for this plan has been withdrawn.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href="/internal-tools" className="text-sm text-primary underline underline-offset-2">
            Plans in force
          </Link>
          <Link href="/internal-tools/new" className="text-sm text-primary underline underline-offset-2">
            Another new proposal
          </Link>
        </div>
      </div>
    );
  }

  let n = 0;
  const offered = payrollOnly ? ['payroll-only'] : TIER_ORDER;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <form
        className="space-y-6"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = await post('/api/internal-tools/proposals/preview');
          if (data) setPreview(data as Preview);
        }}
      >
        {!review && (
          <fieldset className="flex flex-wrap gap-4 text-sm">
            <legend className="sr-only">Who is this for?</legend>
            {(
              [
                ['new', 'New prospect'],
                ['legacy', 'Existing client (legacy)'],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="flex items-center gap-2">
                <input type="radio" name="mode" checked={mode === value} onChange={() => edit(setMode)(value)} />
                {label}
              </label>
            ))}
          </fieldset>
        )}

        <Section n={++n} title="Who it’s for">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name" htmlFor="b-first">
              <Input id="b-first" value={firstName} onChange={(e) => edit(setFirstName)(e.target.value)} maxLength={80} required />
            </Field>
            <Field label="Surname" htmlFor="b-last">
              <Input id="b-last" value={lastName} onChange={(e) => edit(setLastName)(e.target.value)} maxLength={80} required />
            </Field>
            <Field label="Business" htmlFor="b-biz">
              <Input id="b-biz" value={businessName} onChange={(e) => edit(setBusinessName)(e.target.value)} maxLength={120} required />
            </Field>
            <Field label="Email" htmlFor="b-email">
              <Input id="b-email" type="email" value={email} onChange={(e) => edit(setEmail)(e.target.value)} maxLength={254} required />
            </Field>
          </div>

          {mode === 'legacy' && (
            <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-3">
              <Field label="Current package" htmlFor="b-ltier">
                <select
                  id="b-ltier"
                  className={selectClass}
                  value={legacyTier}
                  onChange={(e) => edit(setLegacyTier)(e.target.value as CurrentTier)}
                >
                  {(['basic', 'pro', 'premium', 'payroll-only', 'other'] as const).map((t) => (
                    <option key={t} value={t}>
                      {t === 'other' ? 'Other (not one of ours)' : tierDisplayName(t)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Current monthly fee (R)" htmlFor="b-lfee">
                <Input
                  id="b-lfee"
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  value={legacyFee}
                  onChange={(e) => edit(setLegacyFee)(e.target.value)}
                  required
                />
              </Field>
              <Field label="Engagement letter" htmlFor="b-lref" hint="The reference of the letter this replaces.">
                <Input id="b-lref" value={legacyRef} onChange={(e) => edit(setLegacyRef)(e.target.value)} maxLength={120} required />
              </Field>
            </div>
          )}

          {mode !== 'new' && (
            <div className="border-t border-border pt-4 sm:max-w-xs">
              <Field
                label="Fee starts"
                htmlFor="b-start"
                hint="The 1st of a month, never before the month after you send. Signed on or after it, the fee starts the next 1st."
              >
                <select id="b-start" className={selectClass} value={effectiveFrom} onChange={(e) => edit(setEffectiveFrom)(e.target.value)}>
                  {startMonths(earliestStart).map((d) => (
                    <option key={d} value={d}>
                      {monthFmt.format(new Date(`${d}T00:00:00Z`))}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}
        </Section>

        <Section n={++n} title="Their answers (from the call)">
          <fieldset className="flex flex-wrap gap-4 text-sm">
            <legend className="mb-2 text-sm font-medium">Plan</legend>
            {(
              [
                ['accounting', 'Monthly accounting'],
                ['payroll', 'Payroll only'],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="flex items-center gap-2">
                <input type="radio" name="plan" checked={plan === value} onChange={() => edit(setPlan)(value)} />
                {label}
              </label>
            ))}
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            {!payrollOnly && (
              <>
                <BandSelect label="Annual revenue" slug="accounting" brackets={brackets} value={bands.accounting} onChange={(v) => edit(setBands)({ ...bands, accounting: v })} />
                <BandSelect label="Monthly transactions to process" slug="bookkeeping" brackets={brackets} value={bands.bookkeeping} onChange={(v) => edit(setBands)({ ...bands, bookkeeping: v })} />
                <YesNo label="VAT registered?" name="vat" value={vat} onChange={edit(setVat)} />
                <YesNo label="Payroll?" name="payroll" value={needsPayroll} onChange={edit(setNeedsPayroll)} />
              </>
            )}
            {(payrollOnly || needsPayroll) && (
              <BandSelect
                label="Employees on payroll"
                slug="payroll"
                brackets={brackets}
                exclude={['Dormant']}
                value={bands.payroll}
                onChange={(v) => edit(setBands)({ ...bands, payroll: v })}
              />
            )}
          </div>

          {!payrollOnly && (
            <div className="space-y-2">
              <p className="text-sm font-medium">Extras to pre-tick</p>
              <p className="text-xs text-muted-foreground">The client can still tick or untick any extra while signing.</p>
              <ul className="divide-y divide-border rounded-lg border border-border">
                {EXTRAS.map((a) => {
                  const count = ticks[a.slug] ?? 0;
                  return (
                    <li key={a.slug} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      {a.unit ? (
                        <>
                          <span>{a.name}</span>
                          <span className="flex items-center gap-2">
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="outline"
                              aria-label={`Fewer ${a.unit.plural}`}
                              disabled={count === 0}
                              onClick={() => edit(setTicks)({ ...ticks, [a.slug]: count - 1 })}
                            >
                              <Minus className="h-3.5 w-3.5" aria-hidden />
                            </Button>
                            <span className="w-6 text-center tabular-nums">{count}</span>
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="outline"
                              aria-label={`More ${a.unit.plural}`}
                              disabled={count >= a.unit.max}
                              onClick={() => edit(setTicks)({ ...ticks, [a.slug]: count + 1 })}
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden />
                            </Button>
                          </span>
                        </>
                      ) : (
                        <label className="flex w-full items-center gap-2">
                          <Checkbox
                            checked={count > 0}
                            onCheckedChange={(v) => edit(setTicks)({ ...ticks, [a.slug]: v ? 1 : 0 })}
                          />
                          <span>{a.name}</span>
                          {a.includedFromTier && (
                            <span className="ml-auto text-xs text-muted-foreground">
                              Included from {tierDisplayName(a.includedFromTier)}
                            </span>
                          )}
                        </label>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </Section>

        <Section n={++n} title="Packages">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-1 font-medium">Offer</th>
                <th className="py-1 text-right font-medium">Guide price a month</th>
                {!payrollOnly && <th className="py-1 text-center font-medium">Recommended</th>}
              </tr>
            </thead>
            <tbody>
              {offered.map((t) => {
                const price = guide(t);
                const ticked = payrollOnly || tiers.includes(t as Pkg);
                return (
                  <tr key={t} className="border-t border-border">
                    <td className="py-2">
                      <label className="flex items-center gap-2">
                        {!payrollOnly && (
                          <Checkbox
                            checked={ticked}
                            onCheckedChange={(v) => {
                              const next = v ? [...tiers, t as Pkg] : tiers.filter((x) => x !== t);
                              edit(setTiers)(TIER_ORDER.filter((x) => next.includes(x as Pkg)) as Pkg[]);
                              if (!v && recommended === t) setRecommended(null);
                            }}
                          />
                        )}
                        <span className={cn(!ticked && 'text-muted-foreground line-through')}>{tierDisplayName(t)}</span>
                        {currentTier === t && (
                          <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs">Current package</span>
                        )}
                      </label>
                    </td>
                    <td className="py-2 text-right tabular-nums">{price === null ? '—' : formatZAR(price)}</td>
                    {!payrollOnly && (
                      <td className="py-2 text-center">
                        <input
                          type="radio"
                          name="recommended"
                          aria-label={`Recommend ${tierDisplayName(t)}`}
                          disabled={!ticked}
                          checked={recommended === t}
                          onChange={() => edit(setRecommended)(t as Pkg)}
                        />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {payrollOnly
                ? 'Payroll only is always one package.'
                : 'Prices from the ladder, including the extras ticked. Valid 21 days.'}
            </span>
            {!payrollOnly && recommended && (
              <Button type="button" size="xs" variant="ghost" onClick={() => edit(setRecommended)(null)}>
                Clear Recommended
              </Button>
            )}
          </div>
          {review && (
            <p className="text-xs text-muted-foreground">
              Today: {tierDisplayName(review.tierSlug)} at {formatZAR(review.monthlyZAR)} a month.
            </p>
          )}
        </Section>

        <Section n={++n} title="Personal note (optional)">
          <Field label="Shown at the top of the proposal and in the email, signed by you" htmlFor="b-note" hint={`${note.length}/${NOTE_MAX}`}>
            <Textarea id="b-note" value={note} onChange={(e) => edit(setNote)(e.target.value)} maxLength={NOTE_MAX} rows={4} />
          </Field>
        </Section>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy}>
          {busy && !preview ? 'Building preview…' : preview ? 'Preview again' : 'Preview'}
        </Button>
      </form>

      <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start" aria-live="polite">
        {preview ? (
          <PreviewPanel
            preview={preview}
            busy={busy}
            onSend={async () => {
              const data = await post('/api/internal-tools/proposals/send');
              if (data) setSent(data as Sent);
            }}
          />
        ) : (
          <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
            Preview shows the packages and the email exactly as the client will get them. Send appears there.
          </p>
        )}
      </aside>
    </div>
  );
}

function BandSelect({
  label,
  slug,
  brackets,
  value,
  onChange,
  exclude = [],
}: {
  label: string;
  slug: string;
  brackets: Bracket[];
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  exclude?: string[];
}) {
  const rows = brackets.filter((b) => b.service_slug === slug && !exclude.includes(b.label));
  return (
    <Field label={label} htmlFor={`b-band-${slug}`}>
      <select
        id={`b-band-${slug}`}
        className={selectClass}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
        required
      >
        <option value="">Choose…</option>
        {rows.map((b) => (
          <option key={b.id} value={b.ordinal}>
            {b.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

function YesNo({ label, name, value, onChange }: { label: string; name: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex gap-4 pt-1 text-sm">
        {([true, false] as const).map((v) => (
          <label key={String(v)} className="flex items-center gap-2">
            <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} />
            {v ? 'Yes' : 'No'}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function PreviewPanel({ preview, busy, onSend }: { preview: Preview; busy: boolean; onSend: () => void }) {
  return (
    <div className="space-y-4 rounded-xl border border-border p-4 sm:p-6">
      <div className="space-y-1 text-sm">
        <p>
          <span className="text-muted-foreground">To:</span> {preview.to}
        </p>
        <p>
          <span className="text-muted-foreground">Subject:</span> {preview.subject.replace(' is ready', ' (reference on send) is ready')}
        </p>
        <p>
          <span className="text-muted-foreground">Valid until:</span> {dayFmt.format(new Date(preview.expiresAt))}
          {preview.effectiveFrom && (
            <>
              {' · '}
              <span className="text-muted-foreground">Fee starts:</span>{' '}
              {monthFmt.format(new Date(`${preview.effectiveFrom}T00:00:00Z`))}
            </>
          )}
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">On the proposal page</p>
        <ul className="divide-y divide-border rounded-lg border border-border text-sm">
          {preview.packages.map((p) => (
            <li key={p.tierSlug} className={cn('flex items-center justify-between gap-2 px-3 py-2', p.preselected && 'font-semibold')}>
              <span className="flex flex-wrap items-center gap-1.5">
                {p.tierName}
                {p.current && <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium">Your current package</span>}
                {p.recommended && (
                  <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-primary">Recommended</span>
                )}
                {p.preselected && <span className="text-xs font-normal text-muted-foreground">opens selected</span>}
              </span>
              <span className="tabular-nums">{formatZAR(p.monthlyZAR)}</span>
            </li>
          ))}
        </ul>
      </div>

      {preview.openReview && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          A review is already out for this plan ({preview.openReview}). Sending this one withdraws it.
        </p>
      )}

      <div className="space-y-2">
        <p className="text-sm font-semibold">The email</p>
        <iframe
          title="Email preview"
          srcDoc={preview.html}
          sandbox=""
          className="h-[520px] w-full rounded-lg border border-border bg-white"
        />
      </div>

      <Button type="button" className="w-full" disabled={busy} onClick={onSend}>
        {busy ? 'Sending…' : `Send to ${preview.to}`}
      </Button>
      <p className="text-xs text-muted-foreground">Change anything on the left and you will need to preview again.</p>
    </div>
  );
}
