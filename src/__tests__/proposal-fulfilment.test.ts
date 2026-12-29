import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/db';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/portal/proposalPdf', () => ({
  archiveSignedProposal: vi.fn(),
  fetchSignedProposalPdf: vi.fn(),
}));
vi.mock('@/lib/email/sendEmail', () => ({ sendEmail: vi.fn() }));

import { sendEmail } from '@/lib/email/sendEmail';
import { processProposalFulfilment } from '@/lib/portal/fulfilment';
import {
  archiveSignedProposal,
  fetchSignedProposalPdf,
} from '@/lib/portal/proposalPdf';

const PROPOSAL_ID = '11111111-1111-4111-8111-111111111111';
const SIGNED_AT = '2026-08-04T08:00:00.000Z';
const PDF_BASE64 = 'JVBERi0xLjQK';

function proposal() {
  return {
    id: PROPOSAL_ID,
    token: 'proposal-token',
    ref_number: 'FT-2026-08-0001',
    email: 'pat@example.com',
    first_name: 'Pat',
    last_name: 'Patterson',
    business_name: 'Pat Trading Co',
  };
}

function makeAdmin(
  stages: { stage: string; attempt?: number }[],
  storedPdfId: string | null = null,
) {
  const state = {
    pdf_status: 'pending',
    client_email_status: 'pending',
    owner_email_status: 'pending',
    completed_at: null as string | null,
  };
  const finishes: Record<string, unknown>[] = [];
  const signedEmailUpdates: Record<string, unknown>[] = [];
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    if (name === 'claim_proposal_fulfilment_stage') {
      const next = stages.shift();
      return {
        data: next
          ? [
              {
                proposal_id: PROPOSAL_ID,
                stage: next.stage,
                attempt_count: next.attempt ?? 1,
              },
            ]
          : [],
        error: null,
      };
    }
    if (name === 'finish_proposal_fulfilment_stage') {
      finishes.push(args);
      const stage = String(args.p_stage);
      const outcome = String(args.p_outcome);
      const status =
        outcome === 'success'
          ? stage.includes('email')
            ? 'accepted'
            : 'complete'
          : outcome;
      if (stage === 'pdf') state.pdf_status = status;
      if (stage === 'client_email') state.client_email_status = status;
      if (stage === 'owner_email') state.owner_email_status = status;
      if (
        state.pdf_status === 'complete' &&
        state.client_email_status === 'accepted' &&
        ['accepted', 'not_required'].includes(state.owner_email_status)
      ) {
        state.completed_at = SIGNED_AT;
      }
      return { data: true, error: null };
    }
    throw new Error(`unexpected RPC ${name}`);
  });

  const client = {
    rpc,
    from: (table: string) => {
      if (table === 'proposal_fulfilment') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: state, error: null }),
            }),
          }),
        };
      }
      if (table === 'proposals') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { proposal_pdf_drive_id: storedPdfId },
                error: null,
              }),
            }),
          }),
          update: (payload: Record<string, unknown>) => {
            signedEmailUpdates.push(payload);
            return { eq: () => ({ is: async () => ({ error: null }) }) };
          },
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  } as unknown as SupabaseClient<Database>;

  return { client, state, finishes, signedEmailUpdates, rpc };
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.OWNER_NOTIFICATION_EMAIL = 'owner@capucor.com';
  vi.mocked(archiveSignedProposal).mockResolvedValue({
    ok: true,
    fileId: 'file_1',
  });
  vi.mocked(fetchSignedProposalPdf).mockResolvedValue({
    ok: true,
    contentBase64: PDF_BASE64,
  });
  vi.mocked(sendEmail).mockResolvedValue({
    deliveryStatus: 'accepted',
    deliveryId: '22222222-2222-4222-8222-222222222222',
    providerId: 'email_1',
    errorCode: null,
    errorMessage: null,
  });
});

describe('processProposalFulfilment', () => {
  it('converges the three stages in dependency order: pdf, client email, owner email', async () => {
    const admin = makeAdmin([
      { stage: 'pdf' },
      { stage: 'client_email' },
      { stage: 'owner_email' },
    ]);
    const result = await processProposalFulfilment(
      admin.client,
      proposal(),
      SIGNED_AT,
    );

    expect(result).toEqual({ deliveryStatus: 'accepted', completed: true });
    expect(admin.finishes.map((item) => item.p_stage)).toEqual([
      'pdf',
      'client_email',
      'owner_email',
    ]);
    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(admin.signedEmailUpdates).toHaveLength(1);
  });

  it('sends the "signed" emails under their phase-3 events and keys', async () => {
    const admin = makeAdmin([
      { stage: 'pdf' },
      { stage: 'client_email' },
      { stage: 'owner_email' },
    ]);
    await processProposalFulfilment(admin.client, proposal(), SIGNED_AT);

    const [client, owner] = vi.mocked(sendEmail).mock.calls.map((c) => c[0]);
    expect(client).toMatchObject({
      sourceType: 'proposal',
      sourceId: PROPOSAL_ID,
      eventType: 'proposal.signed_client',
      idempotencyKey: `capucor_web_proposal_signed_client_${PROPOSAL_ID}`,
    });
    expect(client.message).toMatchObject({
      to: 'pat@example.com',
      subject: expect.stringMatching(/^Your Capucor proposal is signed/),
    });
    expect(owner).toMatchObject({
      eventType: 'proposal.signed_owner',
      idempotencyKey: `capucor_web_proposal_signed_owner_${PROPOSAL_ID}`,
    });
    expect(owner.message).toMatchObject({ to: 'owner@capucor.com' });
    // The owner email carries the Drive link to the PDF this request archived.
    expect(owner.message.html).toContain('https://drive.google.com/file/d/file_1/view');
    for (const { message } of [client, owner]) {
      expect(message.html).not.toMatch(/portal|provision|log ?in/i);
      expect(message.subject).not.toMatch(/portal|provision/i);
    }
  });

  // PR 6 F3/F5/F6 on the Worker path (verifier): a signed renewal gets renewal copy.
  it('a signed renewal: renewal subjects, steps and fee change, and the name signed', async () => {
    const admin = makeAdmin([{ stage: 'pdf' }, { stage: 'client_email' }, { stage: 'owner_email' }]);
    await processProposalFulfilment(
      admin.client,
      {
        ...proposal(),
        kind: 'review',
        tier_slug: 'pro',
        total_charge_zar: 4025,
        previous_monthly_zar: 2500,
        effective_from: '2027-03-01',
        signature_name: 'Sam Signer',
      },
      SIGNED_AT,
    );
    const [client, owner] = vi.mocked(sendEmail).mock.calls.map((c) => c[0]);
    expect(client.message.subject).toBe('Your updated Capucor plan is signed (FT-2026-08-0001)');
    expect(client.message.html).toContain('starts on 1 March 2027');
    expect(client.message.html).not.toContain('Start gathering');
    expect(owner.message.subject).toBe('Renewal signed: Pat Trading Co (FT-2026-08-0001), update billing');
    expect(owner.message.html).toContain('Update the recurring invoice in Xero from');
    expect(owner.message.html).toMatch(/Signed by<\/td><td[^>]*>Sam Signer<\/td>/);
  });

  it('attaches the archived PDF to the client email and links the checklist', async () => {
    const admin = makeAdmin([{ stage: 'pdf' }, { stage: 'client_email' }]);
    await processProposalFulfilment(admin.client, proposal(), SIGNED_AT);

    expect(fetchSignedProposalPdf).toHaveBeenCalledWith('file_1');
    const client = vi.mocked(sendEmail).mock.calls[0]![0];
    expect(client.message.attachments).toEqual([
      { content: PDF_BASE64, filename: 'Capucor proposal FT-2026-08-0001.pdf' },
    ]);
    expect(client.message.html).toContain(
      'href="https://capucor.com/resources/onboarding-checklist"',
    );
    expect(client.message.html).toContain('Start gathering what we&rsquo;ll need');
    expect(client.message.html).not.toContain('—');
  });

  it('attaches the PDF archived by an earlier attempt', async () => {
    const admin = makeAdmin([{ stage: 'client_email' }], 'file_earlier');
    await processProposalFulfilment(admin.client, proposal(), SIGNED_AT);
    expect(fetchSignedProposalPdf).toHaveBeenCalledWith('file_earlier');
    const client = vi.mocked(sendEmail).mock.calls[0]![0];
    expect(client.message.attachments).toHaveLength(1);
  });

  it('still sends the client email, without the attachment, when the PDF cannot be read', async () => {
    vi.mocked(fetchSignedProposalPdf).mockResolvedValueOnce({
      ok: false,
      code: 'pdf_fetch_timeout',
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const admin = makeAdmin([{ stage: 'pdf' }, { stage: 'client_email' }]);
    const result = await processProposalFulfilment(admin.client, proposal(), SIGNED_AT);

    expect(result.deliveryStatus).toBe('accepted');
    const client = vi.mocked(sendEmail).mock.calls[0]![0];
    expect(client.message).not.toHaveProperty('attachments');
    expect(client.message.html).toContain('/resources/onboarding-checklist');
    expect(admin.finishes[1]).toMatchObject({ p_stage: 'client_email', p_outcome: 'success' });
    expect(JSON.stringify(warn.mock.calls)).toContain('client_pdf_missing');
    // Zjak is asked to send the copy by hand (B9).
    expect(vi.mocked(sendEmail).mock.calls.map((c) => c[0].eventType)).toEqual([
      'proposal.signed_client',
      'proposal.signed_pdf_missing_owner',
    ]);
    expect(vi.mocked(sendEmail).mock.calls[1]![0].message.to).toBe('owner@capucor.com');
    warn.mockRestore();
  });

  it('links the Drive file archived by an earlier attempt', async () => {
    const admin = makeAdmin([{ stage: 'owner_email' }], 'file_earlier');
    await processProposalFulfilment(admin.client, proposal(), SIGNED_AT);
    expect(archiveSignedProposal).not.toHaveBeenCalled();
    const owner = vi.mocked(sendEmail).mock.calls[0]![0];
    expect(owner.message.html).toContain('https://drive.google.com/file/d/file_earlier/view');
  });

  it('stops at a PDF timeout and does not send premature client email', async () => {
    vi.mocked(archiveSignedProposal).mockResolvedValueOnce({
      ok: false,
      error: 'The operation was aborted due to timeout',
    });
    const admin = makeAdmin([{ stage: 'pdf' }]);
    const result = await processProposalFulfilment(
      admin.client,
      proposal(),
      SIGNED_AT,
    );

    expect(result).toMatchObject({ deliveryStatus: 'pending', completed: false });
    expect(admin.finishes[0]).toMatchObject({
      p_stage: 'pdf',
      p_outcome: 'retry_scheduled',
    });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('links a pending client delivery without writing the sent timestamp', async () => {
    vi.mocked(sendEmail).mockResolvedValueOnce({
      deliveryStatus: 'pending',
      deliveryId: '22222222-2222-4222-8222-222222222222',
      providerId: null,
      errorCode: 'timeout',
      errorMessage: 'provider timeout',
    });
    const admin = makeAdmin([{ stage: 'pdf' }, { stage: 'client_email' }]);
    const result = await processProposalFulfilment(
      admin.client,
      proposal(),
      SIGNED_AT,
    );

    expect(result.deliveryStatus).toBe('pending');
    expect(admin.finishes[1]).toMatchObject({
      p_stage: 'client_email',
      p_outcome: 'retry_scheduled',
      p_delivery_id: '22222222-2222-4222-8222-222222222222',
    });
    expect(admin.signedEmailUpdates).toHaveLength(0);
  });

  it('marks owner email not required when no owner recipient is configured', async () => {
    delete process.env.OWNER_NOTIFICATION_EMAIL;
    const admin = makeAdmin([
      { stage: 'pdf' },
      { stage: 'client_email' },
      { stage: 'owner_email' },
    ]);
    const result = await processProposalFulfilment(
      admin.client,
      proposal(),
      SIGNED_AT,
    );

    expect(result.completed).toBe(true);
    expect(admin.finishes[2]).toMatchObject({
      p_stage: 'owner_email',
      p_outcome: 'not_required',
    });
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it('turns the sixth PDF failure into visible permanent failure', async () => {
    vi.mocked(archiveSignedProposal).mockResolvedValueOnce({
      ok: false,
      error: 'still down',
    });
    const admin = makeAdmin([{ stage: 'pdf', attempt: 6 }]);
    await processProposalFulfilment(admin.client, proposal(), SIGNED_AT);
    expect(admin.finishes[0]).toMatchObject({
      p_outcome: 'permanently_failed',
      p_error_code: 'max_attempts_exhausted',
    });
  });

  it('leaves an unknown stage (the pre-001 portal stage) alone', async () => {
    const admin = makeAdmin([{ stage: 'portal' }]);
    const result = await processProposalFulfilment(
      admin.client,
      proposal(),
      SIGNED_AT,
    );
    expect(result.deliveryStatus).toBe('pending');
    expect(admin.finishes).toHaveLength(0);
    expect(archiveSignedProposal).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('a lost claim performs no external side effect', async () => {
    const admin = makeAdmin([]);
    const result = await processProposalFulfilment(
      admin.client,
      proposal(),
      SIGNED_AT,
    );
    expect(result.deliveryStatus).toBe('pending');
    expect(archiveSignedProposal).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });
});
