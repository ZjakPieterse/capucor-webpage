'use client';

import { ArrowLeft, ArrowRight } from 'lucide-react';
import { AnimatedPrice } from '@/components/ui/AnimatedPrice';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { BUILDER_COPY, PACKAGE_COPY } from '@/config/packageBuilderCopy';

// The one fee, in one place at a time: a card beside the questions where there
// is room (globals.css, 1120 px), else the bar at the bottom of the screen.
// The amounts are hidden from screen readers: PackageStep reads out each change.

interface FeeProps {
  total: number;
  onBack: () => void;
  onNext: () => void;
}

export function FeeCard({ total, onBack, onNext }: FeeProps) {
  return (
    <section className="calc-fee-card">
      <span key={total} aria-hidden className="calc-fee-glow" />
      <h2>{PACKAGE_COPY.fee}</h2>
      <p aria-hidden className="calc-fee-amount">
        <AnimatedPrice amount={total} size="xl" />
      </p>

      <Button type="button" size="lg" onClick={onNext} className="gradient-cta w-full gap-2">
        <span className="relative z-[2] inline-flex items-center gap-2">
          {BUILDER_COPY.next}
          <ArrowRight className="h-4 w-4" aria-hidden />
        </span>
      </Button>
      <Button type="button" variant="outline" size="lg" onClick={onBack} className="mt-3 w-full gap-2">
        <ArrowLeft className="h-4 w-4" aria-hidden /> {BUILDER_COPY.editBusiness}
      </Button>
    </section>
  );
}

/** The proposal's bottom bar: back, the fee, and the way on. */
export function FeeBar({ total, width, onBack, onNext }: FeeProps & { width: string }) {
  return (
    <div className="proposal-actionbar calc-bar">
      <span key={total} aria-hidden className="calc-fee-glow" />
      <div className={cn('mx-auto box-content px-4 sm:px-6', width)}>
        <div className="flex items-center gap-3.5 py-3 sm:gap-6">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={onBack}
            aria-label={BUILDER_COPY.editBusiness}
            className="gap-2 max-sm:px-4"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            <span className="max-sm:hidden">{BUILDER_COPY.editBusiness}</span>
          </Button>
          <p aria-hidden className="calc-bar-fee">
            <AnimatedPrice amount={total} size="lg" />
            <span>{BUILDER_COPY.perMonth}</span>
          </p>
          <Button
            type="button"
            size="lg"
            onClick={onNext}
            aria-label={BUILDER_COPY.next}
            className="gradient-cta gap-2"
          >
            <span className="relative z-[2] inline-flex items-center gap-2">
              <span className="sm:hidden">{BUILDER_COPY.nextShort}</span>
              <span className="max-sm:hidden">{BUILDER_COPY.next}</span>
              <ArrowRight className="h-4 w-4" aria-hidden />
            </span>
          </Button>
        </div>
      </div>
    </div>
  );
}
