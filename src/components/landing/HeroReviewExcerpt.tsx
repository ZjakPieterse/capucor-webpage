"use client";

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Paperclip } from 'lucide-react';
import {
  SAMPLE_REVIEW as R,
  REVIEW_DERIVED as D,
  fmtPct,
  fmtRand,
} from '@/config/sampleReview';

// The hero visual: a two-page excerpt of the sample monthly business review,
// with the one question a business
// owner would ask about it. Every word and number is HTML from
// config/sampleReview.ts, so it stays accurate, selectable and readable. It sits
// on the plain page background (the Higgsfield desk photo was removed, Zjak,
// 2026-12-05). Fictional client and figures, labelled on the paper.
//
// Page turning (Zjak, 2026-12-05): page 1 (performance), page 2 (cash and
// actions), then the email the owner gets with it: their question and our
// answer in two lines (it replaced a question card that overlapped the paper,
// so phones and desktop show the same thing). Every DWELL_MS the front page
// lifts away and slides behind while the next comes forward, and it loops. It pauses while the pointer or focus is on it, and
// while it is off-screen or the tab is hidden. Reduced motion: no turning, page 1
// only.
//
// No link to the full review, no page dots and no pause button (Zjak,
// 2026-12-05): the excerpt is illustrative, and a "view the report" link invites
// clients to hold us to that exact report. Hover is the only pause, which falls
// short of WCAG 2.2.2's pause control: a known, accepted trade-off.
// Both pages are in the server HTML in one grid cell, so the box never changes
// size; the back page is `inert` and hidden from screen readers. Animation is
// transform and opacity only (`.hero-review-page` in globals.css).
const DWELL_MS = 5000;

const METRICS = [
  { label: 'Revenue', value: fmtRand(R.november.revenue), change: `+${fmtPct(D.revenueGrowthPct)}%`, tone: 'up' },
  {
    label: 'Gross margin',
    value: `${fmtPct(D.grossMarginNov)}%`,
    change: `−${fmtPct(Math.abs(D.grossMarginChangePts))} pts`,
    tone: 'down',
  },
  { label: 'Operating profit', value: fmtRand(D.operatingProfitNov), change: 'Unchanged', tone: 'flat' },
] as const;

type Pos = 'front' | 'back' | 'arriving' | 'leaving';
type Page = 0 | 1 | 2;
const PAGES = [0, 1, 2] as const;
const PAGE_LABELS = [
  'Illustrative client review, page 1 of 2',
  'Illustrative client review, page 2 of 2',
  'Illustrative email sent with the review',
];

function PaperHead() {
  return (
    <>
      <header className="hero-review-head">
        <Image
          src="/brand/capucor-logo-on-light.png"
          alt="Capucor"
          width={1213}
          height={240}
          className="h-[22px] w-auto"
        />
        <span className="hero-review-tag">Illustrative client review</span>
      </header>
      <div className="hero-review-title-row">
        <p className="hero-review-title">Your monthly business review</p>
        <p className="hero-review-meta">
          {R.clientShort} · {R.period}
        </p>
      </div>
    </>
  );
}

export function PageOne() {
  const next = R.actions.find((a) => a.main)!;
  return (
    <>
      <PaperHead />
      <p className="hero-review-takeaway">More sales. The same profit.</p>
      <dl className="hero-review-metrics">
        {METRICS.map((m) => (
          <div key={m.label}>
            <dt>{m.label}</dt>
            <dd className="hero-review-value">{m.value}</dd>
            <dd className={`hero-review-change hero-review-${m.tone}`}>{m.change}</dd>
          </div>
        ))}
      </dl>
      <p className="hero-review-why">
        Extra installation labour on two jobs pushed direct costs up faster than sales. Higher overheads
        took the rest of the gain.
      </p>
      <div className="hero-review-next">
        <p className="hero-review-next-label">Next step</p>
        <p className="hero-review-next-text">Compare quoted and actual hours on the two affected jobs.</p>
        <p className="hero-review-next-meta">
          {next.owner} · by {next.targetShort}
        </p>
      </div>
      <p className="hero-review-foot">Prepared 5 December · Page 1 of 2</p>
    </>
  );
}

export function PageTwo() {
  return (
    <>
      <PaperHead />
      <p className="hero-review-takeaway">Cash up {fmtRand(D.bankChange)}.</p>
      <table className="hero-review-cash">
        <caption className="sr-only">November bank movements</caption>
        <tbody>
          <tr className="hero-review-cash-total">
            <th scope="row">Bank, 1 November</th>
            <td>{fmtRand(D.openingBank)}</td>
          </tr>
          <tr>
            <th scope="row">Received from customers</th>
            <td>{fmtRand(D.receiptsTotal, { signed: true })}</td>
          </tr>
          <tr>
            <th scope="row">Paid to suppliers, staff, SARS and for equipment</th>
            <td>{fmtRand(D.paymentsTotal)}</td>
          </tr>
          <tr className="hero-review-cash-total hero-review-cash-close">
            <th scope="row">Bank, 30 November</th>
            <td>{fmtRand(R.november.closingBank)}</td>
          </tr>
        </tbody>
      </table>
      <p className="hero-review-due">
        Known payments due in the next 30 days: <strong>{fmtRand(D.commitmentsTotal)}</strong>
      </p>
      <p className="hero-review-next-label hero-review-actions-label">This month&apos;s actions</p>
      <ol className="hero-review-actions">
        {R.actions.map((a) => (
          <li key={a.text} className={a.main ? 'hero-review-action-main' : undefined}>
            <span>{a.short}</span>
            <span className="hero-review-action-by">by {a.targetShort}</span>
          </li>
        ))}
      </ol>
      <p className="hero-review-foot">Prepared 5 December · Page 2 of 2</p>
    </>
  );
}

function PageThree() {
  return (
    <>
      <header className="hero-email-head">
        <div className="hero-email-from">
          <Image
            src="/brand/capucor-logo-on-light.png"
            alt="Capucor"
            width={1213}
            height={240}
            className="h-[20px] w-auto"
          />
          <span className="hero-review-tag">Illustrative email</span>
        </div>
        <dl className="hero-email-fields">
          <div>
            <dt>To</dt>
            <dd>{R.clientShort}</dd>
          </div>
          <div>
            <dt>Subject</dt>
            <dd className="hero-email-subject">Your {R.period} review: sales up, profit flat</dd>
          </div>
        </dl>
      </header>
      <div className="hero-email-body">
        <p className="hero-email-label">Your question</p>
        <blockquote className="hero-email-question">Sales are up. Why isn&apos;t profit?</blockquote>
        <p className="hero-email-label">Our answer</p>
        <p className="hero-email-answer">
          Extra installation costs absorbed the growth. Sales rose {fmtPct(D.revenueGrowthPct)}%, but the gross
          margin fell from {fmtPct(D.grossMarginOct)}% to {fmtPct(D.grossMarginNov)}%, and higher overheads took
          the rest.
        </p>
        <p className="hero-email-answer">
          Review labour allowances before you quote the next similar project. We&apos;ll go through the two jobs
          with you by {R.actions.find((a) => a.main)!.targetShort}.
        </p>
        <p className="hero-email-signoff">
          Kind regards,
          <br />
          Your Capucor team
        </p>
      </div>
      <p className="hero-email-attachment">
        <Paperclip aria-hidden className="h-3.5 w-3.5" />
        Business review, {R.period} · 2 pages
      </p>
    </>
  );
}

export function HeroReviewExcerpt() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [front, setFront] = useState<Page>(0);
  const [previous, setPrevious] = useState<Page | null>(null);
  // Until the first turn every page sits still, so the entrance can play.
  const [turned, setTurned] = useState(false);
  const [held, setHeld] = useState(false); // pointer or focus on the visual
  const [onScreen, setOnScreen] = useState(true);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    const el = rootRef.current;
    let inView = true;
    const update = () => setOnScreen(inView && document.visibilityState === 'visible');
    const io = el
      ? new IntersectionObserver(([e]) => {
          inView = e.isIntersecting;
          update();
        })
      : null;
    if (el && io) io.observe(el);
    document.addEventListener('visibilitychange', update);
    return () => {
      mq.removeEventListener('change', sync);
      io?.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  useEffect(() => {
    if (held || !onScreen || reduced) return;
    const t = window.setTimeout(() => {
      setTurned(true);
      setPrevious(front);
      setFront(((front + 1) % PAGES.length) as Page);
    }, DWELL_MS);
    return () => window.clearTimeout(t);
  }, [front, held, onScreen, reduced]);

  // Before the first turn: front and back (the entrance plays). After it: the
  // new front is arriving, the one it replaced is leaving, any other is back.
  const pos = (page: Page): Pos =>
    page === front ? (turned ? 'arriving' : 'front') : page === previous ? 'leaving' : 'back';

  return (
    <div ref={rootRef} className="hero-review">
      <div
        className="hero-review-stack"
        data-instant={reduced ? '' : undefined}
        data-turned={turned ? '' : undefined}
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeld(false);
        }}
      >
        <div className="hero-review-pages">
          {PAGES.map((page) => {
            const isFront = page === front;
            return (
              <article
                key={page}
                className={`hero-review-paper hero-review-page${page === 2 ? ' hero-email' : ''}`}
                data-pos={pos(page)}
                aria-label={PAGE_LABELS[page]}
                aria-hidden={!isFront}
                inert={!isFront}
              >
                {page === 0 ? <PageOne /> : page === 1 ? <PageTwo /> : <PageThree />}
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
