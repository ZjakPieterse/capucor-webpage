import { AnimatedPrice } from '@/components/ui/AnimatedPrice';
import { formatZAR } from '@/lib/utils';
import { BUILDER_COPY } from '@/config/packageBuilderCopy';

/** The one fee, with its period on the same baseline. `note` is read out before the new fee. */
export function PriceFigure({ amount, note = '' }: { amount: number; note?: string }) {
  return (
    <>
      <span aria-hidden className="inline-flex items-baseline gap-2.5 whitespace-nowrap">
        <AnimatedPrice amount={amount} size="xl" />
        <span className="text-base text-muted-foreground sm:text-lg">{BUILDER_COPY.perMonth}</span>
      </span>
      <span aria-live="polite" aria-atomic className="sr-only">
        {`${note} ${formatZAR(amount)} ${BUILDER_COPY.perMonth}`.trim()}
      </span>
    </>
  );
}
