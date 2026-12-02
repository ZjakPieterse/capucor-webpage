import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  RENEWAL_SIGNED_CLOSING,
  SIGNED_COPY_ON_ITS_WAY,
  SIGNED_NEXT_STEPS,
  SIGNED_NOT_YOU_PAGE,
} from '@/lib/email/messages.mjs';
import { SignedScrollToTop } from '@/components/proposal/SignedScrollToTop';

// The signed moment: what the client sees on the signed proposal link
// (proposal/[token]), including right after signing (ProposalSignForm
// refreshes the page). Server-rendered, so it shows final at first paint.
//
// Every screen ends with one clear next step (proposal-journey §5, Zjak
// 2026-11-30): the four numbered steps, worded by Zjak, then one filled button
// to the onboarding checklist. The steps are shared with the signed email
// (messages.mjs), so the page and the email never disagree.
//
// In the redesign's light look (Zjak, 2026-12-02): a drawn seal, the live
// title and steps on the page. No package, fee or document (decision 6): a
// signed link stays valid, so a leaked link must not expose them; the signed
// email carries the recap and the PDF (decision 3).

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
    <div className="mx-auto max-w-[640px]">
      <SignedScrollToTop />
      <svg viewBox="0 0 100 100" aria-hidden className="proposal-seal h-24 w-24 text-primary">
        <circle className="ring" cx="50" cy="50" r="47" fill="none" stroke="currentColor" strokeWidth="2" />
        <path
          className="tick"
          d="M36 51l9 9 19-20"
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <h1 className="mt-7 text-[32px] font-semibold leading-tight tracking-tight sm:text-[44px]">{title}</h1>
      {detail && <p className="mt-2 text-base text-muted-foreground">{detail}</p>}

      <h2 className="mt-8 text-lg font-semibold">What happens next</h2>
      <ol className="mt-5">
        {/* Step 1 says "in your inbox" only once the signed email was accepted. */}
        {(deliveryPending ? [SIGNED_COPY_ON_ITS_WAY, ...steps.slice(1)] : steps).map((step, i, all) => (
          <li key={step} className="relative flex gap-4 pb-6 text-base leading-relaxed">
            {i < all.length - 1 && (
              <span aria-hidden className="absolute bottom-0 left-[14px] top-[30px] w-0.5 bg-[var(--track)]" />
            )}
            <span
              aria-hidden
              className={
                i === 0
                  ? 'relative z-[1] flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-primary text-[13px] font-semibold text-primary-foreground'
                  : 'relative z-[1] flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-[var(--track)] text-[13px] font-semibold'
              }
            >
              {i + 1}
            </span>
            <span className="pt-0.5">{step}</span>
          </li>
        ))}
      </ol>

      {/* A renewal has nothing left to do (PR 6 N1, Zjak 2026-12-01). */}
      {renewalSteps && <p className="mt-2 text-base font-medium">{RENEWAL_SIGNED_CLOSING}</p>}
      {!renewalSteps && (
        <Button
          nativeButton={false}
          render={<Link href="/resources/onboarding-checklist" />}
          size="lg"
          className="mt-2 h-[50px] w-full gap-2 rounded-[14px] sm:w-auto"
        >
          Start gathering what we&rsquo;ll need
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Button>
      )}

      <p className="mt-8 border-t border-border pt-5 text-sm leading-relaxed text-muted-foreground">{SIGNED_NOT_YOU_PAGE}</p>
    </div>
  );
}
