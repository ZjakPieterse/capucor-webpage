import Image from 'next/image';
import Link from 'next/link';
import { cn } from '@/lib/utils';

// The Capucor mark, linked home. The proposal layout has no navbar or footer,
// so the pages without the document (unavailable links and the signed moment)
// show it above their card, or they carry no brand at all (PR 6 re-check N3).
// `onDark` for the site's dark page background (the navbar's mark); the
// default is the light-paper mark of the document header (ProposalSections).
// `linked={false}` where leaving would lose unsent answers (the calculator).
export function ProposalLogo({
  onDark = false,
  linked = true,
  className,
}: {
  onDark?: boolean;
  linked?: boolean;
  className?: string;
}) {
  const mark = (
    <Image
      src={onDark ? '/brand/capucor-logo-on-dark.png' : '/brand/capucor-logo-on-light.png'}
      alt="Capucor Business Solutions"
      height={40}
      width={200}
      className="h-8 w-auto"
      style={{ width: 'auto' }}
    />
  );
  if (!linked) return <span className={cn('inline-flex items-center', className)}>{mark}</span>;
  return (
    <Link href="/" className={cn('document-logo-link inline-flex items-center transition-opacity', className)}>
      {mark}
    </Link>
  );
}
