import { describe, expect, it } from 'vitest';
import { readSource } from './helpers/sourceText';
import {
  AFTER_YOU_SIGN,
  PRICING_TRUST_ITEMS,
  PROPOSAL_FORM_COPY,
  QUESTION_COPY,
  REVIEW_GET_PROPOSAL,
} from '@/config/calculatorCopy';
import { siteConfig } from '@/config/site';
import { ACCOUNTING, SERVICE_PAGES } from '@/config/servicePages';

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
  it('leaves them out of the calculator review step', () => {
    const review = src('components/pricing/ReviewStep.tsx');
    expect(review).not.toMatch(/R ?200|R ?75|trued up/);
    expect(review).toContain('ALLOWANCE_CHANGE_NOTE');
    expect(review).toContain('REVIEW_PRIOR_MONTHS_INCLUDED');
    expect(review).not.toMatch(/Catch-up for the 3 months/);
  });

  it('ticks the 3 included months in the review list, in the terms\' words (F2, 2026-10-26)', () => {
    expect(src('config/calculatorCopy.ts')).toMatch(/REVIEW_PRIOR_MONTHS_INCLUDED = 'Work for the 3 months before you accept'/);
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
  it('names what the one review button does, and the modal echoes it', () => {
    expect(REVIEW_GET_PROPOSAL.action).toBe('Email me my proposal');
    expect(PROPOSAL_FORM_COPY.submit).toBe(REVIEW_GET_PROPOSAL.action);
    const review = src('components/pricing/ReviewStep.tsx');
    expect(review).not.toMatch(/Accept and sign|byApplication|onAction/);
    const modal = src('components/pricing/ActivateProposalModal.tsx');
    expect(modal).not.toMatch(/proposalUrl|isAccept|isRequest|window\.location/);
  });

  it('puts the action before the inclusions list and drops the no-payment line (Zjak, 2026-10-25)', () => {
    const review = src('components/pricing/ReviewStep.tsx');
    const actions = review.indexOf('{REVIEW_GET_PROPOSAL.action}');
    const inclusions = review.indexOf('{inclusions && (');
    expect(actions).toBeGreaterThan(-1);
    expect(inclusions).toBeGreaterThan(actions);
    expect(inclusions).toBeLessThan(review.indexOf('What happens next'));
    expect(review).not.toMatch(/no payment/i);
  });

  it('gives an unavailable proposal a second route: a fit call or an email', () => {
    const page = src('app/proposal/[token]/page.tsx');
    expect(page).toMatch(/links.fitCall/);
    expect(page).toMatch(/email.contact/);
  });
});

describe('calculator journey (design review C2, Zjak 2026-10-25)', () => {
  it('shows the page heading and promise on the first screen only, keeping one h1', () => {
    const calc = src('components/pricing/PricingCalculator.tsx');
    expect(calc).toMatch(/firstScreen = step === FIRST_STEP/);
    expect(calc).toMatch(/<h1 className="sr-only">\{PRICING_PAGE_HEADING\}<\/h1>/);
    expect(calc.match(/\{PRICING_PAGE_INTRO\}/g)).toHaveLength(1);
  });

  it('keeps the bar a bar: no stage names or step numbers on screen', () => {
    expect(src('components/pricing/CalculatorProgress.tsx')).toMatch(/CalculatorProgress\(\{ value, wide = false \}/);
  });

  it('gives every question one approved "why we ask" line', () => {
    expect(Object.fromEntries(Object.entries(QUESTION_COPY).map(([k, v]) => [k, v.why]))).toEqual({
      revenue: 'Your turnover sets the size of your compliance and reporting work, and so your fee.',
      transactions: 'Count every bank line, invoice, supplier bill and journal. This sets your monthly processing allowance.',
      vat: 'If you are, your VAT returns are included. Your answer does not change the price.',
      payroll: 'Payslips every month, your monthly PAYE and UIF submissions, and your annual COIDA return.',
      employees: 'Count everyone paid through payroll each month. Your headcount sets the payroll fee.',
    });
    expect(QUESTION_COPY.transactions.title).toBe('How many transactions do you have each month?');
    expect(QUESTION_COPY.employees.title).toBe('How many employees are on your payroll?');
  });
});

describe('the proposal reads as a light document (design review G2, Zjak 2026-10-25)', () => {
  it('sets the document card on the paper palette with the light logo', () => {
    expect(src('components/proposal/ProposalChooser.tsx')).toMatch(/document-paper/);
    expect(src('components/proposal/ProposalChooser.tsx')).not.toMatch(/hover:/);
    const sections = src('components/proposal/ProposalSections.tsx');
    expect(sections).toContain('<ProposalLogo />');
    expect(src('components/proposal/ProposalLogo.tsx')).toContain('capucor-logo-on-light.png');
    expect(sections).not.toMatch(/hover:/);
    expect(src('app/globals.css')).toContain('.document-paper {');
  });
});

describe('funnel copy (F13, F14, F25)', () => {
  it('has a de-duplicated, sentence-case trust bar', () => {
    const text = PRICING_TRUST_ITEMS.join(' ').toLowerCase();
    expect(text.match(/notice/g)?.length).toBe(1);
    for (const item of PRICING_TRUST_ITEMS) {
      const words = item.split(/\s+/).slice(1);
      expect(words.some((w) => /^[A-Z][a-z]/.test(w)), item).toBe(false);
    }
  });

  // "No timelines" is reversed (proposal-journey §5): the list says when, and
  // payment is by EFT (Zjak, 2026-11-30).
  it('says what happens next, with when, and EFT for payment', () => {
    const text = AFTER_YOU_SIGN.join(' ');
    expect(text).toMatch(/valid for 7 days/);
    expect(text).toMatch(/Within 2 business days/);
    expect(text).toMatch(/payable by EFT/);
    expect(text).not.toMatch(/debit order/);
  });

  // Decision 2026-10-08: the booking page explains the fit call (it will scale
  // with the team), and customer-facing copy speaks as a team, never one name.
  it('"Book a fit call" carries no duration or personal name, and no copy names Zjak', () => {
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

  it('the header shows Home, Pricing and Contact only', () => {
    expect(siteConfig.nav.map((n) => n.label)).toEqual(['Home', 'Pricing', 'Contact']);
  });
});

describe('navigation (decision 2026-10-08)', () => {
  it('the footer links the three service pages', () => {
    expect(src('components/layout/Footer.tsx')).not.toMatch(/\/#services/);
  });

  it('the header button books a fit call, and there is no Client Portal link', () => {
    const nav = src('components/layout/Navbar.tsx');
    expect(nav).toMatch(/siteConfig.links.fitCall/);
    expect(nav).toMatch(/Book a fit call/);
    expect(nav).not.toMatch(/Client Portal|appUrl/);
  });
});

describe('services section (Zjak, 2026-10-10)', () => {
  it('keeps the heading and tells stories with a Read more button per card', () => {
    const pillars = src('components/landing/ServicePillars.tsx');
    expect(pillars).toContain('Three disciplines. One subscription.');
    expect(pillars).not.toMatch(/View \w+ support|Your own login|Included in your price/);
    expect(pillars).toMatch(/Read more/);
    expect(pillars).toContain('SERVICE_PAGES');
  });

  // Zjak, 2026-10-11: Accounting, Bookkeeping, Payroll; four items per card,
  // and each item is a card under that page's "What's included".
  it('orders the cards and ties each service page to its card', () => {
    expect(SERVICE_PAGES.map((s) => s.slug)).toEqual(['accounting', 'bookkeeping', 'payroll']);
    expect(ACCOUNTING.hook).toBe('Compliance, covered.');
    for (const svc of SERVICE_PAGES) {
      expect(svc.items, svc.slug).toHaveLength(4);
      expect(svc.href).toBe(`/${svc.slug}`);
      const page = src(`app/(site)/${svc.slug}/page.tsx`);
      expect(page, svc.slug).toContain(`<ServiceIncluded items={${svc.slug.toUpperCase()}.items} />`);
      expect(page, svc.slug).not.toMatch(/const INCLUDED|OTHER_SERVICES/);
      expect(page, svc.slug).toContain(`<ServiceConnects current="${svc.slug}" />`);
    }
  });

  it('shows no packages on the homepage; the calculator carries them', () => {
    expect(src('app/(site)/page.tsx')).not.toMatch(/PackagesTeaser/);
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
    expect(roadmap()).toMatch(/ONBOARDING_CHECKLIST\.map/);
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
    expect(src('components/pricing/Step2Tiers.tsx')).not.toMatch(/links\.booking/);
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

  it('the homepage no longer carries the contact section', () => {
    expect(src('app/(site)/page.tsx')).not.toMatch(/ContactSection/);
  });
});

describe('contact form layout (Zjak, 2026-10-12)', () => {
  it('asks turnover, team size and books as dropdowns, then the services checklist', async () => {
    const { CONTACT_QUESTIONS } = await import('@/config/contactQuestions');
    expect(Object.keys(CONTACT_QUESTIONS)).toEqual(['turnover', 'teamSize', 'booksNow', 'services']);
    const form = src('components/contact/ContactForm.tsx');
    expect(form).toMatch(/\['turnover', 'teamSize', 'booksNow'\] as const\)\.map/);
    expect(form).toMatch(/<SelectField/);
    expect(form).toMatch(/<ServiceChecklist/);
    expect(form).not.toMatch(/mainReason|choice-chip/);
    expect(src('app/(site)/contact/page.tsx')).toMatch(/Let&apos;s get in touch/);
  });
});

describe('contact form tweaks (Zjak, 2026-10-13; sentence case and button per the full-site audit)', () => {
  it('no section titles or phone field, renamed dropdowns, two send buttons', async () => {
    const { CONTACT_QUESTIONS } = await import('@/config/contactQuestions');
    expect(CONTACT_QUESTIONS.turnover.label).toBe('Annual revenue');
    expect(CONTACT_QUESTIONS.teamSize.label).toBe('Team size');
    for (const key of ['turnover', 'teamSize', 'booksNow'] as const) {
      expect(CONTACT_QUESTIONS[key].placeholder).toBe('Choose an option');
    }
    expect(CONTACT_QUESTIONS.services).not.toHaveProperty('hint');
    const form = src('components/contact/ContactForm.tsx');
    expect(form).not.toMatch(/<legend|About you|setPhone/);
    expect(form).toMatch(/send\('message'\)/);
    expect(form).toMatch(/send\('meeting'\)/);
    // Both buttons name the action: "Book a fit call", as on every CTA (full-site audit, 2026-10-13).
    expect(form).toMatch(/Book a fit call/);
    expect(form).not.toMatch(/Book a meeting/);
    // Only the free-text box is optional.
    expect(form.match(/\boptional\b>/g)).toHaveLength(1);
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

  it('names the product a subscription from the button to the proposal', () => {
    expect(src('config/calculatorCopy.ts')).toMatch(/PRICING_PAGE_HEADING = 'Build your subscription'/);
    expect(src('lib/email/messages.mjs')).not.toMatch(/building a package/);
    expect(src('app/proposal/[token]/page.tsx')).not.toMatch(/proposed package|Build your package|build your package/);
    expect(src('app/proposal/confirm/[ctoken]/page.tsx')).not.toMatch(/Build your package/);
  });

  it('has no uppercase micro-labels on the problem cards or the signing document', () => {
    expect(src('components/landing/ProblemCards.tsx')).not.toMatch(/uppercase/);
    expect(src('components/proposal/ProposalSections.tsx')).not.toMatch(/uppercase/);
    expect(src('app/proposal/[token]/page.tsx')).not.toMatch(/uppercase/);
    expect(src('lib/proposal/renderProposalDocumentHtml.ts')).not.toMatch(/text-transform:uppercase/);
  });

  it('tells card 4 as a scene', () => {
    expect(src('components/landing/ProblemCards.tsx')).toMatch(/Sunday night is admin night/);
    expect(src('components/landing/ProblemCards.tsx')).not.toMatch(/owner dependence/);
  });
});

describe('after signing (full-site audit A02/A03, 2026-10-13)', () => {
  it('points the signed page at the onboarding checklist in the homepage words', () => {
    const moment = src('components/proposal/SignedMoment.tsx');
    expect(moment).toMatch(/href="\/resources\/onboarding-checklist"/);
    expect(moment).toMatch(/Start gathering what we&rsquo;ll need/);
  });

  // One-step signing (proposal-journey PR 1, Zjak 2026-11-30): the signed page
  // ends on four numbered steps and one filled button; the Handing over card
  // came off. Page and email share the steps.
  it('the signed moment shows the four next steps, shared with the signed email', () => {
    expect(src('app/proposal/[token]/page.tsx')).toContain('<SignedMoment');
    const moment = src('components/proposal/SignedMoment.tsx');
    // A signed renewal swaps in its own steps (PR 6 F5); everyone else gets these.
    expect(moment).toMatch(/renewalSteps \?\? SIGNED_NEXT_STEPS/);
    expect(moment).toMatch(/: steps\)\.map/);
    expect(moment).toMatch(/deliveryPending \? \[SIGNED_COPY_ON_ITS_WAY/);
    expect(moment).not.toMatch(/HANDING_OVER_CARD/);
    expect(moment).not.toMatch(/variant="outline"/);
    const messages = src('lib/email/messages.mjs');
    expect(messages).toMatch(/Within 2 business days we email you from team@capucor\.com/);
    expect(messages).toMatch(/We send your first invoice, payable by EFT\./);
    expect(messages).toMatch(/Didn\u2019t sign this\? Reply to this email and we\u2019ll cancel it\./);
  });

  // Paper like the proposal, and one icon only, the tick (design review G2,
  // Zjak 2026-10-26; "too many icons", 2026-10-18).
  it('the signed moment is on paper with one icon, the tick', () => {
    const moment = src('components/proposal/SignedMoment.tsx');
    expect(moment).toContain('document-paper');
    expect(moment).toMatch(/import \{ Check \} from 'lucide-react'/);
    expect(src('app/proposal/confirm/[ctoken]/page.tsx')).not.toMatch(/lucide-react/);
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
    expect(page).toMatch(/freshProposalMailto\(refNumber\)[^]*Ask for a fresh proposal[^]*variant="outline"[^]*Build your subscription/);
    // F4 (PR 6, Zjak 2026-12-01): an expired renewal offers no public calculator.
    expect(page).toMatch(/reason === 'expired' && \([^]*Build your subscription/);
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

describe('payroll-only review copy promises no choice (Zjak, 2026-12-01)', () => {
  it('uses the one-package lines on the payroll path', async () => {
    const copy = await import('@/config/calculatorCopy');
    expect(copy.REVIEW_GET_PROPOSAL.payrollBody).toBe(
      'We email you your proposal. Review it and sign from that email. It takes about 2 minutes.',
    );
    expect(copy.AFTER_YOU_SIGN_PAYROLL[1]).toBe('You review and sign online from that email.');
    expect(src('components/pricing/ReviewStep.tsx')).toMatch(/payrollOnly \? REVIEW_GET_PROPOSAL\.payrollBody/);
  });
});
