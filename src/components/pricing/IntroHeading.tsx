import { CalculatorProgress } from './CalculatorProgress';

/**
 * The top of the first two pages, as on the live site (Zjak, 2026-12-31): a
 * centred heading and the progress bar. It stays mounted between the two, so
 * the bar glides; the new h1 takes focus after a move (lib/stepFocus.ts).
 */
export function IntroHeading({ heading, intro, progress }: { heading: string; intro: string; progress: number }) {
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
        <p className="mt-2 text-sm text-muted-foreground">{intro}</p>
      </div>
      <CalculatorProgress value={progress} />
    </>
  );
}
