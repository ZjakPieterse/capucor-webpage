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

  it('opens on the plan tiles, with no escape links (build-a-plan E4, Zjak 2026-12-02)', () => {
    expect(calc).toMatch(/case 'plan':\s*\n\s*return <PlanChoice/);
    expect(calc).not.toMatch(/NothingToPrice|NOTHING_TO_PRICE|PLAN_SWITCH/);
    expect(src('components/pricing/PlanChoice.tsx')).not.toMatch(/href=|<Link/);
  });


  it('reads ?plan= once on mount, not through useSearchParams (the page stays ISR)', () => {
    expect(calc).toMatch(/parsePlan\(new URLSearchParams\(window\.location\.search\)\.get\('plan'\)\)/);
    expect(calc.replace(/\/\/.*$/gm, '')).not.toMatch(/useSearchParams\(/);
    expect(src('app/(site)/pricing/page.tsx')).toMatch(/export const revalidate = 3600/);
  });

  it('service pages open the matching plan', () => {
    expect(src('components/services/ServiceCtaPair.tsx')).toMatch(/\/pricing\?plan=\$\{plan\}/);
    expect(src('components/services/ServiceHero.tsx')).toMatch(/service\.slug === "payroll" \? "payroll" : "accounting"/);
    expect(src('app/(site)/payroll/page.tsx')).toMatch(/<ServiceCtaPair centered plan="payroll" \/>/);
    expect(src('app/(site)/accounting/page.tsx')).toMatch(/<ServiceCtaPair centered plan="accounting" \/>/);
    expect(src('app/(site)/bookkeeping/page.tsx')).toMatch(/<ServiceCtaPair centered plan="accounting" \/>/);
  });

});
