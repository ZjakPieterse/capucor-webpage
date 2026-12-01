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

// The "Proposal emailed" client email (proposal-journey PR 3, copy approved by
// Zjak 2026-12-01). An options proposal lists every package with its monthly
// fee, the visitor's own marked; a single-package proposal (payroll only)
// keeps its line-by-line breakdown. Then the validity date as body text
// directly above the one button, "Choose and sign" (F5, F8).
// d: firstName, businessName, refNumber, proposalUrl, firstDebitFrom,
//    expiresAt, options [{ tierName, monthlyZAR, preselected }],
//    lineItems + totalChargeZAR (the pre-selected package), extrasIncluded,
//    tierName (a row sent before options).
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
  const cell = 'padding:8px 0;color:#1f2937;font-size:14px;';
  const priceCell = `${cell}text-align:right;white-space:nowrap;`;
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
  const table = multiple
    ? `<table style="width:100%;border-collapse:collapse;margin:0 0 8px;">${options
        .map(
          (o) => `
        <tr>
          <td style="${cell}${o.preselected ? 'font-weight:700;' : ''}">${escapeHtml(o.tierName)}${marker(o)}</td>
          <td style="${priceCell}${o.preselected ? 'font-weight:700;' : ''}">${formatZAR(o.monthlyZAR)} a month</td>
        </tr>`,
        )
        .join('')}
      </table>${
        d.extrasIncluded
          ? `\n      <p style="margin:0 0 8px;font-size:13px;color:#6b7280;">Prices include the extras ${
              staff ? 'we discussed' : 'you chose'
            }.</p>`
          : ''
      }`
    : `<table style="width:100%;border-collapse:collapse;margin:0 0 8px;">${d.lineItems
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
      </table>`;
  const count = options.length === 3 ? 'three' : 'two';
  const intro = staff
    ? multiple
      ? `Thanks for speaking with us. Here is your proposal for <strong>${escapeHtml(d.businessName)}</strong>:
        we&rsquo;ve priced ${count} packages for your business. Choose the one that suits you, add any extras and
        sign online. There&rsquo;s no payment to get started.`
      : `Thanks for speaking with us. Here is your proposal for <strong>${escapeHtml(d.businessName)}</strong>:
        a summary of your ${escapeHtml(options[0]?.tierName ?? d.tierName ?? '')} package is below. Open your proposal
        to review the full details and sign online. There&rsquo;s no payment to get started.`
    : multiple
    ? `Thanks for building a subscription for <strong>${escapeHtml(d.businessName)}</strong>. We&rsquo;ve priced
        ${count} packages for your answers. Choose the one that suits you, add any extras and
        sign online. There&rsquo;s no payment to get started.`
    : `Thanks for building a subscription for <strong>${escapeHtml(d.businessName)}</strong>. Below is a summary
        of your ${escapeHtml(options[0]?.tierName ?? d.tierName ?? '')} package. Open your proposal to review the full details and
        sign online. There&rsquo;s no payment to get started.`;
  const validity = d.expiresAt
    ? `Pick your package and sign online. Valid until ${escapeHtml(formatDateSast(d.expiresAt))}.`
    : 'Pick your package and sign online.';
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
  const firstPaymentLine =
    effectiveFrom && effectiveFrom > firstOfNextMonthSast(d.firstDebitFrom)
      ? `Your fee starts on <strong>${effectiveFrom.toLocaleDateString('en-ZA', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        })}</strong> if you sign before then; your first payment is due that day.`
      : `Your first payment is due on the 1st of the month after you sign: <strong>${firstDebitDate}</strong> if you sign in ${signingMonth}.`;
  return clientShell(`${brand()}
      ${reference(d.refNumber)}
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#111827;">Hi ${escapeHtml(d.firstName)}, here&rsquo;s your proposal</h1>
      <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#4b5563;">
        ${intro}
      </p>
      ${note}
      ${table}
      <p style="margin:12px 0 0;font-size:13px;line-height:1.6;color:#4b5563;">${firstPaymentLine}</p>
      <p style="margin:20px 0 0;font-size:14px;line-height:1.6;color:#1f2937;">${validity}</p>
      ${button(d.proposalUrl, 'Choose and sign')}
      <p style="margin:0 0 4px;font-size:12px;color:#6b7280;text-align:center;">Billed monthly in advance · cancel any time with 30 days&rsquo; notice</p>
      ${signOff()}`);
}

// d: refNumber, fullName, businessName, email, clientDeliveryStatus,
//    options [{ tierName, monthlyZAR, preselected }], lineItems,
//    totalChargeZAR, proposalUrl (and tierName for a row without options).
export function renderCreatedProposalOwnerText(d) {
  const options = Array.isArray(d.options) ? d.options : [];
  const chosen = options.find((o) => o.preselected) ?? options[0];
  const others = options.filter((o) => o !== chosen);
  const staff = d.staffIssued === true;
  const why = staff
    ? [chosen?.current && 'current package', chosen?.recommended && 'recommended'].filter(Boolean).join(', ') ||
      'pre-selected'
    : 'their choice';
  const packageLines = chosen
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
    staff
      ? 'You sent a proposal from internal.capucor.com.'
      : 'A new proposal was generated from the pricing calculator.',
    '',
    `Reference: ${d.refNumber ?? '(pending)'}`,
    `Name: ${d.fullName}`,
    `Business: ${d.businessName}`,
    `Email: ${d.email}`,
    ...packageLines,
    `Client email: ${d.clientDeliveryStatus}`,
    ...d.lineItems.map((line) => `  · ${line.name}${line.label ? ` (${line.label})` : ''}: ${formatZAR(line.price)}`),
    '',
    `Total monthly charge: ${formatZAR(d.totalChargeZAR)}`,
    ...(staff && d.personalNote ? ['', 'Your note:', d.personalNote] : []),
    '',
    `Proposal link: ${d.proposalUrl}`,
  ].join('\n');
}

// The four "what happens next" steps after signing, worded by Zjak
// (proposal-journey §5, 2026-11-30). Shared by the signed page (SignedMoment)
// and the signed email, so the two never disagree. Payment is by EFT until
// debit orders are rolled out (Zjak, 2026-11-30).
export const SIGNED_NEXT_STEPS = [
  'Your signed copy is in your inbox.',
  'Within 2 business days we email you from team@capucor.com to welcome you and book a short onboarding call.',
  'Before that call, gather what’s on the onboarding checklist.',
  'We send your first invoice, payable by EFT.',
];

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
    ...SIGNED_NEXT_STEPS.slice(1),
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
      ${button(ONBOARDING_CHECKLIST_URL, 'Start gathering what we&rsquo;ll need')}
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
        }
      </table>`;
}

export function renderSignedOwnerEmail(d) {
  return ownerShell(`
      <h1 style="margin:0 0 8px;font-size:18px;color:#111827;">Proposal signed</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#4b5563;">${escapeHtml(d.businessName)} has signed. The signature is recorded and the proposal is marked signed. To start billing:</p>
      <ol style="margin:0 0 20px;padding-left:18px;font-size:14px;line-height:1.7;color:#1f2937;">
        <li>Create the Xero contact for ${escapeHtml(d.businessName)} and set up the recurring invoice.</li>
        <li>Send the first invoice, payable by EFT.</li>
        <li>After onboarding has checked CIPC and the signer&rsquo;s identity, mark the plan verified on internal.capucor.com. If the client says they didn&rsquo;t sign, void it there.</li>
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
function signedPackage(p) {
  if (!p.tier_slug) return {};
  const addons = Array.isArray(p.addons) ? p.addons.filter((t) => typeof t === 'string') : [];
  return {
    tierName: tierDisplayName(p.tier_slug),
    monthlyZAR:
      p.total_charge_zar === undefined || p.total_charge_zar === null ? null : Number(p.total_charge_zar),
    extras: addonSummary(addons, p.tier_slug),
  };
}

export const SIGNED_CLIENT_EVENT = 'proposal.signed_client';
export const SIGNED_OWNER_EVENT = 'proposal.signed_owner';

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
export function buildSignedClientMessage(p, pdfBase64 = null) {
  const message = {
    from: EMAIL_SENDER,
    replyTo: EMAIL_REPLY_TO,
    to: p.email,
    subject: 'Your Capucor proposal is signed',
    html: renderSignedClientEmail({
      firstName: p.first_name,
      businessName: p.business_name,
      refNumber: p.ref_number,
      signedAt: p.signed_at,
      pdfAttached: Boolean(pdfBase64),
      ...signedPackage(p),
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
  return {
    from: WEBSITE_SENDER,
    to: ownerEmail,
    subject: `Signed: ${p.business_name}${p.ref_number ? ` (${p.ref_number})` : ''}, set up billing`,
    html: renderSignedOwnerEmail({
      fullName: `${p.first_name} ${p.last_name}`.trim(),
      businessName: p.business_name,
      email: p.email,
      refNumber: p.ref_number,
      signedAt: p.signed_at,
      pdfUrl: p.proposal_pdf_drive_id ? driveFileUrl(p.proposal_pdf_drive_id) : null,
      ...signedPackage(p),
    }),
  };
}
