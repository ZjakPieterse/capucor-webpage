'use client';

import { useRef } from 'react';
import { Check, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BUILDER_COPY } from '@/config/packageBuilderCopy';

export interface ChoiceTile<T extends string> {
  value: T;
  title: string;
  body: string;
  Icon: LucideIcon;
  recommended?: boolean;
}

/** One decision as a row of glass tiles, in the package cards' language. */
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
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  // Radiogroup pattern: one tab stop, arrows move and choose.
  function onKeyDown(e: React.KeyboardEvent, index: number) {
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (index + step + tiles.length) % tiles.length;
    buttons.current[next]?.focus();
    onChoose(tiles[next]!.value);
  }

  return (
    <div role="radiogroup" aria-label={label} className={cn('choice-grid', tiles.length === 2 && 'is-two')}>
      {tiles.map(({ value: v, title, body, Icon, recommended }, index) => {
        const checked = v === value;
        return (
          <button
            key={v}
            ref={(el) => {
              buttons.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onKeyDown={(e) => onKeyDown(e, index)}
            onClick={() => onChoose(v)}
            onPointerMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
              e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
            }}
            className="choice-tile premium-glass"
          >
            <span aria-hidden className="choice-glow" />
            {recommended && <span className="choice-badge">{BUILDER_COPY.recommended}</span>}
            <span aria-hidden className="svc-icon choice-icon">
              <Icon className="h-5 w-5" strokeWidth={1.75} />
            </span>
            <span className="relative min-w-0 flex-1">
              <span className="block text-h4 font-semibold tracking-tight text-foreground">{title}</span>
              <span className="mt-1 block text-sm leading-relaxed text-muted-foreground sm:mt-1.5">{body}</span>
            </span>
            <span aria-hidden className="choice-tick">
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** A yes/no part: the business form's switch, with an icon and one plain line. */
export function SwitchCard({
  title,
  body,
  Icon,
  on,
  disabled = false,
  onChange,
}: {
  title: string;
  body: string;
  Icon: LucideIcon;
  on: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-disabled={disabled}
      onClick={() => !disabled && onChange(!on)}
      className="switch-row option-row"
    >
      <span aria-hidden className="svc-icon option-icon">
        <Icon className="h-5 w-5" strokeWidth={1.75} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold tracking-tight">{title}</span>
        <span className="mt-1 block text-sm font-normal leading-relaxed text-muted-foreground">{body}</span>
      </span>
      <span aria-hidden className="switch-track" />
    </button>
  );
}
