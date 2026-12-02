import { formatBandLabel, notVatRegistered } from '@/lib/pricing';

// The "Priced for" chips above the proposal's packages (decision 4, Zjak
// 2026-12-02: on every proposal, calculator and staff-issued). Built only from
// what the proposal stores: its services, its bracket answers (labels from the
// brackets table) and the not-VAT-registered scope flag. No answer is invented,
// and a band the proposal does not hold is left out. Same wording as the
// calculator's answer recap.

type BracketLabel = { service_slug: string; ordinal: number; label: string | null };

function band(brackets: BracketLabel[], slug: string, value: unknown): string | null {
  if (typeof value !== 'number') return null;
  const label = brackets.find((b) => b.service_slug === slug && b.ordinal === value)?.label ?? null;
  const plain = formatBandLabel(slug, label);
  return plain ? plain.charAt(0).toUpperCase() + plain.slice(1) : null;
}

export function pricedForChips({
  services,
  selectedBrackets,
  brackets,
  addons,
}: {
  services: string[];
  selectedBrackets: Record<string, unknown>;
  brackets: BracketLabel[];
  /** The stored add-on tokens (scope flags included). */
  addons: string[];
}): string[] {
  const chips: string[] = [];
  const accounting = services.includes('accounting');
  if (accounting) {
    const revenue = band(brackets, 'accounting', selectedBrackets.accounting);
    if (revenue) chips.push(`${revenue} revenue`);
  }
  if (services.includes('bookkeeping')) {
    const transactions = band(brackets, 'bookkeeping', selectedBrackets.bookkeeping);
    if (transactions) chips.push(transactions);
  }
  if (accounting) chips.push(notVatRegistered(addons) ? 'Not VAT-registered' : 'VAT-registered');
  if (services.includes('payroll')) {
    const employees = band(brackets, 'payroll', selectedBrackets.payroll);
    if (employees) chips.push(`Payroll for ${employees.charAt(0).toLowerCase()}${employees.slice(1)}`);
  }
  return chips;
}
