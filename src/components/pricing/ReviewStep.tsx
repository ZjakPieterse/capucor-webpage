'use client';

import { ArrowLeft, Check, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ProposalSummary } from './ProposalSummary';
import {
  AFTER_YOU_SIGN,
  AFTER_YOU_SIGN_PAYROLL,
  REVIEW_GET_PROPOSAL,
  REVIEW_PRIOR_MONTHS_INCLUDED,
} from '@/config/calculatorCopy';
import { PAYROLL_ONLY_TIER } from '@/config/tiers';
import { ALLOWANCE_CHANGE_NOTE } from '@/config/serviceScope';
import type { Bracket, BracketValue, Service, Tier } from '@/types';

interface ReviewStepProps {
  services: Service[];
  brackets: Bracket[];
  tiers: Tier[];
  selectedServices: Set<string>;
  selectedBrackets: Record<string, BracketValue>;
  selectedTier: string;
  selectedAddons: string[];
  /** What the package includes, listed under the summary (reviewInclusions). */
  inclusions?: { heading: string; items: string[] };
  onBack: () => void;
  /** Opens the "Get your proposal" form. */
  onGetProposal: () => void;
}

// One path (Zjak, 2026-12-01): every package, Premium included, ends in
// "Email me my proposal". The visitor chooses a package and signs from the
// email, so the link only ever reaches someone who can read that inbox.
export function ReviewStep({
  services,
  brackets,
  tiers,
  selectedServices,
  selectedBrackets,
  selectedTier,
  selectedAddons,
  inclusions,
  onBack,
  onGetProposal,
}: ReviewStepProps) {
  // Payroll only is one package, so its lines don't promise a choice.
  const payrollOnly = selectedTier === PAYROLL_ONLY_TIER;
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h2 tabIndex={-1} data-step-heading className="text-xl sm:text-2xl font-semibold mb-1.5 outline-none">Review your subscription</h2>
        <p className="text-sm text-muted-foreground">{REVIEW_GET_PROPOSAL.lead}</p>
      </div>

      <ProposalSummary
        services={services}
        brackets={brackets}
        tiers={tiers}
        selectedServices={[...selectedServices]}
        selectedBrackets={selectedBrackets}
        tierSlug={selectedTier}
        selectedAddons={selectedAddons}
        splitCore
      />

      <div className="rounded-2xl border border-primary/30 bg-primary/[0.06] p-4 flex flex-col gap-3">
        <div>
          <p className="font-semibold text-sm">{REVIEW_GET_PROPOSAL.title}</p>
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{payrollOnly ? REVIEW_GET_PROPOSAL.payrollBody : REVIEW_GET_PROPOSAL.body}</p>
        </div>
        <Button size="lg" onClick={onGetProposal} className="gap-2 cta-armed sm:self-start">
          <Mail className="h-4 w-4" />
          {REVIEW_GET_PROPOSAL.action}
        </Button>
      </div>

      {/* The band note sits right under the action (Zjak, 2026-10-14). */}
      <p className="-mt-3 text-center text-xs text-muted-foreground leading-relaxed">
        {ALLOWANCE_CHANGE_NOTE}
      </p>

      {/* Below the decision: price and action first, the list backs them up
          (design review F1/F2, Zjak 2026-10-25). */}
      {inclusions && (
        <div className="rounded-2xl border border-border bg-card/40 p-4">
          <p className="font-semibold text-sm">{inclusions.heading}</p>
          <ul className="mt-2 space-y-1.5">
            {[...inclusions.items, REVIEW_PRIOR_MONTHS_INCLUDED].map((item) => (
              <li key={item} className="flex items-start gap-2 text-sm">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-2xl border border-border bg-card/40 p-4">
        <p className="font-semibold text-sm">What happens next</p>
        <ol className="mt-2 space-y-1.5 text-xs text-muted-foreground leading-relaxed list-decimal pl-4">
          {(payrollOnly ? AFTER_YOU_SIGN_PAYROLL : AFTER_YOU_SIGN).map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </div>

      <div className="flex justify-start pt-2">
        <Button variant="outline" size="lg" onClick={onBack}>
          <ArrowLeft aria-hidden /> Back
        </Button>
      </div>
    </div>
  );
}
