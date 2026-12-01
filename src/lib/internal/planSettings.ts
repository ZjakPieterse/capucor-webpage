// Review cadence per client chain (migration 009, proposal-journey PR 4,
// decision 6 approved by Zjak 2026-12-01): annual for everyone (the 1 March
// round), quarterly where selected. plan_settings is keyed by plan_root_id, so
// a setting survives every review that replaces the plan. Edited on
// internal.capucor.com only.
import 'server-only';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/db';
import { addMonths } from '@/lib/internal/plansInForce';

export type Cadence = 'annual' | 'quarterly';

export const PlanSettingsSchema = z
  .object({
    planRootId: z.string().uuid('Invalid plan.'),
    cadence: z.enum(['annual', 'quarterly']),
    /** null = the default for the cadence. */
    nextReviewOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date')
      .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), 'Pick a date')
      .nullable(),
  })
  .strict();

// SA is UTC+2 all year.
const SAST_MS = 2 * 60 * 60 * 1000;
const isoDay = (d: Date) => new Date(d.getTime() + SAST_MS).toISOString().slice(0, 10);

/**
 * The next review when staff have set no date: annual → 1 March of the coming
 * year (the firm-wide round; this year's 1 March while it is still ahead);
 * quarterly → 3 months after the plan was signed.
 */
export function defaultNextReview(cadence: Cadence, signedAt: string | null, now: Date): string | null {
  if (cadence === 'quarterly') return signedAt ? isoDay(addMonths(new Date(signedAt), 3)) : null;
  const today = isoDay(now);
  const year = Number(today.slice(0, 4));
  const march = `${year}-03-01`;
  return today < march ? march : `${year + 1}-03-01`;
}

export type PlanSetting = { cadence: Cadence; next_review_on: string | null };

/** Settings for the given chains, keyed by plan_root_id (missing = defaults). */
export async function loadPlanSettings(
  admin: SupabaseClient<Database>,
  rootIds: string[],
): Promise<{ data: Map<string, PlanSetting>; error: unknown }> {
  const data = new Map<string, PlanSetting>();
  if (rootIds.length === 0) return { data, error: null };
  const { data: rows, error } = await admin
    .from('plan_settings')
    .select('plan_root_id, cadence, next_review_on')
    .in('plan_root_id', rootIds);
  for (const r of rows ?? []) {
    data.set(r.plan_root_id, {
      cadence: r.cadence === 'quarterly' ? 'quarterly' : 'annual',
      next_review_on: r.next_review_on,
    });
  }
  return { data, error };
}

export async function savePlanSettings(
  admin: SupabaseClient<Database>,
  input: z.infer<typeof PlanSettingsSchema>,
  actor: string,
): Promise<'saved' | 'not_in_force'> {
  // Only a chain with a plan in force (signed or active, not superseded).
  const { data: plan, error: pErr } = await admin
    .from('proposals')
    .select('id')
    .eq('plan_root_id', input.planRootId)
    .in('status', ['signed', 'active'])
    .is('superseded_by_id', null)
    .limit(1)
    .maybeSingle();
  if (pErr) throw pErr;
  if (!plan) return 'not_in_force';
  const { error } = await admin.from('plan_settings').upsert(
    {
      plan_root_id: input.planRootId,
      cadence: input.cadence,
      next_review_on: input.nextReviewOn,
      updated_at: new Date().toISOString(),
      updated_by: actor,
    },
    { onConflict: 'plan_root_id' },
  );
  if (error) throw error;
  return 'saved';
}
