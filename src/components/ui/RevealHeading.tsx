import { cn } from '@/lib/utils';

interface RevealHeadingProps {
  text: string;
  className?: string;
  /** Words from this index on are set in the soft (muted) tone: a two-tone statement. */
  softFrom?: number;
  softClassName?: string;
}

/**
 * A section `<h2>` that fades and lifts in as one piece as it scrolls in
 * (`.heading-type` in globals.css, armed by `RevealObserver`). Server-rendered:
 * the text is final in the HTML and visible without JavaScript or under
 * reduced motion.
 *
 * ⚠️ Replaced the letter-by-letter type-in (Zjak, 2026-12-12): ~190 blurred
 * letters each became their own GPU layer, and a fresh browser froze for up to
 * 850 ms the first time they came on screen, which Lenis turned into a visible
 * jump. Transform and opacity on the whole heading only; no per-letter spans,
 * no `filter`.
 */
export function RevealHeading({ text, className, softFrom, softClassName }: RevealHeadingProps) {
  if (softFrom === undefined) {
    return <h2 className={cn('heading-type', className)}>{text}</h2>;
  }
  const words = text.split(' ');
  return (
    <h2 className={cn('heading-type', className)}>
      {words.slice(0, softFrom).join(' ')}{' '}
      <span className={softClassName}>{words.slice(softFrom).join(' ')}</span>
    </h2>
  );
}
