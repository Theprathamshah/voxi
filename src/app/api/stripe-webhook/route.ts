import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { supabaseAdmin } from '@/lib/supabase';
import fs from 'fs';
import path from 'path';

// Helper to get Stripe instance lazily and prevent build-time failures if keys are missing
function getStripe() {
  const apiKey = process.env.STRIPE_SECRET_KEY || 'mock_stripe_secret_key';
  return new Stripe(apiKey, {
    apiVersion: '2025-01-27' as any,
  });
}

const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
const MOCK_DB_PATH = path.join(process.cwd(), 'src/lib/mock_db.json');

// Shared helper to update subscription in Supabase or local mock database
async function updateSubscriptionInDb(userId: string, updateData: {
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
  plan_type: 'free' | 'pro';
}) {
  const isSupabaseConfigured = 
    process.env.NEXT_PUBLIC_SUPABASE_URL && 
    !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder');

  if (isSupabaseConfigured) {
    console.log(`⚡ Updating Supabase database for user ${userId} to plan ${updateData.plan_type}`);
    const { error } = await supabaseAdmin
      .from('subscriptions')
      .upsert({
        user_id: userId,
        stripe_customer_id: updateData.stripe_customer_id,
        stripe_subscription_id: updateData.stripe_subscription_id,
        plan_type: updateData.plan_type,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' });

    if (!error) {
      return;
    }
    console.warn(`⚠️ Supabase update failed, falling back to local file DB. Error:`, error.message);
  }

  // Local File Database Fallback
  console.log(`⚡ Updating Local JSON Database for user ${userId} to plan ${updateData.plan_type}`);
  let db: any = {};
  try {
    if (fs.existsSync(MOCK_DB_PATH)) {
      db = JSON.parse(fs.readFileSync(MOCK_DB_PATH, 'utf-8'));
    }
  } catch (e) {
    console.error('Error reading mock DB:', e);
  }

  db[userId] = {
    ...(db[userId] || {
      user_id: userId,
      credits_used: 0,
    }),
    ...updateData,
    updated_at: new Date().toISOString(),
  };

  try {
    fs.writeFileSync(MOCK_DB_PATH, JSON.stringify(db, null, 2));
    console.log(`✅ Successfully updated local JSON DB for user ${userId}`);
  } catch (e) {
    console.error('Error writing mock DB:', e);
  }
}

// Local helper to update plan by customer ID (used when subscription updates/deletes are received)
async function updatePlanByCustomerId(stripeCustomerId: string, planType: 'free' | 'pro', subscriptionId?: string | null) {
  const isSupabaseConfigured = 
    process.env.NEXT_PUBLIC_SUPABASE_URL && 
    !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder');

  if (isSupabaseConfigured) {
    console.log(`⚡ Updating Supabase plan by Customer ID ${stripeCustomerId} to ${planType}`);
    const { error } = await supabaseAdmin
      .from('subscriptions')
      .update({
        plan_type: planType,
        stripe_subscription_id: subscriptionId !== undefined ? subscriptionId : undefined,
        updated_at: new Date().toISOString(),
      })
      .eq('stripe_customer_id', stripeCustomerId);

    if (!error) {
      return;
    }
    console.warn(`⚠️ Supabase Customer ID update failed, checking local file DB.`);
  }

  // Update in local database by searching for stripe_customer_id
  let db: any = {};
  try {
    if (fs.existsSync(MOCK_DB_PATH)) {
      db = JSON.parse(fs.readFileSync(MOCK_DB_PATH, 'utf-8'));
    }
  } catch (e) {
    console.error('Error reading mock DB:', e);
  }

  let updated = false;
  for (const userId of Object.keys(db)) {
    if (db[userId].stripe_customer_id === stripeCustomerId) {
      db[userId].plan_type = planType;
      if (subscriptionId !== undefined) {
        db[userId].stripe_subscription_id = subscriptionId;
      }
      db[userId].updated_at = new Date().toISOString();
      updated = true;
      console.log(`✅ Found user ${userId} in local JSON DB. Updated plan to ${planType}`);
      break;
    }
  }

  if (updated) {
    try {
      fs.writeFileSync(MOCK_DB_PATH, JSON.stringify(db, null, 2));
    } catch (e) {
      console.error('Error writing mock DB:', e);
    }
  } else {
    console.warn(`⚠️ Customer ID ${stripeCustomerId} not found in local mock DB`);
  }
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get('stripe-signature');

  let event: Stripe.Event;

  try {
    // In development mode, allow bypass with a special header for local mock testing
    const bypassSig = request.headers.get('x-bypass-signature') === 'true';
    if (process.env.NODE_ENV === 'development' && bypassSig) {
      console.log('⚠️ Bypassing Stripe signature verification in development mode for mock testing');
      event = JSON.parse(rawBody);
    } else {
      if (!signature || !webhookSecret) {
        console.error('❌ Missing Stripe signature or webhook secret');
        return NextResponse.json({ error: 'Missing signature or webhook secret' }, { status: 400 });
      }
      const stripe = getStripe();
      event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
    }
  } catch (err: any) {
    console.error(`❌ Webhook signature verification failed:`, err.message);
    return NextResponse.json({ error: `Webhook Error: ${err.message}` }, { status: 400 });
  }

  const eventType = event.type;
  console.log(`ℹ️ Received Stripe event type: ${eventType}`);

  try {
    switch (eventType) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.client_reference_id;
        const customerId = session.customer as string;
        const subscriptionId = session.subscription as string;

        if (!userId) {
          console.error('❌ No client_reference_id (Supabase User ID) found in checkout session');
          return NextResponse.json({ error: 'No user ID in session' }, { status: 400 });
        }

        console.log(`✅ Stripe payment succeeded. Upgrading user ${userId} to Pro.`);
        await updateSubscriptionInDb(userId, {
          stripe_customer_id: customerId,
          stripe_subscription_id: subscriptionId,
          plan_type: 'pro',
        });
        break;
      }

      case 'customer.subscription.updated': {
        const subscription = event.data.object as Stripe.Subscription;
        const customerId = subscription.customer as string;
        const status = subscription.status;

        // Check if subscription has been cancelled or unpaid
        const planType = (status === 'active' || status === 'trialing') ? 'pro' : 'free';
        
        console.log(`ℹ️ Subscription updated. Customer: ${customerId}, Status: ${status}, Setting plan to: ${planType}`);
        await updatePlanByCustomerId(customerId, planType, subscription.id);
        break;
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        const customerId = subscription.customer as string;

        console.log(`ℹ️ Subscription deleted. Customer: ${customerId}. Demoting to Free.`);
        await updatePlanByCustomerId(customerId, 'free', null);
        break;
      }

      default:
        console.log(`ℹ️ Unhandled Stripe event: ${eventType}`);
    }

    return NextResponse.json({ received: true });
  } catch (error: any) {
    console.error('❌ Webhook handler execution error:', error);
    return NextResponse.json({ error: error?.message || 'Database update failed' }, { status: 500 });
  }
}
