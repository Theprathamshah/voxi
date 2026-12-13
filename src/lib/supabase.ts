import { createClient } from '@supabase/supabase-js';

const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const isValidUrl = rawUrl.startsWith('http://') || rawUrl.startsWith('https://');
const safeSupabaseUrl = isValidUrl ? rawUrl : 'https://placeholder.supabase.co';

const isMockMode = 
  !isValidUrl || 
  rawUrl.includes('placeholder') ||
  !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY.includes('placeholder');

// Mock auth is a local-development convenience only. A production build with
// missing/placeholder Supabase config must NOT quietly fall back to it.
const isDevelopment = process.env.NODE_ENV === 'development';
const useMockClient = isMockMode && isDevelopment;
const isMisconfiguredProduction = isMockMode && !isDevelopment;

if (useMockClient && typeof window !== 'undefined') {
  console.log('⚠️ Running Supabase in Local Mock Mode. Auth & DB queries will use localStorage and /api/mock-db.');
}

if (isMisconfiguredProduction) {
  console.error(
    '❌ Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY missing or placeholder). ' +
    'Sign-in is DISABLED. Set these environment variables and redeploy.'
  );
}

// Keep the real clients initialized to prevent import crashes
const realSupabase = createClient(
  safeSupabaseUrl,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder_anon_key'
);

const realSupabaseAdmin = typeof window === 'undefined'
  ? createClient(
      safeSupabaseUrl,
      process.env.SUPABASE_SERVICE_ROLE_KEY || 'placeholder_service_key',
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    )
  : null as any;

// Stable fake user id per email, so each test email is its own account
// (previously every login shared one id).
function mockUserIdForEmail(email: string): string {
  const normalized = (email || '').trim().toLowerCase();
  let hash = 5381;
  for (let i = 0; i < normalized.length; i++) {
    hash = ((hash << 5) + hash + normalized.charCodeAt(i)) >>> 0;
  }
  return 'mock_user_' + hash.toString(36);
}

// Mock access token format; must match MOCK_TOKEN_PREFIX in lib/auth/server.ts.
// The server only accepts these tokens in local development.
function mockAuthHeaders(userId: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer mock:${userId}`,
  };
}

// Define Mock client class for local testing and zero-setup trials
class MockSupabaseClient {
  auth = {
    async getSession(): Promise<{ data: { session: any } }> {
      if (typeof window === 'undefined') return { data: { session: null } };
      const userStr = localStorage.getItem('voxi_mock_user');
      if (!userStr) return { data: { session: null } };
      const user = JSON.parse(userStr);
      return { data: { session: { user, access_token: `mock:${user.id}` } } };
    },
    
    onAuthStateChange(callback: (event: string, session: any) => void) {
      if (typeof window === 'undefined') return { data: { subscription: { unsubscribe: () => {} } } };
      
      const handler = () => {
        const userStr = localStorage.getItem('voxi_mock_user');
        const user = userStr ? JSON.parse(userStr) : null;
        callback('SIGNED_IN', user ? { user } : null);
      };
      
      window.addEventListener('voxi_auth_change', handler);
      
      // Trigger initial call
      setTimeout(() => {
        const userStr = localStorage.getItem('voxi_mock_user');
        const user = userStr ? JSON.parse(userStr) : null;
        callback('INITIAL_SESSION', user ? { user } : null);
      }, 0);

      return {
        data: {
          subscription: {
            unsubscribe: () => {
              window.removeEventListener('voxi_auth_change', handler);
            }
          }
        }
      };
    },
    
    async signUp({ email }: any): Promise<{ data: { user: any; session: any }; error: any }> {
      if (typeof window === 'undefined') return { data: { user: null, session: null }, error: null };
      const userId = mockUserIdForEmail(email);
      const user = { id: userId, email };
      localStorage.setItem('voxi_mock_user', JSON.stringify(user));
      
      // Initialize mock subscription in mock_db endpoint
      try {
        await fetch('/api/mock-db', {
          method: 'POST',
          headers: mockAuthHeaders(userId),
          body: JSON.stringify({ plan_type: 'free' })
        });
      } catch (err) {
        console.error('Mock DB initialize failed:', err);
      }

      window.dispatchEvent(new Event('voxi_auth_change'));
      return { data: { user, session: { user } }, error: null };
    },
    
    async signInWithPassword({ email }: any): Promise<{ data: { user: any; session: any }; error: any }> {
      if (typeof window === 'undefined') return { data: { user: null, session: null }, error: null };
      const userId = mockUserIdForEmail(email);
      const user = { id: userId, email };
      localStorage.setItem('voxi_mock_user', JSON.stringify(user));

      // Never grant a plan on login. Existing records keep their plan; new ones
      // start on free (the GET returns free defaults until something is written).
      // To test Pro locally, run the real upgrade path:
      //   node scripts/test-webhook.js <mock user id>
      console.log(`[Mock auth] Signed in as ${userId}`);

      window.dispatchEvent(new Event('voxi_auth_change'));
      return { data: { user, session: { user } }, error: null };
    },
    
    async signOut(): Promise<{ error: any }> {
      if (typeof window === 'undefined') return { error: null };
      localStorage.removeItem('voxi_mock_user');
      window.dispatchEvent(new Event('voxi_auth_change'));
      return { error: null };
    }
  };

  from(table: string) {
    if (table !== 'subscriptions') {
      return realSupabase.from(table);
    }

    return {
      select: () => ({
        single: async () => {
          if (typeof window === 'undefined') return { data: null, error: { message: 'SSR' } };
          const userStr = localStorage.getItem('voxi_mock_user');
          if (!userStr) return { data: null, error: { message: 'Not logged in' } };
          const user = JSON.parse(userStr);

          try {
            const res = await fetch('/api/mock-db', { headers: mockAuthHeaders(user.id) });
            const data = await res.json();
            return { data, error: data.error ? data : null };
          } catch (err: any) {
            return { data: null, error: err };
          }
        }
      }),
      upsert: async (row: any) => {
        const userStr = typeof window !== 'undefined' ? localStorage.getItem('voxi_mock_user') : null;
        if (!userStr) return { data: null, error: { message: 'Not logged in' } };
        const user = JSON.parse(userStr);
        try {
          const res = await fetch('/api/mock-db', {
            method: 'POST',
            headers: mockAuthHeaders(user.id),
            body: JSON.stringify(row)
          });
          const data = await res.json();
          return { data: data.data, error: data.error ? data : null };
        } catch (err: any) {
          return { data: null, error: err };
        }
      },
      update: async (row: any) => {
        return { data: null, error: null };
      }
    };
  }

  channel(name: string) {
    // Return a polling channel simulator to mock postgres realtime subscription updates
    return {
      on: (type: string, filter: any, callback: any) => {
        let intervalId: any;
        let lastDataStr = '';

        if (typeof window !== 'undefined') {
          const getUpdatedSub = async () => {
            const userStr = localStorage.getItem('voxi_mock_user');
            if (userStr) {
              const user = JSON.parse(userStr);
              try {
                const res = await fetch('/api/mock-db', { headers: mockAuthHeaders(user.id) });
                if (res.ok) {
                  const data = await res.json();
                  const dataStr = JSON.stringify(data);
                  
                  // Only trigger callback when database content actually changes
                  if (dataStr !== lastDataStr) {
                    lastDataStr = dataStr;
                    callback({ new: data });
                  }
                }
              } catch (e) {
                // ignore
              }
            }
          };

          // Poll every 1.5 seconds
          intervalId = setInterval(getUpdatedSub, 1500);
        }
        return {
          subscribe: () => {
            return {
              unsubscribe: () => {
                if (intervalId) clearInterval(intervalId);
              }
            };
          }
        };
      }
    };
  }

  removeChannel(channel: any) {
    if (channel && typeof channel.unsubscribe === 'function') {
      channel.unsubscribe();
    }
  }
}

// Used when a production build is missing Supabase config: every auth call
// fails with a visible error instead of silently using mock auth.
const NOT_CONFIGURED_ERROR = {
  message: 'Sign-in is temporarily unavailable (authentication is not configured). Please try again later.',
};

class DisabledSupabaseClient {
  auth = {
    async getSession() {
      return { data: { session: null }, error: null };
    },
    onAuthStateChange(callback: (event: string, session: any) => void) {
      setTimeout(() => callback('INITIAL_SESSION', null), 0);
      return { data: { subscription: { unsubscribe: () => {} } } };
    },
    async signUp() {
      return { data: { user: null, session: null }, error: NOT_CONFIGURED_ERROR };
    },
    async signInWithPassword() {
      return { data: { user: null, session: null }, error: NOT_CONFIGURED_ERROR };
    },
    async signOut() {
      return { error: null };
    },
  };

  from(table: string) {
    return realSupabase.from(table);
  }

  channel(name: string) {
    return realSupabase.channel(name);
  }

  removeChannel(channel: any) {
    return realSupabase.removeChannel(channel);
  }
}

// Export the active clients
export const supabase = useMockClient
  ? (new MockSupabaseClient() as any)
  : isMisconfiguredProduction
    ? (new DisabledSupabaseClient() as any)
    : realSupabase;
export const supabaseAdmin = realSupabaseAdmin;
export const IS_SUPABASE_MOCKED = isMockMode;
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
