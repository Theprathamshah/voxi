import { NextResponse } from 'next/server';
import { supabaseAdmin, IS_SUPABASE_MOCKED } from '@/lib/supabase';
import { getAuthenticatedUser } from '@/lib/auth/server';
import { FREE_DAILY_EXPORTS } from '@/lib/plans';
import {
  readDevJson,
  writeDevJson,
  DEV_SUBSCRIPTIONS_FILE,
  DevSubscriptionDb,
} from '@/lib/devdb';

type UsageResult =
  | { allowed: true; plan: 'free' | 'pro'; exportsToday: number }
  | { allowed: false; plan: 'free'; exportsToday: number };

const todayUtc = () => new Date().toISOString().split('T')[0];

/**
 * Supabase: one atomic call (see consume_export in supabase_schema.sql).
 * The check and the increment happen in a single UPDATE, so parallel
 * requests cannot push a free user past the daily limit.
 */
async function consumeExportSupabase(userId: string): Promise<UsageResult> {
  const call = () =>
    supabaseAdmin
      .rpc('consume_export', { p_user_id: userId, p_daily_limit: FREE_DAILY_EXPORTS })
      .single();

  let { data, error } = await call();

  // Users created before the signup trigger existed have no row yet.
  if (error?.message?.includes('subscription_not_found')) {
    const { error: insertError } = await supabaseAdmin
      .from('subscriptions')
      .upsert({ user_id: userId, plan_type: 'free' }, { onConflict: 'user_id', ignoreDuplicates: true });
    if (insertError) throw new Error(insertError.message);
    ({ data, error } = await call());
  }

  if (error || !data) throw new Error(error?.message || 'consume_export returned no data');

  const row = data as { allowed: boolean; plan: 'free' | 'pro'; exports_today: number };
  return row.allowed
    ? { allowed: true, plan: row.plan, exportsToday: row.exports_today }
    : { allowed: false, plan: 'free', exportsToday: row.exports_today };
}

/** Local dev store. Synchronous read-modify-write in one process, so no race. */
function consumeExportDev(userId: string): UsageResult {
  const db = readDevJson<DevSubscriptionDb>(DEV_SUBSCRIPTIONS_FILE, {});
  const sub = db[userId] || { user_id: userId, plan_type: 'free' as const };
  if (sub.plan_type === 'pro') return { allowed: true, plan: 'pro', exportsToday: 0 };

  const today = todayUtc();
  const used = sub.last_export_date === today ? sub.exports_today || 0 : 0;
  if (used >= FREE_DAILY_EXPORTS) return { allowed: false, plan: 'free', exportsToday: used };

  db[userId] = { ...sub, exports_today: used + 1, last_export_date: today, updated_at: new Date().toISOString() };
  writeDevJson(DEV_SUBSCRIPTIONS_FILE, db);
  return { allowed: true, plan: 'free', exportsToday: used + 1 };
}

async function readSubscription(userId: string): Promise<{ plan_type: 'free' | 'pro'; exports_today?: number; last_export_date?: string }> {
  if (IS_SUPABASE_MOCKED) {
    const db = readDevJson<DevSubscriptionDb>(DEV_SUBSCRIPTIONS_FILE, {});
    return db[userId] || { plan_type: 'free' };
  }
  const { data, error } = await supabaseAdmin
    .from('subscriptions')
    .select('plan_type, exports_today, last_export_date')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data || { plan_type: 'free' };
}

const remaining = (plan: 'free' | 'pro', used: number) =>
  plan === 'pro' ? 99999 : Math.max(0, FREE_DAILY_EXPORTS - used);

// POST: consume one export (called right before a download).
export async function POST(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const result = IS_SUPABASE_MOCKED ? consumeExportDev(user.id) : await consumeExportSupabase(user.id);

    if (!result.allowed) {
      return NextResponse.json(
        { error: 'limit_reached', exportsToday: result.exportsToday, exportsRemaining: 0 },
        { status: 400 }
      );
    }
    return NextResponse.json({
      success: true,
      plan: result.plan,
      exportsToday: result.exportsToday,
      exportsRemaining: remaining(result.plan, result.exportsToday),
    });
  } catch (err) {
    // Fail closed: if usage can't be recorded, don't allow the export.
    console.error('❌ Usage tracking failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'Could not verify usage. Please try again.' }, { status: 500 });
  }
}

// GET: current plan and remaining exports for today.
export async function GET(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const sub = await readSubscription(user.id);
    const exportsToday = sub.last_export_date === todayUtc() ? sub.exports_today || 0 : 0;
    return NextResponse.json({
      plan: sub.plan_type,
      exportsToday,
      exportsRemaining: remaining(sub.plan_type, exportsToday),
      isPro: sub.plan_type === 'pro',
    });
  } catch (err) {
    console.error('❌ Usage read failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'Failed to read usage' }, { status: 500 });
  }
}
