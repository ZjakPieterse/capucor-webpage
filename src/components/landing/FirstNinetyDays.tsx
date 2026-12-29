import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  CalendarCheck,
  MessagesSquare,
  Printer,
  Settings2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { ScrollReveal } from "@/components/ui/ScrollReveal";
import { SectionDivider } from "@/components/ui/SectionDivider";
import { siteConfig } from "@/config/site";
import { NinetyDayJourney } from "@/components/landing/NinetyDayJourney";

// A new client's first 90 days, told once (90-day roadmap interview,
// 2026-10-12). How it works is every month; this is the road to the first
// normal quarter. The monthly rhythm starts in the first 30 days and catch-up
// runs alongside, never ahead of it. Catch-up rule (pricing figures decision,
// 2026-10-06): the 3 months before acceptance are included; older work is
// quoted. Each stage says what is done by its end, never how long a step
// takes. No amounts, packages, response times or bank feeds, and never "your
// logins": the software is ours and we hand your records over if you leave.
//
// Told as a journey (designer's review point 7; owner, 7 Dec 2026):
// NinetyDayJourney runs the three stages along a day 0 to 90 line; "What
// we'll need" closes the section as one slim row that links to the printable
// checklist (the same list as the welcome email). Shorter copy approved for
// now by the owner (7 Dec 2026): one line, your part and three milestones per
// stage; fine-tuning may follow.
export type NinetyDayCard = {
  /** Rendered here on the server: a component cannot cross into the client journey. */
  icon: ReactNode;
  title: string;
  body: string;
  yours?: string;
  listTitle: string;
  items: string[];
};

const PHASES: NinetyDayCard[] = [
  {
    icon: <Settings2 aria-hidden className="n90-title-icon" />,
    title: "Handing over",
    body: "You sign, we send one short list, and we take over your books and payroll. The 3 months before your plan starts are included; anything older is quoted upfront and runs alongside.",
    yours: "Send the list back and give us access to SARS and your software.",
    listTitle: "Done by day 30",
    items: ["Your details verified", "Payroll running through SimplePay", "Your first month closed"],
  },
  {
    icon: <CalendarCheck aria-hidden className="n90-title-icon" />,
    title: "Find your rhythm",
    body: "The month you stop chasing. Your EMP201 is filed by the 7th and your books are reconciled.",
    yours: "Answer the odd question and snap the slips we ask for.",
    listTitle: "Done by day 60",
    items: [
      "Each month processed and reconciled",
      "Payroll and VAT submitted on their cycles",
      "Your SARS position known, with a plan",
    ],
  },
  {
    icon: <MessagesSquare aria-hidden className="n90-title-icon" />,
    title: "Look ahead",
    body: "We sit down for your 90-day review: what we found, what we fixed and what's still open.",
    yours: "Bring your questions and tell us honestly what's working.",
    listTitle: "Done by day 90",
    items: ["Every month closed since you signed", "Your 90-day review in the calendar", "Your next moves on the table"],
  },
];
const NEED = {
  title: "What we'll need",
  body: "Most of it you already have. Can't find something? With your go-ahead, we'll ask your previous accountant. You stay month-to-month on 30 days' notice, and if you leave, we hand over your Xero and eFiling.",
};

export function FirstNinetyDays() {
  return (
    <section id="first-90-days" className="premium-section py-14 lg:py-20">
      <SectionDivider />
      <div className="mx-auto w-full max-w-6xl px-5 sm:px-6">
        <ScrollReveal>
          <SectionHeading
            title="Your first 90 days"
            subtitle="The first month asks the most of you. After that, it settles into the monthly rhythm."
          />
        </ScrollReveal>

        <div className="mt-12 lg:mt-10">
          <NinetyDayJourney phases={PHASES} />
        </div>

        <ScrollReveal className="mt-10">
          <div className="n90-need">
            <div>
              <p className="n90-need-title">{NEED.title}</p>
              <p className="n90-need-text">{NEED.body}</p>
            </div>
            <Link href="/resources/onboarding-checklist" className="n90-need-link">
              <Printer className="h-4 w-4" aria-hidden />
              Print or save the checklist
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </ScrollReveal>

        <div className="mt-12 flex flex-col justify-center gap-3 sm:flex-row">
          <Button
            nativeButton={false}
            render={<Link href="/pricing" />}
            size="lg"
            className="gradient-cta gap-2 w-full sm:w-auto"
          >
            <span className="relative z-[2] inline-flex items-center gap-2">
              See your price <ArrowRight className="h-4 w-4" />
            </span>
          </Button>
          <Button
            nativeButton={false}
            render={<a href={siteConfig.links.fitCall} />}
            variant="outline"
            size="lg"
            className="gap-2 w-full sm:w-auto"
          >
            <Calendar className="h-4 w-4" /> Book a call
          </Button>
        </div>
      </div>
    </section>
  );
}
