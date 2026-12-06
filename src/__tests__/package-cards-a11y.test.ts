// The packages screen (build-a-plan E4, Zjak 2026-12-02): package cards are
// articles named by their heading (design review D2); Pro carries the
// Recommended badge and the main action is "Send my proposal". Each card's
// "Choose <package>" button (back by Zjak, 2026-12-06) opens the same form
// with that package pre-selected; no caption under the buttons.

import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PackagesStep } from '@/components/pricing/PackagesStep';
import { PACKAGES_COPY } from '@/config/calculatorCopy';
import type { Bracket, CalculatorAnswers, Tier } from '@/types';

const noop = () => {};
const answers: CalculatorAnswers = { needsAccounting: true, vatRegistered: true, needsPayroll: false };
const brackets = [
  { service_slug: 'accounting', ordinal: 1, label: '0 – 1 Mil', basic_price: 725, pro_price: 950, premium_price: 1525, active: true },
  { service_slug: 'bookkeeping', ordinal: 0, label: 'Dormant', basic_price: 0, pro_price: 0, premium_price: 0, active: true },
] as unknown as Bracket[];
const tiers = [
  { slug: 'basic', name: 'Basic', display_order: 1 },
  { slug: 'pro', name: 'Pro', display_order: 2 },
  { slug: 'premium', name: 'Premium', display_order: 3 },
] as Tier[];

const render = (payrollOnly = false, onEmail: (tierSlug?: string) => void = noop) =>
  renderToStaticMarkup(
    createElement(PackagesStep, {
      brackets,
      tiers,
      answers: payrollOnly ? { needsAccounting: false, vatRegistered: null, needsPayroll: true } : answers,
      payrollOnly,
      selectedServices: new Set(['accounting', 'bookkeeping']),
      selectedBrackets: { accounting: 1, bookkeeping: 0 },
      answerAddons: [],
      onEditAnswer: noop,
      onBack: noop,
      onEmail,
    }),
  );

// Each card's markup, from its <article> to the matching </article>.
const cards = (html: string) => html.match(/<article[\s\S]*?<\/article>/g) ?? [];

describe('package cards (E4)', () => {
  it('renders each package as an article named by its heading, with one Choose button', () => {
    const html = render();
    const list = cards(html);
    expect(list).toHaveLength(3);
    tiers.forEach((t, i) => {
      expect(html).toMatch(new RegExp(`<h3 id="tier-name-${t.slug}"[^>]*>${t.name}</h3>`));
      expect(list[i]!.match(/<button/g)).toHaveLength(1);
      expect(list[i]).toContain(`Choose ${t.name}`);
      expect(list[i]).not.toContain('aria-pressed');
    });
  });

  it('badges Pro as Recommended and offers only Back and the proposal button', () => {
    const html = render();
    const pro = cards(html).find((c) => c.includes('tier-name-pro'))!;
    expect(pro).toContain('Recommended');
    expect(html.match(/Recommended/g)).toHaveLength(1);
    expect(html).toContain(PACKAGES_COPY.action);
    expect(html).not.toMatch(/Choose and sign from the email|Review and sign from the email/);
    expect(html).not.toMatch(/Continue to add-ons|Let&#x27;s talk|Let’s talk|Switch to/);
  });

  it('prices are read out as plain text for screen readers', () => {
    expect(render()).toContain('R 725 a month');
  });

  it('payroll only: one Payroll card, its caption, no comparison table', () => {
    const html = render(true);
    expect(cards(html)).toHaveLength(1);
    expect(html).toContain('Your payroll package');
    expect(html).not.toMatch(/Recommended|Choose /);
  });
});

// Package step value (Zjak, 2026-10-25): Basic names its core lines, Pro and
// Premium open with a neutral "Everything in …, plus:" chip that names the list.
describe('package card lines (package step value)', () => {
  it('without payroll: Basic core lines, no summary line, no payroll, no WhatsApp', () => {
    const html = render();
    const [basic, pro] = cards(html);
    for (const line of ['Dedicated finance team', 'Annual financial statements', 'SARS &amp; CIPC submission', 'Monthly processing']) {
      expect(basic).toContain(line);
    }
    expect(pro).not.toContain('Monthly processing');
    expect(html).not.toMatch(/Core services included|Payroll processing|WhatsApp/);
  });
});
