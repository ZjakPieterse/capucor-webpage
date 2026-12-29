/**
 * A retried email for a proposal stored without a price snapshot lists the
 * lines the page and PDF show. First send against retry is covered in
 * internal-proposal-builder.test.ts (several packages) and
 * built-renewal.test.ts (packages built from parts).
 */
import { execFileSync } from 'node:child_process';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { siteConfig } from '@/config/site';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: vi.fn() }));

import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { priceProposalSelection } from '@/lib/proposalPricing';
import { tierDisplayName } from '@/config/tiers';
import { renderCreatedProposalClientEmail } from '@/lib/email/messages.mjs';
import { buildDeliveryMessage } from '../../scripts/reconcile-deliveries.mjs';

const PROPOSAL_ID = '11111111-1111-4111-8111-111111111111';
const REF = 'FT-2026-10-0042';

// Raw labels as the `brackets` table holds them, so the band formatting shows.
const BRACKETS = [
  { service_slug: 'accounting', ordinal: 1, label: '0 – 1 Mil', basic_price: 725, pro_price: 950, premium_price: 1525 },
  { service_slug: 'bookkeeping', ordinal: 2, label: 'Up to 100', basic_price: 300, pro_price: 450, premium_price: 700 },
  { service_slug: 'payroll', ordinal: 3, label: 'Employees: 3', basic_price: 450, pro_price: 600, premium_price: 950 },
];

function adminDouble() {
  return {
    from: (table: string) => {
      if (table === 'brackets') return { select: () => ({ in: async () => ({ data: BRACKETS, error: null }) }) };
      throw new Error(`unexpected table ${table}`);
    },
  } as unknown as ReturnType<typeof createSupabaseAdminClient>;
}

// The runner's PostgREST client, serving the row the first send stored.
function runnerDb(stored: Record<string, unknown>) {
  return {
    one: vi.fn(async (table: string) => {
      if (table === 'proposals') return stored;
      throw new Error(`unexpected one(${table})`);
    }),
    request: vi.fn(async (table: string) => {
      if (table === 'brackets') return BRACKETS;
      throw new Error(`unexpected request(${table})`);
    }),
    deliveryStatusAt: vi.fn(async () => 'accepted'),
  };
}

function retry(stored: Record<string, unknown>, event_type: string, recipient: string) {
  return buildDeliveryMessage(
    { source_type: 'proposal', source_id: PROPOSAL_ID, event_type, recipient, created_at: stored.sent_at },
    runnerDb(stored),
    { marketingUrl: siteConfig.marketingUrl },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(createSupabaseAdminClient).mockReturnValue(adminDouble());
});

describe('a retried proposal email matches the first send', () => {
  it('a client email is not retried once the proposal is closed (B8)', async () => {
    const stored = { id: PROPOSAL_ID, ref_number: REF, email: 'pat@example.com', status: 'sent', sent_at: '2026-10-01T08:00:00Z' };
    for (const change of [
      { status: 'signed' },
      { status: 'expired' },
      { status: 'superseded' },
      { status: 'void' },
      { expires_at: '2026-01-01T00:00:00Z' },
    ]) {
      await expect(retry({ ...stored, ...change }, 'proposal.created_client', 'pat@example.com')).rejects.toMatchObject({
        code: 'proposal_closed',
      });
    }
  });

  // Rows sent before options (PR 3) and written before the catalogue changed (Dext on Basic, the retired Xero
  // invoicing charge folded into accounting, a token with no count) and a
  // Premium row: the retry shows the lines the proposal page and PDF show,
  // both priced by priceProposalSelection from the stored tokens.
  it.each([
    ['basic', ['dext', 'xero-invoicing', 'personal-tax', 'whatsapp-support']],
    ['pro', ['dext', 'category-tracking', 'personal-tax:2']],
    ['premium', ['dext', 'whatsapp-support', 'category-tracking']],
  ])('%s: a stored row with %j', async (tierSlug, addons) => {
    const selection = { services: ['accounting', 'bookkeeping', 'payroll'], brackets: { accounting: 1, bookkeeping: 2, payroll: 3 } };
    const priced = await priceProposalSelection(adminDouble(), { ...selection, tierSlug, addons });
    if (!priced.ok) throw new Error(priced.error);
    const stored = {
      id: PROPOSAL_ID,
      ref_number: REF,
      token: 'proposal-token',
      first_name: 'Pat',
      last_name: 'Patterson',
      business_name: 'Pat Trading Co',
      email: 'pat@example.com',
      ...selection,
      tier_slug: tierSlug,
      addons,
      total_charge_zar: priced.data.totalChargeZAR,
      sent_at: '2026-10-01T08:00:00+00:00',
      status: 'viewed',
    };

    const retried = (await retry(stored, 'proposal.created_client', 'pat@example.com')) as { html: string };

    expect(retried.html).toBe(
      renderCreatedProposalClientEmail({
        firstName: 'Pat',
        businessName: 'Pat Trading Co',
        tierName: tierDisplayName(tierSlug),
        refNumber: REF,
        lineItems: priced.data.lineItems,
        totalChargeZAR: priced.data.totalChargeZAR,
        proposalUrl: `${siteConfig.marketingUrl}/proposal/proposal-token`,
        firstDebitFrom: stored.sent_at,
      }),
    );
    // Not vacuous: add-on lines beyond Accounting, Bookkeeping and Payroll.
    expect(priced.data.lineItems.length).toBeGreaterThan(3);
    for (const line of priced.data.lineItems) expect(retried.html).toContain(line.name);
  });

  it('still refuses a proposal whose bracket is gone', async () => {
    const stored = {
      id: PROPOSAL_ID,
      token: 'proposal-token',
      email: 'pat@example.com',
      services: ['accounting'],
      brackets: { accounting: 99 },
      tier_slug: 'pro',
      addons: [],
      total_charge_zar: 950,
      status: 'sent',
    };
    await expect(retry(stored, 'proposal.created_client', 'pat@example.com')).rejects.toMatchObject({
      code: 'pricing_source_missing',
    });
  });
});

describe('the runner loads the shared pricing code the way the workflow runs it', () => {
  // The workflow runs the script with plain Node and no `npm ci`: no Vite, no
  // `@/` alias. An alias import or non-erasable TypeScript in pricing.ts or
  // tiers.ts would pass every other test here and fail every retry in production.
  it('imports under plain Node', () => {
    const out = execFileSync(
      process.execPath,
      [
        '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON',
        '--input-type=module',
        '-e',
        "const m = await import('./scripts/reconcile-deliveries.mjs'); console.log(typeof m.buildDeliveryMessage);",
      ],
      { cwd: process.cwd(), encoding: 'utf8' },
    );
    expect(out.trim()).toBe('function');
  });
});
