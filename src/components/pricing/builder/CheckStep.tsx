'use client';

import { useRef, useState } from 'react';
import { glideToY } from '@/lib/pageScroll';
import type { CalculatorState } from '@/lib/calculatorPackage';
import type { PackageBands } from '@/lib/packagePlain';
import type { PackageLineSlug } from '@/lib/packagePricing';
import { BUILDER_COPY, CHECK_COPY } from '@/config/packageBuilderCopy';
import type { Bracket, Testimonial } from '@/types';
import { ProposalForm, type Contact, type PackageRequest, type ProposalDelivery } from '../ProposalForm';
import { TestimonialSpotlight } from '../TestimonialSpotlight';
import { PackageOverview } from './PackageOverview';
import { Selections } from './SelectionEditor';
import { StepActions } from './StepActions';

/** Page 4: the whole package on paper, and then where to send the proposal. */
export function CheckStep({
  state,
  brackets,
  onChange,
  bands,
  total,
  lines,
  request,
  contact,
  onContact,
  onSent,
  testimonial,
  onBack,
}: {
  state: CalculatorState;
  brackets: Bracket[];
  onChange: (change: Partial<CalculatorState>) => void;
  bands: PackageBands;
  total: number;
  lines: { slug: PackageLineSlug; price: number }[];
  request: PackageRequest;
  /** What they typed, kept when they go back to change something. */
  contact: Contact;
  onContact: (contact: Contact) => void;
  onSent: (delivery: ProposalDelivery) => void;
  /** Nothing appears until there is a real one. */
  testimonial: Testimonial | null;
  onBack: () => void;
}) {
  const form = useRef<HTMLDivElement>(null);
  const [sending, setSending] = useState(false);

  function toForm() {
    if (!form.current) return;
    form.current.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    // Clear of the site header (64 px).
    glideToY(window.scrollY + form.current.getBoundingClientRect().top - 88);
  }

  return (
    <>
      <div inert={sending}>
        <PackageOverview
          state={state}
          bands={bands}
          total={total}
          lines={lines}
          actions={
            <>
              <StepActions back={BUILDER_COPY.changePackage} onBack={onBack} next={BUILDER_COPY.confirm} onNext={toForm} />
              <p className="mt-5 text-[13px] text-muted-foreground">{CHECK_COPY.next}</p>
            </>
          }
        >
          <Selections state={state} brackets={brackets} bands={bands} onChange={onChange} />
        </PackageOverview>
      </div>
      <div ref={form} className="calc-panel is-roomy mx-auto mt-8 max-w-2xl">
        <ProposalForm request={request} contact={contact} onContact={onContact} onSending={setSending} onSent={onSent} />
      </div>
      {testimonial && (
        <div className="mx-auto mt-10 max-w-2xl">
          <TestimonialSpotlight testimonial={testimonial} />
        </div>
      )}
    </>
  );
}
