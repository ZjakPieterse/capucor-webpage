import type { Metadata } from 'next';
import Link from 'next/link';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { Button } from '@/components/ui/button';
import { ProposalLogo } from '@/components/proposal/ProposalLogo';
import { siteConfig } from '@/config/site';

// Signing no longer has a confirm step (proposal-journey PR 1, decision
// 2026-11-30): it commits in one request on the proposal page. "Confirm your
// signature" emails sent before that still carry links here, so this page
// stays and sends the client back to their proposal. It never signs anything.
//
// A pending confirm token still identifies its proposal until the client signs
// (sign_proposal clears it), so we can link straight to the proposal; after
// that, or for an unknown token, we point to the proposal email instead.

export const metadata: Metadata = {
  title: 'No confirmation needed',
  robots: { index: false, follow: false },
};

async function proposalTokenFor(ctoken: string): Promise<string | null> {
  if (!ctoken || ctoken.length < 16) return null;
  const { data, error } = await createSupabaseAdminClient()
    .from('proposals')
    .select('token')
    .eq('sign_confirm_token', ctoken)
    .maybeSingle();
  if (error) {
    console.error('[proposal/confirm] lookup error', error);
    return null;
  }
  return data?.token ?? null;
}

export default async function RetiredConfirmPage({ params }: { params: Promise<{ ctoken: string }> }) {
  const { ctoken } = await params;
  const token = await proposalTokenFor(ctoken);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 text-center">
      <ProposalLogo className="mb-8" />
      <h1 className="text-2xl font-semibold tracking-tight">No confirmation needed any more</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        {token
          ? 'Signing now happens in one step on your proposal. Open it and sign there; your signed copy comes by email.'
          : 'Signing now happens in one step on your proposal. Open it from your proposal email and sign there.'}
      </p>
      <div className="mt-6">
        {token ? (
          <Button nativeButton={false} render={<Link href={`/proposal/${token}`} />}>
            Open your proposal
          </Button>
        ) : (
          <Button nativeButton={false} render={<Link href="/contact" />}>
            Ask us for your proposal link
          </Button>
        )}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        Or email us at{' '}
        <a href={`mailto:${siteConfig.email.contact}`} className="text-foreground underline underline-offset-2">
          {siteConfig.email.contact}
        </a>
      </p>
    </div>
  );
}
