// The renewal reminders (proposal-journey PR 5, wording approved by Zjak
// 2026-12-01): day 7 "your updated plan is waiting", day 14 "we still need your
// choice" with the pause date. Run daily by /api/cron/renewal-reminders.
//
// One rule for every renewal (kind 'review'), only while it is open (sent or
// viewed, not yet expired). Each stage is sent at most once per proposal: the
// email record (email_deliveries, any status) marks it sent, and sendEmail
// dedupes on the stage's idempotency key. A failed send is retried by the
// retry runner (scripts/reconcile-deliveries.mjs), which rebuilds the same
// message with buildRenewalReminderMessage. No owner email: the Renewals list
// on Plans in force shows which reminders have gone.
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/db';
import { buildRenewalReminderMessage } from '@/lib/email/messages.mjs';
import { sendEmail } from '@/lib/email/sendEmail';
import { proposalUrlFor } from '@/lib/internal/staffProposalEmail';
import {
  REMINDER_DAYS,
  REMINDER_EVENTS,
  answeredBySibling,
  reminderDue,
  reminderIdempotencyKey,
  reminderStageForEvent,
  type ReminderStage,
} from '@/lib/renewals';

const DAY_MS = 24 * 60 * 60 * 1000;

export type ReminderRunResult = {
  /** Open renewals at least 7 days old. */
  checked: number;
  /** Skipped: the client signed or was sent a newer renewal. */
  answeredElsewhere: number;
  sent: Record<ReminderStage, number>;
  /** Sends the provider did not accept now; the retry runner picks them up. */
  pending: number;
};

export async function sendRenewalReminders(
  admin: SupabaseClient<Database>,
  now: Date,
  send: typeof sendEmail = sendEmail,
): Promise<ReminderRunResult> {
  const result: ReminderRunResult = { checked: 0, answeredElsewhere: 0, sent: { day7: 0, day14: 0 }, pending: 0 };

  const { data: open, error } = await admin
    .from('proposals')
    .select(
      'id, token, ref_number, first_name, business_name, email, status, sent_at, expires_at, signed_at, effective_from, supersedes_id, replaces_legacy_ref',
    )
    .eq('kind', 'review')
    .in('status', ['sent', 'viewed'])
    .gt('expires_at', now.toISOString())
    .lte('sent_at', new Date(now.getTime() - REMINDER_DAYS.day7 * DAY_MS).toISOString())
    .order('sent_at', { ascending: true })
    .limit(200);
  if (error) throw error;
  const candidates = (open ?? []).filter((r) => !!r.sent_at);
  result.checked = candidates.length;
  if (candidates.length === 0) return result;

  // Never chase a client who answered through another renewal (signed one, or
  // was sent a newer one): two legacy renewals can be open at once.
  const { data: siblings, error: sErr } = await admin
    .from('proposals')
    .select('id, status, sent_at, signed_at, expires_at, supersedes_id, replaces_legacy_ref')
    .eq('kind', 'review')
    .in('status', ['sent', 'viewed', 'signed', 'paid', 'active', 'superseded'])
    .gte('sent_at', new Date(now.getTime() - 400 * DAY_MS).toISOString())
    .limit(1000);
  if (sErr) throw sErr;
  const rows = candidates.filter((r) => !answeredBySibling(r, siblings ?? [], now));
  result.answeredElsewhere = candidates.length - rows.length;
  if (rows.length === 0) return result;

  const { data: records, error: dErr } = await admin
    .from('email_deliveries')
    .select('source_id, event_type')
    .eq('source_type', 'proposal')
    .in('source_id', rows.map((r) => r.id))
    .in('event_type', Object.values(REMINDER_EVENTS));
  if (dErr) throw dErr;
  const sent = new Map<string, Set<ReminderStage>>();
  for (const r of records ?? []) {
    const stage = reminderStageForEvent(r.event_type);
    if (!stage) continue;
    if (!sent.has(r.source_id)) sent.set(r.source_id, new Set());
    sent.get(r.source_id)!.add(stage);
  }

  for (const row of rows) {
    const stage = reminderDue(row.sent_at!, now, sent.get(row.id) ?? new Set());
    if (!stage) continue;
    const delivery = await send({
      sourceType: 'proposal',
      sourceId: row.id,
      eventType: REMINDER_EVENTS[stage],
      idempotencyKey: reminderIdempotencyKey(stage, row.id),
      adminClient: admin,
      message: buildRenewalReminderMessage(stage, row, proposalUrlFor(row.token)),
    });
    if (delivery.deliveryStatus === 'accepted') result.sent[stage] += 1;
    else result.pending += 1;
  }
  return result;
}
