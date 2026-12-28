import type { Metadata } from 'next';
import { PackageBuilder, type BuilderStart } from '@/components/pricing/builder/PackageBuilder';
import { parsePlan } from '@/lib/calculatorFlow';
import type { Bracket } from '@/types';
import brackets from './brackets.json';

// Local preview only, on a copy of the public price rows. Never merge this page.
export const metadata: Metadata = { title: 'Calculator preview', robots: { index: false, follow: false } };

// ?example=business or ?example=payroll skips the questions about the business.
const EXAMPLES: Record<string, BuilderStart> = {
  business: { plan: 'accounting', bands: { accounting: 2004, bookkeeping: 2008, payroll: 2010 } },
  small: { plan: 'accounting', bands: { accounting: 2001, bookkeeping: 2001, payroll: 2002 } },
  payroll: { plan: 'payroll', bands: { payroll: 2005 } },
};

// The site's own links: /pricing?plan=accounting and ?plan=payroll.
function startFor(example?: string, plan?: string): BuilderStart | undefined {
  if (example) return EXAMPLES[example];
  const chosen = parsePlan(plan);
  return chosen ? { plan: chosen, bands: {} } : undefined;
}

export default async function CalculatorPreviewPage({ searchParams }: { searchParams: Promise<{ example?: string; plan?: string }> }) {
  const { example, plan } = await searchParams;
  return (
    <>
      <style>{'nextjs-portal{display:none}'}</style>
      <PackageBuilder brackets={brackets as Bracket[]} start={startFor(example, plan)} />
    </>
  );
}
