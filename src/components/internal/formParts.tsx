// Form pieces shared by the staff screens (New proposal, Price a renewal).

export const selectClass = 'h-9 w-full rounded-lg border border-input-edge bg-input/30 px-2.5 text-sm';

export const monthFmt = new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** The 1sts from `earliest` for 15 months, for "Fee starts". */
export function startMonths(earliest: string): string[] {
  const [y, m] = earliest.split('-').map(Number);
  return Array.from({ length: 15 }, (_, i) => new Date(Date.UTC(y!, m! - 1 + i, 1)).toISOString().slice(0, 10));
}

export function Field({ label, htmlFor, children, hint }: { label: string; htmlFor: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-xl border border-border p-4 sm:p-6">
      <h2 className="text-base font-semibold">
        {n}. {title}
      </h2>
      {children}
    </section>
  );
}
