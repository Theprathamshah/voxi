-- Voxi database schema (Supabase / PostgreSQL)
-- Safe to re-run: every statement is idempotent. Run the whole file in the
-- Supabase SQL Editor after pulling changes.

-- ---------------------------------------------------------------------------
-- Subscriptions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscriptions (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Billing provider ids (Stripe or Dodo, depending on BILLING_PROVIDER).
  -- Column names kept as stripe_* for compatibility with existing data.
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  plan_type TEXT DEFAULT 'free' CHECK (plan_type IN ('free', 'pro')),
  credits_used INTEGER DEFAULT 0,
  exports_today INTEGER DEFAULT 0,
  last_export_date DATE DEFAULT CURRENT_DATE,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

-- Users can read their own subscription (needed for realtime updates).
-- All writes go through the server with the service role key.
DROP POLICY IF EXISTS "Users can view their own subscription" ON public.subscriptions;
CREATE POLICY "Users can view their own subscription"
  ON public.subscriptions
  FOR SELECT
  USING (auth.uid() = user_id);

-- Provision a free subscription when a user signs up.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO public.subscriptions (user_id, plan_type)
  VALUES (new.id, 'free')
  ON CONFLICT (user_id) DO NOTHING;
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Realtime: lets the page see plan changes (e.g. "upgraded to PRO") live.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'subscriptions'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.subscriptions;
  END IF;
END;
$$;

-- Atomically consume one export. The limit check and the increment are a
-- single UPDATE (row-locked), so parallel requests cannot exceed the limit.
-- Returns allowed=false when the free daily limit is reached.
-- Raises 'subscription_not_found' if the user has no row.
CREATE OR REPLACE FUNCTION public.consume_export(p_user_id UUID, p_daily_limit INTEGER DEFAULT 3)
RETURNS TABLE (allowed BOOLEAN, plan TEXT, exports_today INTEGER)
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
DECLARE
  r public.subscriptions%ROWTYPE;
BEGIN
  UPDATE public.subscriptions s
     SET exports_today = CASE WHEN s.last_export_date = CURRENT_DATE THEN s.exports_today + 1 ELSE 1 END,
         last_export_date = CURRENT_DATE,
         updated_at = now()
   WHERE s.user_id = p_user_id
     AND s.plan_type <> 'pro'
     AND (s.last_export_date IS DISTINCT FROM CURRENT_DATE OR s.exports_today < p_daily_limit)
  RETURNING * INTO r;

  IF FOUND THEN
    RETURN QUERY SELECT TRUE, r.plan_type, r.exports_today;
    RETURN;
  END IF;

  -- Not updated: either Pro (allowed, not counted) or limit reached.
  SELECT * INTO r FROM public.subscriptions WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'subscription_not_found';
  END IF;

  RETURN QUERY SELECT (r.plan_type = 'pro'), r.plan_type, r.exports_today;
END;
$$;

-- Only the server (service role) may call it; never the public anon key.
REVOKE EXECUTE ON FUNCTION public.consume_export(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_export(UUID, INTEGER) TO service_role;

-- ---------------------------------------------------------------------------
-- Feedback
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  email TEXT,
  type TEXT NOT NULL CHECK (type IN ('bug', 'idea', 'other')),
  message TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Hashed client IP, used only for rate limiting.
ALTER TABLE public.feedback ADD COLUMN IF NOT EXISTS ip_hash TEXT;
CREATE INDEX IF NOT EXISTS feedback_ip_hash_created_at_idx ON public.feedback (ip_hash, created_at);

ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;

-- Feedback is inserted by the server (service role), which applies rate
-- limits. A public insert policy would let anyone bypass them with the anon
-- key, so it is removed.
DROP POLICY IF EXISTS "Anyone can submit feedback" ON public.feedback;
