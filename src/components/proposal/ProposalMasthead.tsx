import { ProposalLogo } from '@/components/proposal/ProposalLogo';
import { formatZAR } from '@/lib/utils';

// South African calendar day, so "Valid until" matches the proposal email.
const dateZA = (iso: string) =>
  new Date(iso).toLocaleDateString('en-ZA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Johannesburg',
  });

const COUNT_WORDS: Record<number, string> = { 2: 'Two', 3: 'Three', 4: 'Four' };

/**
 * The masthead's one line under the heading (approved wording, decision 3,
 * Zjak 2026-12-02). A staff-issued client answered no questions, so theirs is
 * priced for the business (F2, Zjak 2026-12-01). A renewal keeps its live
 * line (item 30). A visitor who clicked "Choose <package>" on /pricing is
 * told their pick and asked to confirm it (Zjak 2026-12-06).
 */
export function mastheadLine({
  packages,
  hasExtras,
  payrollOnly,
  staffIssued,
  renewal,
  visitorPick = null,
}: {
  packages: number;
  hasExtras: boolean;
  payrollOnly: boolean;
  staffIssued: boolean;
  renewal: { previousMonthly: number | null; startDate: string | null } | null;
  /** The package a visitor chose on /pricing (not staff, not a renewal). */
  visitorPick?: string | null;
}): string {
  const noPayment = 'There’s no payment up front.';
  if (renewal) {
    return `${renewal.startDate ? `New fees from ${renewal.startDate}. ` : ''}Your current plan continues until you sign.${
      renewal.previousMonthly !== null ? ` You pay ${formatZAR(renewal.previousMonthly)} a month now.` : ''
    }`;
  }
  const pricedFor = staffIssued ? 'your business' : 'your answers';
  if (payrollOnly) return `Here’s your payroll proposal. Review it, then sign below. ${noPayment}`;
  if (packages > 1 && visitorPick && !staffIssued) {
    return `${COUNT_WORDS[packages] ?? packages} packages, priced for ${pricedFor}. You chose ${visitorPick}: add any extras, then sign. You can still switch package. ${noPayment}`;
  }
  if (packages > 1) {
    return `${COUNT_WORDS[packages] ?? packages} packages, priced for ${pricedFor}. Choose one, add any extras, then sign. ${noPayment}`;
  }
  if (hasExtras) return `Your package, priced for ${pricedFor}. Add any extras, then sign. ${noPayment}`;
  return `Here’s your proposal. Review it, then sign below. ${noPayment}`;
}

// The top of the choose-and-sign page: the logo, who it is for and how long it
// stays open, and staff's personal note.
export function ProposalMasthead({
  firstName,
  businessName,
  refNumber,
  expiresAt,
  line,
  renewal,
  note,
  children,
}: {
  firstName: string;
  businessName: string;
  refNumber: string | null;
  expiresAt: string | null;
  line: string;
  renewal: boolean;
  note: { text: string; from: string } | null;
  /** The "Priced for" chips, under the meta line. */
  children?: React.ReactNode;
}) {
  return (
    <header className="pt-4 sm:pt-10">
      <ProposalLogo className="mb-10 sm:mb-12" />
      <h1 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
        {renewal ? 'Your updated plan' : `Your proposal, ${firstName}`}
      </h1>
      <p className="mt-3 max-w-[56ch] text-base leading-relaxed text-muted-foreground sm:text-lg">{line}</p>
      <ul className="mt-5 flex flex-wrap gap-2 text-sm text-muted-foreground">
        <li className="rounded-full border border-border bg-card px-3 py-1.5 font-medium text-foreground">{businessName}</li>
        {refNumber && (
          <li className="rounded-full border border-border bg-card px-3 py-1.5">
            Reference <span className="font-medium text-foreground">{refNumber}</span>
          </li>
        )}
        {expiresAt && (
          <li className="rounded-full border border-border bg-card px-3 py-1.5">
            Valid until <span className="font-medium text-foreground">{dateZA(expiresAt)}</span>
          </li>
        )}
      </ul>
      {children}
      {note && (
        <figure className="mt-6 max-w-[600px] rounded-2xl border border-border bg-card p-4 sm:p-5">
          <figcaption className="mb-1.5 text-xs font-semibold text-muted-foreground">A note from {note.from}</figcaption>
          <blockquote className="whitespace-pre-line text-base leading-relaxed text-foreground">{note.text}</blockquote>
        </figure>
      )}
    </header>
  );
}
