import { SectionDivider } from "@/components/ui/SectionDivider";
import { cn } from "@/lib/utils";
import type { ServicePage } from "@/config/servicePages";

// What the visitor decides on /pricing for this service, in the calculator's
// own words (config/packageBuilderCopy.ts). For reading only: the choosing
// happens on /pricing, so nothing here looks like a button.
export function ServiceChoices({ service }: { service: ServicePage }) {
  const { choice, extras } = service;
  return (
    <section className="premium-section py-14 lg:py-20">
      <SectionDivider />
      <div className="max-w-5xl mx-auto px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-2xl font-semibold mb-3">{choice.title}</h2>
          <p className="text-muted-foreground leading-relaxed">{choice.intro}</p>
        </div>
        {choice.options.length > 0 && (
          <ul className={cn("mt-8 grid gap-4", choice.options.length === 2 ? "mx-auto max-w-3xl sm:grid-cols-2" : "sm:grid-cols-3")}>
            {choice.options.map((option) => (
              <li key={option.title} className="rounded-xl border border-white/10 bg-card/80 p-5">
                <p className="text-base font-semibold">{option.title}</p>
                {option.body && (
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{option.body}</p>
                )}
              </li>
            ))}
          </ul>
        )}

        {extras.length > 0 && (
          <>
            <h3 className="mt-12 mb-4 text-lg font-semibold">Optional extras</h3>
            <dl className="grid gap-x-10 border-t border-white/10 sm:grid-cols-2">
              {extras.map((extra) => (
                <div key={extra.title} className="border-b border-white/10 py-5">
                  <dt className="text-base font-semibold">{extra.title}</dt>
                  <dd className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{extra.description}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </div>
    </section>
  );
}
