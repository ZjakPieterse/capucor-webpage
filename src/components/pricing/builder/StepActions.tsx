import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Back on the left, the one way on at the right; on a phone the way on comes first. */
export function StepActions({
  back,
  onBack,
  next,
  onNext,
}: {
  back: string;
  onBack: () => void;
  /** Left out once the next step is open below. */
  next?: string;
  onNext?: () => void;
}) {
  return (
    <div className="calc-actions">
      <button type="button" onClick={onBack} className="calc-back">
        <ArrowLeft aria-hidden className="h-4 w-4" /> {back}
      </button>
      {next && (
        <Button size="lg" onClick={onNext} className="gradient-cta gap-2 max-sm:w-full sm:min-w-52">
          <span className="relative z-[2] inline-flex items-center gap-2">
            {next} <ArrowRight aria-hidden />
          </span>
        </Button>
      )}
    </div>
  );
}
