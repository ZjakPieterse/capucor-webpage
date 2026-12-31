'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatZAR } from '@/lib/utils';
import { glideToY, jumpToTop } from '@/lib/pageScroll';
import { checkGroups, feeLineName } from '@/lib/packagePlain';
import type { CalculatorState } from '@/lib/calculatorPackage';
import type { PackageLineSlug } from '@/lib/packagePricing';
import { BUILDER_COPY, CHECK_COPY } from '@/config/packageBuilderCopy';
import type { Testimonial } from '@/types';
import { ProposalForm, ProposalSent, type Contact, type PackageRequest, type ProposalDelivery } from '../ProposalForm';
import { TestimonialSpotlight } from '../TestimonialSpotlight';
import { Fold, PlainList } from './Fold';
import { PriceFigure } from './PriceFigure';
import { StepHeading } from './StepHeading';

/** Page 4: what they get, in plain words, and then their details (Zjak, 2026-12-31). */
export function CheckStep({
  state,
  employees,
  total,
  lines,
  request,
  contact,
  onContact,
  testimonial,
  onBack,
}: {
  state: CalculatorState;
  /** "10 employees" */
  employees: string;
  total: number;
  lines: { slug: PackageLineSlug; price: number }[];
  request: PackageRequest;
  /** What they typed, kept when they go back to change something. */
  contact: Contact;
  onContact: (contact: Contact) => void;
  /** Nothing appears until there is a real one. */
  testimonial: Testimonial | null;
  onBack: () => void;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [sent, setSent] = useState<ProposalDelivery | null>(null);
  const form = useRef<HTMLDivElement>(null);
  const full = state.plan === 'accounting';

  useEffect(() => {
    if (!formOpen || !form.current) return;
    form.current.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    // Clear of the site header (64 px).
    glideToY(window.scrollY + form.current.getBoundingClientRect().top - 88);
  }, [formOpen]);

  if (sent) {
    return (
      <div className="mx-auto max-w-2xl">
        <ProposalSent delivery={sent} />
      </div>
    );
  }

  const notes = [
    { title: full ? CHECK_COPY.catchUp.books : CHECK_COPY.catchUp.payroll, body: CHECK_COPY.catchUp.body },
    ...(full ? [CHECK_COPY.switching] : []),
    CHECK_COPY.sars,
  ];

  return (
    <div className="mx-auto max-w-2xl">
      <StepHeading title={CHECK_COPY.title} intro={CHECK_COPY.intro} />
      <div className="mt-6 space-y-3.5">
        {checkGroups(state, employees).map((group) => (
          <section key={group.title} className="calc-card p-4 sm:p-5">
            <h2 className="mb-4 text-lg font-semibold">{group.title}</h2>
            <PlainList items={group.items} />
          </section>
        ))}
      </div>

      <div className="calc-total">
        <div>
          <p className="text-sm text-foreground/80">{BUILDER_COPY.fee}</p>
          <div className="my-1">
            <PriceFigure amount={total} />
          </div>
          <p className="text-sm text-foreground/80">{CHECK_COPY.noPayment}</p>
        </div>
        <div className="grid shrink-0 gap-2.5 sm:w-60">
          {!formOpen && (
            <Button size="lg" onClick={() => setFormOpen(true)} className="gradient-cta gap-2">
              <span className="relative z-[2] inline-flex items-center gap-2">
                {BUILDER_COPY.confirm} <ArrowRight aria-hidden />
              </span>
            </Button>
          )}
          <Button variant="outline" size="lg" onClick={onBack}>
            {BUILDER_COPY.changeSomething}
          </Button>
        </div>
      </div>

      <div className="px-4 sm:px-5">
        <Fold title={CHECK_COPY.breakdown}>
          <dl className="calc-fee-lines">
            {lines.map((line) => (
              <div key={line.slug}>
                <dt>{feeLineName(line.slug, state, employees)}</dt>
                <dd>{formatZAR(line.price)}</dd>
              </div>
            ))}
            <div className="is-total">
              <dt>{CHECK_COPY.total}</dt>
              <dd>{formatZAR(total)}</dd>
            </div>
          </dl>
        </Fold>
        <div className="space-y-3 border-t border-border pt-5 text-[0.9375rem] leading-relaxed text-muted-foreground">
          {notes.map((note) => (
            <p key={note.title}>
              <strong className="font-semibold text-foreground">{note.title}</strong> {note.body}
            </p>
          ))}
        </div>
      </div>

      {formOpen && (
        <div ref={form} className="mt-10">
          <ProposalForm
            request={request}
            contact={contact}
            onContact={onContact}
            onSent={(delivery) => {
              setSent(delivery);
              jumpToTop();
            }}
          />
        </div>
      )}
      {testimonial && (
        <div className="mt-10">
          <TestimonialSpotlight testimonial={testimonial} />
        </div>
      )}
    </div>
  );
}
