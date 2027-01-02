'use client';

import { useRef, type KeyboardEvent } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Radiogroup pattern: one tab stop, arrows move and choose. */
function useRadioKeys<T>(values: readonly T[], onChoose: (value: T) => void) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  return {
    ref: (index: number) => (el: HTMLButtonElement | null) => {
      buttons.current[index] = el;
    },
    onKeyDown: (index: number) => (e: KeyboardEvent) => {
      const step =
        e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const next = (index + step + values.length) % values.length;
      buttons.current[next]?.focus();
      onChoose(values[next]!);
    },
  };
}

/** One answer out of two or three, side by side. `value` null: nothing chosen yet. */
export function Segmented<T extends string | boolean>({
  options,
  value,
  onChoose,
  error = false,
  uneven = false,
  field,
  ...label
}: {
  options: { value: T; label: string }[];
  value: T | null;
  onChoose: (value: T) => void;
  error?: boolean;
  /** The last answer is much longer than the others. */
  uneven?: boolean;
  /** Marks the first answer, so a missed question can take focus. */
  field?: string;
  'aria-labelledby': string;
  'aria-describedby'?: string;
}) {
  const keys = useRadioKeys(options.map((o) => o.value), onChoose);
  return (
    <div role="radiogroup" {...label} aria-invalid={error || undefined} className={cn('calc-segments', uneven && 'is-uneven', error && 'is-missing')}>
      {options.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            key={String(option.value)}
            ref={keys.ref(index)}
            type="button"
            role="radio"
            aria-checked={checked}
            data-field={index === 0 ? field : undefined}
            tabIndex={checked || (value === null && index === 0) ? 0 : -1}
            onKeyDown={keys.onKeyDown(index)}
            onClick={() => onChoose(option.value)}
            className="calc-segment"
          >
            {checked && (
              <span aria-hidden className="calc-segment-tick">
                <Check className="h-2.5 w-2.5" strokeWidth={4} />
              </span>
            )}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** A yes/no extra. `locked` takes no tap but keeps focus, so its reason can be read out. */
export function Switch({
  on,
  locked = false,
  onChange,
  ...label
}: {
  on: boolean;
  locked?: boolean;
  onChange: (on: boolean) => void;
  'aria-labelledby': string;
  'aria-describedby'?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      {...label}
      aria-checked={on}
      aria-disabled={locked || undefined}
      onClick={() => !locked && onChange(!on)}
      className="calc-switch"
    >
      <span aria-hidden>{on ? 'Yes' : 'No'}</span>
      <span aria-hidden className="switch-track" />
    </button>
  );
}
