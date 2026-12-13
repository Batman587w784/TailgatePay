-- Card microservice bridge. Run in the Supabase SQL editor.

ALTER TABLE orgs ADD COLUMN IF NOT EXISTS card_service_org_id TEXT;
