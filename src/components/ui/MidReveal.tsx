"use client";

import { useEffect } from "react";

/**
 * Reveals the elements matching `selector` (inside `scope`) one by one as the
 * visitor scrolls, and leaves them shown. Nothing reveals until the vertical
 * centre of `gate` (if given) reaches the middle of the screen; after that an
 * element is queued once its top passes `line` of the screen height, and the
 * queue releases one element every `gapMs`, so they always arrive one at a
 * time. Sets `data-mid-armed` on the scope and `data-mid-shown` on each
 * element; the hidden "from" frame lives in CSS under the armed scope, so
 * content is visible without JavaScript and under reduced motion (never armed).
 */
export function MidReveal({
  scope,
  selector,
  gate,
  gateAt = 0.5,
  line = 0.8,
  gapMs = 420,
}: {
  scope: string;
  selector: string;
  gate?: string;
  /** The gate opens when its centre is this far down the screen (0.5 = middle). */
  gateAt?: number;
  line?: number;
  gapMs?: number;
}) {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(scope);
    if (!root) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>(selector));
    const gateEl = gate ? root.querySelector<HTMLElement>(gate) : null;
    root.dataset.midArmed = "";

    let open = !gateEl;
    let next = 0; // items reveal strictly in order
    let lastAt = 0;
    let timer = 0;
    let raf = 0;

    const release = () => {
      timer = 0;
      if (next >= items.length) return;
      const el = items[next]!;
      if (el.getBoundingClientRect().top > window.innerHeight * line) return;
      el.dataset.midShown = "";
      next += 1;
      lastAt = performance.now();
      schedule();
    };
    const schedule = () => {
      if (timer || !open || next >= items.length) return;
      const wait = Math.max(0, lastAt + gapMs - performance.now());
      timer = window.setTimeout(release, wait);
    };
    const check = () => {
      raf = 0;
      if (!open && gateEl) {
        const r = gateEl.getBoundingClientRect();
        open = r.top + r.height / 2 <= window.innerHeight * gateAt;
      }
      schedule();
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
    };
  }, [scope, selector, gate, gateAt, line, gapMs]);
  return null;
}
