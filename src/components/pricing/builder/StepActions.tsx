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
      <Button type="button" variant="outline" size="lg" onClick={onBack} className="gap-2 max-sm:w-full">
        <ArrowLeft className="h-4 w-4" aria-hidden /> {back}
      </Button>
      {next && (
        <Button type="button" size="lg" onClick={onNext} className="gradient-cta gap-2 max-sm:w-full sm:min-w-52">
          <span className="relative z-[2] inline-flex items-center gap-2">
            {next} <ArrowRight aria-hidden />
          </span>
        </Button>
      )}
    </div>
  );
}
