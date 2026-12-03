"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Check, Clock } from "lucide-react";
import s from "./BusinessReviewCard.module.css";

// ── The Business Review, as a card you can click through (proof of concept) ─────
// It is the pack we send, not an app clients log into (we offer no client
// dashboard). Three tabs, agreed with Zjak 2026-12-03: Your numbers · SARS and
// payroll · What to do next. Example figures only, labelled as such.
//
// Everything renders in the server HTML, final: the first tab is selected and
// its numbers and bars are in place before any JS runs. JS only adds tab
// switching and a gentle auto-advance (desktop only, never under reduced
// motion): it pauses while the pointer is on the card and stops for good on a
// click or a key. The body has a fixed height from `sm` up, so switching tabs
// never moves the page.

const NBSP = " ";
const r = (t: string) => t.replace(/ /g, NBSP);

const TABS = [
  { id: "numbers", label: "Your numbers" },
  { id: "sars", label: "SARS and payroll" },
  { id: "next", label: "What to do next" },
] as const;

const KPIS = [
  { label: "Revenue", value: r("R 1.24m"), note: "▲ 8% on October", tone: "up" },
  { label: "Gross profit", value: "31%", note: "▼ 2 points on October", tone: "warn" },
  { label: "Net profit", value: r("R 96 400"), note: "8% of revenue", tone: "" },
  { label: "Cash in the bank", value: r("R 1.68m"), note: "at 30 November", tone: "" },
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

const FILINGS = [
  { what: "Payslips · November", detail: "14 staff, on payday", status: "Sent 25 Nov", done: true },
  { what: "EMP201 · November", detail: "PAYE, UIF and SDL", status: "Filed 4 Dec", done: true },
  { what: "UIF declaration · November", detail: "uFiling", status: "Submitted 4 Dec", done: true },
  { what: "VAT201 · September–October", detail: "Prepared, checked and filed", status: "Filed 24 Nov", done: true },
  { what: "Provisional tax · second payment", detail: r("R 38 000 to set aside"), status: "Due end February", done: false },
];

const HOLD_MS = 6000;

export function BusinessReviewCard() {
  const [cur, setCur] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [paused, setPaused] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const figRef = useRef<HTMLElement | null>(null);

  // Auto-advance only on desktop-width screens without reduced motion, and only
  // while the card is on screen. A behaviour switch after mount, not a layout
  // one, so it cannot shift the page.
  useEffect(() => {
    const el = figRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        const wide = window.matchMedia("(min-width: 640px)").matches;
        const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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
      aria-label="Example Business Review for a building contractor with 14 staff, November 2026. Example figures."
    >
      <div
        className={s.card}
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
              <div className={`${s.kpi} ${s.kpiWide}`}>
                <span>Owed to you</span>
                <b>{r("R 212 400")}</b>
                <em className={s.warn}>{r("R 86 400")} over 45 days</em>
              </div>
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
                            style={{ height: `${(d.v / MAX) * 100}%`, animationDelay: `${i * 70}ms` }}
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

          {/* SARS and payroll */}
          <section
            role="tabpanel"
            id="br-panel-sars"
            aria-labelledby="br-tab-sars"
            hidden={cur !== 1}
            className={s.pane}
          >
            <ul className={s.filings}>
              {FILINGS.map((f) => (
                <li key={f.what}>
                  <span className={s.what}>
                    <b>{f.what}</b>
                    {f.detail}
                  </span>
                  <span className={`${s.status} ${f.done ? s.ok : s.due}`}>
                    {f.done ? <Check aria-hidden className="h-3.5 w-3.5" /> : <Clock aria-hidden className="h-3.5 w-3.5" />}
                    {f.status}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* What to do next: the written review */}
          <section
            role="tabpanel"
            id="br-panel-next"
            aria-labelledby="br-tab-next"
            hidden={cur !== 2}
            className={`${s.pane} ${s.next}`}
          >
            <blockquote className={s.note}>
              November was a strong month: revenue is up and cash is healthy. The one thing to fix
              is collections, before the December slowdown.
            </blockquote>
            <div className={s.cols}>
              <div className={`${s.rc} ${s.good}`}>
                <h4>Going well</h4>
                <p>Revenue is up 8% on October, and the second crew covered its costs in its third month.</p>
              </div>
              <div className={`${s.rc} ${s.att}`}>
                <h4>Needs attention</h4>
                <p>
                  One customer owes {r("R 86 400")}, now 47 days overdue. Timber prices took 2 points
                  off gross profit.
                </p>
              </div>
              <div className={`${s.rc} ${s.todo}`}>
                <h4>What to do next</h4>
                <ol>
                  <li>Follow up the overdue {r("R 86 400")} this week.</li>
                  <li>Build the timber increase into new quotes.</li>
                  <li>Set aside {r("R 38 000")} for provisional tax.</li>
                </ol>
              </div>
            </div>
            <p className={s.sign}>
              Your senior accountant · If you&apos;d like to talk it through, you can ask for a call.
            </p>
          </section>
        </div>
      </div>
      <figcaption className={s.caption}>
        Example figures. Your Business Review arrives every month on Pro and Premium, every quarter
        on Basic.
      </figcaption>
    </figure>
  );
}
