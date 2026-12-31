'use client';

import { useRef } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { formatBandLabel } from '@/lib/pricing';
import { glideToY } from '@/lib/pageScroll';
import { BUSINESS_FIELD_COPY } from '@/config/calculatorCopy';
import type { Bracket } from '@/types';

// The list always opens downwards; when it would run off the screen the page
// glides up only until the list's bottom edge is in view, never further
// (Zjak, 3 Dec: it used to bring the whole field to the top). The list's real
// height comes from its row count (SelectItem py-2.5 + text-base = 44 px,
// p-1.5 list padding, max-h-80), so the glide starts at once: the open list
// locks page scrolling, and a glide started a frame later stalls.
// EDGE_PX is the gap kept under the list.
const ITEM_PX = 44;
const LIST_PAD_PX = 12;
const LIST_MAX_PX = 320;
const LIST_GAP_PX = 6; // SelectContent sideOffset
const EDGE_PX = 12;

function revealList(trigger: HTMLElement, items: number) {
  const height = Math.min(LIST_MAX_PX, items * ITEM_PX + LIST_PAD_PX);
  const over = trigger.getBoundingClientRect().bottom + LIST_GAP_PX + height + EDGE_PX - window.innerHeight;
  if (over > 0) glideToY(window.scrollY + over);
}

/** "R10m to R15m", "Up to 200 transactions" (F17). The rows in brackets.label are unchanged. */
export function bandLabel(brackets: Bracket[], slug: string, ordinal: number | undefined): string {
  const row = brackets.find((b) => b.service_slug === slug && b.ordinal === ordinal);
  if (!row) return '';
  const label = formatBandLabel(slug, row.label) ?? row.label;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** One band of a service, picked from a list. */
export function BandSelect({
  slug,
  brackets,
  value,
  none,
  error,
  onChange,
  ...trigger
}: {
  slug: 'accounting' | 'bookkeeping' | 'payroll';
  brackets: Bracket[];
  value: number | undefined;
  /** A first row that means "none of these". */
  none?: string;
  error?: boolean;
  onChange: (ordinal: number | undefined) => void;
  'aria-labelledby': string;
  'aria-describedby'?: string;
  'data-field'?: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const options = brackets
    .filter((b) => b.service_slug === slug && !b.is_enterprise)
    .sort((a, b) => a.display_order - b.display_order)
    .map((b) => ({ value: String(b.ordinal), label: bandLabel(brackets, slug, b.ordinal) }));
  if (none) options.unshift({ value: 'none', label: none });
  const current = value !== undefined ? String(value) : none ? 'none' : '';
  return (
    <Select
      value={current}
      onValueChange={(v) => onChange(v === 'none' ? undefined : Number(v))}
      onOpenChange={(open) => {
        if (open && button.current) revealList(button.current, options.length);
      }}
      items={Object.fromEntries(options.map((o) => [o.value, o.label]))}
    >
      <SelectTrigger
        ref={button}
        {...trigger}
        aria-invalid={error ? true : undefined}
        className={cn(
          'field-trigger w-full data-[size=default]:h-14 rounded-xl border-2 pl-4 pr-3.5 text-base shadow-sm [&_svg:not([class*=size-])]:size-5',
          value !== undefined ? 'is-set font-medium' : 'border-border bg-background/60',
        )}
      >
        <SelectValue placeholder={BUSINESS_FIELD_COPY.placeholder} />
      </SelectTrigger>
      {/* The list renders in a portal below the field, so it sits above the
          buttons and the next section (the 2 Dec mock-up fix). */}
      <SelectContent
        align="start"
        alignItemWithTrigger={false}
        collisionAvoidance={{ side: 'none' }}
        sideOffset={LIST_GAP_PX}
        className="max-h-80 rounded-xl p-1.5"
      >
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className="rounded-lg py-2.5 pl-3 pr-9 text-base">
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
