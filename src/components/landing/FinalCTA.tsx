import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Calendar } from "lucide-react";
import { siteConfig } from "@/config/site";
import { ScrollReveal } from "@/components/ui/ScrollReveal";
import { RevealHeading } from "@/components/ui/RevealHeading";
import { Button } from "@/components/ui/button";

// The closing scene (owner, 7 Dec 2026): no card. The page opens into a
// Highveld morning sky with jacarandas and the paper plane from the WHY story
// (low value folded into value), so the page ends where the dawn led: in full
// morning. The page colour fades into the sky at the top and the sky into the
// footer at the bottom. A gentle parallax where the browser supports
// scroll-driven animation (transform only); a still picture everywhere else.
// The image is generated (Higgsfield job bd93dc1a, plane-sky, 4 Dec 2026): no
// people, no logos. Copy unchanged.
export function FinalCTA() {
  return (
    <section className="final-scene relative overflow-hidden">
      <div aria-hidden className="final-sky">
        <Image
          src="/home/morning-sky.jpg"
          alt=""
          fill
          sizes="100vw"
          className="final-sky-img object-cover"
        />
      </div>
      <div aria-hidden className="final-sky-veil" />

      <div className="relative mx-auto w-full max-w-6xl px-5 sm:px-6">
        <ScrollReveal className="final-copy">
          <RevealHeading
            text="Ready to make finance work better?"
            className="final-heading max-w-[13em]"
          />
          <p className="mt-5 max-w-lg text-base text-[#1f2937] sm:text-lg">
            See your price in a few minutes, or book a call
            and we&apos;ll help you choose the right level of monthly support.
          </p>

          <div className="mt-9 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:gap-4">
            <Button
              nativeButton={false}
              render={<Link href="/pricing" />}
              size="lg"
              className="gradient-cta gap-2 w-full sm:w-auto"
            >
              <span className="relative z-[2] inline-flex items-center gap-2">
                See your price
                <ArrowRight className="h-4 w-4" />
              </span>
            </Button>

            <a
              href={siteConfig.links.fitCall}
              className="premium-button btn-quiet btn-outline-hover final-call inline-flex h-12 w-full sm:w-auto items-center justify-center gap-2 rounded-xl border px-6 text-sm font-semibold transition-all"
            >
              <Calendar className="h-4 w-4" />
              Book a call
            </a>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
