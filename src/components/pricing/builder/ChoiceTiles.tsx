'use client';

import { useRef, type KeyboardEvent } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { IconName } from '@/lib/packagePlain';
import { CalcIcon } from './CalcIcon';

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

export interface ChoiceTile<T extends string> {
  value: T;
  title: string;
  body: string;
  icon: IconName;
}

/** One decision as a set of rows with an icon; exactly one is chosen. */
export function ChoiceTiles<T extends string>({
  label,
  tiles,
  value,
  onChoose,
}: {
  label: string;
  tiles: ChoiceTile<T>[];
  value: T;
  onChoose: (value: T) => void;
}) {
  const keys = useRadioKeys(tiles.map((t) => t.value), onChoose);
  return (
    <div role="radiogroup" aria-label={label} className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
      {tiles.map((tile, index) => {
        const checked = tile.value === value;
        return (
          <button
            key={tile.value}
            ref={keys.ref(index)}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onKeyDown={keys.onKeyDown(index)}
            onClick={() => onChoose(tile.value)}
            className="calc-tile"
          >
            <CalcIcon name={tile.icon} />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{tile.title}</span>
              <span className="calc-tile-body">{tile.body}</span>
            </span>
            <span aria-hidden className="calc-mark">
              <Check className="h-3.5 w-3.5" strokeWidth={3} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** A yes/no part, as a switch. `locked` explains itself in the body and takes no tap. */
export function SwitchTile({
  title,
  body,
  icon,
  on,
  locked = false,
  onChange,
}: {
  title: string;
  body: string;
  icon: IconName;
  on: boolean;
  locked?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-disabled={locked || undefined}
      onClick={() => !locked && onChange(!on)}
      className="calc-tile"
    >
      <CalcIcon name={locked ? 'lock' : icon} />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="calc-tile-body">{body}</span>
      </span>
      {!locked && <span aria-hidden className="switch-track mt-2" />}
    </button>
  );
}

/** A question about the business: Yes or No, with neither chosen at first. */
export function YesNo({
  id,
  question,
  value,
  error,
  onChoose,
}: {
  id: string;
  question: string;
  value: boolean | null;
  error?: string;
  onChoose: (value: boolean) => void;
}) {
  const options = [true, false] as const;
  const keys = useRadioKeys(options, onChoose);
  return (
    <div data-row={id}>
      <span id={`${id}-label`} className="mb-2 block font-medium">
        {question}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={`${id}-label`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className="grid grid-cols-2 gap-2.5"
      >
        {options.map((option, index) => (
          <button
            key={String(option)}
            ref={keys.ref(index)}
            type="button"
            role="radio"
            aria-checked={value === option}
            data-field={index === 0 ? id : undefined}
            tabIndex={value === option || (value === null && index === 0) ? 0 : -1}
            onKeyDown={keys.onKeyDown(index)}
            onClick={() => onChoose(option)}
            className={cn('calc-yes-no', error && 'is-missing')}
          >
            {option ? 'Yes' : 'No'}
          </button>
        ))}
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
