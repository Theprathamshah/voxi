import { supabase } from '@/lib/supabase';

/**
 * fetch() wrapper that attaches the current session's access token as
 * `Authorization: Bearer <token>` so API routes can identify the caller.
 */
export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const token: string | undefined = data?.session?.access_token;

  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);

  return fetch(input, { ...init, headers });
}
