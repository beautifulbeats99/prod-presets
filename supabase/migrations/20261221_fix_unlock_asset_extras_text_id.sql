-- Fix `invalid input syntax for type uuid: "ns-24"` in `public.unlock_asset_extras`
-- by ensuring `p_asset_id` accepts `text` (matching `public.assets.id`, `public.unlocks.asset_id`,
-- and `public.unlock_asset`) while remaining compatible with existing UUID-formatted IDs.

BEGIN;

-- 1. Ensure `public.unlocks.extras_unlocked` exists and preserve any flags from legacy column names.
ALTER TABLE public.unlocks
  ADD COLUMN IF NOT EXISTS extras_unlocked boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'unlocks'
      AND column_name = 'asset_id'
      AND data_type = 'uuid'
  ) THEN
    ALTER TABLE public.unlocks
      ALTER COLUMN asset_id TYPE text USING asset_id::text;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'unlocks'
      AND column_name = 'has_extras'
  ) THEN
    EXECUTE 'UPDATE public.unlocks SET extras_unlocked = true WHERE COALESCE(has_extras, false) = true AND extras_unlocked = false';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'unlocks'
      AND column_name = 'unlocked_extras'
  ) THEN
    EXECUTE 'UPDATE public.unlocks SET extras_unlocked = true WHERE COALESCE(unlocked_extras, false) = true AND extras_unlocked = false';
  END IF;
END
$$;

-- 2. Drop any existing overloads of `public.unlock_asset_extras` (including `uuid` signatures)
--    so PostgREST never routes calls to a stale `uuid` overload.
DO $$
DECLARE
  fn_record record;
BEGIN
  FOR fn_record IN
    SELECT p.oid::regprocedure AS fn_sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'unlock_asset_extras'
  LOOP
    EXECUTE format('DROP FUNCTION IF EXISTS %s;', fn_record.fn_sig);
  END LOOP;
END
$$;

-- 3. Recreate `public.unlock_asset_extras(p_asset_id text)` to match `unlock_asset(p_asset_id text)`.
CREATE OR REPLACE FUNCTION public.unlock_asset_extras(p_asset_id text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_asset_id text := NULLIF(btrim(p_asset_id), '');
  v_credits integer;
  v_new_balance integer;
  v_has_unlock boolean;
  v_already_unlocked_extras boolean;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF v_asset_id IS NULL THEN
    RAISE EXCEPTION 'Invalid asset ID';
  END IF;

  -- Lock the user's profile row to serialize concurrent credit deductions.
  SELECT credits
  INTO v_credits
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found';
  END IF;

  -- Verify the user has already unlocked the base preset (works for both text IDs like "ns-24" and UUID strings).
  SELECT EXISTS (
    SELECT 1
    FROM public.unlocks
    WHERE user_id = v_user_id
      AND asset_id = v_asset_id
  )
  INTO v_has_unlock;

  IF NOT v_has_unlock THEN
    RAISE EXCEPTION 'Preset must be unlocked before unlocking MIDI + Audio Preview';
  END IF;

  -- Idempotent guard: if extras are already unlocked, return current balance without charging again.
  SELECT EXISTS (
    SELECT 1
    FROM public.unlocks
    WHERE user_id = v_user_id
      AND asset_id = v_asset_id
      AND COALESCE(extras_unlocked, false) = true
  )
  INTO v_already_unlocked_extras;

  IF v_already_unlocked_extras THEN
    RETURN COALESCE(v_credits, 0);
  END IF;

  IF COALESCE(v_credits, 0) < 1 THEN
    RAISE EXCEPTION 'Insufficient credits';
  END IF;

  UPDATE public.profiles
  SET credits = credits - 1
  WHERE id = v_user_id
  RETURNING credits INTO v_new_balance;

  UPDATE public.unlocks
  SET extras_unlocked = true
  WHERE user_id = v_user_id
    AND asset_id = v_asset_id;

  RETURN v_new_balance;
END;
$$;

REVOKE ALL ON FUNCTION public.unlock_asset_extras(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unlock_asset_extras(text) TO authenticated;

COMMIT;

-- Refresh PostgREST schema cache so the new `text` signature takes effect immediately.
NOTIFY pgrst, 'reload schema';
