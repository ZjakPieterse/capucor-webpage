// Calculator focus and step announcements (full-site audit A14, 2026-10-13).
// After each move the new screen's heading takes focus and a polite live
// region names the step. This suite runs in node (no DOM), so it checks the
// pieces: every screen's heading is focusable and marked, the helper focuses
// it, the calculator wires both in, and the step count (E4: three screens).

import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PlanChoice } from '@/components/pricing/PlanChoice';
import { BusinessStep } from '@/components/pricing/BusinessStep';
import { PackagesStep } from '@/components/pricing/PackagesStep';
import { stepAnnouncement } from '@/config/calculatorCopy';
import { stepPosition } from '@/lib/calculatorFlow';
import { STEP_HEADING_SELECTOR, focusStepHeading } from '@/lib/stepFocus';
import type { Bracket, CalculatorAnswers, Tier } from '@/types';

const noop = () => {};
const answers: CalculatorAnswers = { needsAccounting: true, vatRegistered: false, needsPayroll: false };
const brackets = [
  { service_slug: 'accounting', ordinal: 1, label: '0 – 1 Mil', basic_price: 725, pro_price: 950, premium_price: 1525, active: true },
  { service_slug: 'bookkeeping', ordinal: 0, label: 'Dormant', basic_price: 0, pro_price: 0, premium_price: 0, active: true },
] as unknown as Bracket[];
const tiers = [
  { slug: 'basic', name: 'Basic', display_order: 1 },
  { slug: 'pro', name: 'Pro', display_order: 2 },
] as Tier[];

// The one h2 on a screen, as rendered.
const headingOf = (html: string) => html.match(/<h2[^>]*>/g) ?? [];

describe('every calculator screen has a focusable, marked heading', () => {
  const screens: [string, string][] = [
    ['plan tiles', renderToStaticMarkup(createElement(PlanChoice, { value: null, onChoose: noop }))],
    [
      'business form',
      renderToStaticMarkup(
        createElement(BusinessStep, {
          brackets,
          selectedBrackets: {},
          answers,
          payrollOnly: false,
          canProceed: false,
          onBracket: noop,
          onSwitch: noop,
          onBack: noop,
          onNext: noop,
        }),
      ),
    ],
    [
      'packages',
      renderToStaticMarkup(
        createElement(PackagesStep, {
          brackets,
          tiers,
          answers,
          payrollOnly: false,
          answerAddons: [],
          selectedServices: new Set(['accounting', 'bookkeeping']),
          selectedBrackets: { accounting: 1, bookkeeping: 0 },
          onEditAnswer: noop,
          onBack: noop,
          onEmail: noop,
        }),
      ),
    ],
  ];

  it.each(screens)('%s', (_name, html) => {
    const h2 = headingOf(html);
    expect(h2).toHaveLength(1);
    expect(h2[0]).toContain('tabindex="-1"');
    expect(h2[0]).toContain('data-step-heading');
  });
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
  const src = readFileSync(join(__dirname, '..', 'components', 'pricing', 'PricingCalculator.tsx'), 'utf8');

  it('focuses the heading as each new screen mounts, once the visitor has moved', () => {
    expect(src).toMatch(/key=\{step\}\s+ref=\{focusNewScreen\}/);
    expect(src).toMatch(/if \(moved\.current\) focusStepHeading\(el\)/);
  });

  it('every move marks it: a tile, Continue, Back and an answer chip all go through move()', () => {
    expect(src).toMatch(/const move = \(fn: \(\) => void\) => \{\s*fn\(\);\s*moved\.current = true;/);
    for (const fn of ['const pickPlan', 'const next', 'const back', 'const editAnswer']) {
      const at = src.indexOf(fn);
      expect(src.slice(at, at + 120), fn).toMatch(/move\(/);
    }
  });

  it('announces the step in a polite status region', () => {
    expect(src).toMatch(/role="status" aria-live="polite" className="sr-only"/);
    expect(src).toContain('stepAnnouncement(position.index, position.total)');
  });
});

describe('stepPosition and the announcement', () => {
  it('three screens on either plan', () => {
    expect(stepPosition('plan')).toEqual({ index: 1, total: 3 });
    expect(stepPosition('business')).toEqual({ index: 2, total: 3 });
    expect(stepPosition('packages')).toEqual({ index: 3, total: 3 });
    expect(stepAnnouncement(2, 3)).toBe('Step 2 of 3');
  });
});
