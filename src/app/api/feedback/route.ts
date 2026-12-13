import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import fs from 'fs';
import path from 'path';
import { getAuthenticatedUser } from '@/lib/auth/server';

const FEEDBACK_DB_PATH = path.join(process.cwd(), 'src/lib/feedback_db.json');

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, type, message } = body;

    // Feedback can be anonymous; when logged in, attribute it to the verified user only.
    const authedUser = await getAuthenticatedUser(request);
    const userId = authedUser?.id ?? null;

    if (!message || !type) {
      return NextResponse.json({ error: 'Feedback message and type are required' }, { status: 400 });
    }

    const isSupabaseConfigured = 
      process.env.NEXT_PUBLIC_SUPABASE_URL && 
      !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder');

    let savedToCloud = false;

    if (isSupabaseConfigured) {
      console.log('⚡ Saving feedback to Supabase...');
      // Note: We try to insert into a public.feedback table.
      // If the user hasn't created the table yet, it might fail, so we wrap in try-catch.
      try {
        const { error } = await supabaseAdmin
          .from('feedback')
          .insert({
            user_id: userId || null,
            email: email || null,
            type,
            message,
            created_at: new Date().toISOString()
          });

        if (!error) {
          savedToCloud = true;
        } else {
          console.warn('⚠️ Failed to save to Supabase feedback table, falling back to local file:', error.message);
        }
      } catch (err: any) {
        console.warn('⚠️ Supabase feedback table insert exception, falling back to local file:', err.message);
      }
    }

    // Always fallback to saving locally in development/mock mode so feedback is never lost
    if (!savedToCloud) {
      console.log('⚡ Saving feedback locally to json file...');
      let feedbackList: any[] = [];
      try {
        if (fs.existsSync(FEEDBACK_DB_PATH)) {
          feedbackList = JSON.parse(fs.readFileSync(FEEDBACK_DB_PATH, 'utf-8'));
        }
      } catch (e) {
        console.error('Error reading feedback file:', e);
      }

      feedbackList.push({
        id: 'feed_' + Math.random().toString(36).substring(2, 9),
        user_id: userId || null,
        email: email || null,
        type,
        message,
        created_at: new Date().toISOString()
      });

      try {
        fs.writeFileSync(FEEDBACK_DB_PATH, JSON.stringify(feedbackList, null, 2));
      } catch (e) {
        console.error('Error writing feedback file:', e);
        return NextResponse.json({ error: 'Failed to write feedback locally' }, { status: 500 });
      }
    }

    return NextResponse.json({ success: true, savedToCloud });
  } catch (err: any) {
    console.error('Feedback handler error:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
