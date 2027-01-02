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
// height comes from its row count (SelectItem py-3 + text-base = 48 px,
// p-1.5 list padding, max-h-80), so the glide starts at once: the open list
// locks page scrolling, and a glide started a frame later stalls.
// EDGE_PX is the gap kept under the list.
const ITEM_PX = 48;
const LIST_PAD_PX = 12;
const LIST_MAX_PX = 320;
const LIST_GAP_PX = 6; // SelectContent sideOffset
const EDGE_PX = 12;

function revealList(trigger: HTMLElement, items: number) {
  const height = Math.min(LIST_MAX_PX, items * ITEM_PX + LIST_PAD_PX);
  const over = trigger.getBoundingClientRect().bottom + LIST_GAP_PX + height + EDGE_PX - window.innerHeight;
  if (over > 0) glideToY(window.scrollY + over);
}

/** "R10m to R15m", "up to 200 transactions", "13 employees" (F17). The rows in brackets.label are unchanged. */
export function bandLabel(brackets: Bracket[], slug: string, ordinal: number | undefined): string {
  const row = brackets.find((b) => b.service_slug === slug && b.ordinal === ordinal);
  return row ? (formatBandLabel(slug, row.label) ?? row.label) : '';
}

// The question beside the list already names the unit.
const UNIT = / (transactions|employees?)$/;

interface FieldProps {
  error?: boolean;
  /** Stays in place, greyed out. */
  disabled?: boolean;
  /** In a pop-up the page behind can't move, so the list opens upwards when there is no room below. */
  inDialog?: boolean;
  'aria-labelledby': string;
  'aria-describedby'?: string;
  'data-field'?: string;
}

/** One answer from a list. */
export function OptionSelect({
  options,
  value,
  error,
  disabled,
  inDialog,
  onChange,
  ...trigger
}: FieldProps & {
  options: { value: string; label: string }[];
  /** '' while nothing is chosen. */
  value: string;
  onChange: (value: string) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  return (
    <Select
      disabled={disabled}
      value={value}
      onValueChange={(v) => v !== null && onChange(v)}
      onOpenChange={(open) => {
        if (open && !inDialog && button.current) revealList(button.current, options.length);
      }}
      items={Object.fromEntries(options.map((o) => [o.value, o.label]))}
    >
      <SelectTrigger
        ref={button}
        {...trigger}
        aria-invalid={error ? true : undefined}
        className={cn(
          'field-trigger w-full data-[size=default]:h-[3.375rem] rounded-xl border pl-4.5 pr-4 text-base [&_svg:not([class*=size-])]:size-5',
          value ? 'is-set font-medium' : 'border-border bg-background/60',
        )}
      >
        <SelectValue placeholder={BUSINESS_FIELD_COPY.placeholder} />
      </SelectTrigger>
      {/* The list renders in a portal below the field, so it sits above the
          buttons and the next section (the 2 Dec mock-up fix). */}
      <SelectContent
        align="start"
        alignItemWithTrigger={false}
        collisionAvoidance={{ side: inDialog ? 'flip' : 'none' }}
        sideOffset={LIST_GAP_PX}
        className="max-h-80 rounded-xl p-1.5"
      >
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className="rounded-lg py-3 pl-3.5 pr-9 text-base">
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** One band of a service, picked from a list. */
export function BandSelect({
  slug,
  brackets,
  value,
  onChange,
  ...field
}: FieldProps & {
  slug: 'accounting' | 'bookkeeping' | 'payroll';
  brackets: Bracket[];
  value: number | undefined;
  onChange: (ordinal: number) => void;
}) {
  const options = brackets
    .filter((b) => b.service_slug === slug && !b.is_enterprise)
    .sort((a, b) => a.display_order - b.display_order)
    .map((b) => {
      const label = bandLabel(brackets, slug, b.ordinal).replace(UNIT, '');
      return { value: String(b.ordinal), label: label.charAt(0).toUpperCase() + label.slice(1) };
    });
  return (
    <OptionSelect {...field} options={options} value={value === undefined ? '' : String(value)} onChange={(v) => onChange(Number(v))} />
  );
}
