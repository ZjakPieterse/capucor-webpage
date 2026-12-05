"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowRight, Calendar } from "lucide-react";
import { Button } from "@/components/ui/button";
import { siteConfig } from "@/config/site";
import { HeroReviewExcerpt } from "@/components/landing/HeroReviewExcerpt";

// ── Hero Section ──────────────────────────────────────────────────────────────────
// Left: the promise and the two actions. Right: a sample monthly business
// review turning through its two pages and the email with the owner's question
// and our answer (HeroReviewExcerpt; business-review hero, 2026-12-05; replaced
// the chaos → order → decision story, HeroStory, deleted). No eyebrow (Zjak,
// 2026-10-07). On desktop the two columns are centred on each other (Zjak,
// 2026-12-05).
//
// ⚠️ The copy has no entrance at all (hero-smooth-load, 2026-10-08): headline,
// subtext, buttons and trust line are final in the server HTML, so the first
// frame is settled and nothing waits on JS. Only the review excerpt eases in
// (CSS, transform and opacity, done by ~1.2 s). Do not give the copy an
// `opacity: 0` or `filter` starting frame.
//
// The glow orbs are CSS (`.hero-orb-*`): compositor-only, paused while the hero
// is off-screen, still on phones.
export function HeroSection() {
  const sectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) el.removeAttribute("data-hero-paused");
      else el.setAttribute("data-hero-paused", "");
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <section
      ref={sectionRef}
      className="premium-section relative overflow-hidden pt-12 pb-20 sm:pt-20 sm:pb-24 lg:pt-20 lg:pb-28"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      >
        <div className="hero-orb hero-orb-a absolute -top-40 left-1/3 -translate-x-1/2 h-[500px] w-[500px] rounded-full bg-primary/8 blur-3xl" />
        <div
          className="hero-orb hero-orb-b absolute top-1/3 right-[8%] h-[260px] w-[260px] rounded-full blur-3xl"
          style={{
            background:
              "color-mix(in oklch, var(--brand-cyan) 14%, transparent)",
          }}
        />
      </div>

      <div className="max-w-[1328px] mx-auto px-5 sm:px-8 lg:px-14">
        <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-14 lg:gap-16 items-center">
          {/* Copy */}
          <div className="hero-copy-container max-w-[36rem] lg:max-w-none">
            <h1 className="hero-headline text-[2.6rem] sm:text-[3.4rem] lg:text-[clamp(2.75rem,4.2vw,3.75rem)] font-semibold leading-[1.04] pb-1 mb-6 sm:whitespace-nowrap">
              <span className="sm:block">From monthly chaos</span>{" "}
              <span className="sm:block">to numbers that</span>{" "}
              <span className="hero-headline-accent sm:block">work for you.</span>
            </h1>

            <p className="text-lg lg:text-[1.1875rem] text-muted-foreground leading-relaxed mb-8 max-w-[33rem]">
              We handle your books, payroll and SARS submissions every month,
              giving you time back and practical advice for your next business
              decision.
            </p>

            <div className="flex flex-col sm:flex-row gap-3">
              <Button
                nativeButton={false}
                render={<Link href="/pricing" />}
                size="lg"
                className="gradient-cta gap-2 w-full sm:w-auto"
              >
                <span className="relative z-[2] inline-flex items-center gap-2">
                  Explore packages <ArrowRight className="h-4 w-4" />
                </span>
              </Button>
              <Button
                nativeButton={false}
                render={
                  <a
                    href={siteConfig.links.fitCall}
                  />
                }
                variant="outline"
                size="lg"
                className="gap-2 w-full sm:w-auto"
              >
                <Calendar className="h-4 w-4" /> Book a fit call
              </Button>
            </div>

            <p className="mt-4 text-sm text-muted-foreground/80 text-balance">
              {/* Short enough for one line on a 390 px phone; each item stays
                  whole if it ever wraps (design review B1). */}
              <span className="whitespace-nowrap">Fixed monthly fee</span>{" "}
              <span aria-hidden className="mx-1.5">·</span>{" "}
              <span className="whitespace-nowrap">No lock-in</span>{" "}
              <span aria-hidden className="mx-1.5">·</span>{" "}
              <span className="whitespace-nowrap">Start any month</span>
            </p>
          </div>

          {/* A sample monthly business review and the question it answers */}
          <HeroReviewExcerpt />
        </div>
      </div>
    </section>
  );
}
