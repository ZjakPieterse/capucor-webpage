'use client';

import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { PlainItem } from '@/lib/packagePlain';
import { CalcIcon } from './CalcIcon';

/** A line that opens in place. Closed until it is tapped. */
export function Fold({ title, startOpen = false, children }: { title: string; startOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  const id = useId();
  return (
    <div className="calc-fold">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)} className="calc-fold-toggle">
        <span>{title}</span>
        <ChevronDown aria-hidden className="calc-chevron h-5 w-5" />
      </button>
      <div id={id} hidden={!open} className="pb-4">
        {children}
      </div>
    </div>
  );
}

export function PlainList({ items }: { items: PlainItem[] }) {
  return (
    <ul className="space-y-4">
      {items.map((x) => (
        <li key={x.name} className="flex gap-3.5">
          <CalcIcon name={x.icon} />
          <div className="min-w-0">
            <p className="font-semibold">{x.name}</p>
            <p className="text-[0.9375rem] leading-relaxed text-muted-foreground">{x.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
