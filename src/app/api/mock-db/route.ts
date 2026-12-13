import { NextResponse } from 'next/server';
import { getAuthenticatedUser, isMockDevMode } from '@/lib/auth/server';
import {
  readDevJson,
  writeDevJson,
  DEV_SUBSCRIPTIONS_FILE,
  DevSubscription,
  DevSubscriptionDb,
} from '@/lib/devdb';

// This route only exists for local development without a Supabase project.
// Everywhere else it behaves as if it does not exist.
function notFound() {
  return NextResponse.json({ error: 'Not found' }, { status: 404 });
}

function unauthorized() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

function defaultSubscription(userId: string): DevSubscription {
  return {
    user_id: userId,
    stripe_customer_id: null,
    stripe_subscription_id: null,
    plan_type: 'free',
    credits_used: 0,
    exports_today: 0,
    last_export_date: new Date().toISOString().split('T')[0],
  };
}

export async function GET(request: Request) {
  if (!isMockDevMode()) return notFound();
  const user = await getAuthenticatedUser(request);
  if (!user) return unauthorized();

  const db = readDevJson<DevSubscriptionDb>(DEV_SUBSCRIPTIONS_FILE, {});
  return NextResponse.json(db[user.id] || defaultSubscription(user.id));
}

export async function POST(request: Request) {
  if (!isMockDevMode()) return notFound();
  const user = await getAuthenticatedUser(request);
  if (!user) return unauthorized();

  try {
    const body = await request.json();
    // Never let the body choose (or change) which user is written.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { userId: _ignored, user_id: _ignored2, ...updateData } = body;

    const db = readDevJson<DevSubscriptionDb>(DEV_SUBSCRIPTIONS_FILE, {});
    db[user.id] = {
      ...(db[user.id] || defaultSubscription(user.id)),
      ...updateData,
      user_id: user.id,
      updated_at: new Date().toISOString(),
    };
    writeDevJson(DEV_SUBSCRIPTIONS_FILE, db);
    return NextResponse.json({ success: true, data: db[user.id] });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update mock database';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
