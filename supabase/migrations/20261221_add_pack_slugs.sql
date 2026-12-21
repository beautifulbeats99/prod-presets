-- Ensure every preset pack in public.packs has a clean, unique, URL-safe slug
-- Safe to run multiple times (idempotent). Works whether public.packs.id is uuid or text.

-- 1. Add slug column if not already present
ALTER TABLE public.packs
  ADD COLUMN IF NOT EXISTS slug text;

-- 2. Helper function to normalize any title or slug into a clean URL-safe slug
CREATE OR REPLACE FUNCTION public.slugify_pack_text(input_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(
    NULLIF(
      trim(
        both '-' FROM regexp_replace(
          lower(trim(COALESCE(input_text, ''))),
          '[^a-z0-9]+',
          '-',
          'g'
        )
      ),
      ''
    ),
    'pack'
  );
$$;

-- 3. Backfill clean, unique slugs for all existing packs (oldest keeps base slug; collisions get -2, -3, ...)
DO $$
DECLARE
  rec         record;
  v_base      text;
  v_candidate text;
  v_suffix    integer;
BEGIN
  -- Clear whitespace-only slugs so they regenerate cleanly from title
  UPDATE public.packs
  SET slug = NULL
  WHERE slug IS NOT NULL AND btrim(slug) = '';

  FOR rec IN
    SELECT id::text AS id_text, title, slug
    FROM public.packs
    ORDER BY created_at ASC NULLS LAST, id::text ASC
  LOOP
    v_base := public.slugify_pack_text(COALESCE(NULLIF(btrim(rec.slug), ''), rec.title));
    v_candidate := v_base;
    v_suffix := 2;

    WHILE EXISTS (
      SELECT 1
      FROM public.packs p
      WHERE p.slug = v_candidate
        AND p.id::text IS DISTINCT FROM rec.id_text
    ) LOOP
      v_candidate := v_base || '-' || v_suffix;
      v_suffix := v_suffix + 1;
    END LOOP;

    UPDATE public.packs
    SET slug = v_candidate
    WHERE id::text = rec.id_text
      AND slug IS DISTINCT FROM v_candidate;
  END LOOP;
END $$;

-- 4. Enforce NOT NULL and UNIQUE constraint/index on slug
ALTER TABLE public.packs
  ALTER COLUMN slug SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS packs_slug_unique_idx
  ON public.packs (slug);

-- 5. Trigger function to auto-generate and deduplicate slugs on every INSERT or UPDATE
CREATE OR REPLACE FUNCTION public.generate_unique_pack_slug()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_base      text;
  v_candidate text;
  v_suffix    integer := 2;
BEGIN
  IF NEW.slug IS NULL OR btrim(NEW.slug) = '' THEN
    v_base := public.slugify_pack_text(NEW.title);
  ELSE
    v_base := public.slugify_pack_text(NEW.slug);
  END IF;

  v_candidate := v_base;

  WHILE EXISTS (
    SELECT 1
    FROM public.packs p
    WHERE p.slug = v_candidate
      AND (TG_OP = 'INSERT' OR p.id::text IS DISTINCT FROM NEW.id::text)
  ) LOOP
    v_candidate := v_base || '-' || v_suffix;
    v_suffix := v_suffix + 1;
  END LOOP;

  NEW.slug := v_candidate;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_packs_generate_unique_slug ON public.packs;

CREATE TRIGGER trg_packs_generate_unique_slug
  BEFORE INSERT OR UPDATE OF title, slug
  ON public.packs
  FOR EACH ROW
  EXECUTE FUNCTION public.generate_unique_pack_slug();

-- 6. Verify all packs and their generated slugs
SELECT id, title, slug
FROM public.packs
ORDER BY created_at DESC;
