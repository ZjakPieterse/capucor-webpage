'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Field, Section, monthFmt, selectClass } from '@/components/internal/formParts';
import { ProposalDocument } from '@/components/proposal/ProposalDocument';
import { letterParagraphs } from '@/components/proposal/ProposalLetter';
import { tierDisplayName } from '@/config/tiers';
import { BUILT_RENEWAL_SENDING } from '@/config/renewalSending';
import type { LegalForm } from '@/lib/builtPackageWording';
import { proposalContent } from '@/lib/proposalContent';
import { optionLineItems, optionMonthly, type BuiltOption } from '@/lib/proposalOptions';
import { extrasOffered } from '@/lib/proposalThread';
import { firstPaymentDue, formatZAR } from '@/lib/utils';

const NOTE_MAX = 600;
const dayFmt = new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Johannesburg' });

const FORMS: [LegalForm, string][] = [
  ['company', 'Company, (Pty) Ltd'],
  ['close-corporation', 'Close corporation'],
  ['trust', 'Trust'],
  ['partnership', 'Partnership'],
  ['sole-proprietor', 'Sole proprietor'],
  ['other', 'Other'],
];

interface Preview {
  fingerprint: string;
  subject: string;
  html: string;
  to: string;
  sentAt: string;
  expiresAt: string;
  effectiveFrom: string | null;
  open: { id: string; refNumber: string | null } | null;
  option: BuiltOption;
}

interface Sent {
  refNumber: string | null;
  deliveryStatus: 'accepted' | 'pending';
  expiresAt: string;
  withdrawn: boolean;
}

/** The answers above: the business and the option in use; for a renewal, today's fee and the start date too. */
export type RenewalAnswers = {
  kind: 'review' | 'new';
  businessName: string;
  currentMonthlyZar?: number;
  effectiveFrom?: string;
  accounting: Record<string, unknown> | null;
  payroll: Record<string, unknown> | null;
  prioritySupport: boolean;
  kpiPulse: boolean;
  personalTaxPeople: number;
};

// "Use this option", then preview, then send (new pricing model, Build 1). The
// preview belongs to the exact answers it was made from: change anything, above
// or here, and Send is gone until you preview again.
export function BuiltRenewalSend({ answers, optionLabel }: { answers: RenewalAnswers; optionLabel: string }) {
  const isNew = answers.kind === 'new';
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [legalForm, setLegalForm] = useState<LegalForm | ''>('');
  const [legalName, setLegalName] = useState('');
  const [engagementRef, setEngagementRef] = useState('');
  const [note, setNote] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewed, setPreviewed] = useState<{ body: string; data: Preview } | null>(null);
  const [withdraw, setWithdraw] = useState(false);
  const [sent, setSent] = useState<(Sent & { to: string }) | null>(null);

  const answersNow = {
    ...answers,
    firstName,
    lastName,
    email,
    legalForm: legalForm || undefined,
    legalName,
    ...(!isNew && { engagementRef }),
    ...(note.trim() && { personalNote: note.trim() }),
  };
  const body = JSON.stringify(answersNow);
  const preview = previewed?.body === body ? previewed.data : null;

  async function post(path: string, payload: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? 'Something went wrong. Try again.');
      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
      return null;
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div role="status" className="space-y-4 rounded-xl border border-border p-6">
        <h2 className="text-lg font-semibold">
          {isNew ? 'Proposal' : 'Renewal'} {sent.deliveryStatus === 'accepted' ? 'sent' : 'saved; the email is queued'}
        </h2>
        <p className="text-sm">
          {sent.refNumber ?? (isNew ? 'The proposal' : 'The renewal')} went to {sent.to}. It can be signed until {dayFmt.format(new Date(sent.expiresAt))}.
          {sent.deliveryStatus === 'pending' && ' The email provider did not confirm it yet; it is retried within the hour.'}
          {sent.withdrawn && ' The one that was already open has been withdrawn.'}
        </p>
        <Link href="/internal-tools" className="text-sm text-primary underline underline-offset-2">
          Plans in force
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Section n={5} title={`Send the ${optionLabel.toLowerCase()}`}>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setWithdraw(false);
            const data = await post('/api/internal-tools/renewals/preview', body);
            if (data) setPreviewed({ body, data: data as Preview });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="First name" htmlFor="s-first">
              <Input id="s-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={80} autoComplete="off" required />
            </Field>
            <Field label="Surname" htmlFor="s-last">
              <Input id="s-last" value={lastName} onChange={(e) => setLastName(e.target.value)} maxLength={80} autoComplete="off" required />
            </Field>
            <Field label="Email" htmlFor="s-email">
              <Input id="s-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="off" required />
            </Field>
            <Field label="Legal form" htmlFor="s-form">
              <select id="s-form" className={selectClass} value={legalForm} onChange={(e) => setLegalForm(e.target.value as LegalForm)} required>
                <option value="">Choose…</option>
                {FORMS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Full legal name"
              htmlFor="s-legal"
              hint={legalForm === 'sole-proprietor' ? 'The owner’s own full name.' : 'As registered, for the agreement.'}
            >
              <Input id="s-legal" value={legalName} onChange={(e) => setLegalName(e.target.value)} maxLength={160} autoComplete="off" required />
            </Field>
            {!isNew && (
              <Field label="Engagement letter" htmlFor="s-ref" hint="The reference of the letter this replaces.">
                <Input id="s-ref" value={engagementRef} onChange={(e) => setEngagementRef(e.target.value)} maxLength={120} autoComplete="off" required />
              </Field>
            )}
          </div>
          <Field label="Personal note (optional), signed by you" htmlFor="s-note" hint={`${note.length}/${NOTE_MAX}`}>
            <Textarea id="s-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={NOTE_MAX} rows={3} />
          </Field>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy}>
            {busy && !preview ? 'Building preview…' : preview ? 'Preview again' : 'Preview'}
          </Button>
        </form>
      </Section>

      {preview && (
        <PreviewPanel
          preview={preview}
          client={{ firstName, lastName, businessName: answers.businessName, note: note.trim() || null }}
          busy={busy}
          withdraw={withdraw}
          onWithdraw={setWithdraw}
          onSend={async () => {
            const data = await post(
              '/api/internal-tools/renewals/send',
              JSON.stringify({
                ...answersNow,
                fingerprint: preview.fingerprint,
                ...(preview.open && withdraw && { withdraw: preview.open.id }),
              }),
            );
            if (data) setSent({ ...(data as Sent), to: preview.to });
          }}
        />
      )}
    </div>
  );
}

function PreviewPanel({
  preview,
  client,
  busy,
  withdraw,
  onWithdraw,
  onSend,
}: {
  preview: Preview;
  client: { firstName: string; lastName: string; businessName: string; note: string | null };
  busy: boolean;
  withdraw: boolean;
  onWithdraw: (v: boolean) => void;
  onSend: () => void;
}) {
  const { option } = preview;
  // A new client's first payment is the 1st after they sign; a renewal starts on its own date.
  const start = preview.effectiveFrom ? monthFmt.format(new Date(`${preview.effectiveFrom}T00:00:00Z`)) : null;
  const firstPayment = start ?? monthFmt.format(firstPaymentDue());
  const letter = letterParagraphs({
    firstName: client.firstName,
    businessName: client.businessName,
    note: client.note,
    staffIssued: true,
    renewal: start ? { startDate: start } : null,
    built: { signBy: dayFmt.format(new Date(preview.expiresAt)), payrollOnly: option.built.accounting === null },
  });
  return (
    <section aria-label="Preview" className="space-y-6 rounded-xl border border-border p-4 sm:p-6">
      <div className="space-y-1 text-sm">
        <p>
          <span className="text-muted-foreground">To:</span> {preview.to}
        </p>
        <p>
          <span className="text-muted-foreground">Subject:</span> {preview.subject} (the reference is added when you send)
        </p>
        <p>
          <span className="text-muted-foreground">Sign by:</span> {dayFmt.format(new Date(preview.expiresAt))}, end of the day
          {' · '}
          <span className="text-muted-foreground">{start ? 'New fee starts:' : 'First payment, if signed this month:'}</span> {firstPayment}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">The email</h3>
          <iframe title="Email preview" srcDoc={preview.html} sandbox="" className="h-[640px] w-full rounded-lg border border-border bg-white" />
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">The proposal page</h3>
          <div className="h-[640px] space-y-6 overflow-y-auto rounded-lg border border-border p-4" tabIndex={0} role="region" aria-label="Proposal page preview">
            <div className="space-y-3 text-sm">
              <p className="font-semibold">Hi {client.firstName},</p>
              {letter.map((p, i) => (
                <p key={i} className="whitespace-pre-line">
                  {p}
                </p>
              ))}
            </div>
            <div className="space-y-1 text-sm">
              <p className="font-semibold">Extras they can switch on or off</p>
              <ul className="space-y-1">
                {extrasOffered(option).map((e) => {
                  const on = option.default_addons.find((t) => t.split(':')[0] === e.slug);
                  return (
                    <li key={e.slug}>
                      {e.name}: {on ? `on, ${formatZAR(option.addon_prices[on]!)}` : 'off'}
                    </li>
                  );
                })}
              </ul>
            </div>
            <ProposalDocument
              header={{
                ...client,
                refNumber: null,
                sentAt: preview.sentAt,
                expiresAt: preview.expiresAt,
                version: 1,
              }}
              tierName={tierDisplayName(option.tier_slug)}
              lines={optionLineItems(option, option.default_addons)}
              monthly={optionMonthly(option, option.default_addons)}
              content={proposalContent({ option, addons: option.default_addons, services: [], fairUsage: [], outOfScope: [] })}
              legalName={option.built.party.legalName}
              firstPayment={{ date: firstPayment, note: start ? null : 'if you sign this month (the 1st of the month after you sign)' }}
              renewalStart={start}
            />
          </div>
        </div>
      </div>

      {preview.open && (
        <label className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <Checkbox checked={withdraw} onCheckedChange={(v) => onWithdraw(v === true)} />
          <span>
            A {start ? 'renewal' : 'proposal'} is already open for this client ({preview.open.refNumber ?? 'no reference'}). Withdraw it and send this one
            instead.
          </span>
        </label>
      )}
      <Button
        type="button"
        className="w-full"
        disabled={busy || !BUILT_RENEWAL_SENDING || (preview.open !== null && !withdraw)}
        onClick={onSend}
      >
        {busy ? 'Sending…' : `Send to ${preview.to}`}
      </Button>
      <p className="text-xs text-muted-foreground">
        {BUILT_RENEWAL_SENDING
          ? 'Change anything above and you will need to preview again.'
          : 'Sending is switched off.'}
      </p>
    </section>
  );
}
