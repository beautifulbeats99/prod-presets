-- Add `has_used_trial` flag on `public.profiles` to enforce one $1 7-day trial per user,
-- and ensure `subscription_plan` accepts the new 2-tier plan slugs alongside legacy values.

BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS has_used_trial boolean NOT NULL DEFAULT false;

-- If an older CHECK constraint restricts `subscription_plan` only to ('monthly', 'annual'),
-- drop it so 'beginner_monthly', 'beginner_yearly', 'pro_monthly', 'pro_yearly', and 'trial' work cleanly.
DO $$
DECLARE
  con record;
BEGIN
  FOR con IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'profiles'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%subscription_plan%'
  LOOP
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS %I;', con.conname);
  END LOOP;
END
$$;

COMMIT;

NOTIFY pgrst, 'reload schema';
