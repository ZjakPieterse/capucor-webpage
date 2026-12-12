// proposal-journey PR 5: renewals (design approved by Zjak 2026-12-01).
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const { sendEmailMock } = vi.hoisted(() => ({ sendEmailMock: vi.fn() }));
vi.mock('@/lib/email/sendEmail', () => ({ sendEmail: sendEmailMock }));

import {
  feeChangeText,
  isRenewal,
  pauseFromDate,
  reminderDue,
  reminderIdempotencyKey,
  renewalDay,
  type ReminderStage,
} from '@/lib/renewals';
import { buildRenewalReminderMessage, formatZAR } from '@/lib/email/messages.mjs';
import { sendRenewalReminders } from '@/lib/renewalReminders';
import { buildRenewalsOut, type RenewalRow } from '@/lib/internal/renewalsOut';
import { siteConfig } from '@/config/site';
import { RENEWAL_CLOSED_CODE, buildDeliveryMessage } from '../../scripts/reconcile-deliveries.mjs';

const DAY = 24 * 60 * 60 * 1000;
const at = (iso: string) => new Date(iso);

describe('pause from: the start date, or the day after expiry if later (Zjak, 1 Dec)', () => {
  it('the 1 March round: sent 29 Jan, expires 19 Feb → 1 March', () => {
    expect(pauseFromDate('2027-03-01', '2027-02-19T08:00:00Z')).toBe('2027-03-01');
  });
  it('a mid-month review for the 1st of next month: the day after expiry', () => {
    // Sent 20 Jan, start 1 Feb, expires 10 Feb → 11 Feb.
    expect(pauseFromDate('2027-02-01', '2027-02-10T08:00:00Z')).toBe('2027-02-11');
  });
  it('expiry late in the SA evening counts on the SA calendar', () => {
    // 23:30 SAST on 28 Feb is 21:30 UTC: the day after is 1 March.
    expect(pauseFromDate(null, '2027-02-28T21:30:00Z')).toBe('2027-03-01');
  });
  it('no dates, no pause date', () => {
    expect(pauseFromDate(null, null)).toBeNull();
  });
});

describe('reminders: day 7 and day 14, once each, a late run catches up', () => {
  const sent = '2027-01-29T08:00:00Z';
  const none = new Set<ReminderStage>();
  it.each([
    [6.9, none, null],
    [7, none, 'day7'],
    [10, new Set<ReminderStage>(['day7']), null],
    [14, new Set<ReminderStage>(['day7']), 'day14'],
    [15, new Set<ReminderStage>(['day7', 'day14']), null],
    // Past day 14 with neither sent: only day 14, never both.
    [16, none, 'day14'],
    [9, new Set<ReminderStage>(['day14']), null],
  ] as const)('day %s, already %o → %s', (days, done, want) => {
    expect(reminderDue(sent, new Date(at(sent).getTime() + days * DAY), done)).toBe(want);
  });
  it('one key per stage per proposal', () => {
    expect(reminderIdempotencyKey('day7', 'p1')).not.toBe(reminderIdempotencyKey('day14', 'p1'));
  });
  it('a renewal is a review row', () => {
    expect(isRenewal({ kind: 'review' })).toBe(true);
    expect(isRenewal({ kind: 'new' })).toBe(false);
  });
  it('day count is on the SA calendar', () => {
    // 22:30 UTC on 29 Jan is 00:30 SAST on 30 Jan.
    expect(renewalDay('2027-01-29T22:30:00Z', at('2027-02-07T06:00:00Z'))).toBe(8);
    expect(renewalDay('2027-01-29T21:30:00Z', at('2027-02-07T06:00:00Z'))).toBe(9);
  });
});

describe('fee change text', () => {
  it('more, less, same', () => {
    expect(feeChangeText(5150, 4850, formatZAR)).toBe('R 300 more');
    expect(feeChangeText(3950, 4850, formatZAR)).toBe('R 900 less');
    expect(feeChangeText(4850, 4850, formatZAR)).toBe('Same fee');
  });
});

const proposal = {
  id: '33333333-3333-4333-8333-333333333333',
  token: 'tok_renewal_example_0001',
  ref_number: 'FT-2027010142',
  first_name: 'Anna',
  business_name: 'Fynbos Traders',
  email: 'anna@example.test',
  status: 'viewed',
  sent_at: '2027-01-29T08:00:00Z',
  expires_at: '2027-02-19T08:00:00Z',
  effective_from: '2027-03-01',
};
const url = `${siteConfig.marketingUrl}/proposal/${proposal.token}`;

describe('reminder emails (wording approved by Zjak 2026-12-01)', () => {
  it('day 7: waiting, start date, valid until, one button', () => {
    const m = buildRenewalReminderMessage('day7', proposal, url);
    expect(m.subject).toBe('Reminder: your updated Capucor plan (FT-2027010142)');
    expect(m.to).toBe('anna@example.test');
    expect(m.replyTo).toBe('team@capucor.com');
    expect(m.html).toContain('Hi Anna, your updated plan is waiting');
    expect(m.html).toContain('We sent your updated plan for <strong>Fynbos Traders</strong> on 29 January.');
    expect(m.html).toContain('Your new fee starts on 1 March 2027. Your current plan continues until you sign.');
    expect(m.html).toContain('Reviewing and signing takes about 2 minutes.');
    expect(m.html).not.toContain('Choosing');
    expect(m.html).toContain('Valid until 19 February 2027.');
    expect(m.html.match(/Accept and sign/g)).toHaveLength(1);
    expect(m.html).not.toContain('Choose and sign');
    expect(m.html).not.toContain('pause');
  });
  it('day 14: the pause date and the reply line', () => {
    const m = buildRenewalReminderMessage('day14', proposal, url);
    expect(m.subject).toBe('Second reminder: your updated Capucor plan (FT-2027010142)');
    expect(m.html).toContain('Hi Anna, please review and sign your updated plan');
    expect(m.html).toContain('Your updated plan for <strong>Fynbos Traders</strong> is valid until 19 February 2027.');
    expect(m.html).toContain(
      'If we don&rsquo;t hear from you, we may pause all work except your statutory submissions from 1 March 2027.',
    );
    expect(m.html).toContain('If something doesn&rsquo;t suit you, reply to this email and we&rsquo;ll talk it through.');
  });
});

describe('retry runner: reminders rebuild identically, and never chase a closed renewal', () => {
  const retry = (stored: Record<string, unknown>, event_type: string, siblings: unknown[] = []) =>
    buildDeliveryMessage(
      { source_type: 'proposal', source_id: proposal.id, event_type, recipient: proposal.email, created_at: '2027-02-05T06:00:00Z' },
      { one: vi.fn(async () => stored), request: vi.fn(async () => siblings), deliveryStatusAt: vi.fn() },
      { marketingUrl: siteConfig.marketingUrl },
    );
  const open = { ...proposal, kind: 'review', status: 'viewed', expires_at: new Date(Date.now() + 5 * DAY).toISOString() };

  it.each(['day7', 'day14'] as const)('%s', async (stage) => {
    expect(await retry(open, `proposal.reminder_${stage}_client`)).toEqual(buildRenewalReminderMessage(stage, open, url));
  });
  it.each([
    ['signed', { status: 'signed' }],
    ['withdrawn', { status: 'superseded' }],
    ['expired', { status: 'expired' }],
    ['past its expiry', { expires_at: new Date(Date.now() - DAY).toISOString() }],
  ])('%s: closed without sending', async (_label, change) => {
    await expect(retry({ ...open, ...change }, 'proposal.reminder_day7_client')).rejects.toMatchObject({
      code: RENEWAL_CLOSED_CODE,
    });
  });
  it('the client signed another renewal to the same engagement letter: closed without sending', async () => {
    const legacy = { ...open, supersedes_id: null, replaces_legacy_ref: 'EL-1' };
    const twin = { id: 'twin', status: 'signed', sent_at: proposal.sent_at, signed_at: '2027-02-02T08:00:00Z', expires_at: null, supersedes_id: null, replaces_legacy_ref: 'el-1' };
    await expect(retry(legacy, 'proposal.reminder_day14_client', [legacy, twin])).rejects.toMatchObject({
      code: RENEWAL_CLOSED_CODE,
    });
    expect(await retry(legacy, 'proposal.reminder_day14_client', [legacy])).toEqual(
      buildRenewalReminderMessage('day14', legacy, url),
    );
  });
});

describe('the reminder run', () => {
  const now = at('2027-02-12T10:00:00Z'); // day 14, the 12:00 SAST run
  function admin(rows: Record<string, unknown>[], records: Record<string, unknown>[] = []) {
    const calls: Record<string, unknown[]> = {};
    const chain = (table: string, all: Record<string, unknown>[]) => {
      const q: Record<string, unknown> = {};
      let statuses: unknown[] | null = null;
      const result = () => ({ data: statuses ? all.filter((r) => statuses!.includes(r.status)) : all, error: null });
      for (const m of ['select', 'eq', 'in', 'gt', 'gte', 'lte', 'order']) {
        q[m] = (...args: unknown[]) => {
          (calls[`${table}.${m}`] ??= []).push(args);
          if (m === 'in' && args[0] === 'status') statuses = args[1] as unknown[];
          return q;
        };
      }
      q.limit = () => Promise.resolve(result());
      q.then = (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res);
      return q;
    };
    return {
      calls,
      client: { from: (t: string) => chain(t, t === 'proposals' ? rows : records) },
    };
  }
  const accepted = { deliveryStatus: 'accepted', deliveryId: 'd', providerId: 'e', errorCode: null, errorMessage: null };

  it('sends day 14 to a renewal that had day 7, with the same message the runner rebuilds', async () => {
    sendEmailMock.mockReset().mockResolvedValue(accepted);
    const a = admin([proposal], [{ source_id: proposal.id, event_type: 'proposal.reminder_day7_client' }]);
    const result = await sendRenewalReminders(a.client as never, now);
    expect(result).toEqual({ checked: 1, answeredElsewhere: 0, sent: { day7: 0, day14: 1 }, pending: 0 });
    const call = sendEmailMock.mock.calls[0]![0];
    expect(call).toMatchObject({
      sourceType: 'proposal',
      sourceId: proposal.id,
      eventType: 'proposal.reminder_day14_client',
      idempotencyKey: reminderIdempotencyKey('day14', proposal.id),
    });
    expect(call.message).toEqual(buildRenewalReminderMessage('day14', proposal, url));
    // Only open renewals of kind review, at least 7 days old, not expired.
    expect(a.calls['proposals.eq']).toContainEqual(['kind', 'review']);
    expect(a.calls['proposals.in']).toContainEqual(['status', ['sent', 'viewed']]);
    expect(a.calls['proposals.gt']).toContainEqual(['expires_at', now.toISOString()]);
  });

  it('sends nothing twice', async () => {
    sendEmailMock.mockReset().mockResolvedValue(accepted);
    const a = admin(
      [proposal],
      [
        { source_id: proposal.id, event_type: 'proposal.reminder_day7_client' },
        { source_id: proposal.id, event_type: 'proposal.reminder_day14_client' },
      ],
    );
    expect((await sendRenewalReminders(a.client as never, now)).sent).toEqual({ day7: 0, day14: 0 });
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('counts a send the provider did not take as pending (the runner retries it)', async () => {
    sendEmailMock.mockReset().mockResolvedValue({ deliveryStatus: 'pending', deliveryId: 'd', providerId: null, errorCode: 'x', errorMessage: 'x' });
    const a = admin([proposal], []);
    expect(await sendRenewalReminders(a.client as never, now)).toEqual({ checked: 1, answeredElsewhere: 0, sent: { day7: 0, day14: 0 }, pending: 1 });
  });

  it('never reminds a client who signed another renewal, or was sent a newer one (verifier finding)', async () => {
    sendEmailMock.mockReset().mockResolvedValue(accepted);
    const legacy = { ...proposal, status: 'sent', signed_at: null, supersedes_id: null, replaces_legacy_ref: 'EL-1' };
    const signedTwin = { ...legacy, id: 'twin', status: 'signed', signed_at: '2027-02-02T08:00:00Z', sent_at: '2027-01-30T08:00:00Z' };
    const r1 = await sendRenewalReminders(admin([legacy, signedTwin]).client as never, now);
    expect(r1).toMatchObject({ answeredElsewhere: 1, sent: { day7: 0, day14: 0 } });
    const newerOpen = { ...legacy, id: 'newer', sent_at: '2027-02-01T08:00:00Z', expires_at: '2027-02-22T08:00:00Z' };
    expect((await sendRenewalReminders(admin([legacy, newerOpen]).client as never, now)).answeredElsewhere).toBe(1);
    const otherClient = { ...signedTwin, replaces_legacy_ref: 'EL-2' };
    expect((await sendRenewalReminders(admin([legacy, otherClient]).client as never, now)).sent.day14).toBe(1);
  });
});

describe('Renewals list on Plans in force', () => {
  const now = at('2027-02-25T08:00:00Z');
  const row = (over: Partial<RenewalRow>): RenewalRow => ({
    id: 'r1',
    ref_number: 'FT-1',
    business_name: 'Fynbos Traders',
    status: 'viewed',
    sent_at: '2027-01-29T08:00:00Z',
    expires_at: '2027-02-19T08:00:00Z',
    signed_at: null,
    effective_from: '2027-03-01',
    previous_monthly_zar: 4850,
    tier_slug: 'pro',
    monthly_total_zar: 5150,
    supersedes_id: null,
    replaces_legacy_ref: 'EL-1',
    ...over,
  });

  it('an unanswered renewal is flagged "pause from" (the expiry sweep may not have run yet)', () => {
    const out = buildRenewalsOut([row({})], [], now);
    expect(out).toHaveLength(1);
    expect(out[0]!.state).toEqual({ kind: 'no_response', pauseFrom: '2027-03-01' });
  });

  it('the flag clears when a fresh renewal goes to the same client', () => {
    const fresh = row({ id: 'r2', status: 'sent', sent_at: '2027-02-24T08:00:00Z', expires_at: '2027-03-17T08:00:00Z', replaces_legacy_ref: ' el-1 ' });
    const out = buildRenewalsOut([row({ status: 'expired' }), fresh], [], now);
    expect(out.map((r) => r.row.id)).toEqual(['r2']);
    expect(out[0]!.state).toMatchObject({ kind: 'open', opened: false, day: 1 });
  });

  it('a renewal of a signed plan is matched on the plan it replaces', () => {
    const a = row({ status: 'expired', replaces_legacy_ref: null, supersedes_id: 'plan-1' });
    const b = row({ id: 'r2', status: 'signed', signed_at: '2027-02-24T09:00:00Z', sent_at: '2027-02-23T08:00:00Z', replaces_legacy_ref: null, supersedes_id: 'plan-1' });
    const out = buildRenewalsOut([a, b], [], now);
    expect(out.map((r) => [r.row.id, r.state.kind])).toEqual([['r2', 'signed']]);
  });

  it('an open renewal the client answered through another one is not listed', () => {
    const older = row({ status: 'sent', expires_at: '2027-03-01T08:00:00Z' });
    const signed = row({ id: 'r2', status: 'signed', signed_at: '2027-02-20T08:00:00Z', sent_at: '2027-02-01T08:00:00Z' });
    expect(buildRenewalsOut([older, signed], [], now).map((r) => r.row.id)).toEqual(['r2']);
  });

  it('a renewal to another client does not clear the flag', () => {
    const other = row({ id: 'r2', status: 'sent', sent_at: '2027-02-24T08:00:00Z', expires_at: '2027-03-17T08:00:00Z', replaces_legacy_ref: 'EL-2' });
    expect(buildRenewalsOut([row({ status: 'expired' }), other], [], now).map((r) => r.state.kind)).toEqual(['no_response', 'open']);
  });

  it('signed shows for 30 days; unanswered drops off 180 days after expiry', () => {
    const later = at('2027-08-20T08:00:00Z');
    expect(buildRenewalsOut([row({ status: 'signed', signed_at: '2027-02-10T08:00:00Z' })], [], at('2027-03-13T08:00:00Z'))).toHaveLength(0);
    expect(buildRenewalsOut([row({ status: 'expired' })], [], later)).toHaveLength(0);
  });

  it('lists the reminders that went', () => {
    const out = buildRenewalsOut(
      [row({ status: 'sent', expires_at: '2027-03-01T08:00:00Z' })],
      [
        { source_id: 'r1', event_type: 'proposal.reminder_day14_client', status: 'pending', created_at: '2027-02-12T06:00:00Z' },
        { source_id: 'r1', event_type: 'proposal.reminder_day7_client', status: 'accepted', created_at: '2027-02-05T06:00:00Z' },
        { source_id: 'r1', event_type: 'proposal.created_client', status: 'accepted', created_at: '2027-01-29T08:00:00Z' },
      ],
      now,
    );
    expect(out[0]!.reminders.map((r) => [r.stage, r.status])).toEqual([
      ['day7', 'accepted'],
      ['day14', 'pending'],
    ]);
  });
});
