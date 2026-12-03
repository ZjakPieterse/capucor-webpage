import Link from "next/link";
import { ArrowRight, Calendar } from "lucide-react";
import { Button } from "@/components/ui/button";
import { siteConfig } from "@/config/site";
import { BusinessReviewCard } from "@/components/landing/BusinessReviewCard";

// ── Stacked hero (proof of concept, poc/stacked-hero, 2026-12-03) ────────────────
// Copy centred on top, the Business Review card below, so the visitor scrolls
// into it. Served only at /preview/hero-stacked; the live hero is HeroSection.
//
// Same first-paint rules as HeroSection: the copy is final in the server HTML
// (no opacity or filter starting frame), and only the card eases in with
// transform and opacity (`.hero-enter-panel`). No eyebrow above the headline
// (Zjak, 2026-10-07).
export function HeroStacked() {
  return (
    <section className="premium-section relative overflow-hidden pt-12 pb-16 sm:pt-20 sm:pb-20 lg:pt-24 lg:pb-24">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="hero-orb hero-orb-a absolute -top-40 left-1/2 -translate-x-1/2 h-[500px] w-[500px] rounded-full bg-primary/8 blur-3xl" />
      </div>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-14">
        <div className="mx-auto max-w-4xl text-center">
          <h1 className="hero-headline text-[2.6rem] sm:text-6xl lg:text-[4.1rem] font-semibold leading-[1.02] pb-1 mb-6">
            From monthly chaos to{" "}
            <span className="hero-headline-accent">numbers that work for you</span>
          </h1>

          <p className="mx-auto text-lg text-muted-foreground leading-relaxed mb-8 max-w-2xl text-pretty">
            We close your books, run payroll and handle SARS submissions every
            month. You get your time back, with clear action points to move
            your business forward.
          </p>

          <div className="flex flex-col sm:flex-row sm:justify-center gap-3">
            <Button
              nativeButton={false}
              render={<Link href="/pricing" />}
              size="lg"
              className="gradient-cta gap-2 w-full sm:w-auto"
            >
              <span className="relative z-[2] inline-flex items-center gap-2">
                Build your subscription <ArrowRight className="h-4 w-4" />
              </span>
            </Button>
            <Button
              nativeButton={false}
              render={<a href={siteConfig.links.fitCall} />}
              variant="outline"
              size="lg"
              className="gap-2 w-full sm:w-auto"
            >
              <Calendar className="h-4 w-4" /> Book a fit call
            </Button>
          </div>

          <p className="mt-4 text-sm text-muted-foreground/80 text-balance">
            <span className="whitespace-nowrap">Fixed monthly fee</span>{" "}
            <span aria-hidden className="mx-1.5">·</span>{" "}
            <span className="whitespace-nowrap">No lock-in</span>{" "}
            <span aria-hidden className="mx-1.5">·</span>{" "}
            <span className="whitespace-nowrap">Start any month</span>
          </p>
        </div>

        <div className="hero-enter-panel mx-auto mt-12 max-w-5xl lg:mt-16">
          <BusinessReviewCard />
        </div>
      </div>
    </section>
  );
}
