-- Pool slugs (shareable per-pool URLs). Run in the Supabase SQL editor (do not auto-run).

ALTER TABLE tailgate_pools ADD COLUMN IF NOT EXISTS slug TEXT;

-- Auto-generate slugs for existing pools from their name
UPDATE tailgate_pools
SET slug = lower(regexp_replace(name, '[^a-zA-Z0-9]+', '-', 'g'))
WHERE slug IS NULL;

-- Remove leading/trailing hyphens
UPDATE tailgate_pools
SET slug = trim(both '-' from slug)
WHERE slug IS NOT NULL;

-- New pools get a unique-per-org slug automatically (so app code that inserts
-- pools needs no change). Dedups within the org: base, base2, base3, ...
CREATE OR REPLACE FUNCTION set_pool_slug() RETURNS trigger AS $$
DECLARE base TEXT; n INT;
BEGIN
  IF NEW.slug IS NULL OR NEW.slug = '' THEN
    base := trim(both '-' from lower(regexp_replace(coalesce(NEW.name, ''), '[^a-zA-Z0-9]+', '-', 'g')));
    IF base = '' THEN base := 'pool'; END IF;
    NEW.slug := base;
    n := 1;
    WHILE EXISTS (SELECT 1 FROM tailgate_pools WHERE org_id = NEW.org_id AND slug = NEW.slug) LOOP
      n := n + 1;
      NEW.slug := base || n::text;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS pool_slug_trigger ON tailgate_pools;
CREATE TRIGGER pool_slug_trigger
BEFORE INSERT ON tailgate_pools
FOR EACH ROW EXECUTE FUNCTION set_pool_slug();

CREATE INDEX IF NOT EXISTS tailgate_pools_org_slug_idx ON tailgate_pools (org_id, slug);
