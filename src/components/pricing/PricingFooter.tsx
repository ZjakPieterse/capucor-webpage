import { ArrowRight, BadgeCheck } from 'lucide-react';
import { SectionDivider } from '@/components/ui/SectionDivider';
import { PRICING_TRUST_ITEMS } from '@/config/calculatorCopy';
import { siteConfig } from '@/config/site';

// One quiet line under the screen (design review C5): neutral marks, since
// cyan is for action, focus and selection only. Wraps on phones.
export function TrustBar() {
  return (
    <ul className="mx-auto mt-10 flex max-w-4xl flex-wrap justify-center gap-x-5 gap-y-2 lg:flex-nowrap">
      {PRICING_TRUST_ITEMS.map((item) => (
        <li key={item} className="flex items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground/80">
          <BadgeCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {item}
        </li>
      ))}
    </ul>
  );
}

export function BottomCTA() {
  return (
    <section className="premium-section relative py-14 lg:py-20 pb-24 lg:pb-20 text-center">
      <SectionDivider />
      <div className="max-w-4xl mx-auto px-6">
        <p className="text-lg font-semibold mb-1">Not ready to commit?</p>
        <p className="text-sm text-muted-foreground mb-6">
          Book a call and we&rsquo;ll walk you through which services fit your business.
        </p>
        <a
          href={siteConfig.links.fitCall}
          className="premium-button btn-quiet btn-outline-hover inline-flex items-center gap-2 rounded-lg border border-input bg-input/30 backdrop-blur-md h-11 px-5 text-sm font-medium transition-all"
        >
          Book a call <ArrowRight className="h-4 w-4" aria-hidden />
        </a>
      </div>
    </section>
  );
}
