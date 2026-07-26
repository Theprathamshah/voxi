import { NextResponse } from 'next/server';
import { getBillingProvider } from '@/lib/billing/adapter';
import { supabaseAdmin } from '@/lib/supabase';
import fs from 'fs';
import path from 'path';

const MOCK_DB_PATH = path.join(process.cwd(), 'src/lib/mock_db.json');

async function updateSubscriptionInDb(userId: string, planType: 'free' | 'pro') {
  const isSupabaseConfigured = 
    process.env.NEXT_PUBLIC_SUPABASE_URL && 
    !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder');

  if (isSupabaseConfigured) {
    console.log(`⚡ Updating Supabase database for user ${userId} to plan ${planType}`);
    const { error } = await supabaseAdmin
      .from('subscriptions')
      .upsert({
        user_id: userId,
        plan_type: planType,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' });

    if (!error) {
      return;
    }
    console.warn(`⚠️ Supabase update failed, falling back to local file DB. Error:`, error.message);
  }

  // Local File Database Fallback
  console.log(`⚡ Updating Local JSON Database for user ${userId} to plan ${planType}`);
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
    plan_type: planType,
    updated_at: new Date().toISOString(),
  };

  try {
    fs.writeFileSync(MOCK_DB_PATH, JSON.stringify(db, null, 2));
    console.log(`✅ Successfully updated local JSON DB for user ${userId}`);
  } catch (e) {
    console.error('Error writing mock DB:', e);
  }
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const headers = request.headers;

  try {
    const provider = getBillingProvider();
    const result = await provider.verifyAndProcessWebhook(rawBody, headers);
    
    console.log(`ℹ️ Processed billing webhook event: ${result.eventType} for user ${result.userId}`);

    if (result.eventType === 'checkout_success' && result.userId) {
      await updateSubscriptionInDb(result.userId, 'pro');
    } else if (result.eventType === 'subscription_deleted' && result.userId) {
      await updateSubscriptionInDb(result.userId, 'free');
    }

    return NextResponse.json({ received: true });
  } catch (err: any) {
    console.error('❌ Billing Webhook Error:', err.message);
    return NextResponse.json({ error: err.message || 'Webhook processing failed' }, { status: 400 });
  }
}
