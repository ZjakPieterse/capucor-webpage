import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { timingSafeEqual } from '@/lib/security';

// The public pages refreshed after a pricing edit in Supabase.
// Bare paths, NO 'page' type: the pages sit in the (site) route group, so their
// page tag is `_N_T_/(site)/pricing/page`, and revalidatePath('/pricing', 'page')
// writes `_N_T_/pricing/page`, which matches nothing. A bare path writes the
// pathname tag (`_N_T_/pricing`) that every render of that URL carries.
// Needs the OpenNext tag cache (open-next.config.ts); see docs/deploy.md.
const REVALIDATED_PATHS = ['/', '/pricing'];

export async function POST(req: NextRequest) {
  const secret = req.nextUrl.searchParams.get('secret');

  if (
    !process.env.REVALIDATE_SECRET ||
    !secret ||
    !timingSafeEqual(secret, process.env.REVALIDATE_SECRET)
  ) {
    return NextResponse.json({ error: 'Invalid secret.' }, { status: 401 });
  }

  for (const path of REVALIDATED_PATHS) revalidatePath(path);

  return NextResponse.json({
    revalidated: true,
    paths: REVALIDATED_PATHS,
    timestamp: new Date().toISOString(),
  });
}

// Also support GET so the owner can trigger revalidation from the browser
export async function GET(req: NextRequest) {
  return POST(req);
}
