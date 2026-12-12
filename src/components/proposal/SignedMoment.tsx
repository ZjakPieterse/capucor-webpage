import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  ONBOARDING_BOOKING_URL,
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
// A new client books the onboarding call here, themself (proposal steps item
// 7, copy approved by Zjak 2026-12-12): the booking card with Zjak's photo and
// a button to his Google booking page (a new tab, never a frame), then the
// other next steps and the checklist button. The steps are shared with the
// signed email (messages.mjs), so the page and the email never disagree;
// step 2 (booking) is the card here.
//
// No package, fee or document (redesign decision 6): a signed link stays
// valid, so a leaked link must not expose them; the signed email carries the
// recap and the PDF. A renewal keeps its own steps and books nothing.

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
  // Step 1 says "in your inbox" only once the signed email was accepted. A
  // new client's booking step is the card above the list.
  const shown = (deliveryPending ? [SIGNED_COPY_ON_ITS_WAY, ...steps.slice(1)] : [...steps]).filter(
    (_, i) => renewalSteps || i !== 1,
  );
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

      {!renewalSteps && (
        <section aria-labelledby="book-call" className="proposal-book mt-8">
          <div className="flex items-start gap-4">
            <Image
              src="/team/founder-avatar.jpg"
              alt="Zjak Pieterse"
              width={56}
              height={56}
              className="h-12 w-12 shrink-0 rounded-full object-cover shadow-[0_0_0_3px_var(--card),0_6px_18px_-8px_#0f172a66] sm:h-14 sm:w-14"
            />
            <div>
              <h2 id="book-call" className="text-[22px] font-semibold leading-snug tracking-tight">
                Book your onboarding call
              </h2>
              <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">
                Pick a time that suits you. It&rsquo;s 30 minutes with me, online. We go through your business and what
                we need from you.
              </p>
            </div>
          </div>
          <Button
            nativeButton={false}
            render={<a href={ONBOARDING_BOOKING_URL} target="_blank" rel="noopener noreferrer" />}
            size="lg"
            className="gradient-cta mt-5 h-[50px] w-full gap-2 rounded-[14px] sm:w-auto sm:px-[26px]"
          >
            <span className="relative z-[2] inline-flex items-center gap-2">
              <CalendarDays className="h-4 w-4" aria-hidden />
              Choose a time
              <span className="sr-only"> (opens in a new tab)</span>
            </span>
          </Button>
        </section>
      )}

      <h2 className="mt-9 text-lg font-semibold">What happens next</h2>
      <ol className="mt-5">
        {shown.map((step, i, all) => (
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
        // The second action now: outlined, under the booking button's filled one.
        <Button
          nativeButton={false}
          render={<Link href="/resources/onboarding-checklist" />}
          size="lg"
          variant="outline"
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
