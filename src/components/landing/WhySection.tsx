import { Check } from "lucide-react";
import { ScrollReveal } from "@/components/ui/ScrollReveal";
import { SectionDivider } from "@/components/ui/SectionDivider";
import { TypedHeading } from "@/components/ui/TypedHeading";
import { MidReveal } from "@/components/ui/MidReveal";

// The WHY section (owner, 5 and 7 Dec 2026; decision "Capucor's WHY and
// HOWs"): the belief line and the four HOWs, wording as in the story POC
// ("current copy as the first step"; fine-tuning follows). It is the turn of
// the homepage from dark to light, after "A rhythm that keeps you in control"
// and before "Three disciplines. One subscription.".
//
// The belief holds still on the left (sticky from 1024 px) while the four
// HOWs pass it on the right. Only the belief shows on arrival; each HOW fades
// in once the middle of the belief reaches the middle of the screen, one by
// one, then stays (MidReveal). The deeper bottom padding is a pause before the
// next heading types in (owner, 7 Dec 2026). Editorial,
// not glass: hairlines only, no cyan (nothing here is an action).

const BELIEF = "You should get the full reward for the work you put in.";
const SOFT_FROM = 6;

const HOWS = [
  {
    title: "Build the system behind it",
    body: "Bank feeds, slips and payroll run on a set monthly rhythm, so nothing depends on someone remembering.",
    proof: "Each month closed and reconciled before the next one gets busy.",
  },
  {
    title: "Get the small things right",
    body: "Every transaction matched, every payslip checked, every submission prepared and checked. Small things, done every month, add up.",
    proof: "Reviewed before it reaches you.",
  },
  {
    title: "Take the weight off",
    body: "The capturing, the reconciling and the deadlines land with us, not on your desk. Your time goes to the decisions only you can make.",
    proof: "EMP201, VAT201 and provisional tax on one calendar we keep.",
  },
  {
    title: "Explain it in plain words",
    body: "No jargon. Your numbers explained in words you can act on, by someone who knows your business.",
    proof: "Email replies within 2 business days.",
  },
] as const;

export function WhySection() {
  return (
    <section id="why" data-tone="light" className="why-section premium-section pt-14 pb-28 lg:pt-20 lg:pb-40">
      <SectionDivider />
      <MidReveal scope="#why" selector=".why-c-item" gate=".why-c-sticky" gateAt={0.6} />
      <div className="mx-auto w-full max-w-6xl px-6">
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-5">
            <ScrollReveal className="why-c-sticky">
              <TypedHeading
                text={BELIEF}
                softFrom={SOFT_FROM}
                softClassName="why-soft"
                className="why-belief why-belief-c"
              />
              <p className="why-lede mt-6">
                In money, in time and in peace of mind. Here&apos;s how we make that happen every
                month.
              </p>
            </ScrollReveal>
          </div>
          <ol className="why-c-list lg:col-span-7" aria-label="How we do it">
            {HOWS.map((how, i) => (
              <li key={how.title} className="why-c-item">
                <span aria-hidden className="why-rule" />
                <div className="why-c-head">
                  <span className="why-how-no" aria-hidden>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h3 className="why-c-title">{how.title}</h3>
                </div>
                <p className="why-how-body why-c-body">{how.body}</p>
                <p className="why-how-proof">
                  <span className="svc-check" aria-hidden>
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                  {how.proof}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
