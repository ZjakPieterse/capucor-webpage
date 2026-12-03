"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import { Check } from "lucide-react";
import s from "./BusinessReviewCard.module.css";

// ── The month that builds your Business Review (proof of concept) ───────────────
// Direction A, chosen by Zjak 2026-12-03: the monthly rhythm (our first
// differentiator) and the real tools we work in, shown as the "how", with the
// Business Review as the result. Left: how the month ran, source by source.
// Right: the review pack in two tabs (Your numbers · What to do next). It is the
// pack we send, not an app clients log into. Example figures only.
//
// Tool claims describe what the tool does (Xero syncs bank feeds daily, Dext
// reads slips on arrival), not a service-level promise of ours. No date is
// given for the close or the review: the internal 15th target is not a promise.
//
// Everything is final in the server HTML. JS adds: one play-through of the month
// when the card comes into view (motion allowed only), tab switching, and a
// gentle desktop-only auto-advance that pauses on hover and stops for good on a
// click or key. Fixed heights from `sm` up, so nothing moves the page.

const NBSP = " ";
const r = (t: string) => t.replace(/ /g, NBSP);

type Source = { logo: string; ratio: string; name: string; h?: number } | { text: string };
const XERO: Source = { logo: "/logos/tools/xero.svg", ratio: "79 / 22", name: "Xero" };
const DEXT: Source = { logo: "/logos/tools/dext.svg", ratio: "620 / 384", name: "Dext", h: 18 };
const SIMPLEPAY: Source = { logo: "/logos/tools/simplepay.png", ratio: "203 / 58", name: "SimplePay" };
const EFILING: Source = { text: "SARS eFiling" };

const MONTH: { when: string; what: string; src: Source }[] = [
  { when: "Daily", what: "Bank feeds synced", src: XERO },
  { when: "On arrival", what: "Slips and invoices read", src: DEXT },
  { when: "7 Nov · October payroll", what: "EMP201 filed", src: EFILING },
  { when: "24 Nov · September–October", what: "VAT201 filed", src: EFILING },
  { when: "25 Nov · 14 payslips sent", what: "Payroll run", src: SIMPLEPAY },
  { when: "Month end · reconciled", what: "Books closed", src: XERO },
];

const TABS = [
  { id: "numbers", label: "Your numbers" },
  { id: "next", label: "What to do next" },
] as const;

const KPIS = [
  { label: "Revenue", value: r("R 1.24m"), note: "▲ 8% on October", tone: "up" },
  { label: "Gross profit", value: "31%", note: "▼ 2 points", tone: "warn" },
  { label: "Net profit", value: r("R 96 400"), note: "8% of revenue", tone: "" },
  { label: "Cash in the bank", value: r("R 1.68m"), note: "at 30 November", tone: "" },
  { label: "Owed to you", value: r("R 212 400"), note: `${r("R 86 400")} over 45 days`, tone: "warn" },
] as const;

const REVENUE = [
  { m: "Jun", v: 1.02 },
  { m: "Jul", v: 0.96 },
  { m: "Aug", v: 1.1 },
  { m: "Sep", v: 1.08 },
  { m: "Oct", v: 1.15 },
  { m: "Nov", v: 1.24 },
];
const MAX = 1.4;
const HOLD_MS = 6000;

function SourceMark({ src }: { src: Source }) {
  if ("text" in src) return <span className={s.srcText}>{src.text}</span>;
  return (
    <span
      role="img"
      aria-label={src.name}
      className={`logo-mark ${s.srcLogo}`}
      style={{ "--logo": `url(${src.logo})`, aspectRatio: src.ratio, height: src.h } as CSSProperties}
    />
  );
}

export function BusinessReviewCard() {
  const [cur, setCur] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [paused, setPaused] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const [play, setPlay] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const figRef = useRef<HTMLElement | null>(null);

  // Play the month once when the card comes into view (motion allowed), and
  // auto-advance the tabs only on desktop-width screens while on screen.
  useEffect(() => {
    const el = figRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const wide = window.matchMedia("(min-width: 640px)").matches;
        if (e.isIntersecting && !calm) setPlay(true);
        setOnScreen(e.isIntersecting && wide && !calm);
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const running = !stopped && !paused && onScreen;
  useEffect(() => {
    if (!running) return;
    const t = window.setTimeout(() => setCur((c) => (c + 1) % TABS.length), HOLD_MS);
    return () => window.clearTimeout(t);
  }, [running, cur]);

  const choose = useCallback((i: number, focus = false) => {
    setStopped(true);
    setCur(i);
    if (focus) tabRefs.current[i]?.focus();
  }, []);

  const onKey = (e: React.KeyboardEvent) => {
    const n = TABS.length;
    const map: Record<string, number> = {
      ArrowRight: (cur + 1) % n,
      ArrowLeft: (cur - 1 + n) % n,
      Home: 0,
      End: n - 1,
    };
    if (e.key in map) {
      e.preventDefault();
      choose(map[e.key], true);
    }
  };

  return (
    <figure
      ref={figRef}
      className={s.review}
      aria-label="Example: how a building contractor's November ran with us, and the Business Review it produced. Example figures."
    >
      <div
        className={`${s.card} ${play ? s.play : ""}`}
        onPointerEnter={() => setPaused(true)}
        onPointerLeave={() => setPaused(false)}
      >
        <header className={s.head}>
          <div className={s.title}>
            <Image
              src="/brand/capucor-logo-on-light.png"
              alt=""
              width={1208}
              height={265}
              className={s.logo}
            />
            <div>
              <b>Business Review · November 2026</b>
              <span>Building contractor · 14 staff · reviewed by your senior accountant</span>
            </div>
          </div>
          <span className={s.pdf}>
            <i>PDF</i> Example figures
          </span>
        </header>

        <div className={s.layout}>
          {/* How the month ran: the rhythm and the tools, as the "how" */}
          <section className={s.rail} aria-labelledby="br-month">
            <p id="br-month" className={s.railHead}>
              How your November ran
            </p>
            <ol className={s.steps}>
              {MONTH.map((m, i) => (
                <li key={m.what} style={{ "--i": i } as CSSProperties}>
                  <span className={s.tick} aria-hidden>
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                  <span className={s.stepText}>
                    <b>{m.what}</b>
                    <span>{m.when}</span>
                  </span>
                  <SourceMark src={m.src} />
                </li>
              ))}
              <li className={s.result} style={{ "--i": MONTH.length } as CSSProperties}>
                <span className={s.tick} aria-hidden>
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
                <span className={s.stepText}>
                  <b>Your Business Review</b>
                  <span>Written and checked by your senior accountant</span>
                </span>
              </li>
            </ol>
          </section>

          {/* The review pack */}
          <div className={s.pack}>
            <div className={s.tabs} role="tablist" aria-label="Business Review sections">
              {TABS.map((t, i) => (
                <button
                  key={t.id}
                  ref={(el) => {
                    tabRefs.current[i] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`br-tab-${t.id}`}
                  aria-controls={`br-panel-${t.id}`}
                  aria-selected={cur === i}
                  tabIndex={cur === i ? 0 : -1}
                  onClick={() => choose(i)}
                  onKeyDown={onKey}
                  className={s.tab}
                >
                  {t.label}
                  <i
                    aria-hidden
                    key={cur === i && running ? `run-${cur}` : "still"}
                    className={`${s.prog} ${cur === i && running ? s.progRun : ""}`}
                  />
                </button>
              ))}
            </div>

            <div className={s.body}>
              {/* Your numbers */}
              <section
                role="tabpanel"
                id="br-panel-numbers"
                aria-labelledby="br-tab-numbers"
                hidden={cur !== 0}
                className={`${s.pane} ${s.numbers}`}
              >
                <div className={s.kpis}>
                  {KPIS.map((k) => (
                    <div key={k.label} className={s.kpi}>
                      <span>{k.label}</span>
                      <b>{k.value}</b>
                      <em className={k.tone ? s[k.tone] : undefined}>{k.note}</em>
                    </div>
                  ))}
                </div>
                <div className={s.chartBox}>
                  <div className={s.chartHead}>
                    <b>Revenue, last six months</b>
                    <span>R million</span>
                  </div>
                  <div
                    className={s.chart}
                    role="img"
                    aria-label="Revenue June to November 2026: 1.02, 0.96, 1.10, 1.08, 1.15 and 1.24 million rand."
                  >
                    <div className={s.grid} aria-hidden>
                      {[1.0, 0.5, 0].map((g) => (
                        <span key={g} style={{ bottom: `${(g / MAX) * 100}%` }}>
                          {g.toFixed(1)}
                        </span>
                      ))}
                    </div>
                    <div className={s.bars} aria-hidden>
                      {REVENUE.map((d, i) => {
                        const now = i === REVENUE.length - 1;
                        return (
                          <div key={d.m} className={s.col}>
                            <div className={s.barWrap}>
                              <div
                                className={`${s.bar} ${now ? s.barNow : ""}`}
                                style={{ height: `${(d.v / MAX) * 100}%`, "--i": i } as CSSProperties}
                              >
                                <span className={`${s.val} ${now ? s.valNow : ""}`}>
                                  {r(`R ${d.v.toFixed(2)}m`)}
                                </span>
                              </div>
                            </div>
                            <span className={s.month}>{d.m}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>

              {/* What to do next: the written review */}
              <section
                role="tabpanel"
                id="br-panel-next"
                aria-labelledby="br-tab-next"
                hidden={cur !== 1}
                className={`${s.pane} ${s.next}`}
              >
                <blockquote className={s.note}>
                  November was a strong month: revenue is up and cash is healthy. The one thing to
                  fix is collections, before the December slowdown.
                </blockquote>
                <div className={s.cols}>
                  <div className={`${s.rc} ${s.good}`}>
                    <h4>Going well</h4>
                    <p>Revenue is up 8% on October, and the second crew covered its costs in its third month.</p>
                  </div>
                  <div className={`${s.rc} ${s.att}`}>
                    <h4>Needs attention</h4>
                    <p>
                      One customer owes {r("R 86 400")}, now 47 days overdue. Timber prices took 2
                      points off gross profit.
                    </p>
                  </div>
                  <div className={`${s.rc} ${s.todo}`}>
                    <h4>What to do next</h4>
                    <ol>
                      <li>Follow up the overdue {r("R 86 400")} this week.</li>
                      <li>Build the timber increase into new quotes.</li>
                      <li>Set aside {r("R 38 000")} for provisional tax, due end February.</li>
                    </ol>
                  </div>
                </div>
                <p className={s.sign}>
                  Your senior accountant · If you&apos;d like to talk it through, you can ask for a call.
                </p>
              </section>
            </div>
          </div>
        </div>
      </div>
      <figcaption className={s.caption}>
        Example figures. Your Business Review arrives every month on Pro and Premium, every quarter
        on Basic.
      </figcaption>
    </figure>
  );
}
