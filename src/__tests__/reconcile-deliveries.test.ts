/**
 * The retry runner (scripts/reconcile-deliveries.mjs), driven off an in-memory
 * PostgREST double. It is a zero-dependency .mjs run by
 * .github/workflows/cron-reconcile-deliveries.yml without `npm ci`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import type { Database } from '@/types/db';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/portal/proposalPdf', () => ({
  archiveSignedProposal: vi.fn(),
  fetchSignedProposalPdf: vi.fn(),
}));
vi.mock('@/lib/email/sendEmail', () => ({ sendEmail: vi.fn() }));

import { sendEmail } from '@/lib/email/sendEmail';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { archiveSignedProposal, fetchSignedProposalPdf } from '@/lib/portal/proposalPdf';
import { processProposalFulfilment } from '@/lib/portal/fulfilment';
import {
  FUNNEL_SOURCES,
  Postgrest,
  READ_RETRY_PAUSES_MS,
  buildDeliveryMessage,
  isAmbiguousOutsideProviderWindow,
  reconcileFulfilmentOne,
  reconcileOne,
  runOnce,
  toResendPayload,
} from '../../scripts/reconcile-deliveries.mjs';

const PROPOSAL_ID = '11111111-1111-4111-8111-111111111111';
const DELIVERY_ID = '22222222-2222-4222-8222-222222222222';
const CLIENT_EMAIL = 'Pat@Example.com';
const PDF_BASE64 = 'JVBERi0xLjQK';
const PDF_FILE_URL = 'https://capucor.com/api/internal/proposal-fulfilment/pdf-file';
const RESEND_URL = 'https://api.resend.com/emails';

// As PostgREST returns it: timestamptz with an explicit offset.
const proposalRow = {
  id: PROPOSAL_ID,
  token: 'proposal-token',
  ref_number: 'FT-2026-10-0001',
  first_name: 'Pat',
  last_name: 'Patterson',
  business_name: 'Pat Trading Co',
  email: CLIENT_EMAIL,
  status: 'signed',
  signed_at: '2026-10-07T08:00:00+00:00',
  proposal_pdf_drive_id: 'drive_1',
};

type Row = Record<string, unknown>;

function fakeDb(overrides: Partial<Record<string, unknown>> = {}) {
  const calls: { kind: string; args: unknown[] }[] = [];
  const db = {
    calls,
    claims: [] as Row[],
    one: vi.fn(async (table: string, _id: string, _select?: string, idColumn?: string) => {
      calls.push({ kind: 'one', args: [table, idColumn] });
      if (table === 'proposals') return proposalRow;
      if (table === 'proposal_fulfilment')
        return { client_email_delivery_id: null, owner_email_delivery_id: null };
      throw new Error(`unexpected one(${table})`);
    }),
    maybeOne: vi.fn(async () => null),
    rpc: vi.fn(async (name: string, body: Row) => {
      calls.push({ kind: 'rpc', args: [name, body] });
      if (name === 'claim_proposal_fulfilment_stage') {
        const next = db.claims.shift();
        return next ? [{ proposal_id: PROPOSAL_ID, attempt_count: 1, ...next }] : [];
      }
      return true;
    }),
    request: vi.fn(async (table: string, opts: Row = {}) => {
      calls.push({ kind: 'request', args: [table, opts] });
      if (table === 'email_deliveries' && opts.method === 'POST') {
        return [{ id: DELIVERY_ID, status: 'pending', next_attempt_at: new Date().toISOString(), ...(opts.body as Row) }];
      }
      return [];
    }),
    deliveries: vi.fn(async (params: Row) => {
      calls.push({ kind: 'deliveries', args: [params] });
      return [];
    }),
    patchDelivery: vi.fn(async (row: Row, values: Row) => [{ ...row, ...values }]),
    finishDelivery: vi.fn(async () => [{ id: DELIVERY_ID }]),
    deliveryStatusAt: vi.fn(async () => 'accepted'),
    ...overrides,
  };
  return db;
}

const config = {
  serviceKey: 'service-key-for-tests',
  resendApiKey: 're_test',
  marketingUrl: 'https://capucor.com',
  ownerEmail: 'zjak@capucor.com',
};

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.clearAllMocks();
  // The PDF bridge answers with the archived file; Resend accepts.
  fetchMock = vi.fn(async (url: string) =>
    url === PDF_FILE_URL
      ? new Response(JSON.stringify({ ok: true, contentBase64: PDF_BASE64 }), { status: 200 })
      : new Response(JSON.stringify({ id: 'email_1' }), { status: 200 }),
  );
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the "signed" emails: first attempt and retry send the same request', () => {
  it('rebuilds byte-for-byte what the Worker sent, under the same key', async () => {
    // The Worker's first attempt, captured at sendEmail.
    process.env.OWNER_NOTIFICATION_EMAIL = 'zjak@capucor.com';
    vi.mocked(archiveSignedProposal).mockResolvedValue({ ok: true, fileId: 'drive_1' });
    vi.mocked(fetchSignedProposalPdf).mockResolvedValue({ ok: true, contentBase64: PDF_BASE64 });
    vi.mocked(sendEmail).mockResolvedValue({
      deliveryStatus: 'accepted',
      deliveryId: DELIVERY_ID,
      providerId: 'email_1',
      errorCode: null,
      errorMessage: null,
    });
    const stages = ['pdf', 'client_email', 'owner_email'];
    const admin = {
      rpc: vi.fn(async (name: string) =>
        name === 'claim_proposal_fulfilment_stage'
          ? { data: stages.length ? [{ stage: stages.shift(), attempt_count: 1 }] : [], error: null }
          : { data: true, error: null },
      ),
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
        update: () => ({ eq: () => ({ is: async () => ({ error: null }) }) }),
      }),
    } as unknown as SupabaseClient<Database>;
    await processProposalFulfilment(
      admin,
      {
        id: PROPOSAL_ID,
        token: proposalRow.token,
        ref_number: proposalRow.ref_number,
        email: CLIENT_EMAIL,
        first_name: 'Pat',
        last_name: 'Patterson',
        business_name: 'Pat Trading Co',
      },
      '2026-10-07T08:00:00.000Z',
    );
    const [workerClient, workerOwner] = vi.mocked(sendEmail).mock.calls.map((c) => c[0]);

    // The runner's rebuild from the stored rows.
    const db = fakeDb();
    const runnerClient = await buildDeliveryMessage(
      { source_type: 'proposal', source_id: PROPOSAL_ID, event_type: 'proposal.signed_client', recipient: 'pat@example.com' },
      db,
      config,
    );
    const runnerOwner = await buildDeliveryMessage(
      { source_type: 'proposal', source_id: PROPOSAL_ID, event_type: 'proposal.signed_owner', recipient: 'zjak@capucor.com' },
      db,
    );

    expect(runnerClient).toEqual(workerClient.message);
    expect(workerClient.message.attachments).toEqual([
      { content: PDF_BASE64, filename: 'Capucor proposal FT-2026-10-0001.pdf' },
    ]);
    // The wire body matches the Resend SDK's serialisation of the same message.
    expect(JSON.stringify(toResendPayload(runnerClient))).toContain(
      `"attachments":[{"content":"${PDF_BASE64}","filename":"Capucor proposal FT-2026-10-0001.pdf"}]`,
    );
    expect(runnerOwner).toEqual(workerOwner.message);
    expect((runnerOwner as { html: string }).html).toContain('https://drive.google.com/file/d/drive_1/view');
    expect(toResendPayload(runnerClient).reply_to).toBe('team@capucor.com');
  });

  it('refuses the pre-phase-3 signed events permanently (migration 003)', async () => {
    for (const event_type of ['proposal.portal_ready_client', 'proposal.provisioned_owner']) {
      await expect(
        buildDeliveryMessage(
          { source_type: 'proposal', source_id: PROPOSAL_ID, event_type, recipient: 'pat@example.com' },
          fakeDb(),
        ),
      ).rejects.toMatchObject({ code: 'unsupported_event' });
    }
  });

  it('refuses a retired provisioning event permanently', async () => {
    await expect(
      buildDeliveryMessage(
        { source_type: 'proposal', source_id: PROPOSAL_ID, event_type: 'proposal.provision_failed_owner', recipient: 'zjak@capucor.com' },
        fakeDb(),
      ),
    ).rejects.toMatchObject({ code: 'unsupported_event' });
  });

  it('refuses the retired capucor.app amend / resend events permanently (phase 4)', async () => {
    for (const event_type of ['proposal.amended_client', 'proposal.resent_client']) {
      await expect(
        buildDeliveryMessage(
          { source_type: 'proposal', source_id: PROPOSAL_ID, event_type, recipient: 'pat@example.com' },
          fakeDb(),
        ),
        event_type,
      ).rejects.toMatchObject({ code: 'unsupported_event' });
    }
  });

  it("never rebuilds the legacy portal's own email sources", async () => {
    expect(FUNNEL_SOURCES).toEqual(['lead', 'data_request', 'proposal']);
    await expect(
      buildDeliveryMessage({ source_type: 'request_email', source_id: PROPOSAL_ID, event_type: 'request.monthly_close_sent', recipient: 'x@y.z' }, fakeDb()),
    ).rejects.toMatchObject({ code: 'unsupported_source' });
  });
});

describe('fulfilment stages', () => {
  it('archives through the Worker bridge with a body-bound HMAC', async () => {
    const db = fakeDb({
      one: vi.fn(async () => ({ ...proposalRow, proposal_pdf_drive_id: null })),
    });
    db.claims.push({ stage: 'pdf' });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, fileId: 'drive_9' }), { status: 200 }));

    const outcomes = await reconcileFulfilmentOne(db, PROPOSAL_ID, config);

    expect(outcomes).toEqual(['pdf_complete']);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://capucor.com/api/internal/proposal-fulfilment/pdf');
    expect(init.headers['x-capucor-signature']).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.parse(init.body)).toEqual({ proposalId: PROPOSAL_ID });
  });

  it('creates the client delivery under the phase-3 event and key', async () => {
    const db = fakeDb();
    db.claims.push({ stage: 'client_email' });

    const outcomes = await reconcileFulfilmentOne(db, PROPOSAL_ID, config);

    expect(outcomes).toEqual(['client_email_pending']);
    const insert = db.calls.find((c) => c.kind === 'request' && (c.args[1] as Row).method === 'POST');
    expect((insert!.args[1] as Row).body).toMatchObject({
      source_type: 'proposal',
      event_type: 'proposal.signed_client',
      idempotency_key: `capucor_web_proposal_signed_client_${PROPOSAL_ID}`,
      recipient: 'pat@example.com',
    });
  });

  it('records a voided proposal\'s closed email as retired, not a failure', async () => {
    const db = fakeDb({
      one: vi.fn(async (table: string) =>
        table === 'proposal_fulfilment'
          ? { client_email_delivery_id: DELIVERY_ID, owner_email_delivery_id: null }
          : table === 'email_deliveries'
            ? { id: DELIVERY_ID, status: 'permanently_failed', last_error_code: 'source_voided' }
            : proposalRow,
      ),
    });
    db.claims.push({ stage: 'client_email' });

    const outcomes = await reconcileFulfilmentOne(db, PROPOSAL_ID, config);

    expect(outcomes).toEqual(['client_email_retired']);
  });

  it('treats a retired owner email the same way, and a real failure still counts', async () => {
    const withCode = (code: string) =>
      fakeDb({
        one: vi.fn(async (table: string) =>
          table === 'proposal_fulfilment'
            ? { client_email_delivery_id: null, owner_email_delivery_id: DELIVERY_ID }
            : table === 'email_deliveries'
              ? { id: DELIVERY_ID, status: 'permanently_failed', last_error_code: code }
              : proposalRow,
        ),
      });
    const retired = withCode('event_retired');
    retired.claims.push({ stage: 'owner_email' });
    expect(await reconcileFulfilmentOne(retired, PROPOSAL_ID, config)).toEqual(['owner_email_retired']);

    const failed = withCode('max_attempts_exhausted');
    failed.claims.push({ stage: 'owner_email' });
    expect(await reconcileFulfilmentOne(failed, PROPOSAL_ID, config)).toEqual(['owner_email_permanently_failed']);
  });

  it('does not act on a stage it does not know', async () => {
    const db = fakeDb();
    db.claims.push({ stage: 'portal' });
    const outcomes = await reconcileFulfilmentOne(db, PROPOSAL_ID, config);
    expect(outcomes).toEqual(['portal_retry_scheduled']);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('email retries', () => {
  const due = {
    id: DELIVERY_ID,
    source_type: 'proposal',
    source_id: PROPOSAL_ID,
    event_type: 'proposal.signed_client',
    recipient: 'pat@example.com',
    idempotency_key: `capucor_web_proposal_signed_client_${PROPOSAL_ID}`,
    status: 'retry_scheduled',
    attempt_count: 1,
    created_at: new Date().toISOString(),
    last_error_code: 'rate_limit_exceeded',
  };

  it('resends under the original key, stamps the signed email and syncs fulfilment', async () => {
    const db = fakeDb();
    const outcome = await reconcileOne(db, due, config, new Date().toISOString());

    expect(outcome).toBe('accepted');
    const [pdfUrl, pdfInit] = fetchMock.mock.calls[0];
    expect(pdfUrl).toBe(PDF_FILE_URL);
    const ts = pdfInit.headers['x-capucor-timestamp'];
    expect(pdfInit.headers['x-capucor-signature']).toBe(
      createHmac('sha256', config.serviceKey).update(`${ts}.pdf-file.${PROPOSAL_ID}`).digest('hex'),
    );
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe(RESEND_URL);
    expect(init.headers['Idempotency-Key']).toBe(due.idempotency_key);
    const sent = JSON.parse(init.body);
    expect(sent).toMatchObject({ to: CLIENT_EMAIL, subject: expect.stringMatching(/^Your Capucor proposal is signed/) });
    expect(sent.attachments).toEqual([
      { content: PDF_BASE64, filename: 'Capucor proposal FT-2026-10-0001.pdf' },
    ]);
    expect(sent.html).toContain('https://capucor.com/resources/onboarding-checklist');
    expect(db.calls.some((c) => c.kind === 'request' && c.args[0] === 'proposals')).toBe(true);
    expect(db.rpc).toHaveBeenCalledWith('sync_proposal_fulfilment_email', { p_delivery_id: DELIVERY_ID });
  });

  it('still resends, without the attachment, when the PDF cannot be read', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url === PDF_FILE_URL
        ? new Response(JSON.stringify({ ok: false, code: 'pdf_fetch_timeout' }), { status: 503 })
        : new Response(JSON.stringify({ id: 'email_1' }), { status: 200 }),
    );
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const db = fakeDb();
    const outcome = await reconcileOne(db, due, config, new Date().toISOString());

    expect(outcome).toBe('accepted');
    const sent = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(sent).not.toHaveProperty('attachments');
    // One note asks Zjak to send the copy by hand (B9).
    const queued = db.calls.filter((c) => c.args[0] === 'email_deliveries').map((c) => (c.args[1] as { body?: Row }).body);
    expect(queued).toEqual([
      expect.objectContaining({ event_type: 'proposal.signed_pdf_missing_owner', recipient: 'zjak@capucor.com', status: 'pending' }),
    ]);
    expect(log.mock.calls.flat().join(' | ')).toBe(
      `proposal=${PROPOSAL_ID} pdf_attachment=missing code=pdf_fetch_timeout`,
    );
    log.mockRestore();
  });

  it('converges on the original shape when Resend refuses the key for a different body', async () => {
    // The Worker's first attempt went without the PDF and timed out; Resend
    // accepted it. This retry has the PDF, so Resend answers 409.
    let resendCalls = 0;
    fetchMock.mockImplementation(async (url: string) => {
      if (url === PDF_FILE_URL)
        return new Response(JSON.stringify({ ok: true, contentBase64: PDF_BASE64 }), { status: 200 });
      resendCalls += 1;
      return resendCalls === 1
        ? new Response(JSON.stringify({ name: 'invalid_idempotent_request' }), { status: 409 })
        : new Response(JSON.stringify({ id: 'email_original' }), { status: 200 });
    });
    const db = fakeDb();
    const outcome = await reconcileOne(db, due, config, new Date().toISOString());

    expect(outcome).toBe('accepted');
    const [first, second] = fetchMock.mock.calls.filter(([url]) => url === RESEND_URL);
    expect(JSON.parse(first[1].body).attachments).toHaveLength(1);
    expect(JSON.parse(second[1].body)).not.toHaveProperty('attachments');
    expect(second[1].headers['Idempotency-Key']).toBe(due.idempotency_key);
  });

  it('waits for a later run when the original carried the PDF and it cannot be read now', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url === PDF_FILE_URL
        ? new Response(JSON.stringify({ ok: false, code: 'pdf_fetch_failed' }), { status: 503 })
        : new Response(JSON.stringify({ name: 'invalid_idempotent_request' }), { status: 409 }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const db = fakeDb();
    const outcome = await reconcileOne(db, due, config, new Date().toISOString());

    expect(outcome).toBe('retry_scheduled');
    expect(fetchMock.mock.calls.filter(([url]) => url === RESEND_URL)).toHaveLength(1);
    vi.mocked(console.log).mockRestore();
  });

  // A database hiccup during the rebuild used to lose the email for good (2026-12-23).
  describe('when the source cannot be read', () => {
    const sourceDb = () => {
      const real = new Postgrest('https://example.supabase.co', 'key');
      return fakeDb({ one: vi.fn(real.one.bind(real)) });
    };
    const drop = async () => { throw new TypeError('fetch failed'); };
    const run = (db: ReturnType<typeof fakeDb>, row: Row) =>
      reconcileOne(db, row, config, new Date().toISOString());

    it.each([
      ['a timeout', async () => { throw new DOMException('Timed out', 'TimeoutError'); }],
      ['a dropped connection', drop],
      ['a 503', async () => new Response('{}', { status: 503 })],
    ])('schedules another try after %s, sending nothing', async (_name, hiccup) => {
      fetchMock.mockImplementation(hiccup);
      const db = sourceDb();
      expect(await run(db, due)).toBe('retry_scheduled');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [, , values] = db.finishDelivery.mock.calls[0] as unknown as [Row, string, Row];
      expect(values).toMatchObject({
        status: 'retry_scheduled',
        failed_at: null,
        last_error_code: 'source_read_failed',
        lease_token: null,
      });
      expect(new Date(String(values.next_attempt_at)).getTime()).toBeGreaterThan(Date.now());
    });

    it.each([
      ['keeps an unknown send outcome', { last_error_code: 'transport_error' }, 'transport_error'],
      ['records one for a stale claim', { status: 'processing', last_error_code: null }, 'timeout'],
    ])('%s, so the key window still guards against a second delivery', async (_name, prior, code) => {
      fetchMock.mockImplementation(drop);
      const db = sourceDb();
      expect(await run(db, { ...due, ...prior })).toBe('retry_scheduled');
      expect(db.finishDelivery).toHaveBeenCalledWith(
        expect.anything(), expect.any(String), expect.objectContaining({ last_error_code: code }),
      );
    });

    it('gives up on the last attempt, on a bad query and on a bug in our own code', async () => {
      const expectPermanent = async (db: ReturnType<typeof fakeDb>, row: Row) => {
        expect(await run(db, row)).toBe('permanently_failed');
        expect(db.finishDelivery).toHaveBeenCalledWith(
          expect.anything(), expect.any(String),
          expect.objectContaining({ status: 'permanently_failed', last_error_code: 'message_rebuild_failed' }),
        );
      };
      fetchMock.mockImplementation(drop);
      await expectPermanent(sourceDb(), { ...due, attempt_count: 5 });
      fetchMock.mockImplementation(async () => new Response('{}', { status: 400 }));
      await expectPermanent(sourceDb(), due);
      await expectPermanent(fakeDb({ one: vi.fn(async () => null) }), due); // reading null.token: a TypeError
    });
  });

  // The guard against a second delivery once Resend has forgotten the key.
  describe('an earlier send whose outcome is unknown', () => {
    const dayOld = new Date(Date.now() - 24 * 60 * 60_000).toISOString();

    it('covers what the Resend SDK reports when the first send loses its connection', async () => {
      fetchMock.mockImplementation(async () => { throw new TypeError('fetch failed'); });
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { error } = await new Resend('re_test').emails.send({ from: 'a@example.com', to: 'b@example.com', subject: 's', text: 't' });
      vi.mocked(console.error).mockRestore();
      const row = { ...due, last_error_code: error?.name };
      expect(isAmbiguousOutsideProviderWindow(row)).toBe(false);
      expect(isAmbiguousOutsideProviderWindow({ ...row, created_at: dayOld })).toBe(true);

      fetchMock.mockClear();
      expect(await reconcileOne(fakeDb(), { ...row, created_at: dayOld }, config, new Date().toISOString())).toBe('permanently_failed');
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([
      ['an unknown outcome', { last_error_code: 'transport_error' }, 'transport_error', 'rate_limit_exceeded: Slow down'],
      ['a stale claim', { status: 'processing', last_error_code: null }, 'timeout', 'rate_limit_exceeded: Slow down'],
      ['no unknown send', { last_error_code: 'source_read_failed' }, 'rate_limit_exceeded', 'Slow down'],
    ])('is not overwritten by a later refusal: %s', async (_name, prior, code, message) => {
      fetchMock.mockImplementation(async (url: string) =>
        url === PDF_FILE_URL
          ? new Response(JSON.stringify({ ok: true, contentBase64: PDF_BASE64 }), { status: 200 })
          : new Response(JSON.stringify({ name: 'rate_limit_exceeded', message: 'Slow down' }), { status: 429 }),
      );
      const db = fakeDb();
      expect(await reconcileOne(db, { ...due, ...prior }, config, new Date().toISOString())).toBe('retry_scheduled');
      expect(db.finishDelivery).toHaveBeenCalledWith(
        expect.anything(), expect.any(String),
        expect.objectContaining({ last_error_code: code, last_error_message: message }),
      );
    });
  });

  it('fails the sixth attempt permanently without calling the provider', async () => {
    const db = fakeDb();
    const outcome = await reconcileOne(db, { ...due, attempt_count: 6 }, config, new Date().toISOString());
    expect(outcome).toBe('permanently_failed');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('queries only funnel sources, and fails a run only for what that run failed', async () => {
    const db = fakeDb();
    const lines: string[] = [];
    const run = await runOnce(db, config, (l: string) => lines.push(l));
    const deliveryQueries = db.calls.filter((c) => c.kind === 'deliveries');
    expect(deliveryQueries).toHaveLength(2);
    for (const q of deliveryQueries) {
      expect((q.args[0] as Row).source_type).toBe('in.(lead,data_request,proposal)');
    }
    expect(run.newPermanent).toBe(0);
    expect(lines).toEqual([]);
  });

  it('logs ids and outcomes, never a recipient', async () => {
    const db = fakeDb({
      deliveries: vi.fn(async (params: Row) => (params.status === 'eq.processing' ? [] : [due])),
    });
    const lines: string[] = [];
    await runOnce(db, config, (l: string) => lines.push(l));
    expect(lines).toEqual([`delivery=${DELIVERY_ID} event=proposal.signed_client outcome=accepted`]);
    expect(lines.join('\n')).not.toMatch(/@/);
  });
});

describe('retired events (one-step signing, proposal-journey PR 1)', () => {
  const queuedConfirm = {
    id: DELIVERY_ID,
    source_type: 'proposal',
    source_id: PROPOSAL_ID,
    event_type: 'proposal.sign_confirmation_client',
    recipient: 'pat@example.com',
    idempotency_key: `capucor_web_sign_confirm_client_${PROPOSAL_ID}_1`,
    status: 'retry_scheduled',
    attempt_count: 1,
    created_at: new Date().toISOString(),
  };

  it('closes a queued "Confirm your signature" email as retired, without sending it', async () => {
    const db = fakeDb();
    const outcome = await reconcileOne(db, queuedConfirm, config, new Date().toISOString());
    expect(outcome).toBe('retired');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.one).not.toHaveBeenCalled();
    expect(db.patchDelivery).toHaveBeenCalledWith(
      queuedConfirm,
      expect.objectContaining({ status: 'permanently_failed', last_error_code: 'event_retired' }),
      expect.any(String),
    );
  });

  it('never sends a "signed" email for a proposal staff voided; closes it as retired', async () => {
    const db = fakeDb({
      one: vi.fn(async (table: string) =>
        table === 'proposals' ? { ...proposalRow, status: 'void' } : { client_email_delivery_id: null },
      ),
    });
    const signedDue = { ...queuedConfirm, event_type: 'proposal.signed_client', idempotency_key: `capucor_web_proposal_signed_client_${PROPOSAL_ID}` };
    const outcome = await reconcileOne(db, signedDue, config, new Date().toISOString());
    expect(outcome).toBe('retired');
    expect(fetchMock.mock.calls.filter(([url]) => url === RESEND_URL)).toHaveLength(0);
    expect(db.finishDelivery).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      expect.objectContaining({ status: 'permanently_failed', last_error_code: 'source_voided' }),
    );
  });

  it('leaves closed codes out of the fulfilment failures it lists on record', () => {
    const script = readFileSync(join(process.cwd(), 'scripts/reconcile-deliveries.mjs'), 'utf8');
    const query = script.slice(script.lastIndexOf("db.request('proposal_fulfilment'"));
    expect(query.slice(0, 900)).toMatch(/last_error_code\.not\.in\.\(\$\{\[\.\.\.CLOSED_CODES\]/);
  });

  it('closes even an exhausted row as retired, and never fails the run for it', async () => {
    const db = fakeDb({
      deliveries: vi.fn(async (params: Row) =>
        params.status === 'in.(pending,retry_scheduled)' ? [{ ...queuedConfirm, attempt_count: 6 }] : [],
      ),
    });
    const run = await runOnce(db, config, () => {});
    expect(run.counts.retired).toBe(1);
    expect(run.counts.permanently_failed).toBe(0);
    expect(run.newPermanent).toBe(0);
  });
});

describe('PostgREST errors', () => {
  it('carry the status and code, never the response detail', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ code: '23514', message: 'violates check', details: 'Failing row contains (pat@example.com)' }),
        { status: 400 },
      ),
    );
    const db = new Postgrest('https://example.supabase.co', 'key');
    await expect(db.request('email_deliveries')).rejects.toThrow('PostgREST GET email_deliveries failed (400 23514).');
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers).not.toHaveProperty('Authorization');
  });
});

// One slow Supabase answer failed whole runs with nothing due (2026-12-23).
describe('reads around the work survive a hiccup', () => {
  const timeout = () => new DOMException('The operation was aborted due to timeout', 'TimeoutError');
  const realDb = () => new Postgrest('https://example.supabase.co', 'key');
  const tries = READ_RETRY_PAUSES_MS.length + 1;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    fetchMock.mockImplementation(async () => new Response('[]', { status: 200 }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([
    ['a timeout', async () => { throw timeout(); }],
    ['a dropped connection', async () => { throw new TypeError('fetch failed'); }],
    ['a 503', async () => new Response('{}', { status: 503 })],
  ])('a pass completes after %s on every due read', async (_name, hiccup) => {
    const seen = new Set<string>();
    fetchMock.mockImplementation(async (url: URL) => {
      if (seen.has(String(url))) return new Response('[]', { status: 200 });
      seen.add(String(url));
      return hiccup();
    });
    const pass = runOnce(realDb(), config, () => {});
    await vi.runAllTimersAsync();
    await expect(pass).resolves.toMatchObject({ fulfilmentsDue: 0, deliveriesDue: 0, newPermanent: 0 });
    expect(seen.size).toBe(4);
    expect(fetchMock).toHaveBeenCalledTimes(8);
  });

  it('still fails the pass when the database stays down, naming the table', async () => {
    fetchMock.mockImplementation(async () => { throw timeout(); });
    const pass = expect(runOnce(realDb(), config, () => {})).rejects.toThrow(
      `PostgREST GET proposal_fulfilment failed ${tries} times (last: TimeoutError).`,
    );
    await vi.runAllTimersAsync();
    await pass;
  });

  it('keeps the database error code, never the detail, in the final error', async () => {
    fetchMock.mockImplementation(async () =>
      new Response(JSON.stringify({ code: '57014', message: 'pat@example.com' }), { status: 500 }),
    );
    const read = expect(realDb().request('email_deliveries', { retryRead: true })).rejects.toThrow(
      `PostgREST GET email_deliveries failed ${tries} times (last: 500 57014).`,
    );
    await vi.runAllTimersAsync();
    await read;
  });

  it('does not repeat a bad query, an unmarked read, a write or an RPC', async () => {
    fetchMock.mockImplementation(async () => new Response('{}', { status: 400 }));
    await expect(realDb().request('email_deliveries', { retryRead: true })).rejects.toThrow('(400)');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockImplementation(async () => { throw timeout(); });
    for (const call of [
      () => realDb().one('proposals', PROPOSAL_ID),
      () => realDb().request('email_deliveries', { method: 'POST', body: {} }),
      () => realDb().rpc('claim_proposal_fulfilment_stage', {}),
    ]) {
      fetchMock.mockClear();
      await expect(call()).rejects.toThrow('aborted due to timeout');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
    await expect(
      realDb().request('email_deliveries', { method: 'PATCH', retryRead: true }),
    ).rejects.toThrow('GET requests only');
  });
});
