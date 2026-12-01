import { tierDisplayName } from '@/config/tiers';
import { longDay } from '@/lib/renewals';
import { formatZAR } from '@/lib/utils';
import type { RenewalOut } from '@/lib/internal/renewalsOut';

// en-GB: "5 Feb" (en-ZA pads the day: "05 Feb").
const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Johannesburg' });
const shortDay = (day: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${day.slice(0, 10)}T00:00:00Z`),
  );

const STAGE_LABEL = { day7: 'Day 7', day14: 'Day 14' } as const;

// The Renewals list on Plans in force (proposal-journey PR 5, approved by Zjak
// 2026-12-01). Read-only: no proposal links (they are only ever emailed,
// decision item 22) and no buttons.
export function RenewalsTable({ renewals, error }: { renewals: RenewalOut[]; error: boolean }) {
  const flags = renewals.filter((r) => r.state.kind === 'no_response').length;
  return (
    <section aria-labelledby="renewals" className="space-y-3">
      <div>
        <h2 id="renewals" className="text-lg font-semibold">
          Renewals
        </h2>
        <p className="text-sm text-muted-foreground">
          {error
            ? 'Could not load renewals.'
            : renewals.length === 0
              ? 'No renewals out. Send one from New proposal (existing client) or Review on a plan below.'
              : `${renewals.length} shown: open, unanswered and signed in the last 30 days.${
                  flags ? ` ${flags} with no response.` : ''
                }`}
        </p>
      </div>
      {error || renewals.length === 0 ? null : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-3 py-2 font-medium">Ref</th>
                <th className="px-3 py-2 font-medium">Business</th>
                <th className="px-3 py-2 font-medium">Sent</th>
                <th className="px-3 py-2 font-medium">Now → offered</th>
                <th className="px-3 py-2 font-medium">Reminders</th>
                <th className="px-3 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {renewals.map(({ row, state, reminders }) => (
                <tr key={row.id} className="border-t border-border align-top">
                  <td className="px-3 py-2 font-mono whitespace-nowrap">{row.ref_number ?? '—'}</td>
                  <td className="px-3 py-2">{row.business_name}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{row.sent_at ? shortDate.format(new Date(row.sent_at)) : '—'}</td>
                  <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                    {row.previous_monthly_zar !== null ? formatZAR(Number(row.previous_monthly_zar)) : '—'} →{' '}
                    {tierDisplayName(row.tier_slug)} {formatZAR(Number(row.monthly_total_zar))}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {reminders.length === 0
                      ? '—'
                      : reminders.map((r, i) => (
                          <span key={r.stage}>
                            {i > 0 && ' · '}
                            {STAGE_LABEL[r.stage]}{' '}
                            {r.status === 'accepted'
                              ? `✓ ${shortDate.format(new Date(r.at))}`
                              : r.status === 'permanently_failed'
                                ? 'failed'
                                : 'retrying'}
                          </span>
                        ))}
                  </td>
                  <td className="px-3 py-2">
                    {state.kind === 'no_response' ? (
                      <span
                        className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-amber-800 dark:text-amber-300"
                        title={state.pauseFrom ? `Work may be paused from ${longDay(state.pauseFrom)}` : undefined}
                      >
                        No response — pause from {state.pauseFrom ? shortDay(state.pauseFrom) : '—'}
                      </span>
                    ) : state.kind === 'open' ? (
                      <span className="whitespace-nowrap">
                        {state.opened ? 'Opened' : 'Not opened yet'}, day {state.day}
                      </span>
                    ) : (
                      <span className="whitespace-nowrap">Signed {shortDate.format(new Date(state.signedAt))}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
