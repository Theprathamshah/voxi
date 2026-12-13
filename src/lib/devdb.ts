import fs from 'fs';
import path from 'path';
import { isMockDevMode } from '@/lib/auth/server';

/**
 * Tiny JSON-file store used ONLY for local development without Supabase.
 * Files live in `.dev-data/` (git-ignored). Any use outside local mock mode
 * throws, so production can never silently write data to the server's disk.
 */
const DATA_DIR = path.join(process.cwd(), '.dev-data');

function assertDevOnly() {
  if (!isMockDevMode()) {
    throw new Error('Local JSON storage is only available in local development without Supabase.');
  }
}

export function readDevJson<T>(name: string, fallback: T): T {
  assertDevOnly();
  const file = path.join(DATA_DIR, name);
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, 'utf-8')) as T;
}

export function writeDevJson<T>(name: string, data: T): void {
  assertDevOnly();
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(path.join(DATA_DIR, name), JSON.stringify(data, null, 2));
}

/** Shape of a subscription row in the dev store (mirrors public.subscriptions). */
export interface DevSubscription {
  user_id: string;
  plan_type: 'free' | 'pro';
  exports_today?: number;
  last_export_date?: string;
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
  credits_used?: number;
  updated_at?: string;
}

export type DevSubscriptionDb = Record<string, DevSubscription>;
export const DEV_SUBSCRIPTIONS_FILE = 'subscriptions.json';
export const DEV_FEEDBACK_FILE = 'feedback.json';
