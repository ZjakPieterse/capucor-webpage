'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ProposalSignForm } from '@/components/proposal/ProposalSignForm';
import {
  DocumentHeader,
  ScheduleOfServices,
  FeesNotes,
  FeeChangesSection,
  ResponsibilitiesSection,
  TermsBlocks,
} from '@/components/proposal/ProposalSections';
import { PRICING_ADDONS, PAYROLL_ONLY_TIER, TIER_CARD_LEAD, tierCardLines, tierDisplayName } from '@/config/tiers';
import {
  PROPOSAL_TERMS,
  INLINE_TERM_IDS,
  proposalTermsFor,
  responsibilitiesFor,
} from '@/config/proposalTerms';
import { cumulativeInclusions, type FairUsageLine } from '@/lib/schedule';
import {
  fixedAddonTokens,
  normaliseChosenAddons,
  optionLineItems,
  optionMonthly,
  type ProposalOption,
} from '@/lib/proposalOptions';
import { parseAddonToken } from '@/lib/pricing';
import { cn, formatZAR } from '@/lib/utils';
import { feeChangeText } from '@/lib/renewals';
// Through the site's smooth scroller: a native scrollIntoView is swallowed by it.
import { glideTo } from '@/lib/pageScroll';

/** One package as the page shows it: the frozen snapshot plus its display data. */
export interface ChooserOption {
  option: ProposalOption;
  /** A row sent before options: its stored package and fee, no choice of extras. */
  locked?: boolean;
  fairUsage: FairUsageLine[];
}

export interface ChooserProps {
  options: ChooserOption[];
  header: {
    businessName: string;
    firstName: string;
    lastName: string;
    refNumber: string | null;
    sentAt: string | null;
    expiresAt: string | null;
    version: number;
  };
  services: string[];
  outOfScope: string[];
  /** "First payment due" line pieces, worked out on the server (SA time). */
  firstPayment: { date: string; note: string | null };
  token: string;
  defaultName: string;
  /** Issued on internal.capucor.com (PR 4): no "Your choice" badge. */
  staffIssued?: boolean;
  /** Staff's personal note, shown at the top (PR 4, Zjak 2026-12-01). */
  note?: { text: string; from: string } | null;
  /**
   * A renewal (PR 5, approved as drawn by Zjak 2026-12-01): "Your updated
   * plan", today's fee once, and "Now R… · R… more" on each package.
   */
  renewal?: { previousMonthly: number | null; startDate: string | null } | null;
}

// The extras a client can tick (every add-on offered on the add-ons step).
const EXTRAS = PRICING_ADDONS.filter((a) => !a.hidden && !a.scopeFlag);

function tokenFor(slug: string, quantity: number): string {
  const addon = PRICING_ADDONS.find((a) => a.slug === slug);
  return addon?.unit ? `${slug}:${quantity}` : slug;
}

// The choose-and-sign proposal page (proposal-journey PR 3, layout and copy
// approved by Zjak 2026-12-01): 1. choose your package, 2. optional extras with
// a running total, 3. the proposal for the current choice, 4. sign. Every fee
// comes from the frozen snapshot, so the page shows exactly what signing
// commits (sign_proposal prices the same snapshot).
export function ProposalChooser({
  options,
  header,
  services,
  outOfScope,
  firstPayment,
  token,
  defaultName,
  staffIssued = false,
  note = null,
  renewal = null,
}: ChooserProps) {
  // The package the page opens on. A calculator proposal sent with nothing
  // pre-selected (build-a-plan E4, Zjak 2026-12-02) opens with no choice: the
  // extras, the proposal and the signature appear once the client taps one.
  const initial = options.find((o) => o.option.preselected) ?? (options.length === 1 ? options[0]! : null);
  const [tierSlug, setTierSlug] = useState<string | null>(initial?.option.tier_slug ?? null);
  const chosen = tierSlug === null ? null : (options.find((o) => o.option.tier_slug === tierSlug) ?? null);
  // Before a choice, the derived values below are worked out on the first
  // package but nothing that shows them is rendered.
  const current = chosen ?? options[0]!;
  const option = current.option;
  const choosing = options.length > 1;
  const payrollOnly = option.tier_slug === PAYROLL_ONLY_TIER;
  const tierName = tierDisplayName(option.tier_slug);

  // Ticked extras, by slug → count (kept across a switch of package; only the
  // prices change). Starts from the visitor's own picks.
  const [ticks, setTicks] = useState<Record<string, number>>(() => {
    const out: Record<string, number> = {};
    if (!initial) return out;
    const fixed = new Set(fixedAddonTokens(initial.option));
    for (const token of initial.option.default_addons) {
      if (fixed.has(token)) continue;
      const { slug, quantity } = parseAddonToken(token);
      out[slug] = quantity;
    }
    return out;
  });

  const chosenAddons = useMemo(() => {
    if (current.locked) return option.default_addons;
    const ticked = Object.entries(ticks)
      .filter(([, n]) => n > 0)
      .map(([slug, n]) => tokenFor(slug, n));
    return normaliseChosenAddons(option, ticked);
  }, [current.locked, option, ticks]);

  const fixed = new Set(fixedAddonTokens(option).map((t) => parseAddonToken(t).slug));
  const monthly = optionMonthly(option, chosenAddons);
  const lines = optionLineItems(option, chosenAddons);
  const extras = current.locked ? [] : EXTRAS.filter((a) => typeof option.addon_prices[tokenFor(a.slug, 1)] === 'number');

  const inclusions = cumulativeInclusions(services, option.tier_slug, chosenAddons);
  const paymentBlock = PROPOSAL_TERMS.find((b) => b.id === 'payment');
  const inlineIds = INLINE_TERM_IDS as readonly string[];
  const inlineTerms = proposalTermsFor(option.tier_slug).filter((b) => inlineIds.includes(b.id));

  // Phone bar: once the packages are scrolled past and until the signature is
  // in view, a bar with the choice, the fee and "Sign".
  const packagesRef = useRef<HTMLDivElement | null>(null);
  const signRef = useRef<HTMLDivElement | null>(null);
  const [pastPackages, setPastPackages] = useState(false);
  const [signInView, setSignInView] = useState(false);
  useEffect(() => {
    const a = packagesRef.current;
    const b = signRef.current;
    if (!a || !b || typeof IntersectionObserver === 'undefined') return;
    const oa = new IntersectionObserver(([e]) => {
      if (e) setPastPackages(!e.isIntersecting && e.boundingClientRect.top < 0);
    });
    const ob = new IntersectionObserver(([e]) => {
      if (e) setSignInView(e.isIntersecting);
    });
    oa.observe(a);
    ob.observe(b);
    return () => {
      oa.disconnect();
      ob.disconnect();
    };
    // The sign section mounts with the first choice.
  }, [chosen !== null]); // eslint-disable-line react-hooks/exhaustive-deps
  const showBar = chosen !== null && pastPackages && !signInView;

  const intro = payrollOnly
    ? `Hi ${header.firstName}, here’s your payroll proposal. Review it, then sign below. There’s no payment up front.`
    : choosing
      ? `Hi ${header.firstName}, here are your packages, priced for your ${staffIssued ? 'business' : 'answers'}. Choose one, tick any extras, then sign below. There’s no payment up front.`
      : `Hi ${header.firstName}, here’s your proposal. Review it, then sign below. There’s no payment up front.`;

  // Section numbers only when there is a choice to make.
  let n = 0;
  const num = (label: string) => (choosing || extras.length > 0 ? `${++n}. ${label}` : label);

  return (
    <>
      <div className="document-paper overflow-hidden rounded-2xl border border-border bg-card">
        <DocumentHeader {...header} tierName={chosen ? tierName : null} />

        <div className="space-y-8 p-6 sm:p-8 lg:p-12">
          {renewal ? (
            <div>
              <h2 className="text-xl font-semibold tracking-tight">Your updated plan</h2>
              <p className="mt-1 text-base leading-relaxed text-muted-foreground">
                {renewal.startDate ? `New fees from ${renewal.startDate}. ` : ''}Your current plan continues until you
                sign.{renewal.previousMonthly !== null ? ` You pay ${formatZAR(renewal.previousMonthly)} a month now.` : ''}
              </p>
            </div>
          ) : (
            <p className="text-base leading-relaxed text-foreground">{intro}</p>
          )}

          {note && (
            <figure className="rounded-xl border border-border bg-muted/40 p-4 sm:p-5">
              <figcaption className="mb-1.5 text-xs font-semibold text-muted-foreground">A note from {note.from}</figcaption>
              <blockquote className="whitespace-pre-line text-sm leading-relaxed text-foreground">{note.text}</blockquote>
            </figure>
          )}

          {choosing && (
            <section ref={packagesRef} aria-labelledby="choose-package">
              <h2 id="choose-package" className="mb-3 text-sm font-semibold text-foreground">
                {num('Choose your package')}
              </h2>
              <div role="radiogroup" aria-labelledby="choose-package" className="grid gap-3 md:grid-cols-3">
                {options.map(({ option: o }, index) => {
                  const selected = chosen !== null && o.tier_slug === option.tier_slug;
                  const lead = TIER_CARD_LEAD[o.tier_slug];
                  const cardLines = tierCardLines(o.tier_slug)
                    .filter((l) => l.services.some((s) => services.includes(s)))
                    .map((l) => l.text);
                  const price = optionMonthly(o, normaliseChosenAddons(o, chosenTicks(ticks)));
                  return (
                    <button
                      key={o.tier_slug}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      // Radio-group keyboard pattern: one tab stop, arrows move the choice.
                      tabIndex={selected || (chosen === null && index === 0) ? 0 : -1}
                      onClick={() => setTierSlug(o.tier_slug)}
                      onKeyDown={(e) => {
                        const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
                        if (!step) return;
                        e.preventDefault();
                        const i = index;
                        const next = options[(i + step + options.length) % options.length]!.option.tier_slug;
                        setTierSlug(next);
                        const group = e.currentTarget.parentElement;
                        requestAnimationFrame(() => group?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus());
                      }}
                      className={cn(
                        'flex flex-col rounded-xl border bg-card p-4 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50',
                        selected ? 'border-2 border-primary' : 'border-border',
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-base font-semibold">{tierDisplayName(o.tier_slug)}</span>
                        <span className="flex flex-wrap justify-end gap-1">
                          {o.current && (
                            <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-foreground">
                              Your current package
                            </span>
                          )}
                          {o.recommended && (
                            <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                              Recommended
                            </span>
                          )}
                          {o.preselected && !staffIssued && (
                            <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                              Your choice
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="mt-1 text-xl font-bold tabular-nums">{formatZAR(price)}</span>
                      <span className="text-xs text-muted-foreground">a month</span>
                      {renewal && renewal.previousMonthly !== null && (
                        <span className="mt-1 text-xs text-muted-foreground">
                          Now {formatZAR(renewal.previousMonthly)} · {feeChangeText(price, renewal.previousMonthly, formatZAR)}
                        </span>
                      )}
                      <span className="mt-3 border-t border-border pt-3 text-sm">
                        {lead && <span className="mb-1.5 block text-xs text-muted-foreground">{lead}</span>}
                        <span className="block space-y-1">
                          {cardLines.map((line) => (
                            <span key={line} className="flex items-start gap-1.5">
                              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                              <span>{line}</span>
                            </span>
                          ))}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
              {chosen === null && (
                <p className="mt-3 text-sm text-muted-foreground">Choose a package to see your proposal and sign.</p>
              )}
            </section>
          )}

          {chosen !== null && extras.length > 0 && (
            <section aria-labelledby="optional-extras">
              <h2 id="optional-extras" className="mb-1 text-sm font-semibold text-foreground">
                {num('Optional extras')}
              </h2>
              <p className="mb-3 text-sm text-muted-foreground">
                Tick any you&rsquo;d like. Prices are for the package you&rsquo;ve chosen.
              </p>
              <ul className="divide-y divide-border rounded-xl border border-border">
                {extras.map((addon) => {
                  const included = fixed.has(addon.slug);
                  const count = ticks[addon.slug] ?? 0;
                  const on = included || count > 0;
                  const qty = Math.max(1, count);
                  const price = option.addon_prices[tokenFor(addon.slug, qty)] ?? 0;
                  const id = `extra-${addon.slug}`;
                  return (
                    <li
                      key={addon.slug}
                      className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-4"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <Checkbox
                          id={id}
                          checked={on}
                          disabled={included}
                          onCheckedChange={(v) =>
                            setTicks((t) => ({ ...t, [addon.slug]: v === true ? Math.max(1, t[addon.slug] ?? 0) : 0 }))
                          }
                          className="mt-0.5"
                        />
                        <label htmlFor={id} className="min-w-0 cursor-pointer text-sm">
                          <span className="font-medium text-foreground">{addon.name}</span>
                          <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                            {addon.description}
                          </span>
                        </label>
                      </div>
                      <div className="flex shrink-0 items-center justify-end gap-3 pl-7 sm:pl-0">
                        {addon.unit && on && !included && (
                          <span className="inline-flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              aria-label={`Fewer ${addon.unit.plural}`}
                              disabled={qty <= 1}
                              onClick={() => setTicks((t) => ({ ...t, [addon.slug]: Math.max(1, qty - 1) }))}
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </Button>
                            <span className="min-w-[4.5rem] text-center text-sm tabular-nums" aria-live="polite">
                              {qty} {qty === 1 ? addon.unit.singular : addon.unit.plural}
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              aria-label={`More ${addon.unit.plural}`}
                              disabled={qty >= addon.unit.max}
                              onClick={() => setTicks((t) => ({ ...t, [addon.slug]: Math.min(addon.unit!.max, qty + 1) }))}
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </Button>
                          </span>
                        )}
                        <span className="whitespace-nowrap text-sm font-medium tabular-nums">
                          {included ? `Included in ${tierName}` : formatZAR(price)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-3 flex items-baseline justify-between gap-3 px-1">
                <span className="font-semibold">Your monthly total</span>
                <span className="text-xl font-bold tabular-nums">{formatZAR(monthly)}</span>
              </div>
            </section>
          )}

          {chosen !== null && (
            <section aria-labelledby="your-proposal" className="space-y-8">
              {(choosing || extras.length > 0) && (
                <h2 id="your-proposal" className="text-sm font-semibold text-foreground">
                  {num('Your proposal')}
                </h2>
              )}

              <ScheduleOfServices inclusions={inclusions} fairUsage={current.fairUsage} outOfScope={outOfScope} />

              <div>
                <p className="mb-3 text-sm font-semibold text-foreground">Your fees</p>
                <div className="rounded-2xl border border-primary/25 bg-primary/[0.04] p-5">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <p className="text-xs font-semibold text-muted-foreground">Your subscription</p>
                    <span className="shrink-0 rounded-md bg-white/[0.06] px-2.5 py-1 text-xs font-semibold text-foreground">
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
                <FeesNotes tierSlug={option.tier_slug} />
                {renewal?.startDate ? (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Your new fee starts on <span className="font-medium text-foreground">{renewal.startDate}</span>. Your
                    current plan continues until you sign.
                  </p>
                ) : (
                  <p className="mt-3 text-xs text-muted-foreground">
                    First payment due: <span className="font-medium text-foreground">{firstPayment.date}</span>
                    {firstPayment.note && ` ${firstPayment.note}`}
                  </p>
                )}
              </div>

              <FeeChangesSection />

              <ResponsibilitiesSection {...responsibilitiesFor(option.tier_slug)} />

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
            </section>
          )}

          {chosen !== null && (
            <section ref={signRef} id="sign" aria-label="Sign" className="scroll-mt-6">
              {(choosing || extras.length > 0) && (
                <h2 className="mb-3 text-sm font-semibold text-foreground">{num('Sign')}</h2>
              )}
              <ProposalSignForm
                token={token}
                defaultName={defaultName}
                businessName={header.businessName}
                tierSlug={option.tier_slug}
                addons={chosenAddons}
              />
            </section>
          )}
        </div>
      </div>

      {choosing && (
        <div
          aria-hidden={!showBar}
          className={cn(
            'fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 px-4 py-3 backdrop-blur transition-transform duration-300 md:hidden',
            showBar ? 'translate-y-0' : 'pointer-events-none translate-y-full',
          )}
        >
          <div className="mx-auto flex max-w-md items-center justify-between gap-3">
            <span className="min-w-0 text-sm">
              <span className="font-semibold">{tierName}</span>
              <span className="text-muted-foreground"> · </span>
              <span className="font-semibold tabular-nums">{formatZAR(monthly)}</span>
              <span className="text-muted-foreground"> a month</span>
            </span>
            <Button
              size="lg"
              tabIndex={showBar ? 0 : -1}
              onClick={() => signRef.current && glideTo(signRef.current)}
            >
              Sign
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

// The ticked extras as tokens, for pricing a package card with the same picks.
function chosenTicks(ticks: Record<string, number>): string[] {
  return Object.entries(ticks)
    .filter(([, n]) => n > 0)
    .map(([slug, n]) => tokenFor(slug, n));
}
