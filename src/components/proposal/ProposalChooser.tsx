'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, PenLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ProposalSignForm } from '@/components/proposal/ProposalSignForm';
import { ProposalMasthead, mastheadLine } from '@/components/proposal/ProposalMasthead';
import { ThreadSection, glideToSection } from '@/components/proposal/ThreadSection';
import { PackageCards, cardPrice } from '@/components/proposal/PackageCards';
import { PackageCompare } from '@/components/proposal/PackageCompare';
import { PACKAGES_COPY } from '@/config/calculatorCopy';
import { ProposalExtras } from '@/components/proposal/ProposalExtras';
import { CountUpZAR } from '@/components/proposal/CountUpZAR';
import { ProposalDocument, type DocumentHeaderData } from '@/components/proposal/ProposalDocument';
import { PAYROLL_ONLY_TIER, tierDisplayName } from '@/config/tiers';
import { cumulativeInclusions, type FairUsageLine } from '@/lib/schedule';
import { fixedAddonTokens, optionLineItems, optionMonthly, type ProposalOption } from '@/lib/proposalOptions';
import {
  extrasOffered,
  initialChoice,
  initialStage,
  initialTicks,
  signSelection,
  type ThreadStage,
} from '@/lib/proposalThread';
import { parseAddonToken } from '@/lib/pricing';
import { formatZAR } from '@/lib/utils';

/** One package as the page shows it: the frozen snapshot plus its display data. */
export interface ChooserOption {
  option: ProposalOption;
  /** A row sent before options: its stored package and fee, no choice of extras. */
  locked?: boolean;
  fairUsage: FairUsageLine[];
}

export interface ChooserProps {
  options: ChooserOption[];
  header: DocumentHeaderData;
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
  /** "Priced for" chips from the stored answers (decision 4, Zjak 2026-12-02). */
  pricedFor?: string[];
}

const STAGE_ORDER: ThreadStage[] = ['choose', 'extras', 'proposal'];

// The choose-and-sign proposal page (redesign, Zjak 2026-12-02): one light
// page that opens section by section as the client chooses: 1. the package,
// 2. optional extras with a running total, 3. the proposal for the current
// choice, 4. sign. Earlier sections stay open and editable. Every fee comes
// from the frozen snapshot, so the page shows exactly what signing commits
// (sign_proposal prices the same snapshot).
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
  pricedFor = [],
}: ChooserProps) {
  const choosing = options.length > 1;
  const initial = initialChoice(options);
  const [tierSlug, setTierSlug] = useState<string | null>(initial?.option.tier_slug ?? null);
  const chosen = tierSlug === null ? null : (options.find((o) => o.option.tier_slug === tierSlug) ?? null);
  // Before a choice, the derived values below are worked out on the first
  // package but nothing that shows them is rendered.
  const current = chosen ?? options[0]!;
  const option = current.option;
  const payrollOnly = option.tier_slug === PAYROLL_ONLY_TIER;
  const tierName = tierDisplayName(option.tier_slug);

  // How far the thread is open, and the section the client opened just now.
  const [stage, setStage] = useState<ThreadStage>(() => initialStage(choosing, initial));
  const [justOpened, setJustOpened] = useState<ThreadStage | null>(null);
  // A choice made with the arrow keys opens the next section without moving
  // the page off the cards (verifier note, 2 Dec).
  const [glideOnOpen, setGlideOnOpen] = useState(true);

  // Ticked extras, by slug → count (kept across a switch of package; only the
  // prices change). Starts from the visitor's own picks.
  const [ticks, setTicks] = useState<Record<string, number>>(() => initialTicks(initial?.option ?? null));

  const selection = useMemo(() => (chosen ? signSelection(chosen, ticks) : null), [chosen, ticks]);
  const chosenAddons = selection?.addons ?? [];
  const monthly = optionMonthly(option, chosenAddons);
  const lines = optionLineItems(option, chosenAddons);
  const extras = extrasOffered(option, current.locked);
  const fixed = new Set(fixedAddonTokens(option).map((t) => parseAddonToken(t).slug));
  const inclusions = cumulativeInclusions(services, option.tier_slug, chosenAddons);

  // A package without extras skips that section.
  const effective: ThreadStage = stage === 'extras' && extras.length === 0 ? 'proposal' : stage;
  const reached = (s: ThreadStage) => STAGE_ORDER.indexOf(effective) >= STAGE_ORDER.indexOf(s);

  function open(next: ThreadStage, glide = true) {
    setStage(next);
    setJustOpened(next);
    setGlideOnOpen(glide);
  }

  function choose(slug: string, keyboard = false) {
    const first = tierSlug === null;
    setTierSlug(slug);
    if (first) {
      const picked = options.find((o) => o.option.tier_slug === slug);
      open(picked && extrasOffered(picked.option, picked.locked).length > 0 ? 'extras' : 'proposal', !keyboard);
    }
  }

  // Section numbers and states.
  const sections: { id: 'choose' | 'extras' | 'proposal' | 'sign'; shown: boolean }[] = [
    { id: 'choose', shown: choosing },
    { id: 'extras', shown: chosen !== null && extras.length > 0 && reached('extras') },
    { id: 'proposal', shown: chosen !== null && reached('proposal') },
    { id: 'sign', shown: chosen !== null && reached('proposal') },
  ];
  const visible = sections.filter((s) => s.shown).map((s) => s.id);
  const numberOf = (id: string) => visible.indexOf(id as (typeof visible)[number]) + 1;
  const lastOpen = visible[visible.length - 1];
  const stateOf = (id: string): 'now' | 'done' => {
    if (id === 'sign' || id === 'proposal') return 'now';
    return id === lastOpen ? 'now' : 'done';
  };

  // The floating total: once the proposal is open, until the signature is in
  // view, the choice and its fee with a way to the signature.
  const signRef = useRef<HTMLDivElement | null>(null);
  const proposalRef = useRef<HTMLDivElement | null>(null);
  const [signInView, setSignInView] = useState(false);
  const [proposalReached, setProposalReached] = useState(false);
  const signOpen = chosen !== null && reached('proposal');
  useEffect(() => {
    const s = signRef.current;
    const p = proposalRef.current;
    if (!s || !p || typeof IntersectionObserver === 'undefined') return;
    const os = new IntersectionObserver(([e]) => e && setSignInView(e.isIntersecting));
    const op = new IntersectionObserver(([e]) => e && setProposalReached(e.isIntersecting || e.boundingClientRect.top < 0));
    os.observe(s);
    op.observe(p);
    return () => {
      os.disconnect();
      op.disconnect();
    };
  }, [signOpen]);
  const showPill = signOpen && choosing && proposalReached && !signInView;

  const line = mastheadLine({
    packages: options.length,
    hasExtras: extras.length > 0,
    payrollOnly,
    staffIssued,
    renewal,
    visitorPick: choosing && initial?.option.preselected ? tierDisplayName(initial.option.tier_slug) : null,
  });

  return (
    <>
      <ProposalMasthead
        firstName={header.firstName}
        businessName={header.businessName}
        refNumber={header.refNumber}
        expiresAt={header.expiresAt}
        line={line}
        renewal={renewal !== null}
        note={note}
      >
        {pricedFor.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="mr-1 text-sm text-muted-foreground">Priced for</span>
            {pricedFor.map((chip) => (
              <span key={chip} className="rounded-full border border-border bg-card px-3 py-1.5 text-sm font-medium">
                {chip}
              </span>
            ))}
          </div>
        )}
      </ProposalMasthead>

      <div className="mt-12">
        {choosing && (
          <ThreadSection
            id="choose"
            number={numberOf('choose')}
            title="Choose your package"
            state={stateOf('choose')}
            wide
            picked={
              chosen ? (
                <>
                  <span className="font-semibold text-foreground">{tierName}</span> · {formatZAR(monthly)}
                </>
              ) : null
            }
          >
            <p className="mt-1.5 max-w-[56ch] text-base leading-relaxed text-muted-foreground">{PACKAGES_COPY.why}</p>
            <PackageCards
              options={options.map((o) => o.option)}
              chosenSlug={tierSlug}
              ticks={ticks}
              services={services}
              staffIssued={staffIssued}
              previousMonthly={renewal?.previousMonthly ?? null}
              onChoose={choose}
            />
            <PackageCompare
              tiers={options.map((o) => o.option.tier_slug)}
              prices={Object.fromEntries(options.map((o) => [o.option.tier_slug, cardPrice(o.option, ticks)]))}
              services={services}
              chosenSlug={tierSlug}
              onChoose={choose}
            />
            {chosen === null && (
              <p className="mt-4 text-sm text-muted-foreground">Choose a package to see your proposal and sign.</p>
            )}
          </ThreadSection>
        )}

        {sections[1]!.shown && (
          <ThreadSection
            id="extras"
            number={numberOf('extras')}
            title="Optional extras"
            state={stateOf('extras')}
            unfold={justOpened === 'extras'}
            glide={glideOnOpen}
          >
            <ProposalExtras
              option={option}
              extras={extras}
              fixedSlugs={fixed}
              tierName={tierName}
              ticks={ticks}
              monthly={monthly}
              onTicks={setTicks}
            />
            {effective === 'extras' && (
              <div className="mt-6">
                <Button size="lg" className="gap-2" onClick={() => open('proposal')}>
                  {chosenAddons.some((t) => !fixed.has(parseAddonToken(t).slug))
                    ? 'Show my proposal'
                    : 'No extras, show my proposal'}
                  <ArrowDown className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            )}
          </ThreadSection>
        )}

        {signOpen && (
          <>
            <ThreadSection
              id="proposal"
              number={numberOf('proposal')}
              title="Your proposal"
              state={stateOf('proposal')}
              unfold={justOpened === 'proposal'}
              glide={glideOnOpen}
            >
              <div ref={proposalRef}>
                <p className="mb-4 mt-1 text-base text-muted-foreground">This is what you&rsquo;ll sign.</p>
                <ProposalDocument
                  header={header}
                  tierSlug={option.tier_slug}
                  tierName={tierName}
                  lines={lines}
                  monthly={monthly}
                  inclusions={inclusions}
                  fairUsage={current.fairUsage}
                  outOfScope={outOfScope}
                  firstPayment={firstPayment}
                  renewalStart={renewal?.startDate ?? null}
                />
              </div>
            </ThreadSection>

            <ThreadSection id="sign" number={numberOf('sign')} title="Sign" state="now" unfold={justOpened === 'proposal'} glide={false}>
              <div ref={signRef} id="sign" className="mt-4">
                <ProposalSignForm
                  token={token}
                  defaultName={defaultName}
                  businessName={header.businessName}
                  tierSlug={selection!.tierSlug}
                  addons={selection!.addons}
                  tierName={tierName}
                  monthly={monthly}
                />
              </div>
            </ThreadSection>
          </>
        )}
      </div>

      {choosing && signOpen && (
        <div className="proposal-pill" data-show={showPill} aria-hidden={!showPill}>
          <div className="flex items-center gap-3 whitespace-nowrap rounded-full border border-border bg-card/95 py-2 pl-5 pr-2 text-sm shadow-[0_18px_40px_-16px_#0f172a66] backdrop-blur">
            <span className="text-muted-foreground">{tierName}</span>
            <CountUpZAR amount={monthly} className="text-base font-semibold tabular-nums" />
            <span className="text-muted-foreground">a month</span>
            <Button
              size="sm"
              className="gap-1.5 rounded-full"
              tabIndex={showPill ? 0 : -1}
              onClick={() => glideToSection(signRef.current)}
            >
              <PenLine className="h-3.5 w-3.5" aria-hidden />
              Sign
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
