'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { authFetch } from '@/lib/auth/client';

export type SubscriptionData = {
  plan_type: 'free' | 'pro';
  exports_today?: number;
};

/** Reads the caller's plan from the API. Never throws; falls back to free. */
async function fetchUsage(): Promise<SubscriptionData> {
  try {
    const res = await authFetch('/api/usage');
    if (!res.ok) throw new Error(`usage ${res.status}`);
    const data = await res.json();
    return { plan_type: data.plan, exports_today: data.exportsToday };
  } catch (err) {
    console.error('Fetch subscription error:', err);
    return { plan_type: 'free', exports_today: 0 };
  }
}

/**
 * The user's plan and today's export count. Loads from /api/usage and listens
 * for realtime changes (e.g. the billing webhook upgrading the account).
 * `onUpgraded` fires once when the plan changes to Pro while the page is open.
 */
export function useSubscription(user: User | null, onUpgraded: () => void) {
  // Tagged with the user it belongs to, so a previous user's data is never shown.
  const [state, setState] = useState<{ userId: string; data: SubscriptionData } | null>(null);
  const subscription = user && state?.userId === user.id ? state.data : null;
  const notifiedProRef = useRef<string | null>(null);
  const onUpgradedRef = useRef(onUpgraded);
  useEffect(() => {
    onUpgradedRef.current = onUpgraded;
  }, [onUpgraded]);

  const userId = user?.id ?? null;

  const refresh = useCallback(async () => {
    if (!userId) return;
    const data = await fetchUsage();
    setState({ userId, data });
  }, [userId]);

  useEffect(() => {
    if (!user) return;

    // Already Pro on load: don't show the "upgraded" toast.
    fetchUsage().then((data) => {
      setState({ userId: user.id, data });
      notifiedProRef.current = data.plan_type === 'pro' ? user.id : null;
    });

    const channel = supabase
      .channel(`subscription-updates-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'subscriptions', filter: `user_id=eq.${user.id}` },
        (payload: { new: SubscriptionData }) => {
          const next = payload.new;
          setState({ userId: user.id, data: next });

          if (next.plan_type === 'pro') {
            if (notifiedProRef.current !== user.id) {
              notifiedProRef.current = user.id;
              onUpgradedRef.current();
            }
          } else {
            notifiedProRef.current = null;
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

  return { subscription, refresh, isPro: subscription?.plan_type === 'pro' };
}
