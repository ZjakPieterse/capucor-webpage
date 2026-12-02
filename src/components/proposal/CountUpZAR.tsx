'use client';

import { useEffect, useRef } from 'react';
import { animate, useReducedMotion } from 'motion/react';
import { formatZAR } from '@/lib/utils';

// A rand figure that counts to its new value when it changes (the running
// total and the floating total). The first paint, and every frame's end, is
// the exact figure; reduced motion jumps straight there.
export function CountUpZAR({ amount, className }: { amount: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(amount);
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const from = prev.current;
    prev.current = amount;
    if (reduce || from === amount) {
      el.textContent = formatZAR(amount);
      return;
    }
    const controls = animate(from, amount, {
      duration: 0.45,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        el.textContent = formatZAR(Math.round(v));
      },
      onComplete: () => {
        el.textContent = formatZAR(amount);
      },
    });
    return () => controls.stop();
  }, [amount, reduce]);

  return (
    <span ref={ref} className={className}>
      {formatZAR(amount)}
    </span>
  );
}
