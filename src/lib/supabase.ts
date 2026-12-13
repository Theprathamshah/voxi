import { createClient } from '@supabase/supabase-js';

const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const isValidUrl = rawUrl.startsWith('http://') || rawUrl.startsWith('https://');
const safeSupabaseUrl = isValidUrl ? rawUrl : 'https://placeholder.supabase.co';

const isMockMode = 
  !isValidUrl || 
  rawUrl.includes('placeholder') ||
  !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY.includes('placeholder');

if (isMockMode && typeof window !== 'undefined') {
  console.log('⚠️ Running Supabase in Local Mock Mode. Auth & DB queries will use localStorage and /api/mock-db.');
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
      const userId = 'mock_user_' + Math.random().toString(36).substring(2, 9);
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
      const userId = 'mock_user_123'; // Static user ID for easy simulation
      const user = { id: userId, email };
      localStorage.setItem('voxi_mock_user', JSON.stringify(user));
      
      // Check/create mock subscription without overriding premium status
      try {
        const checkRes = await fetch('/api/mock-db', { headers: mockAuthHeaders(userId) });
        const existing = await checkRes.json();
        
        if (!checkRes.ok || existing.error || existing.plan_type !== 'pro') {
          await fetch('/api/mock-db', {
            method: 'POST',
            headers: mockAuthHeaders(userId),
            body: JSON.stringify({ plan_type: 'pro' })
          });
        }
      } catch (err) {
        console.error('Mock DB check/create failed:', err);
      }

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

// Export the active clients
export const supabase = isMockMode ? (new MockSupabaseClient() as any) : realSupabase;
export const supabaseAdmin = realSupabaseAdmin;
export const IS_SUPABASE_MOCKED = isMockMode;
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
