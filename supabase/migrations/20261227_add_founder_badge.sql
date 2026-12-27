-- Add exclusive "Founder" badge support for the first 100 members on Virtual Presets.
-- 1. Adds `is_founder` boolean column (default false) to `public.profiles`.
-- 2. Immediately backfills existing accounts (ordered by earliest creation time, up to 100) to `is_founder = true`.
-- 3. Creates `public.assign_founder_badge(p_user_id uuid)` using `pg_advisory_xact_lock`
--    so concurrent signups/checkouts can never race past 100 Founders.

BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_founder boolean NOT NULL DEFAULT false;

-- Backfill existing accounts ordered by earliest signup (`auth.users.created_at`, falling back to `profiles.updated_at`), up to 100.
UPDATE public.profiles p
SET is_founder = true
WHERE p.id IN (
  SELECT p2.id
  FROM public.profiles p2
  LEFT JOIN auth.users u ON u.id = p2.id
  ORDER BY COALESCE(u.created_at, p2.updated_at, now()) ASC, p2.id ASC
  LIMIT 100
);

CREATE OR REPLACE FUNCTION public.assign_founder_badge(p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_already_founder boolean;
  v_founder_count integer;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN false;
  END IF;

  -- Serialize founder-spot checks within this transaction to prevent race conditions past 100
  PERFORM pg_advisory_xact_lock(hashtext('virtual_presets_founder_badge_100'));

  SELECT is_founder
  INTO v_already_founder
  FROM public.profiles
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_already_founder THEN
    RETURN true;
  END IF;

  SELECT COUNT(*)
  INTO v_founder_count
  FROM public.profiles
  WHERE is_founder = true;

  IF v_founder_count < 100 THEN
    UPDATE public.profiles
    SET is_founder = true
    WHERE id = p_user_id;

    RETURN true;
  END IF;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_founder_badge(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.assign_founder_badge(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.assign_founder_badge(uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.assign_founder_badge(uuid) TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
