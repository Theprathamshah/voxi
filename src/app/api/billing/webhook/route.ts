import { NextResponse } from 'next/server';
import { getBillingProvider } from '@/lib/billing/adapter';
import { supabaseAdmin, IS_SUPABASE_MOCKED } from '@/lib/supabase';
import { isMockDevMode } from '@/lib/auth/server';
import { WebhookResult } from '@/lib/billing/types';
import { readDevJson, writeDevJson, DEV_SUBSCRIPTIONS_FILE, DevSubscriptionDb } from '@/lib/devdb';

type PlanType = 'free' | 'pro';

/**
 * Persists the plan change. Throws on ANY failure so the route returns a 5xx
 * and the payment provider retries the webhook. There is deliberately no
 * fallback: a write that "succeeds" somewhere other than the real database
 * would leave a paying customer on the free plan.
 */
async function updateSubscriptionInDb(
  userId: string,
  planType: PlanType,
  ids: { customerId?: string; subscriptionId?: string }
): Promise<void> {
  // Only overwrite the billing ids when the event carries them.
  const row = {
    user_id: userId,
    plan_type: planType,
    updated_at: new Date().toISOString(),
    ...(ids.customerId ? { stripe_customer_id: ids.customerId } : {}),
    ...(ids.subscriptionId ? { stripe_subscription_id: ids.subscriptionId } : {}),
  };

  if (!IS_SUPABASE_MOCKED) {
    const { error } = await supabaseAdmin
      .from('subscriptions')
      .upsert(row, { onConflict: 'user_id' });

    if (error) {
      throw new Error(`Supabase subscription update failed: ${error.message}`);
    }
    console.log(`✅ Supabase: user ${userId} set to plan ${planType}`);
    return;
  }

  // Local JSON database: only for local development without Supabase.
  if (!isMockDevMode()) {
    throw new Error(
      'Supabase is not configured: cannot record subscription change. ' +
      'Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY.'
    );
  }

  const db = readDevJson<DevSubscriptionDb>(DEV_SUBSCRIPTIONS_FILE, {});
  db[userId] = { ...(db[userId] || {}), ...row };
  writeDevJson(DEV_SUBSCRIPTIONS_FILE, db);
  console.log(`✅ Local JSON DB (dev): user ${userId} set to plan ${planType}`);
}

export async function POST(request: Request) {
  const rawBody = await request.text();

  // 1. Verify signature and parse the event. Failures here are the sender's
  //    problem (bad signature / malformed payload), so answer 400.
  let result: WebhookResult;
  try {
    result = await getBillingProvider().verifyAndProcessWebhook(rawBody, request.headers);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid webhook';
    console.error('❌ Billing webhook rejected:', message);
    return NextResponse.json({ error: message }, { status: 400 });
  }

  if (result.eventType === 'unhandled') {
    return NextResponse.json({ received: true });
  }

  const planType: PlanType = result.eventType === 'checkout_success' ? 'pro' : 'free';

  // 2. A plan-changing event with no user attached can't be applied. Answer
  //    non-2xx so it shows up as failed in the provider's dashboard.
  if (!result.userId) {
    console.error(`❌ Billing webhook ${result.eventType} has no userId in its metadata; cannot set plan ${planType}.`);
    return NextResponse.json({ error: 'Event has no userId' }, { status: 400 });
  }

  // 3. Apply the change. Any failure returns 500 so the provider retries.
  //    The upsert is idempotent, so retries and duplicate deliveries are safe.
  try {
    await updateSubscriptionInDb(result.userId, planType, {
      customerId: result.customerId,
      subscriptionId: result.subscriptionId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Database update failed';
    console.error(`❌ Billing webhook ${result.eventType} for user ${result.userId} NOT applied:`, message);
    return NextResponse.json({ error: 'Failed to update subscription' }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
