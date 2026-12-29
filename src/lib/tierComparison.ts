import { TIER_HIGHLIGHTS, CORE_SERVICE_LINES, type TierHighlightItem } from '@/config/tiers';
import { RHYTHM_ROWS } from '@/config/calculatorCopy';

// The rows of the side-by-side package comparison, from tiers.ts and the
// rhythm rows (never a hand-written table). Used by the proposal page (PackageCompare)
// and the proposal page (PackageCompare), so both compare the same things.

export type LowestTier = 'common' | 'basic' | 'pro' | 'premium';

// A row is ticked from the lowest package that includes it, or carries a
// value per package (the rhythm rows). The core services are ordinary rows
// since the "Core services" group row went (Zjak, 2026-10-25). `sub` rows
// are a core service's parts, indented under it, and a `note` row is its
// "Not included" line across the table (SARS & CIPC, Zjak 2026-12-06).
export type MatrixRow =
  | { kind: 'tick'; text: string; tooltip: string; lowestTier: LowestTier; sub?: boolean }
  | { kind: 'value'; text: string; tooltip: string; values: Record<string, string> }
  | { kind: 'note'; text: string; tooltip: string };

const RHYTHM_TEXTS = new Set(RHYTHM_ROWS.flatMap((r) => r.replaces));

export function comparisonRows(selectedServices: ReadonlySet<string>): MatrixRow[] {
  if (selectedServices.size === 0) return [];

  const result: MatrixRow[] = [];
  const seen = new Set<string>();

  // Core services first, each its own row like the others: the package
  // cards now name them, so the group row was redundant (Zjak, 2026-10-25).
  for (const line of CORE_SERVICE_LINES) {
    result.push({ kind: 'tick', text: line.text, tooltip: line.tooltip, lowestTier: 'common' });
    for (const part of line.parts ?? []) {
      result.push({ kind: 'tick', text: part, tooltip: '', lowestTier: 'common', sub: true });
    }
    if (line.notIncluded) result.push({ kind: 'note', text: line.notIncluded, tooltip: '' });
  }

  // Then the rhythm, one value per package.
  for (const r of RHYTHM_ROWS) {
    result.push({ kind: 'value', text: r.label, tooltip: r.tooltip, values: r.values });
  }

  // Then what each package adds, ticked from the package that adds it.
  // Payroll goes last, as on the cards (2026-10-24).
  const tierOrder: LowestTier[] = ['basic', 'pro', 'premium'];
  const payroll: MatrixRow[] = [];
  for (const tierSlug of tierOrder) {
    const highlights: TierHighlightItem[] = TIER_HIGHLIGHTS[tierSlug] ?? [];
    for (const h of highlights) {
      if (h.summary || RHYTHM_TEXTS.has(h.text)) continue;
      if (h.services.length > 0 && !h.services.some((s) => selectedServices.has(s))) continue;
      if (seen.has(h.text)) continue;
      seen.add(h.text);
      const row: MatrixRow = { kind: 'tick', text: h.text, tooltip: h.tooltip, lowestTier: tierSlug };
      (h.services.includes('payroll') ? payroll : result).push(row);
    }
  }
  return [...result, ...payroll];
}

/** True when the package includes a ticked row. */
export function rowCovers(tierSlug: string, lowestTier: LowestTier): boolean {
  if (lowestTier === 'common') return true;
  const tierRank: Record<string, number> = { basic: 0, pro: 1, premium: 2 };
  return (tierRank[tierSlug] ?? 0) >= (tierRank[lowestTier] ?? 0);
}
