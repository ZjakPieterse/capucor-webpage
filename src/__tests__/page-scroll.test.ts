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
  it('jumpToTop goes through Lenis, immediately and forced', () => {
    const native = stubWindow();
    const scrollTo = vi.fn();
    setPageScroller({ scrollTo } as unknown as Lenis);
    jumpToTop();
    expect(scrollTo).toHaveBeenCalledWith(0, { immediate: true, force: true });
    expect(native).not.toHaveBeenCalled();
  });

  it('jumpToTop falls back to the window without Lenis (reduced motion)', () => {
    const native = stubWindow();
    jumpToTop();
    expect(native).toHaveBeenCalledWith({ top: 0, behavior: 'auto' });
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
