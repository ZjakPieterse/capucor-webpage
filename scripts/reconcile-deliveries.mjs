#!/usr/bin/env node
/**
 * The retry runner: finish signed-proposal fulfilment (PDF + the two "signed"
 * emails) and resend failed funnel emails, without installing dependencies.
 * Run by .github/workflows/cron-reconcile-deliveries.yml.
 *
 * Owned here since web-standalone phase 3 (2026-10-07); funnel sources only,
 * no portal stage. Why an Action and not the
 * Worker: Workers Free gives 10 ms CPU and 50 subrequests per request, and a
 * full fulfilment needs more of both (decision 2026-08-03: background jobs run
 * on GitHub Actions as zero-dependency .mjs over PostgREST).
 *
 * The Worker persists delivery METADATA only (src/lib/email/sendEmail.ts). This
 * runner reloads the source row, rebuilds the message with the same
 * dependency-free renderers (src/lib/email/messages.mjs), claims work by
 * compare-and-swap and reuses the ORIGINAL Resend idempotency key, so a send the
 * provider already accepted is not delivered twice. The PDF is rendered by the
 * Worker: this runner calls /api/internal/proposal-fulfilment/pdf with a
 * body-bound HMAC, so the Apps Script credential never leaves the Worker. A
 * resent "That's signed" client email reads the archived PDF back the same way
 * (/api/internal/proposal-fulfilment/pdf-file) and attaches it.
 *
 * ⚠️ THIS REPOSITORY IS PUBLIC, SO ITS ACTION LOGS ARE PUBLIC. Log ids, event
 * types, counts and error codes only — never a recipient, a link token, a
 * message body or a provider error message.
 */

import { createHmac } from 'node:crypto';
import { appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import {
  EMAIL_REPLY_TO,
  EMAIL_SENDER,
  PRIVACY_SENDER,
  SIGNED_CLIENT_EVENT,
  SIGNED_OWNER_EVENT,
  WEBSITE_SENDER,
  buildRenewalReminderMessage,
  buildSignedClientMessage,
  buildSignedOwnerMessage,
  createdClientSubject,
  renderCreatedProposalClientEmail,
  renderCreatedProposalOwnerText,
  renderDataRequestConfirmationText,
  renderDataRequestConfirmedOwnerText,
  renderDataRequestPendingOwnerText,
  buildLeadOwnerEmail,
  signedClientIdempotencyKey,
  signedOwnerIdempotencyKey,
  SIGNED_PDF_MISSING_EVENT,
  buildSignedPdfMissingMessage,
  signedPdfMissingIdempotencyKey,
} from '../src/lib/email/messages.mjs';
// Plain Node strips the types (Node 22.18+ and 24); still no `npm ci`. Both
// files keep to relative imports and erasable TypeScript (see pricing.ts).
import { addonsForTier, buildProposalLineItems } from '../src/lib/pricing.ts';
import { tierDisplayName } from '../src/config/tiers.ts';
import { createdEmailContent, createdEmailRowFields, readOptions } from '../src/lib/proposalOptions.ts';
import { answeredBySibling, reminderStageForEvent } from '../src/lib/renewals.ts';

export const MAX_ATTEMPTS = 6;
export const LEASE_MS = 60_000;
export const PROVIDER_TIMEOUT_MS = 8_000;
// Pauses before the second and third try of a read made with `retryRead`. One
// slow Supabase answer used to end the run and email the owner (2026-12-23).
export const READ_RETRY_PAUSES_MS = [2_000, 5_000];
export const AMBIGUOUS_WINDOW_MS = 23 * 60 * 60 * 1000;
export const MAX_FULFILMENT_STAGE_ATTEMPTS = 6;
// The two PDF bridges wait on the Worker, which waits on the Apps Script, so
// each sits above the Worker's own bound (PDF_ARCHIVE_TIMEOUT_MS 25 s and
// PDF_FETCH_TIMEOUT_MS 10 s in src/lib/portal/proposalPdf.ts) and inside the
// 60 s stage lease. A bridge that gave up first would cancel the Worker
// mid-archive and turn a slow success into a retry.
export const PDF_BRIDGE_TIMEOUT_MS = 40_000;
export const PDF_FILE_TIMEOUT_MS = 15_000;
const FIRST_RETRY_MS = 10 * 60_000;
const MAX_RETRY_MS = 6 * 60 * 60_000;
const MAX_BATCH = 50;
const MAX_FULFILMENT_BATCH = 20;
const MAX_ERROR_LENGTH = 2_000;
const DATA_REQUEST_TOKEN_TTL_HOURS = 24;
const DATA_REQUEST_SLA_DAYS = 30;

// The email sources this repository creates. email_deliveries is shared with
// the legacy portal (`request_email`, `approval`) until os-sunset; those rows
// are not ours and are never claimed, rebuilt or failed here.
export const FUNNEL_SOURCES = ['lead', 'data_request', 'proposal'];

// Events this code no longer sends. A row still queued for one is closed as
// done ('retired'), never retried and never counted or listed as a failure.
// proposal.sign_confirmation_client: the 30-minute "Confirm your signature"
// email, retired with the confirm step (proposal-journey PR 1, 2026-11-30);
// signing now commits in one request.
// email_deliveries has no "cancelled" status, so a retired row is stored as
// permanently_failed with this code, and the summary skips that code.
export const RETIRED_EVENT_CODE = 'event_retired';
// A "signed" email for a proposal staff voided (status 'void', migration 008)
// while it was still retrying: closed without sending, like a retired event.
// "Didn't sign this? Reply and we'll cancel it" must not be followed by
// another "That's signed".
export const VOIDED_SOURCE_CODE = 'source_voided';
// A renewal reminder (PR 5) for a renewal that was signed, replaced, expired
// or voided while it was still retrying: closed without sending. A reminder
// must never chase a client who has already answered.
export const RENEWAL_CLOSED_CODE = 'renewal_closed';
// The first "here's your proposal" email for a proposal that was signed,
// expired, replaced or voided while it was still retrying (B8, 2026-12-29).
export const PROPOSAL_CLOSED_CODE = 'proposal_closed';
const CLOSED_CODES = new Set([RETIRED_EVENT_CODE, VOIDED_SOURCE_CODE, RENEWAL_CLOSED_CODE, PROPOSAL_CLOSED_CODE]);
export const RETIRED_EVENTS = new Set(['proposal.sign_confirmation_client']);

const AMBIGUOUS_CODES = new Set([
  'timeout',
  'transport_error',
  'invalid_provider_response',
  // What the Resend SDK reports when the connection drops during the Worker's
  // first send (src/lib/email/sendEmail.ts), or the answer is unreadable.
  'application_error',
]);

export class PermanentDeliveryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'PermanentDeliveryError';
    this.code = code;
  }
}

function truncate(value) {
  return String(value).slice(0, MAX_ERROR_LENGTH);
}

export function retryAt(attemptCount, from = Date.now()) {
  const delay = Math.min(
    FIRST_RETRY_MS * 2 ** Math.max(0, attemptCount - 1),
    MAX_RETRY_MS,
  );
  return new Date(from + delay).toISOString();
}

// Resend keeps an idempotency key for 24 hours. A send whose outcome is unknown
// (timeout, transport error) and older than that can no longer be retried
// safely: the provider would treat it as new and might deliver it twice.
export function isAmbiguousOutsideProviderWindow(row, now = Date.now()) {
  const ambiguous =
    row.status === 'processing' ||
    (row.last_error_code && AMBIGUOUS_CODES.has(row.last_error_code));
  return (
    ambiguous && now - new Date(row.created_at).getTime() >= AMBIGUOUS_WINDOW_MS
  );
}

export function isRetryableProviderResponse(status, code) {
  return (
    status === 408 ||
    status === 429 ||
    status >= 500 ||
    code === 'concurrent_idempotent_requests'
  );
}

// A timeout, a dropped connection or a temporary server answer; never a 4xx
// such as a bad query, which would fail the same way again. `transport` is set
// where the request is made, so a TypeError from a bug in our own code does not
// pass for a dropped connection.
function isTransientReadError(error) {
  return (
    error?.transport === true || error?.status === 429 || error?.status >= 500
  );
}

function markTransport(error) {
  error.transport = true;
  throw error;
}

export class Postgrest {
  constructor(baseUrl, serviceKey) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    // apikey only. A new-style secret key is not a JWT, so it must not be sent
    // as a Bearer token.
    this.headers = {
      apikey: serviceKey,
      'Content-Type': 'application/json',
    };
  }

  // `retryRead` is only for the reads around the work (what is due, what is on
  // record). Never pass it while a lease is held: three 8-second tries could
  // outlive the 60-second lease. Writes and RPCs are never repeated here.
  /**
   * @param {string} table
   * @param {{ method?: string, params?: Record<string, unknown>, body?: unknown, prefer?: string, retryRead?: boolean }} [options]
   */
  async request(table, { method = 'GET', params, body, prefer, retryRead = false } = {}) {
    const options = { method, params, body, prefer };
    if (!retryRead) return this.requestOnce(table, options);
    if (method !== 'GET')
      throw new Error('retryRead is for GET requests only.');
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.requestOnce(table, options);
      } catch (error) {
        if (!isTransientReadError(error)) throw error;
        // Table, status and error code or name only: this log is public.
        const reason = error.status
          ? [error.status, error.code].filter(Boolean).join(' ')
          : error.name;
        const pause = READ_RETRY_PAUSES_MS[attempt];
        if (pause === undefined) {
          throw new Error(
            `PostgREST GET ${table} failed ${attempt + 1} times (last: ${reason}).`,
            { cause: error },
          );
        }
        console.log(
          `::warning::PostgREST GET ${table} try ${attempt + 1} failed (${reason}); trying again.`,
        );
        await new Promise((resolve) => setTimeout(resolve, pause));
      }
    }
  }

  async requestOnce(table, { method = 'GET', params = {}, body, prefer } = {}) {
    const url = new URL(`${this.baseUrl}/rest/v1/${table}`);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null)
        url.searchParams.set(key, String(value));
    }
    const response = await fetch(url, {
      method,
      headers: { ...this.headers, ...(prefer ? { Prefer: prefer } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    }).catch(markTransport);
    if (!response.ok) {
      // The status and PostgREST/Postgres error code only: a constraint error's
      // detail can quote the failing row, and this message can reach a public log.
      let code = '';
      try {
        code = (await response.json())?.code ?? '';
      } catch {
        code = '';
      }
      const error = new Error(
        `PostgREST ${method} ${table} failed (${response.status}${code ? ` ${code}` : ''}).`,
      );
      error.status = response.status;
      error.code = code;
      throw error;
    }
    if (response.status === 204) return [];
    const text = await response.text().catch(markTransport);
    return text ? JSON.parse(text) : [];
  }

  // `idColumn` is not decoration: proposal_fulfilment is keyed by
  // `proposal_id` and has no `id` column. Defaulting to `id` there once made
  // every recovery lookup 400 and reschedule forever (2026-08).
  async one(table, id, select = '*', idColumn = 'id') {
    const rows = await this.request(table, {
      params: { select, [idColumn]: `eq.${id}`, limit: 1 },
    });
    if (rows.length !== 1) {
      throw new PermanentDeliveryError(
        'source_not_found',
        `Source row is missing from ${table}.`,
      );
    }
    return rows[0];
  }

  async rpc(name, body) {
    return this.request(`rpc/${name}`, { method: 'POST', body });
  }

  async maybeOne(table, params, select = '*') {
    const rows = await this.request(table, {
      params: { select, ...params, limit: 1 },
    });
    return rows[0] ?? null;
  }

  async deliveries(params, { retryRead = false } = {}) {
    return this.request('email_deliveries', {
      retryRead,
      params: { select: '*', ...params },
    });
  }

  async patchDelivery(row, values, dueAt) {
    const dueColumn =
      row.status === 'processing' ? 'lease_expires_at' : 'next_attempt_at';
    return this.request('email_deliveries', {
      method: 'PATCH',
      params: {
        select: '*',
        id: `eq.${row.id}`,
        status: `eq.${row.status}`,
        attempt_count: `eq.${row.attempt_count}`,
        [dueColumn]: `lte.${dueAt}`,
      },
      body: values,
      prefer: 'return=representation',
    });
  }

  async finishDelivery(claimed, leaseToken, values) {
    return this.request('email_deliveries', {
      method: 'PATCH',
      params: {
        select: 'id',
        id: `eq.${claimed.id}`,
        status: 'eq.processing',
        attempt_count: `eq.${claimed.attempt_count}`,
        lease_token: `eq.${leaseToken}`,
      },
      body: values,
      prefer: 'return=representation',
    });
  }

  async deliveryStatusAt(sourceType, sourceId, eventType, cutoff) {
    const rows = await this.deliveries({
      source_type: `eq.${sourceType}`,
      source_id: `eq.${sourceId}`,
      event_type: `eq.${eventType}`,
      order: 'created_at.asc',
      limit: 1,
    });
    const acceptedAt = rows[0]?.accepted_at;
    return acceptedAt &&
      new Date(acceptedAt).getTime() <= new Date(cutoff).getTime()
      ? 'accepted'
      : 'pending';
  }
}

function assertRecipient(row, expected) {
  if (row.recipient !== String(expected).trim().toLowerCase()) {
    throw new PermanentDeliveryError(
      'recipient_changed',
      'The source recipient no longer matches the event.',
    );
  }
}

// The same lines the first send built (src/lib/proposalPricing.ts): one shared
// builder, fed the stored selection and the package's add-on tokens, so a
// retried email lists every add-on (and the "Included in <package>" lines) the
// way the first send, the proposal page and the PDF do.
async function proposalLineItems(proposal, db) {
  const rows = await db.request('brackets', {
    params: {
      select: 'service_slug,ordinal,label,basic_price,pro_price,premium_price',
      order: 'service_slug.asc,ordinal.asc',
    },
  });
  const brackets = rows.map((row) => ({
    ...row,
    ordinal: Number(row.ordinal),
    basic_price: Number(row.basic_price),
    pro_price: Number(row.pro_price),
    premium_price: Number(row.premium_price),
  }));
  const services = proposal.services ?? [];
  const stored = proposal.brackets ?? {};
  const selected = {};
  for (const slug of services) {
    const ordinal = stored[slug];
    if (ordinal === undefined) continue;
    if (ordinal === 'enterprise') {
      selected[slug] = ordinal;
      continue;
    }
    if (
      !brackets.some(
        (candidate) =>
          candidate.service_slug === slug &&
          candidate.ordinal === Number(ordinal),
      )
    ) {
      throw new PermanentDeliveryError(
        'pricing_source_missing',
        'A proposal bracket is no longer available.',
      );
    }
    selected[slug] = Number(ordinal);
  }
  const tokens = Array.isArray(proposal.addons)
    ? proposal.addons.filter((token) => typeof token === 'string')
    : [];
  return buildProposalLineItems(
    services,
    selected,
    proposal.tier_slug,
    addonsForTier(tokens, proposal.tier_slug),
    brackets,
  );
}

// ── Signed-proposal fulfilment ──────────────────────────────────────────────

export async function archiveProposalPdf(db, proposal, config) {
  if (proposal.proposal_pdf_drive_id) {
    return { ok: true, fileId: proposal.proposal_pdf_drive_id };
  }
  if (!proposal.signed_at) {
    return {
      ok: false,
      code: 'proposal_not_signed',
      message: 'The proposal has no signed timestamp.',
    };
  }

  let response;
  try {
    const timestamp = String(Date.now());
    const signature = createHmac('sha256', config.serviceKey)
      .update(`${timestamp}.${proposal.id}`)
      .digest('hex');
    response = await fetch(
      `${config.marketingUrl.replace(/\/$/, '')}/api/internal/proposal-fulfilment/pdf`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-capucor-timestamp': timestamp,
          'x-capucor-signature': signature,
        },
        body: JSON.stringify({ proposalId: proposal.id }),
        signal: AbortSignal.timeout(PDF_BRIDGE_TIMEOUT_MS),
      },
    );
  } catch (error) {
    return {
      ok: false,
      code:
        error?.name === 'TimeoutError'
          ? 'pdf_bridge_timeout'
          : 'pdf_bridge_transport_error',
      message:
        error instanceof Error
          ? error.message
          : 'PDF reconciliation bridge transport failed.',
    };
  }
  let output = {};
  try {
    output = await response.json();
  } catch {
    output = {};
  }
  if (!response.ok || !output.ok || !output.fileId) {
    return {
      ok: false,
      code: response.ok
        ? 'pdf_bridge_rejected'
        : `pdf_bridge_http_${response.status}`,
      message:
        output.error ??
        `PDF reconciliation bridge responded ${response.status}.`,
    };
  }

  // The Worker records the id itself; this is the belt to its braces.
  await db.request('proposals', {
    method: 'PATCH',
    params: { id: `eq.${proposal.id}`, proposal_pdf_drive_id: 'is.null' },
    body: { proposal_pdf_drive_id: output.fileId },
  });
  return { ok: true, fileId: output.fileId };
}

async function ensureFulfilmentDelivery(db, proposal, stage, ownerEmail) {
  const client = stage === 'client_email';
  const recipient = client ? proposal.email : ownerEmail;
  if (!recipient) return null;
  const eventType = client ? SIGNED_CLIENT_EVENT : SIGNED_OWNER_EVENT;
  const idempotencyKey = client
    ? signedClientIdempotencyKey(proposal.id)
    : signedOwnerIdempotencyKey(proposal.id);
  const existing = await db.maybeOne('email_deliveries', {
    idempotency_key: `eq.${idempotencyKey}`,
  });
  if (existing) return existing;

  const rows = await db.request('email_deliveries', {
    method: 'POST',
    params: { on_conflict: 'idempotency_key' },
    body: {
      id: crypto.randomUUID(),
      source_type: 'proposal',
      source_id: proposal.id,
      event_type: eventType,
      recipient: String(recipient).trim().toLowerCase(),
      idempotency_key: idempotencyKey,
      status: 'pending',
      attempt_count: 0,
      next_attempt_at: new Date().toISOString(),
    },
    prefer: 'resolution=ignore-duplicates,return=representation',
  });
  return (
    rows[0] ??
    db.maybeOne('email_deliveries', { idempotency_key: `eq.${idempotencyKey}` })
  );
}

/**
 * The signed client email went out without its PDF: queue the note that asks
 * Zjak to send the copy by hand (B9). The next run sends it. Never fails the
 * client's email, which is already accepted.
 */
async function queuePdfMissingNote(db, proposalId, ownerEmail, log) {
  if (!ownerEmail) return;
  try {
    await db.request('email_deliveries', {
      method: 'POST',
      params: { on_conflict: 'idempotency_key' },
      body: {
        id: crypto.randomUUID(),
        source_type: 'proposal',
        source_id: proposalId,
        event_type: SIGNED_PDF_MISSING_EVENT,
        recipient: String(ownerEmail).trim().toLowerCase(),
        idempotency_key: signedPdfMissingIdempotencyKey(proposalId),
        status: 'pending',
        attempt_count: 0,
        next_attempt_at: new Date().toISOString(),
      },
      prefer: 'resolution=ignore-duplicates,return=representation',
    });
  } catch (error) {
    log(`::warning::proposal=${proposalId} signed email went without its PDF and the note to the owner was not queued: ${truncate(error instanceof Error ? error.message : 'unknown error')}`);
  }
}

async function claimFulfilmentStage(db, proposalId) {
  const leaseToken = crypto.randomUUID();
  const rows = await db.rpc('claim_proposal_fulfilment_stage', {
    p_proposal_id: proposalId,
    p_lease_token: leaseToken,
    p_lease_expires_at: new Date(Date.now() + LEASE_MS).toISOString(),
  });
  return rows[0] ? { ...rows[0], leaseToken } : null;
}

async function finishFulfilmentStage(db, claim, outcome, details = {}) {
  return db.rpc('finish_proposal_fulfilment_stage', {
    p_proposal_id: claim.proposal_id,
    p_lease_token: claim.leaseToken,
    p_stage: claim.stage,
    p_outcome: outcome,
    p_finished_at: new Date().toISOString(),
    p_next_attempt_at: details.nextAttemptAt ?? null,
    p_delivery_id: details.deliveryId ?? null,
    p_error_code: details.errorCode ?? null,
    p_error_message: details.errorMessage
      ? truncate(details.errorMessage)
      : null,
  });
}

/**
 * Advance one signed proposal through pdf → client_email → owner_email. The
 * email stages only ensure the delivery row exists and mirror its state; the
 * delivery pass below sends it, and sync_proposal_fulfilment_email projects the
 * outcome back, after which the next stage becomes due.
 */
export async function reconcileFulfilmentOne(db, proposalId, config) {
  const outcomes = [];
  for (let step = 0; step < 3; step += 1) {
    const claim = await claimFulfilmentStage(db, proposalId);
    if (!claim) break;
    try {
      if (!['pdf', 'client_email', 'owner_email'].includes(claim.stage)) {
        throw new Error(`Unknown fulfilment stage "${claim.stage}".`);
      }
      const proposal = await db.one(
        'proposals',
        proposalId,
        'id,email,signed_at,proposal_pdf_drive_id',
      );

      if (claim.stage === 'pdf') {
        const result = await archiveProposalPdf(db, proposal, config);
        if (!result.ok) {
          const permanent = claim.attempt_count >= MAX_FULFILMENT_STAGE_ATTEMPTS;
          await finishFulfilmentStage(
            db,
            claim,
            permanent ? 'permanently_failed' : 'retry_scheduled',
            {
              nextAttemptAt: permanent ? null : retryAt(claim.attempt_count),
              errorCode: permanent ? 'max_attempts_exhausted' : result.code,
              errorMessage: permanent
                ? `PDF archival exhausted ${MAX_FULFILMENT_STAGE_ATTEMPTS} attempts: ${result.message}`
                : result.message,
            },
          );
          outcomes.push(
            permanent ? 'pdf_permanently_failed' : 'pdf_retry_scheduled',
          );
          break;
        }
        await finishFulfilmentStage(db, claim, 'success');
        outcomes.push('pdf_complete');
        continue;
      }

      if (claim.stage === 'owner_email' && !config.ownerEmail) {
        await finishFulfilmentStage(db, claim, 'not_required');
        outcomes.push('owner_email_not_required');
        continue;
      }

      const fulfilment = await db.one(
        'proposal_fulfilment',
        proposalId,
        'client_email_delivery_id,owner_email_delivery_id',
        'proposal_id',
      );
      const deliveryId =
        claim.stage === 'client_email'
          ? fulfilment.client_email_delivery_id
          : fulfilment.owner_email_delivery_id;
      const delivery = deliveryId
        ? await db.one('email_deliveries', deliveryId)
        : await ensureFulfilmentDelivery(
            db,
            proposal,
            claim.stage,
            config.ownerEmail,
          );
      if (!delivery) throw new Error('Email delivery could not be persisted.');

      if (delivery.status === 'accepted') {
        await finishFulfilmentStage(db, claim, 'success', {
          deliveryId: delivery.id,
        });
        outcomes.push(`${claim.stage}_accepted`);
        continue;
      }
      if (delivery.status === 'permanently_failed') {
        await finishFulfilmentStage(db, claim, 'permanently_failed', {
          deliveryId: delivery.id,
          errorCode: delivery.last_error_code ?? 'email_permanently_failed',
          errorMessage:
            delivery.last_error_message ?? 'Email delivery permanently failed.',
        });
        // Closed on purpose (e.g. the proposal was voided): not a failure,
        // so it must not turn the run red.
        outcomes.push(
          CLOSED_CODES.has(delivery.last_error_code)
            ? `${claim.stage}_retired`
            : `${claim.stage}_permanently_failed`,
        );
        break;
      }
      await finishFulfilmentStage(db, claim, 'retry_scheduled', {
        nextAttemptAt: delivery.next_attempt_at,
        deliveryId: delivery.id,
        errorCode: delivery.last_error_code ?? 'email_pending',
        errorMessage:
          delivery.last_error_message ??
          'Email delivery is pending reconciliation.',
      });
      outcomes.push(`${claim.stage}_pending`);
      break;
    } catch (error) {
      const permanent = claim.attempt_count >= MAX_FULFILMENT_STAGE_ATTEMPTS;
      await finishFulfilmentStage(
        db,
        claim,
        permanent ? 'permanently_failed' : 'retry_scheduled',
        {
          nextAttemptAt: permanent ? null : retryAt(claim.attempt_count),
          errorCode: permanent
            ? 'max_attempts_exhausted'
            : `${claim.stage}_failed`,
          errorMessage:
            error instanceof Error ? error.message : 'Fulfilment stage failed.',
        },
      );
      outcomes.push(
        permanent
          ? `${claim.stage}_permanently_failed`
          : `${claim.stage}_retry_scheduled`,
      );
      break;
    }
  }
  return outcomes;
}

async function dueFulfilments(db, nowIso) {
  const [scheduled, stale] = await Promise.all([
    db.request('proposal_fulfilment', {
      retryRead: true,
      params: {
        select: 'proposal_id,created_at',
        completed_at: 'is.null',
        lease_token: 'is.null',
        next_attempt_at: `lte.${nowIso}`,
        order: 'created_at.asc',
        limit: MAX_FULFILMENT_BATCH,
      },
    }),
    db.request('proposal_fulfilment', {
      retryRead: true,
      params: {
        select: 'proposal_id,created_at',
        completed_at: 'is.null',
        lease_expires_at: `lte.${nowIso}`,
        order: 'created_at.asc',
        limit: MAX_FULFILMENT_BATCH,
      },
    }),
  ]);
  const unique = new Map(
    [...scheduled, ...stale].map((row) => [row.proposal_id, row]),
  );
  return [...unique.values()]
    .sort((left, right) => left.created_at.localeCompare(right.created_at))
    .slice(0, MAX_FULFILMENT_BATCH);
}

// ── Rebuilding a message from its source row ─────────────────────────────────

async function buildLeadMessage(row, db) {
  if (row.event_type !== 'lead.owner_notification') {
    throw new PermanentDeliveryError(
      'unsupported_event',
      'Unknown lead email event.',
    );
  }
  const lead = await db.one(
    'leads',
    row.source_id,
    'id,source,name,email,business,phone,message,config',
  );
  return {
    from: WEBSITE_SENDER,
    to: row.recipient,
    ...buildLeadOwnerEmail(lead),
  };
}

async function buildDataRequestMessage(row, db, marketingUrl) {
  const request = await db.one(
    'data_requests',
    row.source_id,
    'id,email,request_type,status,token,token_expires_at,ip_address,confirmed_at',
  );
  const requestType = request.request_type;
  if (row.event_type === 'data_request.confirmation_client') {
    assertRecipient(row, request.email);
    if (!request.token) {
      throw new PermanentDeliveryError(
        'source_token_missing',
        'The data-request token is missing.',
      );
    }
    const confirmUrl = `${marketingUrl}/api/data-request/confirm?token=${encodeURIComponent(request.token)}`;
    return {
      from: PRIVACY_SENDER,
      replyTo: EMAIL_REPLY_TO,
      to: row.recipient,
      subject:
        requestType === 'delete'
          ? 'Confirm your data deletion request'
          : 'Confirm your data access request',
      text: renderDataRequestConfirmationText({
        requestType,
        confirmUrl,
        tokenTtlHours: DATA_REQUEST_TOKEN_TTL_HOURS,
        slaDays: DATA_REQUEST_SLA_DAYS,
      }),
    };
  }
  if (row.event_type === 'data_request.pending_owner') {
    const requesterDeliveryStatus = await db.deliveryStatusAt(
      'data_request',
      request.id,
      'data_request.confirmation_client',
      row.created_at,
    );
    return {
      from: WEBSITE_SENDER,
      to: row.recipient,
      subject: `Data ${requestType} request: ${request.email}`,
      text: renderDataRequestPendingOwnerText({
        requestType,
        email: request.email,
        ipAddress: request.ip_address,
        tokenTtlHours: DATA_REQUEST_TOKEN_TTL_HOURS,
        requesterDeliveryStatus,
      }),
    };
  }
  if (row.event_type === 'data_request.confirmed_owner') {
    if (!request.confirmed_at) {
      throw new PermanentDeliveryError(
        'source_state_invalid',
        'The data request is not confirmed.',
      );
    }
    return {
      from: WEBSITE_SENDER,
      to: row.recipient,
      subject: `Data ${requestType} request CONFIRMED: ${request.email}`,
      text: renderDataRequestConfirmedOwnerText({
        requestType,
        email: request.email,
        confirmedAt: request.confirmed_at,
        slaDays: DATA_REQUEST_SLA_DAYS,
      }),
    };
  }
  throw new PermanentDeliveryError(
    'unsupported_event',
    'Unknown data-request email event.',
  );
}

/**
 * Read the archived signed PDF back through the Worker (Apps Script `fetch`),
 * as base64, for a resent "That's signed" email. Signed over
 * `timestamp.pdf-file.proposalId`, so an archive signature cannot read a file.
 */
export async function fetchSignedPdf(proposalId, config) {
  if (!config.serviceKey) return { ok: false, code: 'pdf_bridge_not_configured' };
  let response;
  try {
    const timestamp = String(Date.now());
    const signature = createHmac('sha256', config.serviceKey)
      .update(`${timestamp}.pdf-file.${proposalId}`)
      .digest('hex');
    response = await fetch(
      `${config.marketingUrl.replace(/\/$/, '')}/api/internal/proposal-fulfilment/pdf-file`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-capucor-timestamp': timestamp,
          'x-capucor-signature': signature,
        },
        body: JSON.stringify({ proposalId }),
        signal: AbortSignal.timeout(PDF_FILE_TIMEOUT_MS),
      },
    );
  } catch (error) {
    return {
      ok: false,
      code: error?.name === 'TimeoutError' ? 'pdf_file_timeout' : 'pdf_file_transport_error',
    };
  }
  let output = {};
  try {
    output = await response.json();
  } catch {
    output = {};
  }
  if (!response.ok || !output.ok || typeof output.contentBase64 !== 'string' || !output.contentBase64) {
    return {
      ok: false,
      code: typeof output.code === 'string' ? output.code : `pdf_file_http_${response.status}`,
    };
  }
  return { ok: true, contentBase64: output.contentBase64 };
}

async function buildProposalMessage(row, db, marketingUrl, options = {}) {
  const proposal = await db.one(
    'proposals',
    row.source_id,
    'id,token,ref_number,first_name,last_name,business_name,email,status,services,brackets,tier_slug,addons,total_charge_zar,monthly_total_zar,sent_at,expires_at,signed_at,proposal_pdf_drive_id,signature_name,options,issued_by,personal_note,effective_from,kind,previous_monthly_zar,supersedes_id,replaces_legacy_ref',
  );
  const proposalUrl = `${marketingUrl}/proposal/${proposal.token}`;
  const refSuffix = proposal.ref_number ? ` (${proposal.ref_number})` : '';
  if (row.event_type.endsWith('_client')) assertRecipient(row, proposal.email);

  if (
    row.event_type === 'proposal.created_client' ||
    row.event_type === 'proposal.created_owner'
  ) {
    if (
      row.event_type === 'proposal.created_client' &&
      !(
        (proposal.status === 'sent' || proposal.status === 'viewed') &&
        (!proposal.expires_at || new Date(proposal.expires_at).getTime() > Date.now())
      )
    ) {
      throw new PermanentDeliveryError(
        PROPOSAL_CLOSED_CODE,
        'The proposal is no longer open; the first email is not sent.',
      );
    }
    // An options proposal (PR 3) rebuilds from its frozen snapshot, exactly as
    // the Worker's first send did; an older row re-prices its stored selection
    // as before. A package built from parts that does not read back in full is
    // never re-priced as another package (B2).
    const stored = readOptions(proposal.options, proposal.tier_slug, proposal.kind);
    if (stored.kind === 'damaged') {
      throw new PermanentDeliveryError(
        'options_damaged',
        'The stored package could not be read; the email is not sent.',
      );
    }
    const snapshot = stored.kind === 'ok' ? stored.options : null;
    // Staff-issued wording, note and start date (PR 4) come from the row.
    const rowFields = createdEmailRowFields(proposal);
    const common = snapshot
      ? {
          ...createdEmailContent(snapshot),
          ...rowFields,
          refNumber: proposal.ref_number,
          businessName: proposal.business_name,
          proposalUrl,
        }
      : {
          refNumber: proposal.ref_number,
          businessName: proposal.business_name,
          ...rowFields,
          tierName: tierDisplayName(proposal.tier_slug),
          lineItems: await proposalLineItems(proposal, db),
          totalChargeZAR: Number(proposal.total_charge_zar),
          proposalUrl,
        };
    if (row.event_type === 'proposal.created_client') {
      return {
        from: EMAIL_SENDER,
        replyTo: EMAIL_REPLY_TO,
        to: row.recipient,
        subject: createdClientSubject(proposal.ref_number, rowFields.renewal),
        html: renderCreatedProposalClientEmail({
          ...common,
          firstName: proposal.first_name,
          firstDebitFrom: proposal.sent_at ?? row.created_at,
          expiresAt: proposal.expires_at,
        }),
      };
    }
    const clientDeliveryStatus = await db.deliveryStatusAt(
      'proposal',
      proposal.id,
      'proposal.created_client',
      row.created_at,
    );
    return {
      from: WEBSITE_SENDER,
      to: row.recipient,
      subject: `${rowFields.renewal ? 'Renewal sent' : 'New proposal'}: ${proposal.business_name}${refSuffix}`,
      text: renderCreatedProposalOwnerText({
        ...common,
        fullName: `${proposal.first_name} ${proposal.last_name}`.trim(),
        email: proposal.email,
        clientDeliveryStatus,
      }),
    };
  }

  // Renewal reminders (PR 5): the same builder as the Worker's cron
  // (/api/cron/renewal-reminders), only while the renewal is still open.
  const reminderStage = reminderStageForEvent(row.event_type);
  if (reminderStage) {
    let open =
      proposal.kind === 'review' &&
      (proposal.status === 'sent' || proposal.status === 'viewed') &&
      !!proposal.expires_at &&
      new Date(proposal.expires_at).getTime() > Date.now();
    // The client may have answered through another renewal (signed it, or was
    // sent a newer one): the same check as the cron (answeredBySibling).
    // A legacy reference is typed by hand, so its siblings are matched in
    // code (case-insensitive, renewalChainKey), not by an exact filter.
    const chain = proposal.supersedes_id
      ? { supersedes_id: `eq.${proposal.supersedes_id}` }
      : proposal.replaces_legacy_ref
        ? { replaces_legacy_ref: 'not.is.null' }
        : null;
    if (open && chain) {
      const siblings = await db.request('proposals', {
        params: {
          select: 'id,status,sent_at,signed_at,expires_at,supersedes_id,replaces_legacy_ref',
          kind: 'eq.review',
          ...chain,
        },
      });
      if (answeredBySibling(proposal, siblings ?? [], new Date())) open = false;
    }
    if (!open) {
      throw new PermanentDeliveryError(
        RENEWAL_CLOSED_CODE,
        'The renewal is no longer open; the reminder is not sent.',
      );
    }
    return buildRenewalReminderMessage(reminderStage, proposal, proposalUrl);
  }

  if (row.event_type === SIGNED_PDF_MISSING_EVENT) {
    return buildSignedPdfMissingMessage(proposal, row.recipient);
  }

  if (
    row.event_type === SIGNED_CLIENT_EVENT ||
    row.event_type === SIGNED_OWNER_EVENT
  ) {
    if (!proposal.signed_at) {
      throw new PermanentDeliveryError(
        'source_state_invalid',
        'The proposal has no signed timestamp.',
      );
    }
    if (proposal.status === 'void') {
      throw new PermanentDeliveryError(
        VOIDED_SOURCE_CODE,
        'Staff voided this proposal; the signed email is not sent.',
      );
    }
    // The same builders as the Worker's first attempt (lib/portal/fulfilment.ts).
    if (row.event_type.endsWith('_client')) {
      // The same archived PDF the Worker attaches; a miss sends without it.
      const pdf = await fetchSignedPdf(proposal.id, {
        serviceKey: options.serviceKey,
        marketingUrl,
      });
      if (!pdf.ok) {
        (options.log ?? console.log)(
          `proposal=${proposal.id} pdf_attachment=missing code=${pdf.code}`,
        );
      }
      return buildSignedClientMessage(proposal, pdf.ok ? pdf.contentBase64 : null);
    }
    return buildSignedOwnerMessage(proposal, row.recipient);
  }

  throw new PermanentDeliveryError(
    'unsupported_event',
    'Unknown proposal email event.',
  );
}

export async function buildDeliveryMessage(row, db, options = {}) {
  const marketingUrl = (options.marketingUrl ?? 'https://capucor.com').replace(
    /\/$/,
    '',
  );
  if (row.source_type === 'lead') return buildLeadMessage(row, db);
  if (row.source_type === 'data_request')
    return buildDataRequestMessage(row, db, marketingUrl);
  if (row.source_type === 'proposal')
    return buildProposalMessage(row, db, marketingUrl, options);
  throw new PermanentDeliveryError(
    'unsupported_source',
    'Unknown delivery source type.',
  );
}

// ── Sending ──────────────────────────────────────────────────────────────────

export function toResendPayload(message) {
  // Match Resend SDK 6.x's parseEmailToApiOptions field order as well as its
  // names. This keeps the retry request identical to the Worker's SDK request
  // even if the provider hashes the serialised body rather than a normalised
  // JSON object.
  return {
    // parseAttachments: content, filename, path, content_type, content_id.
    attachments: message.attachments?.map((attachment) => ({
      content: attachment.content,
      filename: attachment.filename,
      path: undefined,
      content_type: undefined,
      content_id: undefined,
    })),
    bcc: undefined,
    cc: undefined,
    from: message.from,
    headers: undefined,
    html: message.html,
    reply_to: message.replyTo,
    scheduled_at: undefined,
    subject: message.subject,
    tags: undefined,
    text: message.text,
    to: message.to,
    template: undefined,
    topic_id: undefined,
  };
}

async function sendToResend(apiKey, message, idempotencyKey) {
  let response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(toResendPayload(message)),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
  } catch (error) {
    return {
      ok: false,
      code: error?.name === 'TimeoutError' ? 'timeout' : 'transport_error',
      message:
        error instanceof Error
          ? error.message
          : 'Unknown email transport error.',
      retryable: true,
    };
  }

  let responseBody = {};
  try {
    responseBody = await response.json();
  } catch {
    responseBody = {};
  }
  if (response.ok && responseBody.id)
    return { ok: true, providerId: responseBody.id };
  const code =
    responseBody.name ?? responseBody.code ?? `http_${response.status}`;
  const messageText =
    responseBody.message ?? `Resend responded with ${response.status}.`;
  return {
    ok: false,
    code,
    message: messageText,
    retryable: isRetryableProviderResponse(response.status, code),
  };
}

async function permanentlyFail(db, row, code, message, dueAt) {
  const rows = await db.patchDelivery(
    row,
    {
      status: 'permanently_failed',
      failed_at: new Date().toISOString(),
      last_error_code: truncate(code),
      last_error_message: truncate(message),
      lease_token: null,
      lease_expires_at: null,
    },
    dueAt,
  );
  return rows.length === 1;
}

async function claim(db, row, dueAt) {
  const leaseToken = crypto.randomUUID();
  const rows = await db.patchDelivery(
    row,
    {
      status: 'processing',
      attempt_count: row.attempt_count + 1,
      last_attempt_at: new Date().toISOString(),
      lease_token: leaseToken,
      lease_expires_at: new Date(Date.now() + LEASE_MS).toISOString(),
    },
    dueAt,
  );
  return rows.length === 1 ? { row: rows[0], leaseToken } : null;
}

async function syncFulfilment(db, row) {
  if (row.source_type !== 'proposal') return;
  await db.rpc('sync_proposal_fulfilment_email', { p_delivery_id: row.id });
}

// ⚠️ An earlier attempt may have reached Resend with its outcome unknown. That
// must stay on the row: isAmbiguousOutsideProviderWindow reads it to stop a
// second delivery once Resend has forgotten the key.
function unknownSendCode(row) {
  if (AMBIGUOUS_CODES.has(row.last_error_code)) return row.last_error_code;
  return row.status === 'processing' ? 'timeout' : null;
}

export async function reconcileOne(db, row, config, dueAt) {
  if (RETIRED_EVENTS.has(row.event_type)) {
    const closed = await permanentlyFail(
      db,
      row,
      RETIRED_EVENT_CODE,
      'This email is no longer sent; the row was closed without sending.',
      dueAt,
    );
    return closed ? 'retired' : 'lost_claim';
  }
  if (row.attempt_count >= MAX_ATTEMPTS) {
    const failed = await permanentlyFail(
      db,
      row,
      'max_attempts_exhausted',
      `Email delivery exhausted ${MAX_ATTEMPTS} attempts.`,
      dueAt,
    );
    if (failed) await syncFulfilment(db, row);
    return failed ? 'permanently_failed' : 'lost_claim';
  }
  if (isAmbiguousOutsideProviderWindow(row)) {
    const failed = await permanentlyFail(
      db,
      row,
      'idempotency_window_elapsed',
      'An ambiguous provider attempt is older than the safe idempotency window.',
      dueAt,
    );
    if (failed) await syncFulfilment(db, row);
    return failed ? 'permanently_failed' : 'lost_claim';
  }

  const claimed = await claim(db, row, dueAt);
  if (!claimed) return 'lost_claim';
  let message;
  try {
    message = await buildDeliveryMessage(claimed.row, db, config);
  } catch (error) {
    // The database hiccuped while the source was being read; nothing was sent
    // in this attempt, so try again later like a provider failure.
    if (
      isTransientReadError(error) &&
      claimed.row.attempt_count < MAX_ATTEMPTS
    ) {
      const rows = await db.finishDelivery(claimed.row, claimed.leaseToken, {
        status: 'retry_scheduled',
        failed_at: null,
        last_error_code: unknownSendCode(row) ?? 'source_read_failed',
        last_error_message: truncate(`Source read failed: ${error.message}`),
        next_attempt_at: retryAt(claimed.row.attempt_count),
        lease_token: null,
        lease_expires_at: null,
      });
      return rows.length === 1 ? 'retry_scheduled' : 'lost_claim';
    }
    const code =
      error instanceof PermanentDeliveryError
        ? error.code
        : 'message_rebuild_failed';
    const detail =
      error instanceof Error ? error.message : 'Message reconstruction failed.';
    const rows = await db.finishDelivery(claimed.row, claimed.leaseToken, {
      status: 'permanently_failed',
      failed_at: new Date().toISOString(),
      last_error_code: truncate(code),
      last_error_message: truncate(detail),
      lease_token: null,
      lease_expires_at: null,
    });
    if (rows.length === 1) await syncFulfilment(db, claimed.row);
    if (rows.length !== 1) return 'lost_claim';
    return CLOSED_CODES.has(code) ? 'retired' : 'permanently_failed';
  }

  let sentWithoutPdf = claimed.row.event_type === SIGNED_CLIENT_EVENT && !message.attachments;
  let provider = await sendToResend(
    config.resendApiKey,
    message,
    claimed.row.idempotency_key,
  );
  // The signed client email has two shapes, with and without the PDF. An
  // earlier attempt may have reached Resend in the other shape (the PDF was
  // readable then and not now, or the reverse), and Resend refuses a key reused
  // with a different body (409 invalid_idempotent_request). Sent with the PDF,
  // try once without it: if that was the original, Resend answers with the
  // original id and sends nothing. Sent without it, the original carried the
  // PDF, so retry on a later run, when the PDF may be readable again.
  if (
    !provider.ok &&
    provider.code === 'invalid_idempotent_request' &&
    claimed.row.event_type === SIGNED_CLIENT_EVENT
  ) {
    provider = message.attachments
      ? await sendToResend(
          config.resendApiKey,
          { ...message, attachments: undefined },
          claimed.row.idempotency_key,
        )
      : { ...provider, retryable: true };
    if (message.attachments && provider.ok) sentWithoutPdf = true;
  }
  if (provider.ok) {
    const acceptedAt = new Date().toISOString();
    const rows = await db.finishDelivery(claimed.row, claimed.leaseToken, {
      status: 'accepted',
      provider_id: provider.providerId,
      accepted_at: acceptedAt,
      failed_at: null,
      last_error_code: null,
      last_error_message: null,
      lease_token: null,
      lease_expires_at: null,
    });
    if (rows.length !== 1) return 'lost_claim';
    if (
      claimed.row.source_type === 'proposal' &&
      claimed.row.event_type === SIGNED_CLIENT_EVENT
    ) {
      await db.request('proposals', {
        method: 'PATCH',
        params: {
          id: `eq.${claimed.row.source_id}`,
          signed_email_sent_at: 'is.null',
        },
        body: { signed_email_sent_at: acceptedAt },
      });
      if (sentWithoutPdf) {
        await queuePdfMissingNote(db, claimed.row.source_id, config.ownerEmail, config.log ?? console.log);
      }
    }
    await syncFulfilment(db, claimed.row);
    return 'accepted';
  }

  const permanent =
    !provider.retryable || claimed.row.attempt_count >= MAX_ATTEMPTS;
  // A refusal now (e.g. a rate limit) says nothing about the earlier send.
  const unknownSend = permanent ? null : unknownSendCode(row);
  const rows = await db.finishDelivery(claimed.row, claimed.leaseToken, {
    status: permanent ? 'permanently_failed' : 'retry_scheduled',
    failed_at: permanent ? new Date().toISOString() : null,
    last_error_code: truncate(unknownSend ?? provider.code),
    last_error_message: truncate(
      unknownSend ? `${provider.code}: ${provider.message}` : provider.message,
    ),
    next_attempt_at: retryAt(claimed.row.attempt_count),
    lease_token: null,
    lease_expires_at: null,
  });
  if (rows.length !== 1) return 'lost_claim';
  if (permanent) await syncFulfilment(db, claimed.row);
  return permanent ? 'permanently_failed' : 'retry_scheduled';
}

async function dueDeliveries(db, nowIso) {
  const sources = `in.(${FUNNEL_SOURCES.join(',')})`;
  const [scheduled, stale] = await Promise.all([
    db.deliveries({
      source_type: sources,
      status: 'in.(pending,retry_scheduled)',
      next_attempt_at: `lte.${nowIso}`,
      order: 'created_at.asc',
      limit: MAX_BATCH,
    }, { retryRead: true }),
    db.deliveries({
      source_type: sources,
      status: 'eq.processing',
      lease_expires_at: `lte.${nowIso}`,
      order: 'created_at.asc',
      limit: MAX_BATCH,
    }, { retryRead: true }),
  ]);
  return [...scheduled, ...stale]
    .sort((left, right) => left.created_at.localeCompare(right.created_at))
    .slice(0, MAX_BATCH);
}

/**
 * One run: fulfilments first (so a new delivery row is due in the same run),
 * then due deliveries. Returns the counts; `newPermanent` is what THIS run
 * failed permanently, which is what fails the job (see main).
 */
export async function runOnce(db, config, log = console.log) {
  const due = await dueFulfilments(db, new Date().toISOString());
  const fulfilmentOutcomes = [];
  for (const row of due) {
    const result = await reconcileFulfilmentOne(db, row.proposal_id, config);
    fulfilmentOutcomes.push(...result);
    log(
      `fulfilment=${row.proposal_id} outcomes=${result.join(',') || 'lost_claim'}`,
    );
  }

  const nowIso = new Date().toISOString();
  const deliveries = await dueDeliveries(db, nowIso);
  const counts = {
    accepted: 0,
    retry_scheduled: 0,
    permanently_failed: 0,
    lost_claim: 0,
    retired: 0,
  };
  for (const row of deliveries) {
    const outcome = await reconcileOne(db, row, config, nowIso);
    counts[outcome] += 1;
    log(`delivery=${row.id} event=${row.event_type} outcome=${outcome}`);
  }

  return {
    fulfilmentsDue: due.length,
    fulfilmentOutcomes,
    deliveriesDue: deliveries.length,
    counts,
    newPermanent:
      counts.permanently_failed +
      fulfilmentOutcomes.filter((o) => o.endsWith('_permanently_failed'))
        .length,
  };
}

async function main() {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!baseUrl || !serviceKey || !resendApiKey) {
    throw new Error(
      'NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and RESEND_API_KEY are required.',
    );
  }
  const db = new Postgrest(baseUrl, serviceKey);
  const config = {
    serviceKey,
    resendApiKey,
    marketingUrl: process.env.NEXT_PUBLIC_MARKETING_URL || 'https://capucor.com',
    ownerEmail: process.env.OWNER_NOTIFICATION_EMAIL || null,
  };
  const run = await runOnce(db, config);

  // Every permanent failure on record, for the summary. Listed as warnings, not
  // failures: GitHub emails on a failed run, so the run fails only for what it
  // failed itself. Failing on every old row would keep each run red until the
  // row was cleaned up by hand, and a real new failure would hide behind it.
  const [oldDeliveries, oldFulfilments] = await Promise.all([
    db.deliveries({
      select: 'id,event_type,attempt_count,last_error_code',
      source_type: `in.(${FUNNEL_SOURCES.join(',')})`,
      status: 'eq.permanently_failed',
      // Retired events were closed on purpose, not failed (RETIRED_EVENTS).
      or: `(last_error_code.is.null,last_error_code.not.in.(${[...CLOSED_CODES].join(',')}))`,
      order: 'failed_at.asc',
      limit: 100,
    }, { retryRead: true }),
    db.request('proposal_fulfilment', {
      retryRead: true,
      params: {
        select: 'proposal_id,last_error_stage,last_error_code',
        // A closed email (retired event, voided proposal) is synced onto its
        // fulfilment stage as permanently_failed with the same code
        // (sync_proposal_fulfilment_email); it was closed on purpose, so it is
        // not listed as a failure here either. Known gap: the row holds one
        // last_error_code, so a real pdf failure followed by a closed email
        // drops off this list (it still failed the run when it happened).
        and: `(or(pdf_status.eq.permanently_failed,client_email_status.eq.permanently_failed,owner_email_status.eq.permanently_failed),or(last_error_code.is.null,last_error_code.not.in.(${[...CLOSED_CODES].join(',')})))`,
        order: 'updated_at.asc',
        limit: 100,
      },
    }),
  ]);
  for (const f of oldDeliveries) {
    console.log(
      `::warning::delivery=${f.id} event=${f.event_type} attempts=${f.attempt_count} code=${f.last_error_code} is permanently failed`,
    );
  }
  for (const f of oldFulfilments) {
    console.log(
      `::warning::fulfilment=${f.proposal_id} stage=${f.last_error_stage} code=${f.last_error_code} is permanently failed`,
    );
  }

  console.log(
    `Reconciliation complete: fulfilments_due=${run.fulfilmentsDue} fulfilment_stage_outcomes=${run.fulfilmentOutcomes.length} emails_due=${run.deliveriesDue} accepted=${run.counts.accepted} retry_scheduled=${run.counts.retry_scheduled} permanently_failed=${run.counts.permanently_failed} lost_claim=${run.counts.lost_claim} retired=${run.counts.retired}.`,
  );
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = [
      '## Signed-proposal fulfilment and email retries',
      '',
      `- Fulfilments due: ${run.fulfilmentsDue}`,
      `- Fulfilment stage outcomes: ${run.fulfilmentOutcomes.length}`,
      `- Emails due: ${run.deliveriesDue}`,
      `- Accepted: ${run.counts.accepted}`,
      `- Retry scheduled: ${run.counts.retry_scheduled}`,
      `- Lost claims: ${run.counts.lost_claim}`,
      `- Retired (closed without sending): ${run.counts.retired}`,
      `- Permanently failed this run: ${run.newPermanent}`,
      `- Permanently failed on record: ${oldDeliveries.length} email(s), ${oldFulfilments.length} fulfilment(s)`,
    ];
    await appendFile(
      process.env.GITHUB_STEP_SUMMARY,
      `${lines.join('\n')}\n`,
      'utf8',
    );
  }
  if (run.newPermanent > 0) {
    console.error(
      `::error::${run.newPermanent} item(s) failed permanently in this run; see the warnings above and the email_deliveries / proposal_fulfilment rows.`,
    );
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    console.error(
      `::error::Reconciliation failed: ${truncate(error instanceof Error ? error.message : 'unknown error')}`,
    );
    process.exitCode = 1;
  });
}
