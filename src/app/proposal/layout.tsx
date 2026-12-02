// Standalone layout for the proposal/engagement pages (the [token] view and
// the confirm/[ctoken] step). No marketing Navbar/Footer — a signing surface
// should stand on its own. Just a flex-1 main so the page fills the flex-col
// <body> from the root layout. Every proposal page is light (choose-and-sign
// redesign, decision 7, Zjak 2026-12-02): `.proposal-light` in globals.css.
export default function ProposalLayout({ children }: { children: React.ReactNode }) {
  return <main className="proposal-light flex-1">{children}</main>;
}
