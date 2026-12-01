import Link from 'next/link';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  RENEWAL_SIGNED_CLOSING,
  SIGNED_COPY_ON_ITS_WAY,
  SIGNED_NEXT_STEPS,
  SIGNED_NOT_YOU_PAGE,
} from '@/lib/email/messages.mjs';
import { ScrollToTopOnMount } from '@/components/proposal/ScrollToTopOnMount';

// The signed moment: what the client sees on the signed proposal link
// (proposal/[token]), including right after signing (ProposalSignForm
// refreshes the page). Server-rendered, so it shows final at first paint.
//
// Every screen ends with one clear next step (proposal-journey §5, Zjak
// 2026-11-30): the four numbered steps, worded by Zjak, then one filled button
// to the onboarding checklist. The homepage "Handing over" card came off
// (Zjak, 2026-11-30): one next step, and its payroll line does not apply to
// every client. The steps are shared with the signed email (messages.mjs), so
// the page and the email never disagree.
//
// On paper, like the proposal it closes (design review G2, Zjak 2026-10-26).
// One icon only, the tick ("too many icons").
//
// The PDF is not offered on the page: a signed link stays valid, so a leaked
// link must not expose the document (proposal/[token] keeps that view
// minimal). It goes to the client by email (decision 3).

export function SignedMoment({
  title,
  detail,
  deliveryPending = false,
  renewalSteps,
}: {
  title: string;
  /** "Signed by … on …", when known. */
  detail?: string | null;
  /** The signed email has not been accepted yet (signed_email_sent_at is null). */
  deliveryPending?: boolean;
  /** A signed renewal: its own steps and no checklist button (PR 6 F5). */
  renewalSteps?: readonly string[];
}) {
  const steps = renewalSteps ?? SIGNED_NEXT_STEPS;
  return (
    <div
      className="document-paper mx-auto max-w-2xl overflow-hidden rounded-2xl border border-border p-6 sm:p-8 lg:p-10"
    >
      <ScrollToTopOnMount />
      <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Check className="h-6 w-6" aria-hidden />
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {detail && <p className="mt-1 text-sm text-muted-foreground">{detail}</p>}

      <h2 className="mt-6 text-base font-semibold">What happens next</h2>
      <ol className="mt-3 space-y-3">
        {/* Step 1 says "in your inbox" only once the signed email was accepted. */}
        {(deliveryPending ? [SIGNED_COPY_ON_ITS_WAY, ...steps.slice(1)] : steps).map((step, i) => (
          <li key={step} className="flex gap-3 text-base leading-relaxed">
            <span
              aria-hidden
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
            >
              {i + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>

      {/* A renewal has nothing left to do (PR 6 N1, Zjak 2026-12-01). */}
      {renewalSteps && <p className="mt-6 text-base font-medium">{RENEWAL_SIGNED_CLOSING}</p>}
      {!renewalSteps && (
        <Button
          nativeButton={false}
          render={<Link href="/resources/onboarding-checklist" />}
          size="lg"
          className="mt-6 w-full sm:w-auto"
        >
          Start gathering what we&rsquo;ll need
        </Button>
      )}

      <p className="mt-6 border-t border-border pt-4 text-sm leading-relaxed text-muted-foreground">
        {SIGNED_NOT_YOU_PAGE}
      </p>
    </div>
  );
}
