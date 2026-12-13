import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { supabaseAdmin, IS_SUPABASE_MOCKED } from '@/lib/supabase';
import { getAuthenticatedUser } from '@/lib/auth/server';
import { readDevJson, writeDevJson, DEV_FEEDBACK_FILE } from '@/lib/devdb';

const FEEDBACK_TYPES = new Set(['bug', 'idea', 'other']);
const MAX_MESSAGE_LENGTH = 2000;
const MAX_EMAIL_LENGTH = 254;
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;

interface FeedbackRow {
  id?: string;
  user_id: string | null;
  email: string | null;
  type: string;
  message: string;
  ip_hash: string;
  created_at: string;
}

function clientIpHash(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  const ip = forwarded?.split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown';
  return crypto
    .createHash('sha256')
    .update(`${process.env.FEEDBACK_IP_SALT || 'voxi'}:${ip}`)
    .digest('hex');
}

function badRequest(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return badRequest('Invalid request body');

  const type = body.type;
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  const email = typeof body.email === 'string' && body.email.trim() ? body.email.trim() : null;

  if (!FEEDBACK_TYPES.has(type)) return badRequest('Invalid feedback type');
  if (!message) return badRequest('Feedback message is required');
  if (message.length > MAX_MESSAGE_LENGTH) return badRequest(`Message must be ${MAX_MESSAGE_LENGTH} characters or fewer`);
  if (email && (email.length > MAX_EMAIL_LENGTH || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return badRequest('Invalid email address');
  }

  // Anonymous feedback is allowed; when logged in, attribute it to the verified user only.
  const authedUser = await getAuthenticatedUser(request);
  const ipHash = clientIpHash(request);
  const since = new Date(Date.now() - RATE_LIMIT_WINDOW_MS).toISOString();

  const row: FeedbackRow = {
    user_id: authedUser?.id ?? null,
    email,
    type,
    message,
    ip_hash: ipHash,
    created_at: new Date().toISOString(),
  };

  const tooMany = () =>
    NextResponse.json({ error: 'Too many feedback messages. Please try again in a few minutes.' }, { status: 429 });

  try {
    if (IS_SUPABASE_MOCKED) {
      const list = readDevJson<FeedbackRow[]>(DEV_FEEDBACK_FILE, []);
      const recent = list.filter((f) => f.ip_hash === ipHash && f.created_at > since).length;
      if (recent >= RATE_LIMIT_MAX) return tooMany();
      list.push({ id: crypto.randomUUID(), ...row });
      writeDevJson(DEV_FEEDBACK_FILE, list);
      return NextResponse.json({ success: true });
    }

    const { count, error: countError } = await supabaseAdmin
      .from('feedback')
      .select('id', { count: 'exact', head: true })
      .eq('ip_hash', ipHash)
      .gte('created_at', since);
    if (countError) throw new Error(countError.message);
    if ((count ?? 0) >= RATE_LIMIT_MAX) return tooMany();

    const { error } = await supabaseAdmin.from('feedback').insert(row);
    if (error) throw new Error(error.message);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('❌ Feedback save failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'Failed to save feedback. Please try again.' }, { status: 500 });
  }
}
