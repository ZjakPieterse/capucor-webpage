import { AnimatedPrice } from '@/components/ui/AnimatedPrice';
import { formatZAR } from '@/lib/utils';

export function PriceFigure({ amount }: { amount: number }) {
  return (
    <>
      <span aria-hidden className="block">
        <AnimatedPrice amount={amount} size="lg" />
      </span>
      <span className="sr-only">{`${formatZAR(amount)} a month`}</span>
    </>
  );
}
