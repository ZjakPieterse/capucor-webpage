'use client';

import { useState, useRef, useEffect, useLayoutEffect, useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';
import { cn } from '@/lib/utils';

interface InfoTooltipProps {
  content: ReactNode;
  /** What it explains, for screen readers. */
  label?: string;
}

// Keeps the bubble this far from the viewport edges.
const EDGE = 8;

interface Placement {
  top: number;
  left: number;
  /** Arrow offset from the bubble's left edge, so it still points at the icon. */
  arrowLeft: number;
  /** True when there was no room above, so the bubble sits under the icon. */
  below: boolean;
}

// The bubble renders in a portal on document.body with fixed positioning, so
// a parent with overflow hidden (the comparison table's rounded box and
// scroll wrapper) cannot clip it, and it sits above every other layer.
export function InfoTooltip({ content, label = 'More information' }: InfoTooltipProps) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const id = useId();
  const btnRef = useRef<HTMLButtonElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const clickOpenRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    function onOutside(e: MouseEvent | TouchEvent) {
      if (btnRef.current?.contains(e.target as Node)) return;
      setOpen(false);
      clickOpenRef.current = false;
    }
    // Escape dismisses it however it opened (WCAG 1.4.13; Codex audit). Focus
    // stays on the icon, so a fresh hover, click or focus opens it again.
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      setOpen(false);
      clickOpenRef.current = false;
    }
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useLayoutEffect(() => {
    // Placed before paint, so a reopened bubble never shows its old spot.
    if (!open) return;
    function place() {
      const btn = btnRef.current?.getBoundingClientRect();
      const tip = tipRef.current?.getBoundingClientRect();
      if (!btn || !tip) return;
      const centre = btn.left + btn.width / 2;
      const maxLeft = window.innerWidth - tip.width - EDGE;
      const left = Math.max(EDGE, Math.min(centre - tip.width / 2, maxLeft));
      // Above the icon; below it when there is no room above.
      const above = btn.top - tip.height - 10;
      const below = above < EDGE;
      const top = below ? btn.bottom + 10 : above;
      setPlacement({ top, left, arrowLeft: centre - left, below });
    }
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, content]);

  return (
    <span className="relative inline-flex items-center">
      <button
        ref={btnRef}
        type="button"
        aria-describedby={open ? id : undefined}
        aria-label={label}
        className={cn(
          // 40x40 hit area around the 16px icon, cancelled by negative margins
          // so the line box stays as it was.
          '-m-3 p-3 inline-flex shrink-0 cursor-pointer items-center rounded-full transition-colors',
          // /60 is 3.3:1 on the page background, clearing SC 1.4.11's 3:1 for a
          // control's icon (/40 was 2.1:1). See contrast.test.ts.
          'text-muted-foreground/60 hover:text-muted-foreground/80',
          'focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
          open && 'text-muted-foreground/80'
        )}
        onMouseEnter={() => { if (!clickOpenRef.current) setOpen(true); }}
        onMouseLeave={() => { if (!clickOpenRef.current) setOpen(false); }}
        onFocus={() => { if (!clickOpenRef.current) setOpen(true); }}
        onBlur={() => { if (!clickOpenRef.current) setOpen(false); }}
        onClick={(e) => {
          e.stopPropagation();
          // A tap also fires hover and focus first, so only a second tap closes it.
          const next = !clickOpenRef.current;
          clickOpenRef.current = next;
          setOpen(next);
        }}
      >
        <Info className="h-4 w-4" />
      </button>

      {open && typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tipRef}
            id={id}
            role="tooltip"
            style={{
              top: placement?.top ?? 0,
              left: placement?.left ?? 0,
              // Measured first, shown once placed, so it never flashes at 0,0.
              visibility: placement ? 'visible' : 'hidden',
            }}
            className={cn(
              'fixed z-[1000]',
              'w-max max-w-[min(320px,calc(100vw-16px))] space-y-1.5 rounded-xl px-4 py-3',
              'bg-foreground text-background text-sm leading-relaxed shadow-lg',
              'pointer-events-none select-none'
            )}
          >
            {content}
            <span
              aria-hidden="true"
              style={{ left: placement?.arrowLeft ?? 0 }}
              className={cn(
                'absolute -translate-x-1/2 w-0 h-0 block border-[5px] border-transparent',
                placement?.below ? 'bottom-full border-b-foreground' : 'top-full border-t-foreground'
              )}
            />
          </div>,
          document.body
        )}
    </span>
  );
}
