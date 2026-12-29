import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Calendar } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Footer } from '@/components/layout/Footer';
import { Navbar } from '@/components/layout/Navbar';
import { siteConfig } from '@/config/site';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <>
      <a href="#main-content" className="skip-link no-print">
        Skip to content
      </a>
      <Navbar />
      <main id="main-content" tabIndex={-1} className="outline-none flex flex-1 flex-col items-center justify-center py-32 px-6 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 mb-6">
          <span className="font-mono text-xs font-semibold text-primary">404</span>
          <span className="text-xs text-muted-foreground">Filed under: not found</span>
        </div>

        <h1 className="text-3xl sm:text-h1 font-semibold tracking-tight mb-4 max-w-xl">
          Looks like this page got filed in the wrong folder.
        </h1>

        <p className="text-muted-foreground max-w-md mb-10 leading-relaxed">
          The page you wanted doesn&rsquo;t exist or has moved. We&rsquo;re accountants, so we like things properly categorised. Try one of these:
        </p>

        {/* Absolute marketing URLs (siteConfig.marketingUrl), so the links stay
            right on any host this Worker answers for. The menu and footer links
            are relative, so on the staff-only host they lead nowhere; accepted. */}
        <div className="flex flex-col sm:flex-row gap-3">
          <Button
            nativeButton={false}
            render={<Link href={siteConfig.marketingUrl} />}
            className="gap-2"
          >
            Back to home
            <ArrowRight className="h-4 w-4" />
          </Button>
          <Button
            nativeButton={false}
            variant="outline"
            className="gap-2"
            render={<Link href={`${siteConfig.marketingUrl}/pricing`} />}
          >
            See your price
          </Button>
          <Button
            nativeButton={false}
            variant="ghost"
            className="gap-2"
            render={
              <a
                href={siteConfig.links.fitCall}
              />
            }
          >
            <Calendar className="h-4 w-4" />
            Book a call
          </Button>
        </div>
      </main>
      <Footer />
    </>
  );
}
