/**
 * Dependency-free transactional email renderers. No secrets or delivery state
 * live here, so a queued event can be rebuilt from its source row.
 *
 * Two senders use this file: the Worker's first attempt (through
 * src/lib/email/sendEmail.ts) and the retry runner
 * (scripts/reconcile-deliveries.mjs, a zero-dependency GitHub Action that
 * rebuilds a failed send and resends it under the ORIGINAL idempotency key).
 * The runner runs from master and the Worker from the last deploy, so ship a
 * change here by deploying soon after merging it. Since web-standalone phase 3
 * (2026-10-07) no other repository reads this file.
 */

import { tierDisplayName } from '../../config/tiers.ts';
import { addonSummary } from '../proposalOptions.ts';
import { dayMonth, feeChangeText, longDay, saDay } from '../renewals.ts';

export const EMAIL_SENDER = 'Capucor <noreply@capucor.com>';
export const WEBSITE_SENDER = 'Capucor Website <noreply@capucor.com>';
export const PRIVACY_SENDER = 'Capucor Privacy <noreply@capucor.com>';
export const EMAIL_REPLY_TO = 'team@capucor.com';

const zarWhole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const zarDecimal = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// "R 5 750" with no-break spaces, no cents (audit decision 2, 2026-10-13). A
// copy of formatZAR in src/lib/utils.ts, which a test keeps identical.
export function formatZAR(amount) {
  const clean = Math.round(Number(amount) * 100) / 100;
  const grouped = clean % 1 === 0 ? zarWhole.format(clean) : zarDecimal.format(clean);
  return `R\u00a0${grouped.replace(/,/g, '\u00a0')}`;
}

export function stableStringify(value) {
  const normalize = (entry) => {
    if (Array.isArray(entry)) return entry.map(normalize);
    if (entry && typeof entry === 'object') {
      return Object.fromEntries(
        Object.entries(entry)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, nested]) => [key, normalize(nested)]),
      );
    }
    return entry;
  };
  return JSON.stringify(normalize(value), null, 2);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatSast(iso) {
  return new Date(iso).toLocaleString('en-ZA', {
    timeZone: 'Africa/Johannesburg',
  });
}

// The 1st of the month after the South African calendar day of `iso` (UTC+2,
// no daylight saving): firstPaymentDue in src/lib/utils.ts, which the page and
// the signed PDF use. A test keeps the two in step.
export function firstOfNextMonthSast(iso) {
  const from = new Date(new Date(iso).getTime() + 2 * 60 * 60 * 1000);
  return new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1));
}

function clientShell(content, footer = true) {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
<body style="margin:0;background:#f4f4f5;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1f2937;">
  <div style="max-width:560px;margin:0 auto;padding:32px 20px;">
    <div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:32px;">
      ${content}
    </div>${
      footer
        ? `
    <p style="margin:20px 0 0;font-size:12px;color:#6b7280;text-align:center;">
      Capucor Business Solutions · <a href="https://capucor.com" style="color:#6b7280;">capucor.com</a>
    </p>`
        : ''
    }
  </div>
</body>
</html>`;
}

// Brand v1.1 light palette (Zjak, 2026-10-17): Capucor Navy for the logo, buttons and links on
// white; the cyan is for thin lines only. The logo is the approved on-light master, served from
// the site; mail apps that block images show the alt text instead.
const BRAND_NAVY = '#00175f';

function brand() {
  return '<img src="https://capucor.com/brand/capucor-logo-on-light.png" width="168" alt="Capucor Business Solutions" style="display:block;border:0;width:168px;max-width:100%;height:auto;margin:0 0 24px;" />';
}

// Client emails sign off as the team, never one person (team voice, Zjak, 2026-10-17).
function signOff() {
  return `<p style="margin:24px 0 0;font-size:14px;line-height:1.6;color:#4b5563;">Kind regards,<br /><strong style="color:${BRAND_NAVY};">Capucor Team</strong></p>`;
}

function reference(refNumber) {
  return refNumber
    ? `<p style="margin:0 0 8px;font-size:12px;color:#6b7280;">Reference ${escapeHtml(refNumber)}</p>`
    : '';
}

function button(href, label, inline = false) {
  return `<a href="${href}" style="display:${inline ? 'inline-block' : 'block'};margin:${inline ? '24px 0 0' : '24px 0 8px'};background:${BRAND_NAVY};color:#ffffff;text-decoration:none;text-align:center;font-weight:600;font-size:${inline ? '14px' : '15px'};padding:${inline ? '12px 22px' : '14px 20px'};border-radius:10px;">${label}</a>`;
}

export function renderLeadOwnerText(d) {
  return [
    `Source: ${d.source}`,
    `Name: ${d.name}`,
    `Email: ${d.email}`,
    d.business ? `Business: ${d.business}` : null,
    d.phone ? `Phone: ${d.phone}` : null,
    d.message ? `\nMessage:\n${d.message}` : null,
    d.config ? `\nConfig:\n${stableStringify(d.config)}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

// ── Owner notification for a /contact lead (Zjak, 2026-10-13) ───────────────
// Same plain-text shape as the calculator's "New proposal" owner email
// (renderCreatedProposalOwnerText): an opening sentence, Label: value lines,
// "·" bullets. Reply-To is the lead, so hitting Reply answers them. "meeting"
// means they were sent to the booking page, not that they booked, hence
// "check your calendar". Calculator and proposal leads keep the plain dump.

function isContactLead(d) {
  return d.source === 'contact' && !!d.config && typeof d.config.turnover === 'string';
}

function contactNextStep(nextStep) {
  if (nextStep === 'meeting') return { icon: '📅', short: 'Fit call', long: 'Wants a fit call (check your calendar)' };
  if (nextStep === 'message') return { icon: '✉️', short: 'Message', long: 'Wants a reply' };
  // Answers sent before the two-button form (2026-10-13) carry no next step.
  return { icon: '📝', short: 'Enquiry', long: '(not recorded)' };
}

function contactSubject(d) {
  const step = contactNextStep(d.config.nextStep);
  const who = [d.name, d.business].filter(Boolean).join(', ');
  return `${step.icon} ${step.short}: ${who} (${d.config.turnover})`;
}

function renderContactOwnerText(d) {
  const c = d.config;
  const services = Array.isArray(c.services) ? c.services : [];
  return [
    'A new enquiry came in from the contact page.',
    '',
    `Next step: ${contactNextStep(c.nextStep).long}`,
    `Name: ${d.name}`,
    d.business ? `Business: ${d.business}` : null,
    `Email: ${d.email}`,
    `Annual revenue: ${c.turnover}`,
    `Team size: ${c.teamSize ?? '-'}`,
    `Books now: ${c.booksNow ?? '-'}`,
    'Needs:',
    ...services.map((s) => `  · ${s}`),
    ...(d.message ? ['', 'Message:', d.message] : []),
    '',
    `Reply to this email to answer ${d.name.split(' ')[0]}.`,
  ]
    .filter((line) => line !== null)
    .join('\n');
}

/**
 * The owner notification for a lead row: subject, text and, for /contact
 * leads, Reply-To. Used by the Worker and by the retry runner, so a resend
 * rebuilds the same email.
 */
export function buildLeadOwnerEmail(d) {
  if (!isContactLead(d)) {
    return { subject: `New lead: ${d.name} (${d.source})`, text: renderLeadOwnerText(d) };
  }
  return { subject: contactSubject(d), text: renderContactOwnerText(d), replyTo: d.email };
}

export function renderDataRequestConfirmationText(d) {
  return [
    'Hi,',
    '',
    `We received a POPIA ${d.requestType === 'delete' ? 'deletion' : 'access'} request for this email address from the Capucor website.`,
    '',
    `To confirm it was you, please click the link below within ${d.tokenTtlHours} hours:`,
    '',
    d.confirmUrl,
    '',
    `Once confirmed, we will respond within ${d.slaDays} days.`,
    '',
    'If you did not make this request, you can safely ignore this email. No action will be taken without confirmation.',
    '',
    'Thanks,',
    'Capucor Business Solutions',
  ].join('\n');
}

export function renderDataRequestPendingOwnerText(d) {
  return [
    `A new POPIA ${d.requestType} request was submitted.`,
    '',
    `Email: ${d.email}`,
    `Type: ${d.requestType}`,
    `IP: ${d.ipAddress ?? 'unknown'}`,
    `Status: pending_confirmation (${d.tokenTtlHours}h)`,
    `Requester email: ${d.requesterDeliveryStatus}`,
    '',
    d.requesterDeliveryStatus === 'accepted'
      ? "The provider accepted the requester's confirmation email. You will be notified again once they confirm."
      : "The requester's confirmation email is pending and retained for retry. Check the delivery queue if it remains pending.",
  ].join('\n');
}

export function renderDataRequestConfirmedOwnerText(d) {
  const respondBy = new Date(new Date(d.confirmedAt).getTime() + d.slaDays * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  return [
    `A POPIA ${d.requestType} request has been confirmed and is ready to action.`,
    '',
    `Email: ${d.email}`,
    `Type: ${d.requestType}`,
    `Respond by: ${respondBy}`,
    '',
    'Mark the row as processed once complete.',
  ].join('\n');
}

// "8 December 2026", the South African calendar day of `iso`: the proposal
// page header states the same date.
export function formatDateSast(iso) {
  return new Date(iso).toLocaleDateString('en-ZA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Johannesburg',
  });
}

// "R 2 800 more", "R 900 less", "same fee": the rand sign keeps its capital.
function feeChangeSentence(newFee, oldFee) {
  const change = feeChangeText(newFee, oldFee, formatZAR);
  return `Change: ${change === 'Same fee' ? 'same fee' : change}.`;
}

// The two dates of a renewal (Zjak 2026-12-29), on the renewal email and the
// first reminder: the last day to sign, and the day the new plan starts.
function signByText(expiresAt, startDay) {
  const stays = 'Until then, your current plan and fee stay as they are.';
  if (!startDay) return stays;
  const start = `<strong>${escapeHtml(longDay(startDay))}</strong>`;
  return expiresAt
    ? `Please sign by <strong>${escapeHtml(formatDateSast(expiresAt))}</strong>. Your new plan and fee then start on ${start}. ${stays}`
    : `Your new plan and fee start on ${start}. ${stays}`;
}

// The "Proposal emailed" client email (proposal-journey PR 3, copy approved by
// Zjak 2026-12-01). An options proposal lists every package with its monthly
// fee, the visitor's own marked; a single-package proposal (payroll only)
// keeps its line-by-line breakdown. Then the validity date as body text
// directly above the one button, "Accept and sign" (every proposal email,
// Zjak 2026-12-06; renamed from "Review and sign" to match the sign step, Zjak 2026-12-12).
// A renewal (PR 5, approved as drawn by Zjak 2026-12-01): "here's your updated
// plan", today's fee once, then each package's new fee and its change, and
// "Your new fee starts on <date>. Until then, your current plan and fee stay as
// they are." (Zjak 2026-12-29; it read as if the old plan ended on signing.)
// A package built from parts (d.built: { payrollOnly }) has its own opening and
// table heading, and a renewal of one its own dates (wording approved by Zjak
// 2026-12-29).
// d: firstName, businessName, refNumber, proposalUrl, firstDebitFrom,
//    expiresAt, options [{ tierName, monthlyZAR, preselected }],
//    lineItems + totalChargeZAR (the pre-selected package), extrasIncluded,
//    tierName (a row sent before options); renewal, previousMonthlyZAR,
//    effectiveFrom (createdEmailRowFields).
export function renderCreatedProposalClientEmail(d) {
  // The signing page and the signed PDF date the first debit from the day the
  // client signs, so the email states that rule and gives the date for signing
  // this month, rather than a fixed date that a later signature would move.
  const firstDebitDate = firstOfNextMonthSast(d.firstDebitFrom).toLocaleDateString('en-ZA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const signingMonth = new Date(d.firstDebitFrom).toLocaleDateString('en-ZA', {
    month: 'long',
    timeZone: 'Africa/Johannesburg',
  });
  const options = Array.isArray(d.options) ? d.options : [];
  const multiple = options.length > 1;
  const staff = d.staffIssued === true;
  const renewal = d.renewal === true;
  const previous = renewal && typeof d.previousMonthlyZAR === 'number' ? d.previousMonthlyZAR : null;
  const startDay = renewal && d.effectiveFrom ? String(d.effectiveFrom).slice(0, 10) : null;
  const built = d.built ?? null;
  const builtRenewal = renewal && built !== null;
  const cell = 'padding:8px 0;color:#1f2937;font-size:14px;';
  const priceCell = `${cell}text-align:right;white-space:nowrap;`;
  const headCell = 'padding:4px 0;color:#6b7280;font-size:12px;';
  // Staff-issued (PR 4, Zjak 2026-12-01): "(recommended)" and "(your current
  // package)" mark the packages; the calculator's "(your choice)" does not.
  const marker = (o) => {
    const marks = [];
    if (o.current) marks.push('your current package');
    if (o.recommended) marks.push('recommended');
    if (!staff && o.preselected) marks.push('your choice');
    return marks.length
      ? `<span style="color:#6b7280;font-weight:400;"> (${marks.join(', ')})</span>`
      : '';
  };
  const extrasLine = d.extrasIncluded
    ? `\n      <p style="margin:0 0 8px;font-size:13px;color:#6b7280;">Prices include the extras ${
        staff ? 'we discussed' : 'you chose'
      }.</p>`
    : '';
  let table;
  if (multiple && previous !== null) {
    // Renewal: today's fee once, then each package, its new fee and the change.
    table = `<p style="margin:0 0 8px;font-size:13px;color:#4b5563;">You pay ${formatZAR(previous)} a month now.</p>
      <table style="width:100%;border-collapse:collapse;margin:0 0 8px;">
        <tr>
          <td style="${headCell}">Package</td>
          <td style="${headCell}text-align:right;">${startDay ? `From ${escapeHtml(dayMonth(startDay))}` : 'New fee'}</td>
          <td style="${headCell}text-align:right;">Change</td>
        </tr>${options
          .map(
            (o) => `
        <tr>
          <td style="${cell}${o.preselected ? 'font-weight:700;' : ''}">${escapeHtml(o.tierName)}${marker(o)}</td>
          <td style="${priceCell}${o.preselected ? 'font-weight:700;' : ''}">${formatZAR(o.monthlyZAR)}</td>
          <td style="${priceCell}color:#6b7280;padding-left:12px;">${feeChangeText(o.monthlyZAR, previous, formatZAR)}</td>
        </tr>`,
          )
          .join('')}
      </table>${extrasLine}`;
  } else if (multiple) {
    table = `<table style="width:100%;border-collapse:collapse;margin:0 0 8px;">${options
      .map(
        (o) => `
        <tr>
          <td style="${cell}${o.preselected ? 'font-weight:700;' : ''}">${escapeHtml(o.tierName)}${marker(o)}</td>
          <td style="${priceCell}${o.preselected ? 'font-weight:700;' : ''}">${formatZAR(o.monthlyZAR)} a month</td>
        </tr>`,
      )
      .join('')}
      </table>${extrasLine}`;
  } else {
    table = `${
      built
        ? `<p style="margin:0 0 8px;font-size:16px;font-weight:700;color:#111827;">${escapeHtml(options[0]?.tierName ?? '')}</p>
      `
        : ''
    }<table style="width:100%;border-collapse:collapse;margin:0 0 8px;">${
      built
        ? `
      <tr>
        <td style="${headCell}"></td>
        <td style="${headCell}text-align:right;">A month</td>
      </tr>`
        : ''
    }${d.lineItems
      .map(
        (line) => `
      <tr>
        <td style="${cell}">${escapeHtml(line.name)}${
          line.label ? `<span style="color:#6b7280;"> · ${escapeHtml(line.label)}</span>` : ''
        }</td>
        <td style="${priceCell}">${formatZAR(line.price)}</td>
      </tr>`,
      )
      .join('')}
      </table>
      <table style="width:100%;border-collapse:collapse;border-top:1px solid #e5e7eb;margin-top:8px;padding-top:8px;">
        <tr><td style="padding:8px 0;color:#111827;font-size:16px;font-weight:700;">Total monthly charge</td><td style="padding:8px 0;text-align:right;color:#111827;font-size:16px;font-weight:700;">${formatZAR(d.totalChargeZAR)}</td></tr>
      </table>${
        previous !== null
          ? `
      <p style="margin:0 0 8px;font-size:13px;color:#4b5563;">You pay ${formatZAR(previous)} a month now. ${feeChangeSentence(d.totalChargeZAR, previous)}</p>`
          : ''
      }`;
  }
  const count = options.length === 3 ? 'three' : 'two';
  const tierName = escapeHtml(options[0]?.tierName ?? d.tierName ?? '');
  const business = `<strong>${escapeHtml(d.businessName)}</strong>`;
  // A visitor who clicked "Choose <package>" on /pricing (web #232): the email
  // names their pick and asks them to confirm, not choose (Zjak, 2026-12-06).
  const picked = !renewal && !staff && multiple ? options.find((o) => o.preselected) : undefined;
  const chosenName = picked ? escapeHtml(picked.tierName) : '';
  // One package built from parts, for a new client (approved by Zjak 2026-12-29).
  const builtName = built ? (built.payrollOnly ? `${tierName} package` : tierName) : '';
  const intro = builtRenewal
    ? built.payrollOnly
      ? `It&rsquo;s time for your plan review. Here is your updated payroll plan for ${business}.`
      : `It&rsquo;s time for your plan review. We now build each package from the parts a business uses, so you can see
        what you pay for. Here is your updated plan for ${business}.`
    : renewal
    ? multiple
      ? `It&rsquo;s time for your plan review. We&rsquo;ve priced ${count} packages for ${business}${
          options.some((o) => o.current) ? ', with your current package marked' : ''
        }. Choose the one that suits you, add any extras and sign online.`
      : `It&rsquo;s time for your plan review. Here is your updated plan for ${business}: a summary of
        your ${tierName} package is below. Open it to review the full details and sign online.`
    : built
      ? `${
          staff
            ? `Thanks for speaking with us. Here is your proposal for ${business}: a summary of your ${builtName} is below.`
            : `Thanks for building your package for ${business}. A summary of your ${builtName} is below.`
        } Open your proposal to review the full details and sign online. There&rsquo;s no payment to get started.`
    : staff
      ? multiple
        ? `Thanks for speaking with us. Here is your proposal for ${business}:
        we&rsquo;ve priced ${count} packages for your business. Choose the one that suits you, add any extras and
        sign online. There&rsquo;s no payment to get started.`
        : `Thanks for speaking with us. Here is your proposal for ${business}:
        a summary of your ${tierName} package is below. Open your proposal
        to review the full details and sign online. There&rsquo;s no payment to get started.`
      : chosenName
        ? `Thanks for building a subscription for ${business}. We&rsquo;ve priced
        ${count} packages for your answers, with <strong>${chosenName}</strong>, your choice, marked.
        Add any extras, confirm and sign online. There&rsquo;s no payment to get started.`
      : multiple
        ? `Thanks for building a subscription for ${business}. We&rsquo;ve priced
        ${count} packages for your answers. Choose the one that suits you, add any extras and
        sign online. There&rsquo;s no payment to get started.`
        : `Thanks for building a subscription for ${business}. Below is a summary
        of your ${tierName} package. Open your proposal to review the full details and
        sign online. There&rsquo;s no payment to get started.`;
  const validity = renewal
    ? d.expiresAt
      ? `Valid until ${escapeHtml(formatDateSast(d.expiresAt))}.`
      : 'Choose your package and sign online.'
    : multiple
      ? d.expiresAt
        ? `${chosenName ? 'Confirm' : 'Pick'} your package and sign online. Valid until ${escapeHtml(formatDateSast(d.expiresAt))}.`
        : `${chosenName ? 'Confirm' : 'Pick'} your package and sign online.`
      : d.expiresAt
        ? `Review your proposal and sign online. Valid until ${escapeHtml(formatDateSast(d.expiresAt))}.`
        : 'Review your proposal and sign online.';
  // One label on every proposal email: calculator, staff and renewal, one
  // package or several (Zjak 2026-12-06); "Accept and sign", the sign step's
  // own words (Zjak 2026-12-12).
  const buttonLabel = 'Accept and sign';
  // Staff's personal note, in quotes and signed (PR 4). Line breaks kept.
  const note =
    staff && d.personalNote
      ? `<div style="margin:0 0 24px;padding:12px 16px;border-left:3px solid #e5e7eb;font-size:14px;line-height:1.6;color:#1f2937;">
        &ldquo;${escapeHtml(d.personalNote).replace(/\r?\n/g, '<br>')}&rdquo;
        <div style="margin-top:6px;font-size:13px;color:#6b7280;">&mdash; ${escapeHtml(d.noteFrom ?? '')}</div>
      </div>`
      : '';
  // A review or legacy client states the fee's start date (a 1st, 004); it
  // rolls to the 1st after signing when signed on or after it (sign_proposal).
  const effectiveFrom = d.effectiveFrom ? new Date(`${String(d.effectiveFrom).slice(0, 10)}T00:00:00Z`) : null;
  const firstPaymentLine = startDay
    ? `Your new fee starts on <strong>${escapeHtml(longDay(startDay))}</strong>. Until then, your current plan and fee stay as they are.`
    : effectiveFrom && effectiveFrom > firstOfNextMonthSast(d.firstDebitFrom)
      ? `Your fee starts on <strong>${effectiveFrom.toLocaleDateString('en-ZA', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        })}</strong> if you sign before then; your first payment is due that day.`
      : `Your first payment is due on the 1st of the month after you sign: <strong>${firstDebitDate}</strong> if you sign in ${signingMonth}.`;
  return clientShell(`${brand()}
      ${reference(d.refNumber)}
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#111827;">Hi ${escapeHtml(d.firstName)}, here&rsquo;s your ${renewal ? 'updated plan' : 'proposal'}</h1>
      <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#4b5563;">
        ${intro}
      </p>
      ${note}
      ${table}
      ${
        builtRenewal
          ? `<p style="margin:16px 0 0;font-size:14px;line-height:1.6;color:#1f2937;">${signByText(d.expiresAt, startDay)}</p>
      <p style="margin:12px 0 0;font-size:14px;line-height:1.6;color:#1f2937;">Want to change something, or not ready to sign? Reply to this email and we&rsquo;ll talk it through.</p>`
          : `<p style="margin:12px 0 0;font-size:13px;line-height:1.6;color:#4b5563;">${firstPaymentLine}</p>
      <p style="margin:20px 0 0;font-size:14px;line-height:1.6;color:#1f2937;">${validity}</p>`
      }
      ${button(d.proposalUrl, buttonLabel)}
      <p style="margin:0 0 4px;font-size:12px;color:#6b7280;text-align:center;">Billed monthly in advance · cancel any time with 30 days&rsquo; notice</p>
      ${signOff()}`);
}

// The "Proposal emailed" subject; a renewal reads "Your updated Capucor plan"
// (PR 5). The Worker and the retry runner both use it.
export function createdClientSubject(refNumber, renewal = false) {
  if (renewal) return refNumber ? `Your updated Capucor plan (${refNumber})` : 'Your updated Capucor plan';
  return refNumber ? `Your Capucor proposal (${refNumber}) is ready` : 'Your Capucor proposal is ready';
}

// The renewal reminders (PR 5, wording approved by Zjak 2026-12-01): short, no
// price table, one button back to the proposal. Day 14 gives no pause date
// this round (Zjak 2026-12-29): he phones anyone who hasn't answered. The Worker's cron and the retry runner both build them here.
// p: the proposal row (first_name, business_name, ref_number, email, token,
//    sent_at, effective_from, expires_at).
export function renewalReminderSubject(stage, refNumber) {
  const what = stage === 'day14' ? 'Second reminder: your updated Capucor plan' : 'Reminder: your updated Capucor plan';
  return refNumber ? `${what} (${refNumber})` : what;
}

export function renderRenewalReminderEmail(stage, p, proposalUrl) {
  const business = `<strong>${escapeHtml(p.business_name)}</strong>`;
  const validUntil = p.expires_at ? escapeHtml(formatDateSast(p.expires_at)) : null;
  const startDay = p.effective_from ? String(p.effective_from).slice(0, 10) : null;
  const para = 'margin:0 0 12px;font-size:14px;line-height:1.6;color:#4b5563;';
  let heading;
  let body;
  if (stage === 'day14') {
    heading = `Hi ${escapeHtml(p.first_name)}, please review and sign your updated plan`;
    body = `<p style="${para}">Your updated plan for ${business}${validUntil ? ` is valid until ${validUntil}` : ' is waiting for you'}. If something doesn&rsquo;t suit you, reply to this email and we&rsquo;ll talk it through.</p>`;
  } else {
    const sentOn = p.sent_at
      ? new Date(`${saDay(p.sent_at)}T00:00:00Z`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', timeZone: 'UTC' })
      : null;
    heading = `Hi ${escapeHtml(p.first_name)}, your updated plan is waiting`;
    body = `<p style="${para}">We sent your updated plan for ${business}${sentOn ? ` on ${escapeHtml(sentOn)}` : ''}. ${signByText(p.expires_at, startDay)} Reviewing and signing takes about 2 minutes.</p>${
      validUntil && !startDay ? `\n      <p style="${para}">Valid until ${validUntil}.</p>` : ''
    }`;
  }
  return clientShell(`${brand()}
      ${reference(p.ref_number)}
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#111827;">${heading}</h1>
      ${body}
      ${button(proposalUrl, 'Accept and sign')}
      ${signOff()}`);
}

export function buildRenewalReminderMessage(stage, p, proposalUrl) {
  return {
    from: EMAIL_SENDER,
    replyTo: EMAIL_REPLY_TO,
    to: p.email,
    subject: renewalReminderSubject(stage, p.ref_number),
    html: renderRenewalReminderEmail(stage, p, proposalUrl),
  };
}

// d: refNumber, fullName, businessName, email, clientDeliveryStatus,
//    options [{ tierName, monthlyZAR, preselected }], lineItems,
//    totalChargeZAR, proposalUrl (and tierName for a row without options).
export function renderCreatedProposalOwnerText(d) {
  const options = Array.isArray(d.options) ? d.options : [];
  // Sent with nothing pre-selected (build-a-plan E4, Zjak 2026-12-02): every
  // package on one line, no package lines or total until the client signs.
  const open = options.length > 1 && !options.some((o) => o.preselected);
  const chosen = options.find((o) => o.preselected) ?? options[0];
  const others = options.filter((o) => o !== chosen);
  const staff = d.staffIssued === true;
  const why = staff
    ? [chosen?.current && 'current package', chosen?.recommended && 'recommended'].filter(Boolean).join(', ') ||
      'pre-selected'
    : 'their choice';
  const packageLines = open
    ? [
        `Packages (the client chooses when signing): ${options
          .map((o) => `${o.tierName}${o.recommended ? ' (recommended)' : ''} ${formatZAR(o.monthlyZAR)}`)
          .join(', ')}`,
      ]
    : chosen
    ? [
        `Package: ${chosen.tierName}${others.length ? ` (${why})` : ''}, ${formatZAR(chosen.monthlyZAR)} a month`,
        ...(others.length
          ? [
              `+${others.length} other option${others.length === 1 ? '' : 's'}: ${others
                .map((o) => `${o.tierName} ${formatZAR(o.monthlyZAR)}`)
                .join(', ')}`,
            ]
          : []),
      ]
    : [`Package: ${d.tierName}`];
  return [
    d.renewal === true
      ? 'You sent a renewal from internal.capucor.com.'
      : staff
        ? 'You sent a proposal from internal.capucor.com.'
        : 'A new proposal was generated from the pricing calculator.',
    '',
    `Reference: ${d.refNumber ?? '(pending)'}`,
    `Name: ${d.fullName}`,
    `Business: ${d.businessName}`,
    `Email: ${d.email}`,
    ...(d.renewal === true && typeof d.previousMonthlyZAR === 'number'
      ? [`Current fee: ${formatZAR(d.previousMonthlyZAR)} a month`]
      : []),
    ...(d.renewal === true && d.effectiveFrom ? [`New fee starts: ${longDay(String(d.effectiveFrom))}`] : []),
    ...packageLines,
    `Client email: ${d.clientDeliveryStatus}`,
    ...(open
      ? []
      : [
          ...d.lineItems.map((line) => `  · ${line.name}${line.label ? ` (${line.label})` : ''}: ${formatZAR(line.price)}`),
          '',
          `Total monthly charge: ${formatZAR(d.totalChargeZAR)}`,
        ]),
    ...(staff && d.personalNote ? ['', 'Your note:', d.personalNote] : []),
    '',
    `Proposal link: ${d.proposalUrl}`,
  ].join('\n');
}

// The four "what happens next" steps after signing, worded by Zjak
// (proposal-journey §5, 2026-11-30). Shared by the signed page (SignedMoment)
// and the signed email, so the two never disagree. Payment is by EFT until
// debit orders are rolled out (Zjak, 2026-11-30). Step 2: the client books
// the onboarding call themself (proposal steps item 7, copy approved by Zjak
// 2026-12-12); the page shows it as the booking card, the email as a button.
export const SIGNED_NEXT_STEPS = [
  'Your signed copy is in your inbox.',
  'Book your onboarding call with Zjak at a time that suits you: 30 minutes, online.',
  'Before that call, gather what’s on the onboarding checklist.',
  'We send your first invoice, payable by EFT.',
];

// A signed renewal (kind 'review'): the client is already with us, so no
// onboarding steps and no checklist button; the new fee and its start date
// instead (PR 6 live test F5, wording approved by Zjak 2026-12-01). Shared by
// the signed page and the signed email.
export function renewalSignedSteps(monthlyZAR, effectiveFrom) {
  const fee =
    monthlyZAR === null || monthlyZAR === undefined
      ? 'Your new fee'
      : `Your new fee of ${formatZAR(Number(monthlyZAR))} a month`;
  const start = effectiveFrom ? `starts on ${longDay(String(effectiveFrom))}` : 'starts from your next billing month';
  return [
    'Your signed copy is in your inbox.',
    `${fee} ${start}. Until then your current plan continues.`,
    'From then we invoice you every month, payable by EFT. Any discount we’ve agreed with you in writing still applies.',
  ];
}

// After a renewal's steps, in place of the checklist button (PR 6 N1, Zjak
// 2026-12-01): an existing client has nothing left to do.
export const RENEWAL_SIGNED_CLOSING = 'There’s nothing else you need to do.';

function isRenewalRow(p) {
  return p.kind === 'review';
}

// Step 1 on the signed page until the signed email is accepted.
export const SIGNED_COPY_ON_ITS_WAY = 'Your signed copy is on its way to your inbox.';

// The safeguard that replaces the confirm email (Zjak, 2026-11-30): anyone who
// did not sign can say so, and staff void it on internal.capucor.com.
export const SIGNED_NOT_YOU_EMAIL = 'Didn’t sign this? Reply to this email and we’ll cancel it.';
export const SIGNED_NOT_YOU_PAGE = 'Didn’t sign this? Reply to the signed email and we’ll cancel it.';

export function renderSignedClientEmail(d) {
  // Step 1 says where the copy is: attached here, or on request when the
  // archived PDF could not be read for this send.
  const steps = [
    d.pdfAttached
      ? 'Your signed copy is attached to this email.'
      : 'Reply to this email and we’ll send you your signed copy.',
    ...(d.renewalSteps ?? SIGNED_NEXT_STEPS).slice(1),
  ];
  // The reference line matches the proposal email's (F11), so the client can
  // pair the two.
  return clientShell(`${brand()}
      ${reference(d.refNumber)}
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#111827;">That&rsquo;s signed, ${escapeHtml(d.firstName)}</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#4b5563;">We&rsquo;ve recorded your acceptance of the Capucor proposal for <strong>${escapeHtml(d.businessName)}</strong> on ${escapeHtml(formatSast(d.signedAt))} (SAST).</p>${
        d.tierName && d.monthlyZAR !== undefined && d.monthlyZAR !== null
          ? `
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#4b5563;">Your package: <strong>${escapeHtml(d.tierName)}</strong>, ${formatZAR(d.monthlyZAR)} a month.</p>`
          : ''
      }
      <p style="margin:0 0 8px;font-size:14px;line-height:1.6;color:#111827;font-weight:600;">What happens next</p>
      <ol style="margin:0 0 20px;padding-left:20px;font-size:14px;line-height:1.7;color:#4b5563;">
        ${steps.map((step) => `<li style="margin:0 0 6px;">${escapeHtml(step)}</li>`).join('')}
      </ol>
      ${
        d.renewalSteps
          ? `<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#111827;font-weight:600;">${escapeHtml(RENEWAL_SIGNED_CLOSING)}</p>`
          : `${button(ONBOARDING_BOOKING_URL, 'Book your onboarding call')}
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;text-align:center;"><a href="${ONBOARDING_CHECKLIST_URL}" style="color:${BRAND_NAVY};">Start gathering what we&rsquo;ll need</a></p>`
      }
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#4b5563;">Questions in the meantime? Just reply to this email.</p>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#4b5563;">Kind regards,<br /><strong style="color:${BRAND_NAVY};">Capucor Team</strong></p>
      <p style="margin:0;font-size:13px;line-height:1.6;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:16px;">${escapeHtml(SIGNED_NOT_YOU_EMAIL)}</p>`);
}

function ownerShell(content) {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /></head>
<body style="margin:0;background:#f4f4f5;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1f2937;">
  <div style="max-width:560px;margin:0 auto;padding:32px 20px;">
    <div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:28px;">${content}
    </div>
  </div>
</body>
</html>`;
}

function ownerDetails(d) {
  return `<table style="width:100%;border-collapse:collapse;font-size:14px;color:#1f2937;">
        ${d.refNumber ? `<tr><td style="padding:4px 0;color:#6b7280;">Reference</td><td style="padding:4px 0;text-align:right;">${escapeHtml(d.refNumber)}</td></tr>` : ''}
        <tr><td style="padding:4px 0;color:#6b7280;">Business</td><td style="padding:4px 0;text-align:right;">${escapeHtml(d.businessName)}</td></tr>
        <tr><td style="padding:4px 0;color:#6b7280;">Signed by</td><td style="padding:4px 0;text-align:right;">${escapeHtml(d.fullName)}</td></tr>
        <tr><td style="padding:4px 0;color:#6b7280;">Email</td><td style="padding:4px 0;text-align:right;">${escapeHtml(d.email)}</td></tr>
        <tr><td style="padding:4px 0;color:#6b7280;">When</td><td style="padding:4px 0;text-align:right;">${escapeHtml(formatSast(d.signedAt))}</td></tr>${
          d.tierName
            ? `
        <tr><td style="padding:4px 0;color:#6b7280;">Package</td><td style="padding:4px 0;text-align:right;">${escapeHtml(d.tierName)}</td></tr>`
            : ''
        }${
          d.monthlyZAR !== undefined && d.monthlyZAR !== null
            ? `
        <tr><td style="padding:4px 0;color:#6b7280;">Monthly</td><td style="padding:4px 0;text-align:right;">${formatZAR(d.monthlyZAR)}</td></tr>`
            : ''
        }${
          d.extras && d.extras.length
            ? `
        <tr><td style="padding:4px 0;color:#6b7280;">Extras</td><td style="padding:4px 0;text-align:right;">${escapeHtml(d.extras.join(', '))}</td></tr>`
            : ''
        }${
          d.renewal && typeof d.previousMonthlyZAR === 'number'
            ? `
        <tr><td style="padding:4px 0;color:#6b7280;">Was</td><td style="padding:4px 0;text-align:right;">${formatZAR(d.previousMonthlyZAR)}</td></tr>`
            : ''
        }${
          d.renewal && d.effectiveFrom
            ? `
        <tr><td style="padding:4px 0;color:#6b7280;">New fee from</td><td style="padding:4px 0;text-align:right;">${escapeHtml(longDay(String(d.effectiveFrom)))}</td></tr>`
            : ''
        }
      </table>`;
}

// A signed renewal (PR 6 live test F6, spec §4 "states the fee change for
// billing", wording approved by Zjak 2026-12-01): update the existing invoice.
function renewalOwnerSteps(d) {
  const to = d.monthlyZAR !== undefined && d.monthlyZAR !== null ? `${formatZAR(d.monthlyZAR)} a month` : 'the new fee';
  const from = typeof d.previousMonthlyZAR === 'number' ? `from ${formatZAR(d.previousMonthlyZAR)} ` : '';
  const when = d.effectiveFrom ? `, from ${longDay(String(d.effectiveFrom))}` : '';
  return `<ol style="margin:0 0 20px;padding-left:18px;font-size:14px;line-height:1.7;color:#1f2937;">
        <li>Update the recurring invoice in Xero ${escapeHtml(from)}to ${escapeHtml(to)}, less any discount you&rsquo;ve agreed in writing${escapeHtml(when)}.</li>
        ${d.invoicingOpen ? INVOICING_STEP : ''}<li>If the client says they didn&rsquo;t sign, void it on internal.capucor.com.</li>
      </ol>`;
}

export function renderSignedOwnerEmail(d) {
  if (d.renewal) {
    return ownerShell(`
      <h1 style="margin:0 0 8px;font-size:18px;color:#111827;">Renewal signed</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#4b5563;">${escapeHtml(d.businessName)} has signed their renewal. To update billing:</p>
      ${renewalOwnerSteps(d)}
      ${ownerDetails(d)}
      ${
        d.pdfUrl
          ? button(d.pdfUrl, 'Open the signed PDF in Drive', true)
          : '<p style="margin:16px 0 0;font-size:13px;color:#b02a37;">The signed PDF is not in Drive. Check this proposal&rsquo;s row in proposal_fulfilment.</p>'
      }`);
  }
  return ownerShell(`
      <h1 style="margin:0 0 8px;font-size:18px;color:#111827;">Proposal signed</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#4b5563;">${escapeHtml(d.businessName)} has signed. The signature is recorded and the proposal is marked signed. To start billing:</p>
      <ol style="margin:0 0 20px;padding-left:18px;font-size:14px;line-height:1.7;color:#1f2937;">
        <li>Create the Xero contact for ${escapeHtml(d.businessName)} and set up the recurring invoice.</li>
        <li>Send the first invoice, payable by EFT.</li>
        ${
          d.invoicingOpen ? INVOICING_STEP : ''
        }<li>After onboarding has checked CIPC and the signer&rsquo;s identity, mark the plan verified on internal.capucor.com. If the client says they didn&rsquo;t sign, void it there.</li>
      </ol>
      ${ownerDetails(d)}
      ${
        d.pdfUrl
          ? button(d.pdfUrl, 'Open the signed PDF in Drive', true)
          : '<p style="margin:16px 0 0;font-size:13px;color:#b02a37;">The signed PDF is not in Drive. Check this proposal&rsquo;s row in proposal_fulfilment.</p>'
      }`);
}

// ── Signed-proposal fulfilment emails ───────────────────────────────────────
// Built here rather than in their callers so that the Worker's first attempt
// (src/lib/portal/fulfilment.ts) and the retry runner build the SAME request
// for the same idempotency key. `p` is a proposals row: id, email, first_name,
// last_name, business_name, ref_number, signed_at, proposal_pdf_drive_id, and
// the package signed (tier_slug, addons, total_charge_zar: sign_proposal writes
// the chosen option to these columns). A caller without them (an older row
// shape) gets no package line.

// The package line on both signed emails (proposal-journey PR 3, Zjak
// 2026-12-01): name, monthly fee and paid extras, from the signed row.
// True only for a package with Xero included (v 2) whose invoicing is still to
// be agreed. Older packages settled it before signing, some at a fee.
function invoicingOpen(options) {
  const built = Array.isArray(options) ? options[0]?.built : undefined;
  return built?.v === 2 && built.accounting?.xeroInvoicing === null;
}

const INVOICING_STEP =
  '<li>Ask if they&rsquo;ll send customer invoices from Xero, and about how many a month. Agree whether we match the payments, confirm it by email and note it in the Client manual. Then choose the smallest Xero plan that does the work. It&rsquo;s in the fee.</li>\n        ';

function signedPackage(p) {
  if (!p.tier_slug) return {};
  const addons = Array.isArray(p.addons) ? p.addons.filter((t) => typeof t === 'string') : [];
  return {
    tierName: tierDisplayName(p.tier_slug),
    monthlyZAR:
      p.total_charge_zar === undefined || p.total_charge_zar === null ? null : Number(p.total_charge_zar),
    extras: addonSummary(addons, p.tier_slug),
    invoicingOpen: invoicingOpen(p.options),
  };
}

export const SIGNED_CLIENT_EVENT = 'proposal.signed_client';
export const SIGNED_OWNER_EVENT = 'proposal.signed_owner';

// Sent to Zjak when the signed client email went out without its PDF (B9,
// 2026-12-29). Its own email, so it never changes the owner email's content
// between the first send and a retry.
export const SIGNED_PDF_MISSING_EVENT = 'proposal.signed_pdf_missing_owner';

export function signedPdfMissingIdempotencyKey(proposalId) {
  return `capucor_web_proposal_signed_pdf_missing_owner_${proposalId}`;
}

export function buildSignedPdfMissingMessage(p, ownerEmail) {
  const ref = p.ref_number ? ` (${p.ref_number})` : '';
  return {
    from: WEBSITE_SENDER,
    to: ownerEmail,
    subject: `Send the signed PDF by hand: ${p.business_name}${ref}`,
    text: [
      `${p.business_name} signed, but their confirmation email went out without the signed PDF.`,
      '',
      'The email asks them to reply for their copy. Please send it to them from Drive.',
      '',
      `Reference: ${p.ref_number ?? '(none)'}`,
      `Client email: ${p.email}`,
    ].join('\n'),
  };
}

export function signedClientIdempotencyKey(proposalId) {
  return `capucor_web_proposal_signed_client_${proposalId}`;
}

export function signedOwnerIdempotencyKey(proposalId) {
  return `capucor_web_proposal_signed_owner_${proposalId}`;
}

export function driveFileUrl(fileId) {
  return `https://drive.google.com/file/d/${fileId}/view`;
}

// Absolute and fixed rather than from NEXT_PUBLIC_MARKETING_URL: the Worker and
// the runner must build the same body, and their environments can differ.
export const ONBOARDING_CHECKLIST_URL = 'https://capucor.com/resources/onboarding-checklist';

// The onboarding call a new client books after signing (proposal steps item
// 7, Zjak 2026-12-12): Zjak's Google Calendar booking page "Onboarding call"
// (30 min, Google Meet). A link that opens in a new tab, never a frame, so no
// new host reaches the CSP or the privacy page (Zjak 2026-12-12). Read by the
// signed page and both signed-email senders (the Worker and the retry runner).
// For now the fit-call booking page (siteConfig.links.booking's default; Zjak
// 2026-12-12) until the "Onboarding call" schedule exists: then swap the link.
export const ONBOARDING_BOOKING_URL = 'https://calendar.app.google/ixopmxLuGgNH5Lkk8';

export function signedProposalPdfFilename(refNumber) {
  return refNumber ? `Capucor proposal ${refNumber}.pdf` : 'Capucor proposal.pdf';
}

/**
 * The client's "That's signed" email. `pdfBase64` is the signed PDF archived in
 * Drive, read back through the Apps Script bridge by both senders, or null when
 * it could not be read: the email then goes without it rather than waiting.
 * The attachment carries only the fields Resend SDK 6.x sends (content,
 * filename), and `content` stays a base64 string: a Buffer would serialise as
 * a byte array.
 */
// The signed client subject carries the reference (PR 6 live test F7, Zjak
// 2026-12-01), so separate signings don't thread together in the inbox.
export function signedClientSubject(refNumber, renewal = false) {
  const base = renewal ? 'Your updated Capucor plan is signed' : 'Your Capucor proposal is signed';
  return refNumber ? `${base} (${refNumber})` : base;
}

export function buildSignedClientMessage(p, pdfBase64 = null) {
  const renewal = isRenewalRow(p);
  const pkg = signedPackage(p);
  const message = {
    from: EMAIL_SENDER,
    replyTo: EMAIL_REPLY_TO,
    to: p.email,
    subject: signedClientSubject(p.ref_number, renewal),
    html: renderSignedClientEmail({
      firstName: p.first_name,
      businessName: p.business_name,
      refNumber: p.ref_number,
      signedAt: p.signed_at,
      pdfAttached: Boolean(pdfBase64),
      ...pkg,
      ...(renewal && { renewalSteps: renewalSignedSteps(pkg.monthlyZAR, p.effective_from) }),
    }),
  };
  if (pdfBase64) {
    message.attachments = [
      { content: pdfBase64, filename: signedProposalPdfFilename(p.ref_number) },
    ];
  }
  return message;
}

export function buildSignedOwnerMessage(p, ownerEmail) {
  const renewal = isRenewalRow(p);
  const ref = p.ref_number ? ` (${p.ref_number})` : '';
  return {
    from: WEBSITE_SENDER,
    to: ownerEmail,
    subject: renewal
      ? `Renewal signed: ${p.business_name}${ref}, update billing`
      : `Signed: ${p.business_name}${ref}, set up billing`,
    html: renderSignedOwnerEmail({
      // The name actually signed (PR 6 live test: the contact name was shown).
      fullName: p.signature_name || `${p.first_name} ${p.last_name}`.trim(),
      businessName: p.business_name,
      email: p.email,
      refNumber: p.ref_number,
      signedAt: p.signed_at,
      pdfUrl: p.proposal_pdf_drive_id ? driveFileUrl(p.proposal_pdf_drive_id) : null,
      ...signedPackage(p),
      ...(renewal && {
        renewal: true,
        previousMonthlyZAR:
          p.previous_monthly_zar === undefined || p.previous_monthly_zar === null ? null : Number(p.previous_monthly_zar),
        effectiveFrom: p.effective_from ?? null,
      }),
    }),
  };
}
