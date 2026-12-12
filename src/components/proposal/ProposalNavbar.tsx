import Image from 'next/image';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

// The proposal navbar (separate screens, decision item 2, Zjak 2026-12-12):
// from the first second, on every screen and the signed page. The Capucor
// mark far left; the steps on the page's centre line from md (a grid with
// equal sides, Zjak 2026-12-12; auto margins on phones); "Valid until …" on the
// right on desktop; a progress line under it. Earlier steps are links back;
// later ones are reached with the main button, so Review always comes before
// Accept and sign.
export function ProposalNavbar({
  labels,
  current,
  signed = false,
  validUntil = null,
  onGo,
}: {
  labels: string[];
  /** The index of the screen in hand. */
  current: number;
  /** The signed page: every step done, "Signed" on the right. */
  signed?: boolean;
  /** "19 December 2026", shown on desktop. */
  validUntil?: string | null;
  /** Go back to an earlier step. */
  onGo?: (index: number) => void;
}) {
  const progress = signed ? 100 : ((current + 1) / labels.length) * 100;
  return (
    <header className="proposal-topbar">
      {/* From md, three columns with equal sides, so the steps sit on the
          page's centre line, the same line as the content column below. */}
      <div className="mx-auto flex max-w-[1200px] items-center gap-3.5 px-4 py-2.5 sm:gap-5 sm:px-7 sm:py-3 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,620px)_minmax(0,1fr)]">
        <Image
          src="/brand/capucor-mark.png"
          alt="Capucor"
          width={30}
          height={30}
          className="h-[26px] w-[26px] shrink-0 sm:h-[30px] sm:w-[30px]"
          priority
        />
        <nav aria-label="Proposal steps" className="mx-auto flex min-w-0 flex-[0_1_620px] items-center gap-1 sm:gap-2.5 md:mx-0 md:w-full">
          {labels.map((label, i) => {
            const done = signed || i < current;
            const now = !signed && i === current;
            const canGo = !signed && i < current && !!onGo;
            return (
              <span key={label} className="contents">
                {i > 0 && (
                  <span
                    aria-hidden
                    className={cn('proposal-step-line', (signed || i <= current) && 'is-done')}
                  />
                )}
                <button
                  type="button"
                  className={cn('proposal-step', done && 'is-done', now && 'is-now')}
                  aria-current={now ? 'step' : undefined}
                  disabled={!canGo}
                  onClick={canGo ? () => onGo(i) : undefined}
                >
                  <span className="proposal-step-dot">
                    {done ? <Check className="h-3 w-3" strokeWidth={3.4} aria-hidden /> : i + 1}
                  </span>
                  <span className={cn('proposal-step-label', now && 'is-now')}>
                    {label}
                    {done && <span className="sr-only"> (done)</span>}
                  </span>
                </button>
              </span>
            );
          })}
        </nav>
        <span className="hidden shrink-0 items-center gap-1.5 justify-self-end whitespace-nowrap text-[13px] text-muted-foreground md:inline-flex">
          {signed ? (
            <>
              <Check className="h-3.5 w-3.5 text-primary" strokeWidth={3} aria-hidden />
              Signed
            </>
          ) : validUntil ? (
            <>Valid until {validUntil}</>
          ) : null}
        </span>
      </div>
      <div className="proposal-progress" aria-hidden>
        <i style={{ width: `${progress}%` }} />
      </div>
    </header>
  );
}
