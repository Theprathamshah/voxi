'use client';

import { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

/** The signed-in Supabase user (or null), kept in sync with auth changes. */
export function useAuthUser() {
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then((res: { data?: { session?: { user?: User } | null } }) => {
      setUser(res?.data?.session?.user ?? null);
    });

    const { data } = supabase.auth.onAuthStateChange((_event: string, session: { user?: User } | null) => {
      setUser(session?.user ?? null);
    });

    return () => data?.subscription?.unsubscribe();
  }, []);

  return user;
}
