import { BOOKS_COPY } from '@/config/packageBuilderCopy';
import type { Processing } from '@/config/packageParts';
import { cn } from '@/lib/utils';

const WEEKS = [1, 2, 3, 4];
const DAYS = [1, 2, 3, 4, 5];

/** One month as a line: the lit points are the days the books are updated. */
export function MonthLine({ processing }: { processing: Processing }) {
  const lit = (day: number) => processing === 'daily' || (processing === 'weekly' && day === 5);
  return (
    <figure className="month-line premium-glass">
      <figcaption>
        <span className="block text-h4 font-semibold tracking-tight">{BOOKS_COPY.monthTitle}</span>
        <span key={processing} className="switch-state mt-1 block text-sm">
          {BOOKS_COPY.month[processing]}
        </span>
      </figcaption>
      <div aria-hidden className="month-track">
        {WEEKS.map((week) => (
          <div key={week} className="month-week">
            <div className="month-days">
              {DAYS.map((day) => (
                <span
                  key={day}
                  className={cn('month-dot', lit(day) && 'is-lit')}
                  style={{ transitionDelay: `${((week - 1) * 5 + day) * 14}ms` }}
                />
              ))}
            </div>
            <span className="month-label">
              <span className="hidden sm:inline">Week </span>
              {week}
            </span>
          </div>
        ))}
        <div className="month-end">
          <div className="month-days">
            <span className="month-dot is-lit is-end" />
          </div>
          <span className="month-label">Month-end</span>
        </div>
      </div>
    </figure>
  );
}
