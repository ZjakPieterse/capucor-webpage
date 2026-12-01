'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const dateFmt = new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const show = (iso: string) => dateFmt.format(new Date(`${iso}T00:00:00Z`));

// Cadence and next review for one plan in force (PR 4, decision 6): annual by
// default, quarterly where selected; a blank date means the default. Saved per
// client chain (plan_settings), so it survives every review.
export function PlanCadence({
  planRootId,
  cadence,
  nextReviewOn,
  isDefaultDate,
  due,
  business,
}: {
  planRootId: string;
  cadence: 'annual' | 'quarterly';
  /** What the row shows: the set date, else the default. */
  nextReviewOn: string | null;
  isDefaultDate: boolean;
  due: boolean;
  business: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [c, setC] = useState(cadence);
  const [date, setDate] = useState(isDefaultDate ? '' : (nextReviewOn ?? ''));

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/internal-tools/plan-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planRootId, cadence: c, nextReviewOn: date || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? 'Something went wrong. Try again.');
      setEditing(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <form
        className="flex min-w-56 flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="text-xs text-muted-foreground" htmlFor={`cadence-${planRootId}`}>
          Review cadence for {business}
        </label>
        <select
          id={`cadence-${planRootId}`}
          value={c}
          onChange={(e) => setC(e.target.value === 'quarterly' ? 'quarterly' : 'annual')}
          className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm"
        >
          <option value="annual">Annual</option>
          <option value="quarterly">Quarterly</option>
        </select>
        <label className="text-xs text-muted-foreground" htmlFor={`next-${planRootId}`}>
          Next review (blank = default)
        </label>
        <Input id={`next-${planRootId}`} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={busy}>
            Save
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </div>
        {error && <p className="text-xs text-destructive">{error}</p>}
      </form>
    );
  }

  return (
    <div className="flex items-start gap-2 whitespace-nowrap">
      <div>
        <div>{cadence === 'quarterly' ? 'Quarterly' : 'Annual'}</div>
        <div className={due ? 'font-semibold' : 'text-muted-foreground'}>
          {nextReviewOn ? show(nextReviewOn) : '—'}
          {due ? ' (due)' : ''}
        </div>
      </div>
      <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(true)} aria-label={`Edit review cadence for ${business}`}>
        Edit
      </Button>
    </div>
  );
}
