import { describe, expect, it } from 'vitest';
import { readSource } from './helpers/sourceText';
import { PACKAGES_COPY, PRICING_TRUST_ITEMS, PROPOSAL_FORM_COPY } from '@/config/calculatorCopy';
import { siteConfig } from '@/config/site';
import { SERVICE_PAGES } from '@/config/servicePages';

// Functionality batch 1 (Zjak, 2026-10-08): no promises Capucor cannot yet keep,
// no overage rates, and the per-package rhythm stated truthfully. These read
// source as text (LF-normalised by readSource, so negative checks are real).
const src = (path: string) => readSource('src', path);

describe('no unkept promises (F10, N13, F19, F22)', () => {
  it('quotes no reply time on the contact form', () => {
    expect(src('components/contact/ContactForm.tsx')).not.toMatch(/working\s+day/);
  });

  it('makes the service-page deadlines conditional on the client', () => {
    expect(src('app/(site)/accounting/page.tsx')).not.toMatch(/No late-filing penalties/);
    expect(src('app/(site)/payroll/page.tsx')).not.toMatch(/before pay day/);
  });

  it('keeps the owner in the numbers', () => {
    expect(src('components/landing/ProblemCards.tsx')).not.toMatch(/runs without you/);
  });
});

describe('overage rates are not quoted (Zjak, 2026-10-08)', () => {
  it('leaves them out of the calculator packages screen (E4, 2026-12-02)', () => {
    const packages = src('components/pricing/PackagesStep.tsx');
    expect(packages).not.toMatch(/R ?200|R ?75|trued up|Catch-up for the 3 months/);
  });

  it('states the 3 included months in the terms\' words (F2, 2026-10-26)', () => {
    expect(src('config/proposalTerms.ts')).toMatch(/Work for the 3 months before you accept this proposal is included/);
  });
});

describe('the package rhythm is true for every package (F04, F20)', () => {
  it('promises no monthly report or real-time numbers to everyone', () => {
    expect(src('components/landing/HowItWorks.tsx')).not.toMatch(/clear monthly report|concise monthly view/);
    expect(src('components/landing/FirstNinetyDays.tsx')).not.toMatch(/with a report and a conversation/);
    expect(src('components/landing/ServicePillars.tsx')).not.toMatch(/real-time/);
  });

  it('names the real collection channels, not a portal (F21)', () => {
    const how = src('components/landing/HowItWorks.tsx');
    expect(how).not.toMatch(/one structured place/);
    expect(how).toMatch(/bank feeds/);
  });
});

describe('review step and proposal fallbacks (design review F3, G3, 2026-10-25)', () => {
  // One path (Zjak, 2026-12-01): the review step only emails the proposal,
  // for every package, and the modal echoes the same button.
  it('names what the one packages button does, and the form echoes it (E4)', () => {
    expect(PROPOSAL_FORM_COPY.submit).toBe(PACKAGES_COPY.action);
    expect(src('components/pricing/PackagesStep.tsx')).not.toMatch(/Accept and sign|byApplication|onAction/);
    const modal = src('components/pricing/ActivateProposalModal.tsx');
    expect(modal).not.toMatch(/proposalUrl|isAccept|isRequest|window\.location/);
  });


  it('gives an unavailable proposal a second route: a fit call or an email', () => {
    const page = src('app/proposal/[token]/page.tsx');
    expect(page).toMatch(/links.fitCall/);
    expect(page).toMatch(/email.contact/);
  });
});

describe('funnel copy (F13, F14, F25)', () => {


  // Decision 2026-10-08: the booking page explains the fit call (it will scale
  // with the team), and customer-facing copy speaks as a team, never one name.
  it('"Book a call" carries no duration or personal name, and no copy names Zjak', () => {
    for (const file of [
      'components/layout/Navbar.tsx',
      'components/landing/HeroSection.tsx',
      'components/landing/FinalCTA.tsx',
      'components/landing/FirstNinetyDays.tsx',
      'components/services/ServiceCtaPair.tsx',
      'components/pricing/PricingCalculator.tsx',
      'components/pricing/PricingErrorBoundary.tsx',
      'components/proposal/ProposalSignForm.tsx',
      'app/proposal/[token]/page.tsx',
      'app/proposal/confirm/[ctoken]/page.tsx',
      'app/not-found.tsx',
      'app/error.tsx',
      'config/calculatorCopy.ts',
      'config/site.ts',
    ]) {
      // Comments may credit decisions to Zjak; rendered strings may not.
      const code = src(file)
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      expect(code, file).not.toMatch(/Zjak|30-minute/);
    }
  });

  // The one exception (Zjak, 2026-10-18): the homepage "Meet the founder"
  // section names him, so visitors meet a real person. It stays the only one.
  it('names the founder only in the Meet the founder section', () => {
    const founder = src('components/landing/FounderTeam.tsx');
    expect(founder).toContain('Meet the founder');
    expect(founder).toMatch(/name: "Zjak Pieterse"/);
    expect(src('app/(site)/page.tsx')).not.toMatch(/Zjak/);
  });

});

describe('navigation (decision 2026-10-08)', () => {

  it('the header button books a fit call, and there is no Client Portal link', () => {
    const nav = src('components/layout/Navbar.tsx');
    expect(nav).toMatch(/siteConfig.links.fitCall/);
    expect(nav).toMatch(/Book a call/);
    expect(nav).not.toMatch(/Client Portal|appUrl/);
  });
});

describe('your first 90 days (interview 2026-10-12)', () => {
  const roadmap = () =>
    src('components/landing/FirstNinetyDays.tsx').replace(/^\s*\/\/.*$/gm, '');

  it('names no package, rhythm, amount, response time or bank feeds', () => {
    expect(roadmap()).not.toMatch(/Basic|Premium|\bPro\b|weekly|daily|same.day|R ?\d|bank feed/);
  });

  // The owner's part is told at every stage, not saved for the end, and the
  // card, the printable page and the welcome checklist share one list.
  it('tells the owner their part at each stage, from one checklist', () => {
    expect(roadmap().match(/yours: "/g)).toHaveLength(3);
    // The homepage links to the printable checklist; that page renders the list.
    expect(roadmap()).toMatch(/href="\/resources\/onboarding-checklist"/);
    expect(src('app/(site)/resources/onboarding-checklist/page.tsx')).toMatch(/ONBOARDING_CHECKLIST/);
    expect(src('config/onboardingChecklist.ts').replace(/^\s*\/\/.*$/gm, '')).not.toMatch(/bank feed|logins/i);
  });

  it('runs catch-up alongside the rhythm, with the 3 included months', () => {
    expect(roadmap()).toMatch(/The 3 months before you signed are included/);
    expect(roadmap()).toMatch(/alongside/);
  });

  // The software is billed to Capucor and eFiling sits on the practice profile,
  // so the honest claim is a handover of records, not the client's own logins.
  it('never claims the logins are the client\'s', () => {
    expect(roadmap()).not.toMatch(/logins/i);
    expect(SERVICE_PAGES.flatMap((p) => p.items.map((i) => i.description)).join(' ')).not.toMatch(/logins/i);
  });
});

describe('fit call goes through /contact first (Zjak, 2026-10-12)', () => {
  it('the calendar link appears only on /contact, after sending, and in the signing document', () => {
    const files = [
      'components/layout/Navbar.tsx',
      'components/landing/HeroSection.tsx',
      'components/landing/FinalCTA.tsx',
      'components/landing/FirstNinetyDays.tsx',
      'components/services/ServiceCtaPair.tsx',
      'components/pricing/PricingCalculator.tsx',
      'components/pricing/PricingErrorBoundary.tsx',
      'app/not-found.tsx',
      'app/error.tsx',
    ];
    for (const file of files) {
      expect(src(file), file).not.toMatch(/links\.booking/);
      expect(src(file), file).toMatch(/links\.fitCall/);
    }
    // The package step has no call link since every band is self-serve
    // (audit decision 1, 2026-10-13); it must not grow a calendar link either.
    expect(src('components/pricing/PackagesStep.tsx')).not.toMatch(/links\.booking/);
    expect(siteConfig.links.fitCall).toBe('/contact');
    const form = src('components/contact/ContactForm.tsx');
    // The booking link is used only once the lead is saved (after the `!res.ok`
    // throw), never in the form itself.
    const uses = [...form.matchAll(/links\.booking/g)].map((m) => m.index!);
    expect(uses.length).toBeGreaterThan(0);
    for (const at of uses) {
      expect(at).toBeGreaterThan(form.indexOf('if (!res.ok)'));
      expect(at).toBeLessThan(form.indexOf('<form'));
    }
  });

});

// Full-site audit (2026-10-13): one name per thing, sentence-case labels.
describe('one name per thing (full-site audit, 2026-10-13)', () => {
  it('calls the fee a "fixed monthly fee" everywhere', () => {
    expect(PRICING_TRUST_ITEMS).toContain('Fixed monthly fee');
    for (const page of ['accounting', 'bookkeeping', 'payroll']) {
      expect(src(`app/(site)/${page}/page.tsx`)).not.toMatch(/Flat monthly pricing/);
    }
    expect(src('app/(site)/pricing/page.tsx')).not.toMatch(/Transparent/);
  });

});

describe('after signing (full-site audit A02/A03, 2026-10-13)', () => {

  // One-step signing (proposal-journey PR 1, Zjak 2026-11-30): the signed page
  // ends on numbered steps; the Handing over card came off. Page and email
  // share the steps. Since the proposal steps (Zjak 2026-12-12) step 2 is the
  // booking card with the one filled button; the checklist button is outlined.
  it('the signed moment shows the next steps, shared with the signed email', () => {
    expect(src('app/proposal/[token]/page.tsx')).toContain('<SignedMoment');
    const moment = src('components/proposal/SignedMoment.tsx');
    // A signed renewal swaps in its own steps (PR 6 F5); everyone else gets these.
    expect(moment).toMatch(/renewalSteps \?\? SIGNED_NEXT_STEPS/);
    expect(moment).toMatch(/: \[\.\.\.steps\]\)\.filter\(/);
    expect(moment).toMatch(/deliveryPending \? \[SIGNED_COPY_ON_ITS_WAY/);
    expect(moment).not.toMatch(/HANDING_OVER_CARD/);
    expect(moment.match(/gradient-cta/g)).toHaveLength(1);
    expect(moment).toMatch(/href=\{ONBOARDING_BOOKING_URL\} target="_blank"/);
    // The other signed-email steps are checked on the rendered email in
    // monthly-accounting-surfaces.test.ts.
    expect(src('lib/email/messages.mjs')).toMatch(/We send your first invoice, payable by EFT\./);
  });

  // No confirm email: nothing in the journey asks the signer to check their inbox.
  it('signing no longer sends the signer to their inbox to confirm', () => {
    const form = src('components/proposal/ProposalSignForm.tsx');
    expect(form).not.toMatch(/Check your email to finish|maskedEmail|confirmation link/);
    expect(src('lib/email/messages.mjs')).not.toMatch(/renderSignConfirmEmail|Confirm &amp; sign/);
    expect(src('app/proposal/confirm/[ctoken]/page.tsx')).toMatch(/No confirmation needed any more/);
  });

  it('an expired proposal leads with asking for a fresh one (F9, spec §5)', () => {
    const page = src('app/proposal/[token]/page.tsx');
    expect(page).toContain("title: 'This proposal has expired'");
    expect(page).toContain("body: 'Ask us and we’ll send a new one.'");
    expect(page).toMatch(/freshProposalMailto\(refNumber\)[^]*Ask for a fresh proposal[^]*variant="outline"[^]*Get a new price/);
    // F4 (PR 6, Zjak 2026-12-01): an expired renewal offers no public calculator.
    expect(page).toMatch(/reason === 'expired' && \([^]*Get a new price/);
    expect(page).not.toContain('Proposal expired');
  });

  // Email-only (Zjak, 2026-12-01): the success panel never links to the
  // proposal, so its one button is Done, and it says where to look.
  it('the success panel has one button and no proposal link (F17, email-only)', () => {
    const modal = src('components/pricing/ActivateProposalModal.tsx');
    expect(modal).not.toMatch(/Open your proposal/);
    expect(modal).toMatch(/Check your spam folder or email/);
    expect(PROPOSAL_FORM_COPY.sentTitle).toBe('Check your inbox');
  });
});

describe('payroll-only copy promises no choice (Zjak, 2026-12-01)', () => {
  it('uses the one-package lines on the payroll path', () => {
    expect(PROPOSAL_FORM_COPY.payrollBody).toMatch(/review and sign from the email/);
  });
});
