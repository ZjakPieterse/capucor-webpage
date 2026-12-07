"use client";

import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import type { NinetyDayCard } from "@/components/landing/FirstNinetyDays";

// The first 90 days as a journey you scroll through (owner, 7 Dec 2026).
//
// Desktop (≥1024 × 700, motion allowed): the journey starts as the stage
// comes into view and the stage then pins while you scroll; a line runs from
// day 0 to day 90, a flag pops up as it reaches day 30, 60 and 90, each stage
// slides in from the right as the line reaches it, and its milestones tick off
// one by one. Phones and short screens: a vertical line fills as you read, and each
// milestone ticks as it passes the reading line. The three stages line up
// row by row (subgrid), like the package cards.
//
// Content is final in the server HTML: nothing hides until this component
// arms itself, and reduced motion never arms it (everything shows, ticked).
// Motion is transform and opacity only; state is set as data attributes from
// one rAF-throttled scroll handler, so React never re-renders on scroll.

const DAYS = ["Days 1–30", "Days 31–60", "Days 61–90"];
const HOLD = 0.82; // the finished state holds for the last 18 % of the pin
// Where along its own segment (0 to 1) each of a stage's milestones ticks:
// spread over the middle of the line, so the stage settles in first and the
// Day flag pops only after its last tick.
const tickAt = (j: number, n: number) => (n <= 1 ? 0.5 : 0.2 + (0.6 * j) / (n - 1));

export function NinetyDayJourney({ phases }: { phases: NinetyDayCard[] }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const stage = root.querySelector<HTMLElement>(".n90-stage")!;
    const head = root.querySelector<HTMLElement>(".n90-head");
    const fills = Array.from(root.querySelectorAll<HTMLElement>(".n90-seg > i"));
    const vfill = root.querySelector<HTMLElement>(".n90-vrail > i");
    const phaseEls = Array.from(root.querySelectorAll<HTMLElement>(".n90-phase"));
    const segs = Array.from(root.querySelectorAll<HTMLElement>(".n90-seg"));
    const itemsBy = phaseEls.map((p) => Array.from(p.querySelectorAll<HTMLElement>(".n90-item")));

    root.dataset.armed = "";
    let raf = 0;

    const set = (el: HTMLElement, key: string, on: boolean) => {
      if (on) el.dataset[key] = "";
      else delete el.dataset[key];
    };

    const update = () => {
      raf = 0;
      root.style.setProperty("--stage-h", `${stage.offsetHeight}px`);
      const pinned = getComputedStyle(stage).position === "sticky";
      const vh = window.innerHeight;

      if (pinned) {
        // Stage 1 slides in as it comes into view; the line and its ticks
        // start once the stage reaches the middle of the screen, so every
        // tick happens where the visitor can see it, and stage 1 is under
        // way before the pin.
        const rect = root.getBoundingClientRect();
        const top = parseFloat(getComputedStyle(stage).top) || 0;
        const start = vh * 0.5;
        const entered = rect.top < vh * 0.85;
        const total = Math.max(1, start - top + root.offsetHeight - stage.offsetHeight);
        const p = Math.min(1, Math.max(0, (start - rect.top) / total / HOLD));

        phaseEls.forEach((el, i) => {
          // f: how far the line has travelled along this stage's segment.
          const f = Math.min(1, Math.max(0, p * 3 - i));
          set(el, "shown", i === 0 ? entered : f > 0);
          const items = itemsBy[i]!;
          items.forEach((it, j) => set(it, "done", f >= tickAt(j, items.length)));
          set(el, "complete", f >= 1);
          fills[i]?.style.setProperty("transform", `scaleX(${f})`);
          if (segs[i]) set(segs[i]!, "reached", f >= 1);
        });

        // The marker rides the line across the three segments (gaps skipped).
        if (head && segs.length === 3) {
          const i = Math.min(2, Math.floor(p * 3));
          const f = Math.min(1, p * 3 - i);
          const s = segs[i]!;
          const base = segs[0]!.offsetLeft;
          head.style.transform = `translateX(${s.offsetLeft - base + f * s.offsetWidth}px)`;
          set(head, "shown", entered);
        }
      } else {
        const line = vh * 0.7;
        phaseEls.forEach((el, i) => {
          set(el, "shown", el.getBoundingClientRect().top < vh * 0.88);
          const items = itemsBy[i]!;
          items.forEach((it) => set(it, "done", it.getBoundingClientRect().top < line));
          set(el, "complete", items.every((it) => it.dataset.done !== undefined));
        });
        if (vfill) {
          const r = vfill.parentElement!.getBoundingClientRect();
          const f = Math.min(1, Math.max(0, (line - r.top) / r.height));
          vfill.style.transform = `scaleY(${f})`;
        }
      }
    };

    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
      delete root.dataset.armed;
    };
  }, []);

  return (
    <div ref={rootRef} className="n90-journey">
      <div className="n90-stage">
        {/* Desktop: the 90-day line, one segment per stage. */}
        <div aria-hidden className="n90-rail">
          {phases.map((_, i) => (
            <div key={i} className="n90-seg">
              <i />
              <span className="n90-flag">Day {(i + 1) * 30}</span>
            </div>
          ))}
          <div className="n90-head">
            <span className="n90-head-dot" />
          </div>
        </div>

        <div className="n90-body-wrap">
          {/* Phones: the same journey as a vertical line. */}
          <div aria-hidden className="n90-vrail">
            <i />
          </div>
          <ol className="n90-phases" aria-label="Your first 90 days">
            {phases.map(({ icon, ...phase }, i) => (
              <li key={phase.title} className="n90-phase">
                <p className="n90-day">
                  <span aria-hidden className="n90-dot" />
                  {DAYS[i]}
                </p>
                <h3 className="n90-title">
                  {icon}
                  {phase.title}
                </h3>
                <p className="n90-text">{phase.body}</p>
                <p className="n90-yours">
                  <b>Your part</b>
                  {phase.yours}
                </p>
                <div className="n90-done">
                  <p className="n90-done-title">
                    {phase.listTitle}
                    <span aria-hidden className="n90-done-badge">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  </p>
                  <ul>
                    {phase.items.map((item) => (
                      <li key={item} className="n90-item">
                        <span aria-hidden className="n90-tick">
                          <Check className="h-3 w-3" strokeWidth={3} />
                        </span>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
