/**
 * Two calculators (proposal-journey §1, Zjak 2026-11-30): the wiring the
 * pure flow tests (calculator-flow.test.ts) cannot see.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = (p: string) => readFileSync(join(process.cwd(), 'src', p), 'utf8');

describe('calculator split wiring', () => {
  const calc = src('components/pricing/PricingCalculator.tsx');

  it('opens on the plan cards and has no "No to both" screen', () => {
    expect(calc).toMatch(/case 'plan':\s*\n\s*return <PlanChoice/);
    expect(calc).not.toMatch(/NothingToPrice|NOTHING_TO_PRICE/);
    expect(src('components/pricing/PlanChoice.tsx')).toMatch(/href=\{copy\.other\.href\}/);
  });

  it('reads ?plan= once on mount, not through useSearchParams (the page stays ISR)', () => {
    expect(calc).toMatch(/parsePlan\(new URLSearchParams\(window\.location\.search\)\.get\('plan'\)\)/);
    expect(calc.replace(/\/\/.*$/gm, '')).not.toMatch(/useSearchParams\(/);
    expect(src('app/(site)/pricing/page.tsx')).toMatch(/export const revalidate = 3600/);
  });

  it('links the first screen of each plan to the other plan', () => {
    expect(calc).toMatch(/step === FIRST_STEP_OF\[currentPlan\]/);
    expect(calc).toMatch(/footer=\{planSwitch\}/);
  });

  it('service pages open the matching plan', () => {
    expect(src('components/services/ServiceCtaPair.tsx')).toMatch(/\/pricing\?plan=\$\{plan\}/);
    expect(src('components/services/ServiceHero.tsx')).toMatch(/service\.slug === "payroll" \? "payroll" : "accounting"/);
    expect(src('app/(site)/payroll/page.tsx')).toMatch(/<ServiceCtaPair centered plan="payroll" \/>/);
    expect(src('app/(site)/accounting/page.tsx')).toMatch(/<ServiceCtaPair centered plan="accounting" \/>/);
    expect(src('app/(site)/bookkeeping/page.tsx')).toMatch(/<ServiceCtaPair centered plan="accounting" \/>/);
  });

  it('shows the phone total bar on add-ons, not over "Accept and sign" on review (PR 0 finding 3)', () => {
    expect(calc).toMatch(/\{step === 'addons' && \(\s*\n\s*<MobileTotalBar/);
  });
});
