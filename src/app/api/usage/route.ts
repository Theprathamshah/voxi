import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import fs from 'fs';
import path from 'path';
import { getAuthenticatedUser } from '@/lib/auth/server';

const MOCK_DB_PATH = path.join(process.cwd(), 'src/lib/mock_db.json');

// Helper to query and increment local JSON database usage
function handleLocalUsage(userId: string) {
  let db: any = {};
  if (fs.existsSync(MOCK_DB_PATH)) {
    try {
      db = JSON.parse(fs.readFileSync(MOCK_DB_PATH, 'utf-8'));
    } catch (e) {
      console.error('Error reading mock DB in usage handler:', e);
    }
  }

  const sub = db[userId] || {
    user_id: userId,
    plan_type: 'free',
    exports_today: 0,
    last_export_date: new Date().toISOString().split('T')[0],
  };

  if (sub.plan_type === 'pro') {
    return { status: 200, data: { success: true, plan: 'pro' } };
  }

  const todayStr = new Date().toISOString().split('T')[0];
  const lastExportStr = sub.last_export_date || '';

  if (lastExportStr !== todayStr) {
    sub.exports_today = 1;
    sub.last_export_date = todayStr;
    db[userId] = sub;
    fs.writeFileSync(MOCK_DB_PATH, JSON.stringify(db, null, 2));
    return { status: 200, data: { success: true, plan: 'free', exportsToday: 1, exportsRemaining: 2 } };
  }

  if (sub.exports_today >= 3) {
    return { status: 400, data: { error: 'limit_reached', exportsToday: sub.exports_today, exportsRemaining: 0 } };
  }

  sub.exports_today = (sub.exports_today || 0) + 1;
  db[userId] = sub;
  fs.writeFileSync(MOCK_DB_PATH, JSON.stringify(db, null, 2));
  return { status: 200, data: { success: true, plan: 'free', exportsToday: sub.exports_today, exportsRemaining: 3 - sub.exports_today } };
}

// Helper to query and increment Supabase usage
async function handleSupabaseUsage(userId: string) {
  const { data, error } = await supabaseAdmin
    .from('subscriptions')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Subscription not found');
  }

  if (data.plan_type === 'pro') {
    return { status: 200, data: { success: true, plan: 'pro' } };
  }

  const todayStr = new Date().toISOString().split('T')[0];
  const lastExportStr = data.last_export_date || '';

  if (lastExportStr !== todayStr) {
    const { error: updateErr } = await supabaseAdmin
      .from('subscriptions')
      .update({
        exports_today: 1,
        last_export_date: todayStr,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId);

    if (updateErr) throw updateErr;
    return { status: 200, data: { success: true, plan: 'free', exportsToday: 1, exportsRemaining: 2 } };
  }

  if (data.exports_today >= 3) {
    return { status: 400, data: { error: 'limit_reached', exportsToday: data.exports_today, exportsRemaining: 0 } };
  }

  const newCount = (data.exports_today || 0) + 1;
  const { error: updateErr } = await supabaseAdmin
    .from('subscriptions')
    .update({
      exports_today: newCount,
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', userId);

  if (updateErr) throw updateErr;
  return { status: 200, data: { success: true, plan: 'free', exportsToday: newCount, exportsRemaining: 3 - newCount } };
}

// POST: Increment the export count
export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const userId = user.id;

    const isSupabaseConfigured = 
      process.env.NEXT_PUBLIC_SUPABASE_URL && 
      !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder');

    if (isSupabaseConfigured) {
      try {
        const result = await handleSupabaseUsage(userId);
        return NextResponse.json(result.data, { status: result.status });
      } catch (err: any) {
        console.warn('⚠️ Supabase usage check failed, falling back to local file DB:', err.message);
      }
    }

    // Local DB fallback
    const result = handleLocalUsage(userId);
    return NextResponse.json(result.data, { status: result.status });
  } catch (err: any) {
    console.error('Usage tracker error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to increment usage' }, { status: 500 });
  }
}

// GET: Retrieve current remaining exports count
export async function GET(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const userId = user.id;

    const isSupabaseConfigured = 
      process.env.NEXT_PUBLIC_SUPABASE_URL && 
      !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder');

    let sub: any = null;

    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabaseAdmin
          .from('subscriptions')
          .select('*')
          .eq('user_id', userId)
          .single();
        if (!error && data) {
          sub = data;
        }
      } catch (e) {
        // ignore and fallback
      }
    }

    if (!sub) {
      // Local DB lookup
      let db: any = {};
      if (fs.existsSync(MOCK_DB_PATH)) {
        db = JSON.parse(fs.readFileSync(MOCK_DB_PATH, 'utf-8'));
      }
      sub = db[userId] || {
        user_id: userId,
        plan_type: 'free',
        exports_today: 0,
        last_export_date: new Date().toISOString().split('T')[0],
      };
    }

    const todayStr = new Date().toISOString().split('T')[0];
    const lastExportStr = sub.last_export_date || '';
    
    const exportsToday = lastExportStr === todayStr ? (sub.exports_today || 0) : 0;
    const exportsRemaining = sub.plan_type === 'pro' ? 99999 : Math.max(0, 3 - exportsToday);

    return NextResponse.json({
      plan: sub.plan_type,
      exportsToday,
      exportsRemaining,
      isPro: sub.plan_type === 'pro',
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to read usage' }, { status: 500 });
  }
}
