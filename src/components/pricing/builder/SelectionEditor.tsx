'use client';

import { useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn, formatZAR } from '@/lib/utils';
import { buildPackage, missingAnswers, settle, type CalculatorState } from '@/lib/calculatorPackage';
import type { PackageBands } from '@/lib/packagePlain';
import { packageSelections, QUESTIONS_OPENED, type SelectionField } from '@/lib/packageSelections';
import { priceBuiltPackage } from '@/lib/packagePricing';
import { SELECTION_COPY } from '@/config/packageBuilderCopy';
import type { Bracket } from '@/types';
import { BusinessFields } from '../BusinessStep';
import { PackageQuestions } from './PackageStep';

interface EditorProps {
  state: CalculatorState;
  brackets: Bracket[];
  onChange: (change: Partial<CalculatorState>) => void;
}

/** What was chosen, on the overview. Each answer opens its own question, so nobody has to go back for one change. */
export function Selections({ bands, ...editor }: EditorProps & { bands: PackageBands }) {
  const [field, setField] = useState<SelectionField | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <div className="doc-selections">
      <p className="text-[13px] text-muted-foreground">{SELECTION_COPY.hint}</p>
      {packageSelections(editor.state, bands).map((group) => (
        <div key={group.title}>
          <h3>{group.title}</h3>
          <ul>
            {group.items.map((item) => (
              // The headcount and "No payroll" are one button, so focus has somewhere to return to.
              <li key={item.field === 'payroll' ? 'employees' : item.field}>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  className={cn('doc-selection', item.off && 'is-off')}
                  onClick={() => {
                    setField(item.field);
                    setOpen(true);
                  }}
                >
                  <span className="sr-only">{SELECTION_COPY.change}: </span>
                  {item.label.charAt(0).toUpperCase() + item.label.slice(1)}
                  <Pencil aria-hidden className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <Dialog open={open} onOpenChange={setOpen}>
        {field && <Editor field={field} {...editor} onDone={() => setOpen(false)} />}
      </Dialog>
    </div>
  );
}

/** One question, or two that depend on each other. Nothing changes on the page until it is saved. */
function Editor({ field, state, brackets, onChange, onDone }: EditorProps & { field: SelectionField; onDone: () => void }) {
  const popup = useRef<HTMLDivElement>(null);
  return (
    <DialogContent
      ref={popup}
      // The answer, not the info icon, which would open its tooltip.
      initialFocus={() =>
        popup.current?.querySelector<HTMLElement>('[role="combobox"]:not(:disabled), [role="radio"][tabindex="0"], [role="switch"]') ?? true
      }
      data-lenis-prevent
      className="calc-edit max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto rounded-[1.25rem] p-5 sm:max-w-lg sm:p-7"
    >
      <EditorForm field={field} state={state} brackets={brackets} onChange={onChange} onDone={onDone} />
    </DialogContent>
  );
}

function EditorForm({ field, state, brackets, onChange, onDone }: EditorProps & { field: SelectionField; onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [changes, setChanges] = useState<Partial<CalculatorState>>({});
  const [tried, setTried] = useState(false);
  const draft = settle({ ...state, ...changes });
  const change = (part: Partial<CalculatorState>) =>     setChanges((c) => {
      const next = { ...c, ...part };
      // Once monthly books have ruled the KPI pulse out, daily books don't bring it back.
      return { ...next, kpiPulse: settle({ ...state, ...next }).kpiPulse };
    });

  const missing = missingAnswers(draft);
  const request = buildPackage(draft);
  const priced = request && priceBuiltPackage(request, brackets);
  const total = priced?.ok ? priced.totalMonthlyZAR : null;
  const only = QUESTIONS_OPENED[field];
  // The yearly review can fall away through an answer that isn't about the review.
  const reviewMoved = field !== 'review' && state.review === 'yearly' && draft.review !== 'yearly';

  function save() {
    if (total === null) {
      setTried(true);
      root.current?.querySelector<HTMLElement>(`[data-field="${missing[0]}"]`)?.focus();
      return;
    }
    onChange(changes);
    onDone();
  }

  return (
    <div ref={root}>
      <DialogTitle className="pr-10 text-lg font-semibold">{SELECTION_COPY.title}</DialogTitle>
      <DialogDescription className="sr-only">{SELECTION_COPY.description}</DialogDescription>
      <div className="mt-3">
        <BusinessFields state={draft} brackets={brackets} tried={tried} only={only} onChange={change} />
        <PackageQuestions state={draft} only={only} onChange={change} />
      </div>
      {reviewMoved && <p className="mb-4 text-sm text-muted-foreground">{SELECTION_COPY.reviewMoved}</p>}
      <p aria-live="polite" aria-atomic className="calc-edit-fee">
        <span>{SELECTION_COPY.fee}</span>
        <strong>{total === null ? '–' : formatZAR(total)}</strong>
      </p>
      <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        {/* Not DialogClose: globals.css pins that to the corner, for the X. */}
        <Button type="button" variant="outline" size="lg" onClick={onDone}>
          {SELECTION_COPY.cancel}
        </Button>
        <Button type="button" size="lg" className="gradient-cta" onClick={save}>
          <span className="relative z-[2]">{SELECTION_COPY.save}</span>
        </Button>
      </div>
    </div>
  );
}
