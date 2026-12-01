'use client';

import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, ArrowRight, Check, ChevronDown, MailCheck } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PrivacyNotice } from '@/components/ui/PrivacyNotice';
import { ProposalSummary } from './ProposalSummary';
import { z } from 'zod';
import { ProposalRequestSchema } from '@/lib/validations';
import { PROPOSAL_FORM_COPY } from '@/config/calculatorCopy';
import { siteConfig } from '@/config/site';
import { PAYROLL_ONLY_TIER, tierDisplayName } from '@/config/tiers';
import { addonTotal, addonsForTier, monthlyTotal } from '@/lib/pricing';
import { formatZAR } from '@/lib/utils';
import type { Bracket, BracketValue, CalculatorAnswers, Service, Tier } from '@/types';

const FormSchema = z.object({
  firstName: z.string().min(1, 'First name is required').max(80),
  lastName: z.string().min(1, 'Surname is required').max(80),
  businessName: z.string().min(2, 'Business name is required').max(120),
  email: z.string().email('Enter a valid email address'),
  website: z.string().max(0).optional(),
});

type FormValues = z.infer<typeof FormSchema>;
type ProposalDelivery = {
  email: string;
  /** "8 December 2026", from the proposal's expiry. */
  validUntil: string | null;
  deliveryStatus: 'accepted' | 'pending';
};

interface ActivateProposalModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  services: Service[];
  brackets: Bracket[];
  tiers: Tier[];
  selectedServices: Set<string>;
  selectedBrackets: Record<string, BracketValue>;
  selectedTier: string | null;
  selectedAddons?: string[];
  /** VAT and payroll answers; the VAT answer is stored with the lead. */
  answers: CalculatorAnswers;
  /** Called after a proposal is successfully created — marks the flow complete. */
  onSuccess: () => void;
}

export function ActivateProposalModal({
  open,
  onOpenChange,
  services,
  brackets,
  tiers,
  selectedServices,
  selectedBrackets,
  selectedTier,
  selectedAddons = [],
  answers,
  onSuccess,
}: ActivateProposalModalProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<ProposalDelivery | null>(null);

  const activeServiceSlugs = [...selectedServices];
  const integerBrackets: Record<string, number> = {};
  for (const [slug, value] of Object.entries(selectedBrackets)) {
    if (typeof value === 'number') integerBrackets[slug] = value;
  }

  const defaultContact: FormValues = {
    firstName: '',
    lastName: '',
    businessName: '',
    email: '',
    website: '',
  };

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    mode: 'onTouched',
    defaultValues: defaultContact,
  });

  // A clean form on every open: the autofocused field can blur after the
  // close-time reset and mark itself touched, so the next modal opened with
  // "First name is required" before any typing (design review, 2026-10-13).
  useEffect(() => {
    if (open) reset();
  }, [open, reset]);

  // On a touch screen focus the dialog, not the first field, so the keyboard
  // does not cover the form before the visitor has read it.
  const popupRef = useRef<HTMLDivElement>(null);

  // The summary is one line; the breakdown opens on a tap, so the form and
  // its button stay in view (design review, 2026-10-13).
  const summaryTier = selectedTier ?? '';
  const summaryName = tiers.find((t) => t.slug === summaryTier)?.name ?? tierDisplayName(summaryTier);
  const summaryTotal =
    monthlyTotal(activeServiceSlugs, selectedBrackets, summaryTier, brackets) +
    addonTotal(addonsForTier(selectedAddons, summaryTier), summaryTier);

  // Reset to a clean form whenever the modal closes, so a second visit after a
  // successful send starts fresh rather than showing the old success panel.
  function handleOpenChange(next: boolean) {
    if (!next) {
      setDelivery(null);
      setServerError(null);
      reset();
    }
    onOpenChange(next);
  }

  async function onSubmit(values: FormValues) {
    setServerError(null);

    if (!selectedTier) {
      setServerError('Please choose a package before continuing.');
      return;
    }

    const payload = {
      services: activeServiceSlugs,
      brackets: integerBrackets,
      tierSlug: selectedTier,
      addons: selectedAddons,
      answers: {
        // Payroll-only asks no VAT question; an answer left from the package
        // path is not sent.
        ...(answers.needsAccounting !== false &&
          answers.vatRegistered !== null && { vatRegistered: answers.vatRegistered }),
      },
      // One path since PR 3 (Zjak, 2026-12-01): the proposal is only emailed.
      intent: 'send' as const,
      firstName: values.firstName,
      lastName: values.lastName,
      businessName: values.businessName,
      email: values.email,
      website: values.website ?? '',
    };

    const parsed = ProposalRequestSchema.safeParse(payload);
    if (!parsed.success) {
      setServerError(parsed.error.issues[0]?.message ?? 'Please check your details and try again.');
      return;
    }

    try {
      const res = await fetch('/api/proposals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Could not send your proposal. Please try again.');

      onSuccess();
      setDelivery({
        email: values.email,
        validUntil:
          typeof data.expiresAt === 'string'
            ? new Date(data.expiresAt).toLocaleDateString('en-ZA', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
                timeZone: 'Africa/Johannesburg',
              })
            : null,
        deliveryStatus: data.deliveryStatus === 'accepted' ? 'accepted' : 'pending',
      });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        ref={popupRef}
        initialFocus={(type) => (type === 'touch' ? popupRef.current : true)}
        className="max-h-[88vh] overflow-y-auto sm:max-w-lg"
      >
        {delivery ? (
          <div className="py-2 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
              <MailCheck className="h-7 w-7" />
            </div>
            <DialogHeader>
              <DialogTitle className="text-center text-lg">
                {delivery.deliveryStatus === 'accepted' ? PROPOSAL_FORM_COPY.sentTitle : PROPOSAL_FORM_COPY.pendingTitle}
              </DialogTitle>
              <DialogDescription className="text-center">
                {delivery.deliveryStatus === 'accepted' ? (
                  <>
                    We&rsquo;ve sent your proposal to{' '}
                    <span className="font-medium text-foreground">{delivery.email}</span>.{' '}
                    {selectedTier === PAYROLL_ONLY_TIER
                      ? 'Review it and sign from that email; it takes about 2 minutes.'
                      : 'Choose your package and sign from that email; it takes about 2 minutes.'}
                    {delivery.validUntil && <> Valid until {delivery.validUntil}.</>}
                  </>
                ) : (
                  <>
                    We couldn&rsquo;t confirm delivery to{' '}
                    <span className="font-medium text-foreground">{delivery.email}</span> yet and we&rsquo;ll keep
                    trying.
                  </>
                )}
              </DialogDescription>
            </DialogHeader>
            {/* No link to the proposal here: it only ever arrives by email. */}
            <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
              {delivery.deliveryStatus === 'accepted' ? (
                <>Not there in 5 minutes? Check your spam folder or email </>
              ) : (
                <>Not there in 10 minutes? Email </>
              )}
              <a href={`mailto:${siteConfig.email.contact}`} className="text-foreground underline underline-offset-2">
                {siteConfig.email.contact}
              </a>
              {delivery.deliveryStatus === 'accepted' ? '.' : ' and we’ll send it.'}
            </p>
            <Button className="mt-6 w-full" onClick={() => handleOpenChange(false)}>
              Done
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 sm:space-y-5" noValidate>
            <DialogHeader>
              <DialogTitle className="text-lg">
                {PROPOSAL_FORM_COPY.title}
              </DialogTitle>
              <DialogDescription>
                {selectedTier === PAYROLL_ONLY_TIER ? PROPOSAL_FORM_COPY.payrollBody : PROPOSAL_FORM_COPY.body}
              </DialogDescription>
            </DialogHeader>

            <details className="group rounded-xl border border-primary/25 bg-primary/[0.04]">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 font-semibold">{summaryName} package</span>
                <span className="flex shrink-0 items-center gap-2 whitespace-nowrap">
                  <span className="font-semibold tabular-nums">{formatZAR(summaryTotal)}</span>
                  <span className="text-xs text-muted-foreground">/month</span>
                  <ChevronDown
                    aria-hidden
                    className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180"
                  />
                </span>
              </summary>
              <ProposalSummary
                services={services}
                brackets={brackets}
                tiers={tiers}
                selectedServices={activeServiceSlugs}
                selectedBrackets={selectedBrackets}
                tierSlug={summaryTier}
                selectedAddons={selectedAddons}
                className="rounded-none rounded-b-xl border-0 border-t bg-transparent"
              />
            </details>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="firstName" className="mb-1.5 block text-sm">
                  First name
                </Label>
                <Input
                  id="firstName"
                  type="text"
                  autoComplete="given-name"
                  aria-invalid={errors.firstName ? 'true' : undefined}
                  aria-describedby={errors.firstName ? 'firstName-error' : undefined}
                  {...register('firstName')}
                />
                {errors.firstName && <p id="firstName-error" className="mt-1 text-xs text-destructive">{errors.firstName.message}</p>}
              </div>
              <div>
                <Label htmlFor="lastName" className="mb-1.5 block text-sm">
                  Surname
                </Label>
                <Input
                  id="lastName"
                  type="text"
                  autoComplete="family-name"
                  aria-invalid={errors.lastName ? 'true' : undefined}
                  aria-describedby={errors.lastName ? 'lastName-error' : undefined}
                  {...register('lastName')}
                />
                {errors.lastName && <p id="lastName-error" className="mt-1 text-xs text-destructive">{errors.lastName.message}</p>}
              </div>
            </div>

            <div>
              <Label htmlFor="businessName" className="mb-1.5 block text-sm">
                Business name
              </Label>
              <Input
                id="businessName"
                type="text"
                autoComplete="organization"
                placeholder="e.g. Cape Town Roastery"
                aria-invalid={errors.businessName ? 'true' : undefined}
                aria-describedby={errors.businessName ? 'businessName-error' : undefined}
                {...register('businessName')}
              />
              {errors.businessName && <p id="businessName-error" className="mt-1 text-xs text-destructive">{errors.businessName.message}</p>}
            </div>

            <div>
              <Label htmlFor="proposal-email" className="mb-1.5 block text-sm">
                Email
              </Label>
              <Input
                id="proposal-email"
                type="email"
                autoComplete="email"
                aria-invalid={errors.email ? 'true' : undefined}
                aria-describedby={errors.email ? 'proposal-email-error' : undefined}
                {...register('email')}
              />
              {errors.email && <p id="proposal-email-error" className="mt-1 text-xs text-destructive">{errors.email.message}</p>}
            </div>

            {/* Honeypot */}
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden
              className="hidden"
              {...register('website')}
            />

            <PrivacyNotice purpose="prepare and send your proposal" />

            {serverError && (
              <p className="rounded-md border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive">
                {serverError}
              </p>
            )}

            <Button type="submit" size="lg" disabled={isSubmitting} className="gradient-cta w-full gap-2">
              <span className="relative z-[2] inline-flex items-center gap-2">
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {PROPOSAL_FORM_COPY.submitting}
                  </>
                ) : (
                  <>
                    {PROPOSAL_FORM_COPY.submit}
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </span>
            </Button>

            <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-muted-foreground">
              <Check className="h-3 w-3 text-primary" />
              Review and sign at your own pace · cancel any time with 30 days&rsquo; notice
            </p>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
