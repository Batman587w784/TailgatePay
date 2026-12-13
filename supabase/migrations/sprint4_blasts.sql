-- Sprint 4: text blasts. Run in the Supabase SQL editor (do not auto-run).

CREATE TABLE IF NOT EXISTS text_blasts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID REFERENCES orgs(id),
  sent_by UUID REFERENCES users(id),
  message TEXT NOT NULL,
  segment TEXT,
  recipient_count INT,
  delivered_count INT,
  failed_count INT DEFAULT 0,
  cost_usd NUMERIC(8,4),
  sent_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS text_blasts_org_idx ON text_blasts (org_id, sent_at DESC);
