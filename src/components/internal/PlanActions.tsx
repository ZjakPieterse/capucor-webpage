'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

// Verify, Review and Void for one plan in force (Verify and Void from
// proposal-journey PR 1; Review opens the builder pre-filled, PR 4). Staff only:
// the pages and the API routes sit behind the Cloudflare Access gate.
export function PlanActions({
  proposalId,
  verified,
  business,
}: {
  proposalId: string;
  verified: boolean;
  business: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState('');

  async function post(path: string, body: object) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? 'Something went wrong. Try again.');
      setVoiding(false);
      setReason('');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (voiding) {
    return (
      <form
        className="flex min-w-64 flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void post('/api/internal-tools/proposals/void', { proposalId, reason });
        }}
      >
        <label className="text-xs text-muted-foreground" htmlFor={`void-${proposalId}`}>
          Why void {business}? The row is kept as evidence.
        </label>
        <Input
          id={`void-${proposalId}`}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Client says they didn't sign"
          maxLength={500}
          autoFocus
        />
        <div className="flex gap-2">
          <Button type="submit" size="sm" variant="destructive" disabled={busy || reason.trim().length < 3}>
            Void plan
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setVoiding(false)}>
            Cancel
          </Button>
        </div>
        {error && <p className="text-xs text-destructive">{error}</p>}
      </form>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex gap-2">
        {!verified && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void post('/api/internal-tools/proposals/verify', { proposalId })}
          >
            Verify
          </Button>
        )}
        <Link
          href={`/internal-tools/new?review=${proposalId}`}
          className={buttonVariants({ size: 'sm', variant: 'outline' })}
        >
          Review
        </Link>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setVoiding(true)}>
          Void
        </Button>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
