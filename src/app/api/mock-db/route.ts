import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { getAuthenticatedUser, isMockDevMode } from '@/lib/auth/server';

const MOCK_DB_PATH = path.join(process.cwd(), 'src/lib/mock_db.json');

// Ensure database file exists
function readDb() {
  try {
    if (!fs.existsSync(MOCK_DB_PATH)) {
      fs.writeFileSync(MOCK_DB_PATH, JSON.stringify({}));
    }
    const data = fs.readFileSync(MOCK_DB_PATH, 'utf-8');
    return JSON.parse(data);
  } catch (err) {
    console.error('Error reading mock DB:', err);
    return {};
  }
}

function writeDb(db: any) {
  try {
    fs.writeFileSync(MOCK_DB_PATH, JSON.stringify(db, null, 2));
  } catch (err) {
    console.error('Error writing mock DB:', err);
  }
}

// This route only exists for local development without a Supabase project.
// Everywhere else it behaves as if it does not exist.
function notFound() {
  return NextResponse.json({ error: 'Not found' }, { status: 404 });
}

function unauthorized() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

export async function GET(request: Request) {
  if (!isMockDevMode()) return notFound();

  const user = await getAuthenticatedUser(request);
  if (!user) return unauthorized();
  const userId = user.id;

  const db = readDb();
  const subscription = db[userId] || {
    user_id: userId,
    stripe_customer_id: null,
    stripe_subscription_id: null,
    plan_type: 'free',
    credits_used: 0,
    exports_today: 0,
    last_export_date: new Date().toISOString().split('T')[0],
  };

  return NextResponse.json(subscription);
}

export async function POST(request: Request) {
  if (!isMockDevMode()) return notFound();

  const user = await getAuthenticatedUser(request);
  if (!user) return unauthorized();
  const userId = user.id;

  try {
    const body = await request.json();
    // Never let the body choose (or change) which user is written.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { userId: _ignored, user_id: _ignored2, ...updateData } = body;

    const db = readDb();
    db[userId] = {
      ...(db[userId] || {
        user_id: userId,
        stripe_customer_id: null,
        stripe_subscription_id: null,
        plan_type: 'free',
        credits_used: 0,
        exports_today: 0,
        last_export_date: new Date().toISOString().split('T')[0],
      }),
      ...updateData,
      updated_at: new Date().toISOString(),
    };

    writeDb(db);
    return NextResponse.json({ success: true, data: db[userId] });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to update mock database' }, { status: 500 });
  }
}
