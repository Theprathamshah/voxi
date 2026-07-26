import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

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

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get('userId');

  if (!userId) {
    return NextResponse.json({ error: 'userId parameter is required' }, { status: 400 });
  }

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
  try {
    const body = await request.json();
    const { userId, ...updateData } = body;

    if (!userId) {
      return NextResponse.json({ error: 'userId is required' }, { status: 400 });
    }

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
