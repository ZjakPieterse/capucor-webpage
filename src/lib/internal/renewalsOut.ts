// The Renewals list at the top of Plans in force (proposal-journey PR 5,
// approved by Zjak 2026-12-01). Read-only, no new data: worked out from the
// renewal proposals (kind 'review') and their reminder email records.
//
// Shown: renewals still open; expired renewals nobody has replaced ("No
// response — pause from <date>", Zjak pauses by hand); renewals signed in the
// last 30 days. The flag clears on its own when a fresh renewal goes to the
// same client (legacy: the same engagement-letter reference; a signed plan:
// the same plan it replaces) or the client signs. A withdrawn renewal
// (superseded) or a voided one is not shown. An unanswered renewal drops off
// 180 days after it expired (legacy renewals are never pruned and reviews of a
// plan are kept with their plan_reviews row, so the 90-day unsigned-proposal
// prune does not cut this short).
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/db';
import {
  REMINDER_DAYS,
  REMINDER_EVENTS,
  answeredBySibling,
  pauseFromDate,
  renewalChainKey, reminderStageForEvent, renewalDay, type ReminderStage } from '@/lib/renewals';

const DAY_MS = 24 * 60 * 60 * 1000;
export const SIGNED_SHOWN_DAYS = 30;
export const NO_RESPONSE_SHOWN_DAYS = 180;

export type RenewalRow = {
  id: string;
  ref_number: string | null;
  business_name: string;
  status: string;
  sent_at: string | null;
  expires_at: string | null;
  signed_at: string | null;
  effective_from: string | null;
  previous_monthly_zar: number | null;
  tier_slug: string;
  monthly_total_zar: number;
  supersedes_id: string | null;
  replaces_legacy_ref: string | null;
};

export type ReminderRecord = { source_id: string; event_type: string; status: string; created_at: string };

export type RenewalState =
  | { kind: 'open'; opened: boolean; day: number }
  | { kind: 'no_response'; pauseFrom: string | null }
  | { kind: 'signed'; signedAt: string };

export type RenewalOut = {
  row: RenewalRow;
  state: RenewalState;
  reminders: { stage: ReminderStage; at: string; status: string }[];
};

const chainKey = renewalChainKey;

/** Pure: which renewals to show, in what state. Flags first, then open, then signed. */
export function buildRenewalsOut(rows: RenewalRow[], records: ReminderRecord[], now: Date): RenewalOut[] {
  const t = now.getTime();
  const isOpen = (r: RenewalRow) =>
    (r.status === 'sent' || r.status === 'viewed') && (!r.expires_at || new Date(r.expires_at).getTime() > t);
  const isExpired = (r: RenewalRow) =>
    r.status === 'expired' ||
    ((r.status === 'sent' || r.status === 'viewed') && !!r.expires_at && new Date(r.expires_at).getTime() <= t);
  const isSigned = (r: RenewalRow) => !!r.signed_at && ['signed', 'paid', 'active', 'superseded'].includes(r.status);

  // A newer renewal to the same client, open or signed, replaces an expired one.
  const latestLive = new Map<string, number>();
  for (const r of rows) {
    if (!r.sent_at || !(isOpen(r) || isSigned(r))) continue;
    const k = chainKey(r);
    latestLive.set(k, Math.max(latestLive.get(k) ?? 0, new Date(r.sent_at).getTime()));
  }

  const byProposal = new Map<string, RenewalOut['reminders']>();
  for (const rec of records) {
    const stage = reminderStageForEvent(rec.event_type);
    if (!stage) continue;
    const list = byProposal.get(rec.source_id) ?? [];
    list.push({ stage, at: rec.created_at, status: rec.status });
    byProposal.set(rec.source_id, list);
  }

  const out: RenewalOut[] = [];
  for (const r of rows) {
    if (!r.sent_at) continue;
    let state: RenewalState | null = null;
    if (isSigned(r)) {
      if (t - new Date(r.signed_at!).getTime() <= SIGNED_SHOWN_DAYS * DAY_MS) state = { kind: 'signed', signedAt: r.signed_at! };
    } else if (isOpen(r)) {
      // Answered through another renewal to the same client: not shown.
      if (answeredBySibling(r, rows, now)) continue;
      state = { kind: 'open', opened: r.status === 'viewed', day: renewalDay(r.sent_at, now) };
    } else if (isExpired(r)) {
      const replaced = (latestLive.get(chainKey(r)) ?? 0) > new Date(r.sent_at).getTime();
      const recent = !r.expires_at || t - new Date(r.expires_at).getTime() <= NO_RESPONSE_SHOWN_DAYS * DAY_MS;
      if (!replaced && recent) state = { kind: 'no_response', pauseFrom: pauseFromDate(r.effective_from, r.expires_at) };
    }
    if (!state) continue;
    const reminders = (byProposal.get(r.id) ?? []).sort((a, b) => REMINDER_DAYS[a.stage] - REMINDER_DAYS[b.stage]);
    out.push({ row: r, state, reminders });
  }
  const rank = { no_response: 0, open: 1, signed: 2 } as const;
  return out.sort(
    (a, b) =>
      rank[a.state.kind] - rank[b.state.kind] ||
      new Date(a.row.sent_at!).getTime() - new Date(b.row.sent_at!).getTime(),
  );
}

export async function loadRenewalsOut(
  admin: SupabaseClient<Database>,
  now: Date,
): Promise<{ data: RenewalOut[]; error: unknown }> {
  // Wide enough for an expiry 180 days back (sent 21 days before that).
  const since = new Date(now.getTime() - (NO_RESPONSE_SHOWN_DAYS + 60) * DAY_MS).toISOString();
  const { data: rows, error } = await admin
    .from('proposals')
    .select(
      'id, ref_number, business_name, status, sent_at, expires_at, signed_at, effective_from, previous_monthly_zar, tier_slug, monthly_total_zar, supersedes_id, replaces_legacy_ref',
    )
    .eq('kind', 'review')
    .in('status', ['sent', 'viewed', 'expired', 'signed', 'paid', 'active', 'superseded'])
    .gte('sent_at', since)
    .order('sent_at', { ascending: true })
    .limit(500);
  if (error) return { data: [], error };
  const list = rows ?? [];
  let records: ReminderRecord[] = [];
  if (list.length > 0) {
    const { data: recs, error: rErr } = await admin
      .from('email_deliveries')
      .select('source_id, event_type, status, created_at')
      .eq('source_type', 'proposal')
      .in('source_id', list.map((r) => r.id))
      .in('event_type', Object.values(REMINDER_EVENTS));
    if (rErr) return { data: [], error: rErr };
    records = recs ?? [];
  }
  // A superseded row that was never signed is a withdrawn renewal: not shown.
  const shown = list.filter((r) => r.status !== 'superseded' || !!r.signed_at);
  return { data: buildRenewalsOut(shown, records, now), error: null };
}
