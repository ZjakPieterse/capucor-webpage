'use client';

import { useEffect, useRef, useState } from 'react';
import { glideToY } from '@/lib/pageScroll';
import type { CalculatorState } from '@/lib/calculatorPackage';
import type { PackageBands } from '@/lib/packagePlain';
import type { PackageLineSlug } from '@/lib/packagePricing';
import { BUILDER_COPY, CHECK_COPY } from '@/config/packageBuilderCopy';
import type { Testimonial } from '@/types';
import { ProposalForm, type Contact, type PackageRequest, type ProposalDelivery } from '../ProposalForm';
import { TestimonialSpotlight } from '../TestimonialSpotlight';
import { PackageOverview } from './PackageOverview';
import { StepActions } from './StepActions';

/** Page 4: the whole package on paper, and then where to send the proposal. */
export function CheckStep({
  state,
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
  const [formOpen, setFormOpen] = useState(false);
  const form = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!formOpen || !form.current) return;
    form.current.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    // Clear of the site header (64 px).
    glideToY(window.scrollY + form.current.getBoundingClientRect().top - 88);
  }, [formOpen]);

  return (
    <>
      <PackageOverview state={state} bands={bands} total={total} lines={lines} />
      {!formOpen && <p className="mt-6 text-center text-sm text-muted-foreground">{CHECK_COPY.next}</p>}
      <StepActions
        back={BUILDER_COPY.changePackage}
        onBack={onBack}
        next={formOpen ? undefined : BUILDER_COPY.confirm}
        onNext={() => setFormOpen(true)}
      />
      {formOpen && (
        <div ref={form} className="calc-panel is-roomy mx-auto mt-6 max-w-2xl">
          <ProposalForm request={request} contact={contact} onContact={onContact} onSent={onSent} />
        </div>
      )}
      {testimonial && (
        <div className="mx-auto mt-10 max-w-2xl">
          <TestimonialSpotlight testimonial={testimonial} />
        </div>
      )}
    </>
  );
}
