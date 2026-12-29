import Image from 'next/image';
import { CircleCheck, Feather, LayoutGrid, MessageSquare } from 'lucide-react';
import { HOWS } from '@/config/hows';

// The welcome screen (separate screens, decision item 3, Zjak 2026-12-12): a
// short letter from Zjak, then how we work (the homepage's four HOWs, word for
// word). Only what makes a client continue: priced for them, about two
// minutes, nothing to pay today, and the onboarding call once signed. Copy
// approved by Zjak 2026-12-12. The 12 Dec decision names Zjak here, an
// exception to the team voice of 2026-10-08. No testimonial until brand-system
// I4 has quotes.

const HOW_ICONS = [LayoutGrid, CircleCheck, Feather, MessageSquare];

export interface LetterData {
  firstName: string;
  businessName: string;
  /** Staff's personal note: the letter's first paragraph, word for word. */
  note: string | null;
  staffIssued: boolean;
  /** A renewal: the 1st the new fee starts ("1 March 2027"), or null when not known. */
  renewal: { startDate: string | null } | null;
  /** A renewal built from parts (2026-12-29): the last day to sign, and whether it is payroll on its own. */
  built?: { signBy: string; payrollOnly: boolean } | null;
}

export function letterParagraphs({ businessName, note, staffIssued, renewal, built }: LetterData): string[] {
  if (renewal && built) {
    return [
      `Thank you for being with us. This is your updated plan. If you sign by ${built.signBy}, it starts on ${renewal.startDate}. Until then, your current plan and fee stay as they are.`,
      ...(built.payrollOnly
        ? []
        : [
            `We now build each package from the parts a business uses, so you can see what you pay for. This one is built for ${businessName}.`,
          ]),
      'Want to change something? Reply to your proposal email and we’ll update it before you sign.',
      'It takes about two minutes, and there’s nothing to pay today.',
    ];
  }
  if (renewal) {
    return [
      `Thank you for being with us. This is your updated plan${
        renewal.startDate ? `, with new fees from ${renewal.startDate}` : ''
      }. Your current plan continues until you sign.`,
      'It takes about two minutes, and there’s nothing to pay today.',
    ];
  }
  const opening = note
    ? note
    : staffIssued
      ? `Thank you for considering Capucor. This proposal is already priced for ${businessName}.`
      : `Thank you for considering Capucor. This proposal is already priced for ${businessName}, from what you told us on our website.`;
  return [
    opening,
    'It takes about two minutes, there’s nothing to pay today, and once you’ve signed you can book your onboarding call with me.',
  ];
}

export function ProposalLetter(props: LetterData) {
  const paragraphs = letterParagraphs(props);
  return (
    <>
      <article className="rounded-[20px] border border-border bg-card px-5 pb-6 pt-6 shadow-[var(--card-shadow)] sm:rounded-3xl sm:px-[38px] sm:pb-[30px] sm:pt-[34px]">
        <div className="flex items-center gap-3.5">
          <Image
            src="/team/founder-avatar.jpg"
            alt=""
            width={60}
            height={60}
            className="h-[52px] w-[52px] shrink-0 rounded-full object-cover shadow-[0_0_0_3px_var(--card),0_6px_18px_-8px_#0f172a66] sm:h-[60px] sm:w-[60px]"
          />
          <div>
            <p className="text-[15.5px] font-semibold">Zjak Pieterse</p>
            <p className="mt-px text-[13px] text-muted-foreground">Founder, Capucor</p>
          </div>
        </div>
        <p className="mb-3.5 mt-5 text-[21px] font-semibold leading-snug tracking-tight sm:mt-[26px] sm:text-2xl">
          Hi {props.firstName},
        </p>
        {paragraphs.map((p, i) => (
          <p key={i} className="mb-3.5 whitespace-pre-line text-base leading-[1.65] text-foreground/90 sm:text-lg">
            {p}
          </p>
        ))}
        <p className="mt-5 font-semibold sm:mt-[22px]">Zjak</p>
      </article>

      {/* An existing client knows how we work (Zjak, 2026-12-29). */}
      {props.renewal ? null : (
      <>
      <h2 className="mb-3 mt-7 text-[13px] font-semibold text-muted-foreground">How we work</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {HOWS.map((how, i) => {
          const Icon = HOW_ICONS[i] ?? CircleCheck;
          return (
            <li key={how.title} className="rounded-2xl border border-border bg-card p-[18px] pb-4">
              <p className="flex items-center gap-2.5 text-[15px] font-semibold">
                <span aria-hidden className="proposal-tile h-8 w-8 rounded-[9px]">
                  <Icon className="h-4 w-4" />
                </span>
                {how.title}
              </p>
              <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{how.body}</p>
            </li>
          );
        })}
      </ul>
      </>
      )}
    </>
  );
}
