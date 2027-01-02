// Calculator focus and step announcements (full-site audit A14, 2026-10-13).
// After each move the new screen's heading takes focus and a polite live
// region names the step. This suite runs in node (no DOM), so it checks the
// pieces: every screen's heading is focusable and marked, the helper focuses
// it, and the calculator announces the step.

import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PlanChoice } from '@/components/pricing/PlanChoice';
import { BusinessStep } from '@/components/pricing/BusinessStep';
import { INTRO_COPY, PROPOSAL_FORM_COPY, stepAnnouncement } from '@/config/calculatorCopy';
import { BUILDER_COPY, CHECK_COPY, PACKAGE_COPY } from '@/config/packageBuilderCopy';
import { STEP_HEADING_SELECTOR, focusStepHeading } from '@/lib/stepFocus';
import { EMPTY_STATE, type CalculatorState } from '@/lib/calculatorPackage';
import { IntroHeading } from '@/components/pricing/IntroHeading';
import { PackageStep } from '@/components/pricing/builder/PackageStep';
import { CheckStep } from '@/components/pricing/builder/CheckStep';
import type { Bracket } from '@/types';

const noop = () => {};
const state: CalculatorState = {
  ...EMPTY_STATE,
  plan: 'accounting',
  revenueOrdinal: 1,
  transactionsOrdinal: 0,
  vat: false,
  payroll: false,
};
const brackets = [
  { service_slug: 'accounting', ordinal: 1, label: '0 – 1 Mil', basic_price: 725, pro_price: 950, premium_price: 1525, active: true },
  { service_slug: 'bookkeeping', ordinal: 0, label: 'Dormant', basic_price: 0, pro_price: 0, premium_price: 0, active: true },
] as unknown as Bracket[];

const bands = { revenue: 'up to R1m', transactions: 'no transactions', employees: '' };

const top = (heading: string) => renderToStaticMarkup(createElement(IntroHeading, { heading, progress: 0.5 }));
// The one h1 on a screen, as rendered.
const headingOf = (html: string) => html.match(/<h1[^>]*>/g) ?? [];

const screens: [string, string][] = [
  [
    'plan tiles',
    renderToStaticMarkup(createElement(IntroHeading, { ...INTRO_COPY.plan, progress: 0.25 })) +
      renderToStaticMarkup(createElement(PlanChoice, { value: null, onChoose: noop })),
  ],
  [
    'business form',
    renderToStaticMarkup(createElement(IntroHeading, { ...INTRO_COPY.business, progress: 0.5 })) +
      renderToStaticMarkup(
      createElement(BusinessStep, {
        brackets,
        state,
        onChange: noop,
        onBack: noop,
        onNext: noop,
      }),
    ),
  ],
  [
    'package',
    top(PACKAGE_COPY.title) + renderToStaticMarkup(
      createElement(PackageStep, { state, total: 1275, onChange: noop, onBack: noop, onNext: noop }),
    ),
  ],
  [
    'check',
    top(CHECK_COPY.title) + renderToStaticMarkup(
      createElement(CheckStep, {
        state,
        brackets,
        onChange: noop,
        bands,
        total: 1275,
        lines: [{ slug: 'accounting', price: 725 }],
        request: { accounting: null, payroll: null, prioritySupport: false, kpiPulse: false, personalTaxPeople: 0 },
        contact: { firstName: '', lastName: '', businessName: '', email: '' },
        onContact: noop,
        onSent: noop,
        testimonial: null,
        onBack: noop,
      }),
    ),
  ],
];

describe('every calculator screen has a focusable, marked heading', () => {
  it.each(screens)('%s', (_name, html) => {
    const h1 = headingOf(html);
    expect(h1).toHaveLength(1);
    expect(h1[0]).toContain('tabindex="-1"');
    expect(h1[0]).toContain('data-step-heading');
  });
});

it('puts the way on between the total and the schedule, with the details form always open', () => {
  const html = screens.find(([name]) => name === 'check')![1];
  const at = ['Total monthly charge', BUILDER_COPY.confirm, CHECK_COPY.schedule, PROPOSAL_FORM_COPY.title].map((t) => html.indexOf(t));
  expect(at[0]).toBeGreaterThan(-1);
  expect(at).toEqual([...at].sort((a, b) => a - b));
});

describe('focusStepHeading', () => {
  it('focuses the marked heading without scrolling', () => {
    const focus = vi.fn();
    const querySelector = vi.fn().mockReturnValue({ focus });
    expect(focusStepHeading({ querySelector } as unknown as ParentNode)).toBe(true);
    expect(querySelector).toHaveBeenCalledWith(STEP_HEADING_SELECTOR);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('does nothing without a screen or a heading', () => {
    expect(focusStepHeading(null)).toBe(false);
    expect(focusStepHeading({ querySelector: () => null } as unknown as ParentNode)).toBe(false);
  });
});

describe('the calculator wires focus and the live region', () => {
  const src = readFileSync(join(__dirname, '..', 'components', 'pricing', 'builder', 'PackageBuilder.tsx'), 'utf8');

  it('announces the step in a polite status region', () => {
    expect(src).toMatch(/role="status" aria-live="polite" className="sr-only"/);
    expect(src).toContain('stepAnnouncement(index + 1, SCREENS.length)');
    expect(stepAnnouncement(2, 7)).toBe('Step 2 of 7');
  });
});

describe('the questions beside the fee', () => {
  const render = (over: Partial<CalculatorState> = {}) =>
    renderToStaticMarkup(
      createElement(PackageStep, { state: { ...state, ...over }, total: 1275, onChange: noop, onBack: noop, onNext: noop }),
    );
  const switches = (html: string) => html.match(/<button[^>]*role="switch"[^>]*>/g) ?? [];

  it('keeps the weekly update in view but locked, with its reason, until the books are daily', () => {
    const [, locked] = switches(render());
    expect(locked).toContain('aria-disabled="true"');
    const reason = locked!.match(/aria-describedby="([^"]+)"/)![1];
    expect(render()).toContain(`id="${reason}">Available with daily bookkeeping.<`);
    const [, free] = switches(render({ processing: 'daily' }));
    expect(free).not.toMatch(/aria-disabled|aria-describedby/);
    expect(free).toContain('aria-checked="false"');
  });
  it('offers a yearly review only where the price allows it', () => {
    expect(render()).toContain('>Yearly<');
    expect(render({ vat: true })).not.toContain('>Yearly<');
  });
  it('asks a payroll-only client nothing about the books', () => {
    const html = render({ plan: 'payroll', employeesOrdinal: 1 });
    expect(html).not.toMatch(/business review|update your books|key numbers|supplier bills|Xero/);
    expect(switches(html)).toHaveLength(1);
  });
  it('starts the business form with neither yes nor no chosen', () => {
    const html = renderToStaticMarkup(
      createElement(BusinessStep, { brackets, state: { ...state, vat: null, payroll: null }, onChange: noop, onBack: noop, onNext: noop }),
    );
    const radios = html.match(/<button[^>]*role="radio"[^>]*>/g) ?? [];
    expect(radios).toHaveLength(4);
    expect(radios.join()).not.toContain('aria-checked="true"');
  });
  it('keeps the headcount in view but off until payroll is a yes', () => {
    const headcount = (payroll: boolean | null) =>
      renderToStaticMarkup(
        createElement(BusinessStep, { brackets, state: { ...state, payroll }, onChange: noop, onBack: noop, onNext: noop }),
      ).match(/<button[^>]*data-field="employees"[^>]*>/)![0];
    for (const answer of [null, false]) expect(headcount(answer)).toMatch(/ disabled=""/);
    expect(headcount(true)).not.toMatch(/ disabled=""/);
  });
});
