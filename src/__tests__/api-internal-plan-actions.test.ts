/**
 * Verify and Void on internal.capucor.com (proposal-journey PR 1, safeguards
 * Zjak confirmed 2026-11-30). The Access gate itself is tested in
 * internal-host.test.ts and internal-routes-guarded.test.ts; void_proposal
 * against Postgres in migration-008-one-step-signing.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeJsonRequest } from './helpers/request';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/internal/guard', () => ({ guardInternalApi: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: vi.fn() }));

import { guardInternalApi } from '@/lib/internal/guard';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { POST as verifyPost } from '@/app/api/internal-tools/proposals/verify/route';
import { POST as voidPost } from '@/app/api/internal-tools/proposals/void/route';

const ID = '11111111-1111-4111-8111-111111111111';

let updateRows: { id: string }[];
const updatePayloads: Record<string, unknown>[] = [];
const filters: unknown[][] = [];
let rpcResult: { data: Record<string, unknown>[] | null; error: unknown };
const rpc = vi.fn(async (_n: string, _a: Record<string, unknown>) => rpcResult);

function mountAdmin() {
  const builder = {
    eq: (...a: unknown[]) => (filters.push(['eq', ...a]), builder),
    in: (...a: unknown[]) => (filters.push(['in', ...a]), builder),
    is: (...a: unknown[]) => (filters.push(['is', ...a]), builder),
    select: async () => ({ data: updateRows, error: null }),
  };
  vi.mocked(createSupabaseAdminClient).mockReturnValue({
    from: () => ({
      update: (p: Record<string, unknown>) => (updatePayloads.push(p), builder),
    }),
    rpc,
  } as unknown as ReturnType<typeof createSupabaseAdminClient>);
}

beforeEach(() => {
  vi.clearAllMocks();
  updatePayloads.length = 0;
  filters.length = 0;
  updateRows = [{ id: ID }];
  rpcResult = { data: [{ proposal_id: ID, outcome: 'void', reinstated_id: null }], error: null };
  vi.mocked(guardInternalApi).mockResolvedValue({ email: 'zjak@capucor.com' });
  mountAdmin();
});

describe('POST /api/internal-tools/proposals/verify', () => {
  const req = (body: unknown) => makeJsonRequest('http://internal/api/internal-tools/proposals/verify', body);

  it('stops at the gate', async () => {
    vi.mocked(guardInternalApi).mockResolvedValueOnce(Response.json({ error: 'Forbidden' }, { status: 403 }));
    expect((await verifyPost(req({ proposalId: ID }))).status).toBe(403);
    expect(createSupabaseAdminClient).not.toHaveBeenCalled();
  });

  it('marks an unverified plan in force verified, by the Access email', async () => {
    const res = await verifyPost(req({ proposalId: ID }));
    expect(res.status).toBe(200);
    expect(updatePayloads[0]).toMatchObject({ verified_by: 'zjak@capucor.com' });
    expect(typeof updatePayloads[0]!.verified_at).toBe('string');
    expect(filters).toEqual(
      expect.arrayContaining([
        ['eq', 'id', ID],
        ['in', 'status', ['signed', 'active']],
        ['is', 'superseded_by_id', null],
        ['is', 'verified_at', null],
      ]),
    );
  });

  it('409 when the plan is not in force or already verified', async () => {
    updateRows = [];
    expect((await verifyPost(req({ proposalId: ID }))).status).toBe(409);
  });

  it('422 on a bad id', async () => {
    expect((await verifyPost(req({ proposalId: 'nope' }))).status).toBe(422);
    expect(updatePayloads).toHaveLength(0);
  });
});

describe('POST /api/internal-tools/proposals/void', () => {
  const req = (body: unknown) => makeJsonRequest('http://internal/api/internal-tools/proposals/void', body);

  it('stops at the gate', async () => {
    vi.mocked(guardInternalApi).mockResolvedValueOnce(Response.json({ error: 'Not found' }, { status: 404 }));
    expect((await voidPost(req({ proposalId: ID, reason: 'Spam' }))).status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('voids through void_proposal with the reason and the Access email', async () => {
    rpcResult = { data: [{ proposal_id: ID, outcome: 'void', reinstated_id: 'old-plan' }], error: null };
    const res = await voidPost(req({ proposalId: ID, reason: "  Client says they didn't sign  " }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, reinstatedId: 'old-plan' });
    expect(rpc).toHaveBeenCalledWith(
      'void_proposal',
      expect.objectContaining({
        p_proposal_id: ID,
        p_reason: "Client says they didn't sign",
        p_voided_by: 'zjak@capucor.com',
      }),
    );
  });

  it('records a service token as the actor when Access gives no email', async () => {
    vi.mocked(guardInternalApi).mockResolvedValueOnce({ email: null });
    await voidPost(req({ proposalId: ID, reason: 'Spam signature' }));
    expect(rpc.mock.calls[0]![1].p_voided_by).toBe('internal (service token)');
  });

  it('needs a reason', async () => {
    expect((await voidPost(req({ proposalId: ID, reason: ' ' }))).status).toBe(422);
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['superseded', /Void the newer one first/],
    ['not_voidable', /Only a signed plan/],
  ])('409 with a plain reason when void_proposal refuses (%s)', async (outcome, message) => {
    rpcResult = { data: [{ proposal_id: ID, outcome, reinstated_id: null }], error: null };
    const res = await voidPost(req({ proposalId: ID, reason: 'Spam signature' }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(message);
  });
});
