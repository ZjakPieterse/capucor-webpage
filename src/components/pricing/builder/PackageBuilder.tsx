'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CalendarRange,
  Check,
  ChevronUp,
  FileText,
  Gauge,
  MessageCircle,
  Pencil,
  ReceiptText,
  Sun,
  UserRound,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PageOne, PageTwo } from '@/components/landing/HeroReviewExcerpt';
import { cn, formatZAR } from '@/lib/utils';
import { formatBandLabel } from '@/lib/pricing';
import { jumpToTop } from '@/lib/pageScroll';
import { focusStepHeading } from '@/lib/stepFocus';
import type { PackageLineSlug } from '@/lib/packagePricing';
import { leftOutItems, packageDetails, payRhythm, personalTaxName, REVIEW_NAME } from '@/lib/packageDetails';
import {
  mayReviewYearly,
  priceRenewal,
  settleChoices,
  STARTING_CHOICES,
  type RenewalBusiness,
  type RenewalChoices,
} from '@/lib/internal/renewalPricing';
import { parsePlan } from '@/lib/calculatorFlow';
import { PAY_FREQUENCIES, PRIORITY_SUPPORT_FOR_NEW_CLIENTS, type PayFrequency, type Processing, type ReviewFrequency } from '@/config/packageParts';
import { PRICING_PAGE_HEADING, PRICING_PAGE_INTROS, stepAnnouncement } from '@/config/calculatorCopy';
import {
  BOOKS_COPY,
  BUILDER_COPY,
  BUSINESS_HINTS,
  DAILY_COPY,
  FINAL_COPY,
  PAGE_COPY,
  REVIEW_COPY,
  SUPPORT_COPY,
} from '@/config/packageBuilderCopy';
import type { Bracket, BracketValue, CalculatorAnswers, CalculatorPlan, Testimonial } from '@/types';
import { AnswerRecap } from '../AnswerRecap';
import { BusinessStep, type BusinessField } from '../BusinessStep';
import { CalculatorProgress } from '../CalculatorProgress';
import { PlanChoice } from '../PlanChoice';
import { ActivateProposalModal, type PackageRequest } from '../ActivateProposalModal';
import { BottomCTA, TrustBar } from '../PricingFooter';
import { TestimonialSpotlight } from '../TestimonialSpotlight';
import { ChoiceTiles, SwitchCard } from './ChoiceTiles';
import { MonthLine } from './MonthLine';
import { useScreenHistory, type Place, type Screen } from './useScreenHistory';
import { deltaText, FillingPanel, PriceFigure, type PanelSection } from './FillingPanel';
import { PackageDetails } from './PackageDetails';

// One page per service (Zjak, 2026-12-29), each filling its own section of the
// price block, which doubles as the progress indicator.
const SERVICES = [
  { screen: 'accounting', title: 'Accounting and tax', lines: ['accounting', 'vat', 'xero'] },
  { screen: 'bookkeeping', title: 'Bookkeeping', lines: ['bookkeeping', 'xero', 'suppliers', 'kpi-pulse'] },
  { screen: 'payroll', title: 'Payroll', lines: ['payroll'] },
  { screen: 'support', title: 'Add-ons', lines: ['priority-support', 'personal-tax'] },
] as const satisfies { screen: Screen; title: string; lines: PackageLineSlug[] }[];

/** Weekly is recommended above 200 transactions a month (Zjak, 2026-12-28): band 8 is "up to 225". */
const WEEKLY_FROM_BAND = 8;
const EASE = [0.16, 1, 0.3, 1] as const;

const ADVERB: Record<Processing, string> = { monthly: 'every month', weekly: 'every week', daily: 'every working day' };
const people = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Takes focus as it arrives, once the screen before it has gone. */
function StepHeading({ children }: { children: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <h2 ref={ref} tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none sm:text-[1.75rem] sm:leading-tight">
      {children}
    </h2>
  );
}

export function PackageBuilder({
  brackets,
  testimonial = null,
}: {
  brackets: Bracket[];
  /** Shown on the finished package; nothing appears until there is a real one. */
  testimonial?: Testimonial | null;
}) {
  const reduceMotion = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const { place, open, swap } = useScreenHistory('plan');
  const [plan, setPlan] = useState<CalculatorPlan | null>(null);
  const [bands, setBands] = useState<Record<string, BracketValue>>({});
  const [vat, setVat] = useState(true);
  const [payroll, setPayroll] = useState(true);
  const [frequencies, setFrequencies] = useState<PayFrequency[]>(['monthly']);
  const [picked, setPicked] = useState<RenewalChoices>(STARTING_CHOICES);
  const [delta, setDelta] = useState(0);
  /** Pages opened so far: their part of the price is showing. */
  const [visited, setVisited] = useState<Screen[]>([]);
  const [sampleOpen, setSampleOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  // The phone's look into the package. Tied to the screen it was opened on, so
  // the browser's Back closes it with the screen.
  const [peekAt, setPeekAt] = useState<Place | null>(null);

  const payrollOnly = plan === 'payroll';
  const hasPayroll = payrollOnly || payroll;
  const ordinal = (slug: string) => (typeof bands[slug] === 'number' ? (bands[slug] as number) : undefined);
  const business: RenewalBusiness = {
    service: payrollOnly ? 'payroll' : 'accounting',
    revenueOrdinal: ordinal('accounting'),
    transactionsOrdinal: ordinal('bookkeeping'),
    vatRegistered: vat,
    hasPayroll,
    employeesOrdinal: ordinal('payroll'),
    frequencies,
  };
  const choices = settleChoices(picked, business);
  const priced = priceRenewal(business, choices, brackets);
  const total = priced?.ok ? priced.totalMonthlyZAR : 0;

  const businessDone = payrollOnly
    ? ordinal('payroll') !== undefined
    : ordinal('accounting') !== undefined &&
      ordinal('bookkeeping') !== undefined &&
      (!payroll || ordinal('payroll') !== undefined);

  const services = SERVICES.filter((s) => (s.screen === 'payroll' ? hasPayroll : s.screen === 'support' || !payrollOnly));
  const screens: Screen[] = ['plan', 'business', ...services.map((s) => s.screen), 'package'];
  // The browser's Forward can ask for a screen whose answers have since
  // changed; show the last one that can still be answered.
  const reachable = (s: Screen) => s === 'plan' || (plan !== null && screens.includes(s) && (s === 'business' || businessDone));
  const allowed: Screen = reachable(place.screen) ? place.screen : plan === null ? 'plan' : 'business';
  // Payroll added from the finished package: ask how often staff are paid
  // before showing the package again, whichever way the visitor returns to it.
  const payUnasked = allowed === 'package' && hasPayroll && !visited.includes('payroll');
  const screen: Screen = payUnasked ? 'payroll' : allowed;
  const editing = place.editing && screen === place.screen;
  const index = screens.indexOf(screen);
  const shaping = index >= 2 && screen !== 'package';

  // The site's links /pricing?plan=accounting|payroll open that plan's form.
  // Read once on mount from the URL, not through useSearchParams, so the page
  // stays statically rendered (ISR).
  const planRead = useRef(false);
  useEffect(() => {
    if (planRead.current) return;
    planRead.current = true;
    const fromUrl = parsePlan(new URLSearchParams(window.location.search).get('plan'));
    if (!fromUrl) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the server HTML has no query, so the plan can only be read after mount
    setPlan(fromUrl);
    swap('business');
  }, [swap]);

  // Every move, the browser's own Back and Forward included.
  const shown = useRef(place);
  useEffect(() => {
    if (shown.current === place) return;
    shown.current = place;
    jumpToTop();
    // The later screens' headings focus themselves (StepHeading).
    focusStepHeading(root.current);
  }, [place]);

  function go(to: Screen) {
    setDelta(0);
    setVisited((v) => [...new Set([...v, screen, to])]);
    open(to);
  }
  function edit(to: Screen, field: BusinessField | null = null) {
    setDelta(0);
    open(to, { editing: true, field });
  }
  function back() {
    setDelta(0);
    // The same step as the browser's Back, so the two never disagree.
    if (place.depth > 0) window.history.back();
    else swap(screens[index - 1]!);
  }
  function next() {
    if (payUnasked) {
      setDelta(0);
      setVisited((v) => [...v, 'payroll']);
      jumpToTop();
      return;
    }
    if (editing) back();
    else go(screens[index + 1]!);
  }

  // The fee for the parts opened so far; all of it once the package has been seen.
  // Nothing while an answer about the business is missing: there is no price then.
  const showing = (s: Screen) =>
    priced?.ok === true && (editing || s === screen || visited.includes(s) || visited.includes('package'));
  // One Xero upgrade covers invoicing and supplier bills: it counts under
  // accounting when invoicing is on, otherwise under bookkeeping.
  const amountOf = (result: ReturnType<typeof priceRenewal>, s: (typeof SERVICES)[number], invoicing: boolean) => {
    const slugs: readonly PackageLineSlug[] = s.lines;
    const here = (slug: PackageLineSlug) =>
      slugs.includes(slug) && (slug !== 'xero' || s.screen === (invoicing ? 'accounting' : 'bookkeeping'));
    return result?.ok ? result.lines.filter((l) => here(l.slug)).reduce((sum, l) => sum + l.price, 0) : 0;
  };
  const soFarOf = (result: ReturnType<typeof priceRenewal>, invoicing: boolean) =>
    services.filter((s) => showing(s.screen)).reduce((sum, s) => sum + amountOf(result, s, invoicing), 0);
  const soFar = soFarOf(priced, choices.xeroInvoicing);
  const later = (c: RenewalChoices, f: PayFrequency[]) => {
    const b = { ...business, frequencies: f };
    return soFarOf(priceRenewal(b, settleChoices(c, b), brackets), c.xeroInvoicing) - soFar;
  };
  // What a choice adds to or takes off the price showing.
  function choose(change: Partial<RenewalChoices>) {
    // Settled, so a choice ruled out along the way never comes back by itself.
    const nextChoices = settleChoices({ ...choices, ...change }, business);
    setDelta(later(nextChoices, frequencies));
    setPicked(nextChoices);
  }
  /** A change to the business settles the choices too: a yearly review it rules out is gone for good. */
  function settleFor(change: Partial<typeof business>) {
    setPicked(settleChoices(choices, { ...business, ...change }));
  }
  function togglePay(f: PayFrequency) {
    const nextList = frequencies.includes(f) ? frequencies.filter((x) => x !== f) : [...frequencies, f];
    // At least one stays chosen, so there is always a price.
    if (nextList.length === 0) return;
    setDelta(later(choices, nextList));
    setFrequencies(nextList);
  }

  const label = (slug: string) =>
    formatBandLabel(slug, brackets.find((b) => b.service_slug === slug && b.ordinal === bands[slug])?.label ?? null) ?? '';
  const transactions = label('bookkeeping').toLowerCase();
  const suggestWeekly = (business.transactionsOrdinal ?? 0) % 1000 >= WEEKLY_FROM_BAND;
  // Monthly pay goes without saying; any other rhythm is named, as it moves the price.
  const staff =
    `Payroll for ${label('payroll')}` +
    (frequencies.length === 1 && frequencies[0] === 'monthly' ? '' : `, paid ${payRhythm(frequencies)}`);

  const included: Record<(typeof SERVICES)[number]['screen'], string[]> = {
    accounting: [
      'Annual financial statements',
      'SARS & CIPC submission',
      ...(vat ? ['VAT returns'] : []),
      `${REVIEW_NAME[choices.review]} business review`,
      'Xero accounting software',
      ...(choices.xeroInvoicing ? ['Customer invoicing from Xero'] : []),
    ],
    bookkeeping: [
      `Books updated ${ADVERB[choices.processing]}`,
      ...(choices.kpiPulse ? ['Weekly KPI pulse'] : []),
      ...(choices.supplierManagement ? ['Supplier bills recorded and checked'] : []),
    ],
    payroll: [staff, 'Payslips, PAYE, UIF and COIDA'],
    support: [
      ...(choices.prioritySupport ? ['Priority support'] : []),
      ...(choices.personalTaxPeople > 0
        ? [personalTaxName(choices.personalTaxPeople)]
        : []),
    ],
  };
  const sections: PanelSection[] = services.map((s) => ({
    id: s.screen,
    title: s.title,
    state: s.screen === screen ? 'current' : showing(s.screen) ? 'done' : 'waiting',
    amount: amountOf(priced, s, choices.xeroInvoicing),
    lines: s.screen === 'support' && included.support.length === 0 ? ['Nothing added'] : included[s.screen],
  }));

  const feeLine: Record<PackageLineSlug, { text: string; to: Screen; field?: BusinessField }> = {
    accounting: {
      text: `Accounting and tax, with a ${REVIEW_NAME[choices.review].toLowerCase()} business review`,
      to: 'accounting',
    },
    bookkeeping: { text: `Bookkeeping, updated ${ADVERB[choices.processing]}`, to: 'bookkeeping' },
    vat: { text: 'VAT returns', to: 'business', field: 'vat' },
    xero: {
      text: choices.xeroInvoicing ? 'Customer invoicing from Xero' : 'Xero plan for supplier bills',
      to: choices.xeroInvoicing ? 'accounting' : 'bookkeeping',
    },
    suppliers: { text: 'Supplier bills', to: 'bookkeeping' },
    payroll: { text: staff, to: 'payroll' },
    'priority-support': { text: 'Priority support', to: 'support' },
    'kpi-pulse': { text: 'Weekly KPI pulse', to: 'bookkeeping' },
    'personal-tax': {
      text: personalTaxName(choices.personalTaxPeople),
      to: 'support',
    },
  };

  const detailsInput = {
    payrollOnly,
    hasPayroll,
    vat,
    choices,
    frequencies,
    employees: label('payroll'),
    prioritySupportOffered: PRIORITY_SUPPORT_FOR_NEW_CLIENTS,
  };

  const answers = {
    needsAccounting: !payrollOnly,
    needsPayroll: hasPayroll,
    vatRegistered: payrollOnly ? null : vat,
  } as CalculatorAnswers;
  // What the form sends: the answers, never a price. The server prices them.
  const request: PackageRequest | null = priced?.ok
    ? {
        accounting: payrollOnly
          ? null
          : {
              revenueOrdinal: business.revenueOrdinal!,
              transactionsOrdinal: business.transactionsOrdinal!,
              vatRegistered: vat,
              processing: choices.processing,
              review: choices.review,
              xeroInvoicing: choices.xeroInvoicing,
              supplierManagement: choices.supplierManagement,
            },
        payroll: hasPayroll ? { employeesOrdinal: business.employeesOrdinal!, frequencies } : null,
        prioritySupport: choices.prioritySupport,
        kpiPulse: choices.kpiPulse,
        personalTaxPeople: choices.personalTaxPeople,
      }
    : null;
  const payNext = hasPayroll && !visited.includes('payroll');
  const nextLabel = editing
    ? BUILDER_COPY.backToPackage
    : payUnasked || screens[index + 1] === 'package'
      ? BUILDER_COPY.finish
      : BUILDER_COPY.next;
  const nextButton = (className?: string, text: string = nextLabel) => (
    <Button size="lg" onClick={next} className={cn('gradient-cta gap-2 px-6', className)}>
      <span className="relative z-[2] inline-flex items-center gap-2">
        {text} <ArrowRight aria-hidden />
      </span>
    </Button>
  );
  const sendButton = (className?: string) => (
    <Button size="lg" onClick={() => setFormOpen(true)} className={cn('gradient-cta cta-armed gap-2 px-6', className)}>
      <span className="relative z-[2] inline-flex items-center gap-2">
        {BUILDER_COPY.send} <ArrowRight aria-hidden />
      </span>
    </Button>
  );

  function heading(title: string, intro: string) {
    return (
      <div className="mb-6 sm:mb-8">
        <StepHeading>{title}</StepHeading>
        <p className="mt-2 max-w-xl text-pretty text-base leading-relaxed text-muted-foreground">{intro}</p>
      </div>
    );
  }

  const payQuestion = (
    <div role="group" aria-labelledby="pay-title" className="pay-grid">
      {PAY_FREQUENCIES.map((f) => (
        <button
          key={f}
          type="button"
          role="checkbox"
          aria-checked={frequencies.includes(f)}
          onClick={() => togglePay(f)}
          className="switch-row pay-option"
        >
          {DAILY_COPY.frequencies[f]}
          <span aria-hidden className="pay-box">
            <Check className="h-3 w-3" strokeWidth={3.5} />
          </span>
        </button>
      ))}
    </div>
  );

  /** A question inside a service's page. */
  const ask = (title: string, body?: string, id?: string) => (
    <div className="mb-4">
      <h3 id={id} className="text-h4 font-semibold tracking-tight">{title}</h3>
      {body && <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">{body}</p>}
    </div>
  );

  function question() {
    if (screen === 'accounting') {
      const icons = { yearly: FileText, quarterly: CalendarRange, monthly: CalendarDays };
      const values: ReviewFrequency[] = mayReviewYearly(business)
        ? ['yearly', 'quarterly', 'monthly']
        : ['quarterly', 'monthly'];
      return (
        <>
          {heading(PAGE_COPY.accounting.title, PAGE_COPY.accounting.intro)}
          {ask(REVIEW_COPY.title, REVIEW_COPY.intro)}
          <ChoiceTiles
            label={REVIEW_COPY.title}
            value={choices.review}
            onChoose={(review) => choose({ review })}
            tiles={values.map((value) => ({
              value,
              ...REVIEW_COPY.options[value],
              Icon: icons[value],
              recommended: value === 'quarterly',
            }))}
          />
          <Button variant="outline" onClick={() => setSampleOpen(true)} className="mt-4">
            {REVIEW_COPY.sampleOpen}
          </Button>
          <div className="mt-8 border-t border-white/10 pt-7">
            {ask(PAGE_COPY.accounting.invoicing)}
            <SwitchCard
              {...DAILY_COPY.invoicing}
              Icon={FileText}
              on={choices.xeroInvoicing}
              onChange={(xeroInvoicing) => choose({ xeroInvoicing })}
            />
          </div>
        </>
      );
    }
    if (screen === 'bookkeeping') {
      const icons = { monthly: CalendarRange, weekly: CalendarDays, daily: Sun };
      return (
        <>
          {heading(PAGE_COPY.bookkeeping.title, BOOKS_COPY.intro)}
          {ask(BOOKS_COPY.title)}
          <ChoiceTiles
            label={BOOKS_COPY.title}
            value={choices.processing}
            onChoose={(processing) => choose({ processing })}
            tiles={(['monthly', 'weekly', 'daily'] as const).map((value) => ({
              value,
              ...BOOKS_COPY.options[value],
              Icon: icons[value],
              recommended: value === 'weekly' && suggestWeekly,
            }))}
          />
          <p className="choice-note">
            {suggestWeekly
              ? `At ${transactions} a month, we recommend every week, so questions are cleared up while you still remember the details.`
              : `At ${transactions} a month, every month is a good place to start.`}
          </p>
          <MonthLine processing={choices.processing} />
          <div className="mt-8 border-t border-white/10 pt-7">
            {ask(PAGE_COPY.bookkeeping.extras, DAILY_COPY.intro)}
            <div className="space-y-3.5">
              <SwitchCard
                title={SUPPORT_COPY.pulse.title}
                body={
                  choices.processing === 'monthly'
                    ? `${SUPPORT_COPY.pulse.body} ${SUPPORT_COPY.pulse.locked}`
                    : SUPPORT_COPY.pulse.body
                }
                Icon={Gauge}
                on={choices.kpiPulse}
                disabled={choices.processing === 'monthly'}
                onChange={(kpiPulse) => choose({ kpiPulse })}
              />
              <SwitchCard
                {...DAILY_COPY.suppliers}
                Icon={ReceiptText}
                on={choices.supplierManagement}
                onChange={(supplierManagement) => choose({ supplierManagement })}
              />
            </div>
          </div>
        </>
      );
    }
    if (screen === 'payroll') {
      return (
        <>
          {heading(PAGE_COPY.payroll.title, `${DAILY_COPY.payrollIntro} ${PAGE_COPY.payroll.filing}`)}
          {ask(DAILY_COPY.payrollTitle, DAILY_COPY.pay.body, 'pay-title')}
          {payQuestion}
        </>
      );
    }
    const counts = Array.from({ length: 11 }, (_, n) => n);
    const countLabel = (n: number) => (n === 0 ? 'None' : people(n, 'person', 'people'));
    return (
      <>
        {heading(PAGE_COPY.support.title, SUPPORT_COPY.intro)}
        <div className="space-y-3.5">
          {PRIORITY_SUPPORT_FOR_NEW_CLIENTS && (
            <SwitchCard
              {...SUPPORT_COPY.priority}
              Icon={MessageCircle}
              on={choices.prioritySupport}
              onChange={(prioritySupport) => choose({ prioritySupport })}
            />
          )}
          <div className={cn('switch-row option-row is-field', choices.personalTaxPeople > 0 && 'is-on')}>
            <span aria-hidden className="svc-icon option-icon">
              <UserRound className="h-5 w-5" strokeWidth={1.75} />
            </span>
            <span className="min-w-0 flex-1">
              <span id="tax-title" className="block font-semibold tracking-tight">
                {SUPPORT_COPY.tax.title}
              </span>
              <span className="mt-1 block text-sm font-normal leading-relaxed text-muted-foreground">
                {payrollOnly ? SUPPORT_COPY.tax.body : `${SUPPORT_COPY.tax.body} ${SUPPORT_COPY.tax.own}`}
              </span>
            </span>
            <Select
              value={String(choices.personalTaxPeople)}
              onValueChange={(v) => choose({ personalTaxPeople: Number(v) })}
              items={Object.fromEntries(counts.map((n) => [String(n), countLabel(n)]))}
            >
              <SelectTrigger
                aria-labelledby="tax-title"
                className="tax-trigger rounded-xl border-2 border-border bg-background/60 px-3.5 text-base data-[size=default]:h-12"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end" alignItemWithTrigger={false} sideOffset={6} className="max-h-72 rounded-xl p-1.5">
                {counts.map((n) => (
                  <SelectItem key={n} value={String(n)} className="rounded-lg py-2.5 pl-3 pr-9 text-base">
                    {countLabel(n)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </>
    );
  }

  const slide = {
    initial: reduceMotion ? false : { opacity: 0, x: 20 },
    animate: { opacity: 1, x: 0 },
    exit: reduceMotion ? undefined : { opacity: 0, x: -20, pointerEvents: 'none' as const, transition: { duration: 0.2 } },
    transition: { duration: reduceMotion ? 0 : 0.4, ease: EASE },
  };
  const intro = screen === 'plan' || screen === 'business' ? PRICING_PAGE_INTROS[screen] : null;

  return (
    <>
    <div ref={root} className={cn('mx-auto max-w-[1090px] px-6 pb-4 lg:pb-6', intro ? 'pt-16 sm:pt-20' : 'pt-10 sm:pt-12')}>
      {intro ? (
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{intro.heading}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{intro.intro}</p>
        </div>
      ) : (
        <h1 className="sr-only">{PRICING_PAGE_HEADING}</h1>
      )}
      <div className={cn(screen !== 'plan' && 'lg:hidden')}>
        <CalculatorProgress value={(index + 1) / screens.length} wide={!intro} />
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {place.depth > 0 ? stepAnnouncement(index + 1, screens.length) : ''}
      </p>

      {screen === 'plan' && (
        <PlanChoice
          value={plan}
          onChoose={(p) => {
            setPlan(p);
            if (p !== plan) setVisited([]);
            go('business');
          }}
        />
      )}
      {screen === 'business' && (
        <div className="builder-grid text-left">
          <motion.div {...slide} className="min-w-0">
            <BusinessStep
              brackets={brackets}
              selectedBrackets={bands}
              answers={answers}
              payrollOnly={payrollOnly}
              canProceed={businessDone}
              focusField={place.field}
              hints={BUSINESS_HINTS}
              nextLabel={editing && !payNext ? BUILDER_COPY.backToPackage : BUILDER_COPY.next}
              onBracket={(slug, value) => {
                setBands((b) => ({ ...b, [slug]: value }));
                if (slug === 'accounting') settleFor({ revenueOrdinal: Number(value) });
              }}
              onSwitch={(key, value) => {
                if (key !== 'vatRegistered') return setPayroll(value);
                setVat(value);
                settleFor({ vatRegistered: value });
              }}
              onBack={back}
              onNext={next}
            />
          </motion.div>
          <div className="builder-panel">
            <FillingPanel sections={sections} soFar={soFar} delta={0} />
          </div>
        </div>
      )}

      {shaping && (
        <div className="builder-grid">
          <div className="min-w-0">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={screen} {...slide}>
                {question()}
              </motion.div>
            </AnimatePresence>
            <div className="mt-8 flex items-center justify-between gap-3">
              <Button variant="outline" size="lg" onClick={back}>
                <ArrowLeft aria-hidden /> Back
              </Button>
              {nextButton('builder-inline-cta')}
            </div>
          </div>
          {/* The one thing that stays still while the questions change. */}
          <div className="builder-panel">
            <FillingPanel sections={sections} soFar={soFar} delta={delta} />
          </div>
        </div>
      )}

      {screen === 'package' && priced?.ok && (
        <motion.div {...slide} className="space-y-6">
          <div>
            <StepHeading>{FINAL_COPY.title}</StepHeading>
            <p className="mt-2 text-base text-muted-foreground">{FINAL_COPY.intro}</p>
          </div>
          <AnswerRecap brackets={brackets} selectedBrackets={bands} answers={answers} onEdit={(f) => edit('business', f)} />
          <article
            aria-labelledby="final-title"
            className="tier-card popular-card premium-glass final-card relative rounded-2xl border-2 border-white/10"
          >
            <span aria-hidden className="tier-card-edge" />
            <div className="final-lead">
              <h3 id="final-title" className="text-xl font-semibold tracking-tight">
                {BUILDER_COPY.panelTitle}
              </h3>
              <div className="final-price mt-4">
                <PriceFigure amount={total} countFrom={0} />
              </div>
              <p className="mt-2 text-sm text-foreground/85">{BUILDER_COPY.noVat}</p>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{FINAL_COPY.note}</p>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                {payrollOnly ? FINAL_COPY.catchUpPayroll : FINAL_COPY.catchUp}
              </p>
              {!payrollOnly && (
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{FINAL_COPY.switching}</p>
              )}
              {sendButton('builder-inline-cta mt-6 w-full')}
            </div>
            <div className="final-lines">
              <h4 className="text-sm font-medium text-muted-foreground">{FINAL_COPY.breakdown}</h4>
              <ul className="mt-2">
                {priced.lines.map((line) => (
                  <li key={line.slug} className="fee-line">
                    <button
                      type="button"
                      onClick={() => edit(feeLine[line.slug].to, feeLine[line.slug].field)}
                      aria-label={`Change ${feeLine[line.slug].text}`}
                      className="fee-line-edit"
                    >
                      <span>{feeLine[line.slug].text}</span>
                      <Pencil aria-hidden className="h-3.5 w-3.5 shrink-0" />
                    </button>
                    <span className="whitespace-nowrap font-semibold tabular-nums">{formatZAR(line.price)}</span>
                  </li>
                ))}
              </ul>
              <div className="flex items-baseline justify-between gap-4 pt-5 text-h4 font-semibold">
                <span>Total a month</span>
                <span className="whitespace-nowrap font-bold tabular-nums">{formatZAR(total)}</span>
              </div>
            </div>
          </article>
          <PackageDetails
            groups={packageDetails(detailsInput)}
            leftOut={leftOutItems(detailsInput)}
            onAdd={(to) => edit(to, to === 'business' ? 'payroll' : null)}
          />
          <Button variant="outline" size="lg" onClick={back}>
            <ArrowLeft aria-hidden /> Back
          </Button>
        </motion.div>
      )}

      {testimonial && screen === 'package' && (
        <div className="mt-10">
          <TestimonialSpotlight testimonial={testimonial} />
        </div>
      )}
      <TrustBar />

      {(shaping || screen === 'package') && (
        <div className="builder-bar">
          {screen === 'package' ? (
            <div className="bar-price">
              <PriceFigure amount={total} />
              <span className="mt-1 block whitespace-nowrap text-xs text-muted-foreground">{BUILDER_COPY.noVat}</span>
            </div>
          ) : (
            <button type="button" aria-haspopup="dialog" onClick={() => setPeekAt(place)} className="bar-price is-button">
              <PriceFigure amount={soFar} />
              <span className="mt-1 flex items-center gap-1 whitespace-nowrap text-xs text-foreground/85">
                {delta === 0 ? (sections.some((x) => x.state === 'waiting') ? BUILDER_COPY.soFar : BUILDER_COPY.peek) : deltaText(delta)}
                {delta !== 0 && <span className="sr-only">. {BUILDER_COPY.peek}</span>}
                <ChevronUp aria-hidden className="h-3.5 w-3.5 text-primary" />
              </span>
            </button>
          )}
          {screen === 'package' ? sendButton() : nextButton(undefined, editing ? BUILDER_COPY.backShort : nextLabel)}
        </div>
      )}

      <Sheet open={shaping && peekAt === place} onOpenChange={(o) => setPeekAt(o ? place : null)}>
        <SheetContent side="bottom" data-lenis-prevent className="peek-sheet">
          <SheetTitle className="sr-only">{BUILDER_COPY.panelTitle}</SheetTitle>
          <FillingPanel sections={sections} soFar={soFar} delta={delta} countFrom={null} />
        </SheetContent>
      </Sheet>

      <Dialog open={sampleOpen} onOpenChange={setSampleOpen}>
        <DialogContent
          showCloseButton={false}
          data-lenis-prevent
          className="max-h-[92dvh] overflow-y-auto overscroll-contain border-0 bg-transparent p-4 ring-0 sm:max-w-[560px]"
        >
          <DialogTitle className="sr-only">{REVIEW_COPY.sampleTitle}</DialogTitle>
          {/* Both pages under each other, for reading; the homepage turns them by itself. */}
          <div className="hero-review sample-pages">
            <article className="hero-review-paper">
              <PageOne />
            </article>
            <article className="hero-review-paper">
              <PageTwo />
            </article>
          </div>
          <DialogClose render={<Button variant="outline" size="lg" className="sample-close" />}>
            {REVIEW_COPY.sampleClose}
          </DialogClose>
        </DialogContent>
      </Dialog>
    </div>
    <BottomCTA />
    {request && <ActivateProposalModal open={formOpen} onOpenChange={setFormOpen} request={request} />}
    </>
  );
}
