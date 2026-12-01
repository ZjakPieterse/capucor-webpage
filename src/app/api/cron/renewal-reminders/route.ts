/**
 * GET / POST /api/cron/renewal-reminders
 *
 * proposal-journey PR 5: the day-7 and day-14 renewal reminders
 * (src/lib/renewalReminders.ts). Each reminder goes once per renewal; a missed
 * run catches up on the next one. Expiry on day 21 is the existing
 * expire-proposals sweep.
 *
 * Auth: ?secret=REVALIDATE_SECRET. Driven by the GitHub Actions cron in
 * .github/workflows/cron-renewal-reminders.yml (OpenNext for Cloudflare emits a
 * fetch-only Worker with no scheduled() hook — same reason as prune-leads).
 */

import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { sendRenewalReminders } from '@/lib/renewalReminders';
import { timingSafeEqual } from '@/lib/security';
import { dbErrorSummary } from '@/lib/log';

export async function GET(req: NextRequest) {
  const secret = req.nextUrl.searchParams.get('secret');
  if (
    !process.env.REVALIDATE_SECRET ||
    !secret ||
    !timingSafeEqual(secret, process.env.REVALIDATE_SECRET)
  ) {
    return NextResponse.json({ error: 'Invalid secret.' }, { status: 401 });
  }

  const now = new Date();
  try {
    const result = await sendRenewalReminders(createSupabaseAdminClient(), now);
    return NextResponse.json({ ok: true, ...result, as_of: now.toISOString() });
  } catch (err) {
    console.error('[CRON:renewal-reminders] failed:', dbErrorSummary(err));
    return NextResponse.json({ error: 'Reminder run failed.' }, { status: 500 });
  }
}

export const POST = GET;
