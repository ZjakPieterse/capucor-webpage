'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, ArrowRight, Check, MailCheck } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PrivacyNotice } from '@/components/ui/PrivacyNotice';
import { z } from 'zod';
import { ProposalRequestSchema, type ProposalRequestInput } from '@/lib/validations';
import { PROPOSAL_FORM_COPY } from '@/config/calculatorCopy';
import { siteConfig } from '@/config/site';
import { cn } from '@/lib/utils';

const FormSchema = z.object({
  firstName: z.string().min(1, 'First name is required').max(80),
  lastName: z.string().min(1, 'Surname is required').max(80),
  businessName: z.string().min(2, 'Business name is required').max(120),
  email: z.string().email('Enter a valid email address'),
  website: z.string().max(0).optional(),
});

/** What the visitor typed about themselves. */
export type Contact = z.infer<typeof FormSchema>;
export type ProposalDelivery = {
  email: string;
  /** "8 December 2026", from the proposal's expiry. */
  validUntil: string | null;
  deliveryStatus: 'accepted' | 'pending';
};

/** The package as the visitor built it: answers, never a price. */
export type PackageRequest = Pick<
  ProposalRequestInput,
  'accounting' | 'payroll' | 'prioritySupport' | 'kpiPulse' | 'personalTaxPeople'
>;

/** The last step of the calculator: who the proposal goes to, under the finished overview. */
export function ProposalForm({
  request,
  contact,
  onContact,
  onSending,
  onSent,
}: {
  request: PackageRequest;
  /** Kept by the calculator, so going back to change the package loses nothing typed. */
  contact: Contact;
  onContact: (contact: Contact) => void;
  /** While it is on its way, so the package can't be changed under it. */
  onSending: (sending: boolean) => void;
  onSent: (delivery: ProposalDelivery) => void;
}) {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<Contact>({
    resolver: zodResolver(FormSchema),
    mode: 'onTouched',
    defaultValues: contact,
  });

  async function onSubmit(values: Contact) {
    setServerError(null);

    const payload = {
      ...request,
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

    onSending(true);
    try {
      const res = await fetch('/api/proposals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Could not send your proposal. Please try again.');

      onSent({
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
    } finally {
      onSending(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      onChange={() => onContact(getValues())}
      className="space-y-4 sm:space-y-5"
      noValidate
    >
      <div>
        <h2 tabIndex={-1} className="text-h3 font-semibold outline-none">
          {PROPOSAL_FORM_COPY.title}
        </h2>
        <p className="mt-1.5 leading-relaxed text-muted-foreground">{PROPOSAL_FORM_COPY.body}</p>
      </div>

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
        <p role="alert" className="rounded-md border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive">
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

      <p className="flex items-center justify-center gap-1.5 text-center text-sm text-muted-foreground">
        <Check aria-hidden className="h-4 w-4 shrink-0" />
        You can cancel any time with 30 days&rsquo; notice
      </p>
    </form>
  );
}

/** In place of the check page once the proposal is on its way. */
export function ProposalSent({ delivery }: { delivery: ProposalDelivery }) {
  const accepted = delivery.deliveryStatus === 'accepted';
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  const address = <span className="font-medium text-foreground">{delivery.email}</span>;
  return (
    <div className="calc-panel is-roomy text-center">
      <span aria-hidden className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
        <MailCheck className="h-7 w-7" />
      </span>
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none">
        {accepted ? PROPOSAL_FORM_COPY.sentTitle : PROPOSAL_FORM_COPY.pendingTitle}
      </h1>
      <p className="mx-auto mt-3 max-w-md leading-relaxed text-muted-foreground">
        {accepted ? (
          <>
            We&rsquo;ve sent your proposal to {address}. Review it and sign from that email; it takes about 2 minutes.
            {delivery.validUntil && <> Valid until {delivery.validUntil}.</>}
          </>
        ) : (
          <>We couldn&rsquo;t confirm delivery to {address} yet and we&rsquo;ll keep trying.</>
        )}
      </p>
      {/* No link to the proposal here: it only ever arrives by email. */}
      <p className="mx-auto mt-5 max-w-md text-sm leading-relaxed text-muted-foreground">
        {accepted ? <>Not there in 5 minutes? Check your spam folder or email </> : <>Not there in 10 minutes? Email </>}
        <a href={`mailto:${siteConfig.email.contact}`} className="text-foreground underline underline-offset-2">
          {siteConfig.email.contact}
        </a>
        {accepted ? '.' : ' and we’ll send it.'}
      </p>
      <Link href="/" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'mt-7')}>
        Back to the homepage
      </Link>
    </div>
  );
}
