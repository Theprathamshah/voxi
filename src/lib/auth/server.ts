import { supabaseAdmin, IS_SUPABASE_MOCKED } from '@/lib/supabase';

export interface AuthenticatedUser {
  id: string;
  email: string | null;
}

/** Prefix used by the local mock auth client for its fake access tokens. */
export const MOCK_TOKEN_PREFIX = 'mock:';

/** True only when running locally without a real Supabase project. */
export function isMockDevMode(): boolean {
  return IS_SUPABASE_MOCKED && process.env.NODE_ENV === 'development';
}

function getBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/**
 * Resolves the caller from the `Authorization: Bearer <access_token>` header.
 * The user id is never taken from the request body or query string.
 *
 * - Real mode: the token is verified with Supabase (`auth.getUser`).
 * - Mock mode: fake `mock:<id>` tokens are accepted ONLY in local development.
 *   In any other environment mock mode fails closed (returns null).
 */
export async function getAuthenticatedUser(request: Request): Promise<AuthenticatedUser | null> {
  const token = getBearerToken(request);
  if (!token) return null;

  if (IS_SUPABASE_MOCKED) {
    if (!isMockDevMode() || !token.startsWith(MOCK_TOKEN_PREFIX)) return null;
    const id = token.slice(MOCK_TOKEN_PREFIX.length);
    return id ? { id, email: null } : null;
  }

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user) return null;
  return { id: data.user.id, email: data.user.email ?? null };
}
