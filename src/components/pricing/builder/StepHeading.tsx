/** The page's one heading. It takes focus after every move (lib/stepFocus.ts). */
export function StepHeading({ title, intro }: { title: string; intro: string }) {
  return (
    <>
      <h1 tabIndex={-1} data-step-heading className="text-3xl font-semibold leading-tight tracking-tight text-balance outline-none sm:text-h1">
        {title}
      </h1>
      <p className="mt-2.5 max-w-xl text-pretty leading-relaxed text-muted-foreground">{intro}</p>
    </>
  );
}
