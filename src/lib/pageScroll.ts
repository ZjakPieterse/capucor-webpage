import type Lenis from 'lenis';

// The page's Lenis instance (SmoothScroll.tsx), when smooth scrolling is on.
let lenis: Lenis | null = null;

export function setPageScroller(instance: Lenis | null) {
  lenis = instance;
}

/**
 * Jumps the page to the top at once. Use this, not window.scrollTo: while
 * Lenis is still easing a wheel scroll it ignores a native scroll and carries
 * on to its old target, so a new calculator step opened mid-glide landed
 * hundreds of pixels down the page (Zjak, 2026-10-27: "it keeps jumping").
 */
export function jumpToTop() {
  if (typeof window === 'undefined') return;
  lenis?.scrollTo(0, { immediate: true, force: true });
  // Lenis does nothing when it believes the page is already at the top, which
  // it can after a scroll it didn't make (keyboard, scrollbar), so set it too.
  window.scrollTo({ top: 0, behavior: 'instant' });
}

/** Glides the page to a scroll position in px. Same reason as jumpToTop. */
export function glideToY(top: number) {
  if (typeof window === 'undefined') return;
  if (lenis) lenis.scrollTo(top, { force: true });
  else window.scrollTo({ top, behavior: 'smooth' });
}
