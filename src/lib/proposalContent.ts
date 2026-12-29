// What a client reads and signs on a proposal, for one package with its chosen
// extras: the proposal page and the signed PDF both take it from here, so they
// always agree. A package built from parts reads its frozen wording; today's
// packages read the config, in the terms version they were sent with.

import {
  feeStaysFairText,
  feesNotesFor,
  proposalTermsFor,
  responsibilitiesFor,
  termsPath,
  type TermsBlock,
} from '@/config/proposalTerms';
import { allowanceNoteFor, cumulativeInclusions, type FairUsageLine } from '@/lib/schedule';
import { isBuiltOption, optionTermsVersion, type ProposalOption } from '@/lib/proposalOptions';

export type AllowanceRow = Pick<FairUsageLine, 'slug' | 'name' | 'bracketLabel' | 'allowance'>;

export interface ProposalContent {
  /** Its chips, and whether "Built for <business>" goes under the name (not on Payroll on its own). */
  built: { chips: string[]; builtFor: boolean } | null;
  inclusions: string[];
  allowances: AllowanceRow[];
  allowanceNote: string;
  outOfScope: string[];
  feeNotes: string[];
  feeStaysFair: string;
  ours: string[];
  yours: string[];
  terms: TermsBlock[];
  termsHref: string;
}

export function proposalContent({
  option,
  addons,
  services,
  fairUsage,
  outOfScope,
  termsVersion = optionTermsVersion(option),
}: {
  option: ProposalOption;
  addons: string[];
  services: string[];
  /** Today's packages only; a built package has its own. */
  fairUsage: AllowanceRow[];
  outOfScope: string[];
  /** The version signed, on the PDF. Else the one the proposal was sent with. */
  termsVersion?: string | null;
}): ProposalContent {
  const terms = {
    feeStaysFair: feeStaysFairText(termsVersion),
    terms: proposalTermsFor({
      tierSlug: option.tier_slug,
      hasPayroll: isBuiltOption(option) ? option.built.payroll !== null : services.includes('payroll'),
      version: termsVersion,
    }),
    termsHref: termsPath(termsVersion),
  };
  if (!isBuiltOption(option)) {
    return {
      ...terms,
      ...responsibilitiesFor(option.tier_slug),
      built: null,
      inclusions: cumulativeInclusions(services, option.tier_slug, addons),
      allowances: fairUsage,
      allowanceNote: allowanceNoteFor(termsVersion),
      outOfScope,
      feeNotes: feesNotesFor(option.tier_slug, termsVersion),
    };
  }
  const w = option.wording;
  const chosen = w.extras.filter((e) => addons.some((t) => t.split(':')[0] === e.slug));
  return {
    ...terms,
    built: { chips: w.chips, builtFor: option.built.accounting !== null },
    inclusions: [...w.schedule, ...addons.map((t) => w.extraLines[t]!.schedule)],
    allowances: w.allowances.map((a) => ({ slug: a.slug, name: a.name, bracketLabel: a.band, allowance: a.text })),
    allowanceNote: w.allowanceNote,
    outOfScope: w.exclusions,
    feeNotes: w.feeNotes,
    ours: [...w.ours, ...chosen.flatMap((e) => e.ours)],
    yours: [...w.yours, ...chosen.flatMap((e) => e.yours)],
  };
}
