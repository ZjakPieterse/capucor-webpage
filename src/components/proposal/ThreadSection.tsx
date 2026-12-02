'use client';

import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';

/** Glides to an element, or jumps when the visitor prefers reduced motion. */
export function glideToSection(el: HTMLElement | null) {
  if (!el || typeof window === 'undefined') return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const top = el.getBoundingClientRect().top + window.scrollY - 24;
  window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
}

// One numbered section of the choose-and-sign thread (redesign, Zjak
// 2026-12-02). Earlier sections stay open and editable; a newly opened one
// unfolds and the page glides to it. Sections open at first paint show at
// once, so the server-rendered page is final.
export function ThreadSection({
  id,
  number,
  title,
  state,
  picked,
  unfold = false,
  wide = false,
  glide = true,
  children,
}: {
  /** The packages use the page's full width; the rest reads at a document's width. */
  wide?: boolean;
  /** Glide to it when it unfolds (off for a section that opens with the one above). */
  glide?: boolean;
  id: string;
  number: number;
  title: string;
  /** now: the step in hand; done: a later step is open. */
  state: 'now' | 'done';
  /** A short summary beside the heading once chosen (the package and its fee). */
  picked?: React.ReactNode;
  /** Opened by the client just now: unfold, then glide to it. */
  unfold?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(!unfold);
  useEffect(() => {
    if (!unfold) return;
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)));
    const t = glide ? window.setTimeout(() => glideToSection(ref.current), 120) : undefined;
    return () => {
      cancelAnimationFrame(raf);
      if (t) window.clearTimeout(t);
    };
  }, [unfold, glide]);

  return (
    <section ref={ref} id={`sec-${id}`} data-state={state} aria-labelledby={`h-${id}`} className="proposal-sec scroll-mt-6">
      <span className="proposal-node" aria-hidden>
        {state === 'done' ? <Check className="h-4 w-4" strokeWidth={3} /> : number}
      </span>
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h2 id={`h-${id}`} className="text-xl font-semibold leading-snug tracking-tight sm:text-2xl">
          {title}
        </h2>
        {picked && (
          <span className="hidden whitespace-nowrap rounded-full bg-primary/[0.06] px-3 py-1 text-sm text-muted-foreground sm:inline">
            {picked}
          </span>
        )}
      </div>
      {unfold ? (
        <div className="proposal-unfold" data-open={open}>
          <div>
            <div className={wide ? undefined : 'max-w-[720px]'}>{children}</div>
          </div>
        </div>
      ) : (
        <div className={wide ? undefined : 'max-w-[720px]'}>{children}</div>
      )}
    </section>
  );
}
