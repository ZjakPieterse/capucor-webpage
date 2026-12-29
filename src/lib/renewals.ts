// Renewals (proposal-journey PR 5, design approved by Zjak 2026-12-01): a
// renewal is any proposal of kind 'review': a legacy client keyed in once, or
// a review of a plan in force. Every renewal gets the same rule (decision 21,
// Zjak 2026-12-01 "one rule"): reminders on day 7 and day 14, expiry on day 21
// (STAFF_PROPOSAL_TTL_DAYS) with the old plan continuing, and Plans in force
// flags "No response: phone" (Zjak 2026-12-29: no pause date this round).
// Nothing here pauses anything.
//
// ⚠️ The retry runner (scripts/reconcile-deliveries.mjs) imports this file via
// messages.mjs under plain Node: no '@/' imports, only erasable TypeScript.

export type ReminderStage = 'day7' | 'day14';

/** Days after sending that each reminder is due. */
export const REMINDER_DAYS: Record<ReminderStage, number> = { day7: 7, day14: 14 };

export const REMINDER_EVENTS: Record<ReminderStage, string> = {
  day7: 'proposal.reminder_day7_client',
  day14: 'proposal.reminder_day14_client',
};

export function reminderStageForEvent(eventType: string): ReminderStage | null {
  if (eventType === REMINDER_EVENTS.day7) return 'day7';
  if (eventType === REMINDER_EVENTS.day14) return 'day14';
  return null;
}

/** One reminder per stage per proposal, ever (sendEmail dedupes on it). */
export function reminderIdempotencyKey(stage: ReminderStage, proposalId: string): string {
  return `capucor_web_proposal_reminder_${stage}_client_${proposalId}`;
}

/** A renewal: a legacy client's first proposal or a review of a plan in force (004 kind). */
export function isRenewal(row: { kind?: string | null }): boolean {
  return row.kind === 'review';
}

const DAY_MS = 24 * 60 * 60 * 1000;
// South Africa is UTC+2 all year: SA calendar maths is UTC maths on a shifted clock.
const SAST_MS = 2 * 60 * 60 * 1000;

/** "2027-02-19": the South African calendar day of an instant. */
export function saDay(iso: string): string {
  return new Date(new Date(iso).getTime() + SAST_MS).toISOString().slice(0, 10);
}

/** A calendar day `days` later: "2027-01-29" + 21 = "2027-02-19". */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * The reminder to send now, if any. A missed day catches up the next day, but
 * a client already past day 14 gets only the day-14 reminder, never both.
 */
export function reminderDue(sentAt: string, now: Date, sent: ReadonlySet<ReminderStage>): ReminderStage | null {
  const days = (now.getTime() - new Date(sentAt).getTime()) / DAY_MS;
  if (days >= REMINDER_DAYS.day14) return sent.has('day14') ? null : 'day14';
  if (days >= REMINDER_DAYS.day7) return sent.has('day7') || sent.has('day14') ? null : 'day7';
  return null;
}

/** Whole days since sending, on the SA calendar ("day 9"). */
export function renewalDay(sentAt: string, now: Date): number {
  return Math.round((Date.parse(`${saDay(now.toISOString())}T00:00:00Z`) - Date.parse(`${saDay(sentAt)}T00:00:00Z`)) / DAY_MS);
}

/** "R300 more", "R900 less", "Same fee": a new fee against today's. */
export function feeChangeText(newFee: number, oldFee: number, format: (amount: number) => string): string {
  const diff = Math.round((Number(newFee) - Number(oldFee)) * 100) / 100;
  if (diff === 0) return 'Same fee';
  return `${format(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'}`;
}

/** An engagement-letter reference is typed by hand each time: capitals and spaces don't count (B5). */
export function normaliseLegacyRef(ref: string): string {
  return ref.replace(/\s+/g, '').toLowerCase();
}

/** "1 March 2027" from a calendar day ("2027-03-01"). */
export function longDay(day: string): string {
  return new Date(`${String(day).slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-ZA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** "1 March" from a calendar day: the column heading "From 1 March". */
export function dayMonth(day: string): string {
  return new Date(`${String(day).slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-ZA', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

/** The client a renewal belongs to: the plan it replaces, else the legacy engagement-letter ref. */
export function renewalChainKey(r: { id: string; supersedes_id: string | null; replaces_legacy_ref: string | null }): string {
  if (r.supersedes_id) return `plan:${r.supersedes_id}`;
  if (r.replaces_legacy_ref) return `legacy:${normaliseLegacyRef(r.replaces_legacy_ref)}`;
  return `self:${r.id}`;
}

export type SiblingRenewal = {
  id: string;
  status: string;
  sent_at: string | null;
  signed_at: string | null;
  expires_at: string | null;
  supersedes_id: string | null;
  replaces_legacy_ref: string | null;
};

const SIGNED = new Set(['signed', 'paid', 'active', 'superseded']);

/**
 * True when the client has answered through another renewal: one to the same
 * client was signed, or a newer one is open. Two legacy renewals can be open
 * at once (only reviews of a plan in force are withdrawn on re-send), so a
 * reminder must check its siblings, never chase a client who signed
 * (verifier, PR 5).
 */
export function answeredBySibling(row: SiblingRenewal, siblings: SiblingRenewal[], now: Date): boolean {
  const key = renewalChainKey(row);
  const sent = row.sent_at ? new Date(row.sent_at).getTime() : 0;
  return siblings.some((s) => {
    if (s.id === row.id || renewalChainKey(s) !== key) return false;
    if (s.signed_at && SIGNED.has(s.status)) return true;
    const open =
      (s.status === 'sent' || s.status === 'viewed') &&
      (!s.expires_at || new Date(s.expires_at).getTime() > now.getTime());
    return open && !!s.sent_at && new Date(s.sent_at).getTime() > sent;
  });
}
