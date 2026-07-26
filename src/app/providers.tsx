"use client";

import React, { useEffect } from 'react';
import posthog from 'posthog-js';
import { PostHogProvider } from 'posthog-js/react';

export function PHProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
    const host = process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com';

    if (key) {
      posthog.init(key, {
        api_host: host,
        person_profiles: 'identified_only', // PostHog best practice
        capture_pageview: true, // Automatically capture pageviews
      });
    } else {
      console.warn("PostHog key is missing. Add NEXT_PUBLIC_POSTHOG_KEY to your environment variables to enable analytics.");
    }
  }, []);

  return <PostHogProvider client={posthog}>{children}</PostHogProvider>;
}
