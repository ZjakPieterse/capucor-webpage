// The four HOWs: how Capucor works, as the homepage WHY section says it
// (owner, 5 and 7 Dec 2026). One source for the homepage and the proposal's
// welcome screen (proposal steps, Zjak 2026-12-12), so the wording never forks.
export const HOWS = [
  {
    title: "Build the system behind it",
    body: "Bank feeds, slips and payroll run on a set monthly rhythm, so nothing depends on someone remembering.",
    proof: "Each month closed and reconciled before the next one gets busy.",
  },
  {
    title: "Get the small things right",
    body: "Every transaction matched, every payslip checked, every submission prepared and checked. Small things, done every month, add up.",
    proof: "Reviewed before it reaches you.",
  },
  {
    title: "Take the weight off",
    body: "The capturing, the reconciling and the deadlines land with us, not on your desk. Your time goes to the decisions only you can make.",
    proof: "EMP201, VAT201 and provisional tax on one calendar we keep.",
  },
  {
    title: "Explain it in plain words",
    body: "No jargon. Your numbers explained in words you can act on, by someone who knows your business.",
    proof: "Email replies within 2 business days.",
  },
] as const;
