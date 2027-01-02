// Page scrolls go through Lenis when it runs (pageScroll.ts, 2026-10-27): a
// native scroll mid-glide is ignored by Lenis and the page snaps back.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type Lenis from 'lenis';
import { glideToY, jumpToTop, setPageScroller } from '@/lib/pageScroll';

const stubWindow = () => {
  const scrollTo = vi.fn();
  vi.stubGlobal('window', { scrollTo });
  return scrollTo;
};

afterEach(() => {
  setPageScroller(null);
  vi.unstubAllGlobals();
});

describe('page scroll helpers', () => {
  // Lenis first, so it stops gliding; then the window, because Lenis skips the
  // jump when it wrongly believes the page is already at the top (2027-01-02).
  it('jumpToTop goes through Lenis, immediately and forced, and then sets the window', () => {
    const native = stubWindow();
    const scrollTo = vi.fn();
    setPageScroller({ scrollTo } as unknown as Lenis);
    jumpToTop();
    expect(scrollTo).toHaveBeenCalledWith(0, { immediate: true, force: true });
    expect(native).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
    expect(scrollTo.mock.invocationCallOrder[0]).toBeLessThan(native.mock.invocationCallOrder[0]!);
  });

  it('jumpToTop falls back to the window without Lenis (reduced motion)', () => {
    const native = stubWindow();
    jumpToTop();
    expect(native).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
  });

  it('jumpToTop does nothing on the server', () => {
    expect(() => jumpToTop()).not.toThrow();
  });

  it('glideToY glides to a position through Lenis, else the window', () => {
    const native = vi.fn();
    vi.stubGlobal('window', { scrollTo: native });
    glideToY(520);
    expect(native).toHaveBeenCalledWith({ top: 520, behavior: 'smooth' });
    const scrollTo = vi.fn();
    setPageScroller({ scrollTo } as unknown as Lenis);
    glideToY(520);
    expect(scrollTo).toHaveBeenCalledWith(520, { force: true });
  });
});
