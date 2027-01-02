import { CalculatorProgress } from './CalculatorProgress';

/**
 * The top of every page (Zjak, 2026-12-31): a centred heading and the progress
 * bar, as wide as the page's own panel. It stays mounted, so the bar glides;
 * the new h1 takes focus after a move (lib/stepFocus.ts).
 */
export function IntroHeading({ heading, intro, progress }: { heading: string; intro?: string; progress: number }) {
  return (
    <>
      <div className="mb-6 text-center">
        <h1
          key={heading}
          tabIndex={-1}
          data-step-heading
          className="text-2xl font-semibold tracking-tight outline-none sm:text-3xl"
        >
          {heading}
        </h1>
        {intro && <p className="mx-auto mt-2 max-w-2xl text-sm text-muted-foreground">{intro}</p>}
      </div>
      <CalculatorProgress value={progress} />
    </>
  );
}
