-- supabase/migrations/20261209_multi_organisation.sql
-- Multi-Organisation Support: One User -> Multiple Organisations -> Separate Compliance Workspaces

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Organisations table (extends existing registration company records)
CREATE TABLE IF NOT EXISTS organisations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id TEXT UNIQUE NOT NULL,
  owner_user_id TEXT NOT NULL,
  company_name TEXT NOT NULL,
  entity_type TEXT,
  cin_llpin TEXT,
  registered_address TEXT,
  country TEXT NOT NULL DEFAULT 'India',
  state TEXT,
  city TEXT,
  primary_industry TEXT,
  sub_industry TEXT,
  mca_classification TEXT,
  nic_code TEXT,
  employee_count INTEGER,
  turnover_range TEXT,
  establishments_count INTEGER DEFAULT 1,
  gst_details TEXT,
  is_primary BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. User-to-Organisation Memberships (1 User -> Many Organisations, Separate Roles)
CREATE TABLE IF NOT EXISTS user_organisation_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  company_id TEXT NOT NULL REFERENCES organisations(company_id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'Organization Administrator',
  permissions JSONB NOT NULL DEFAULT '["org:*","compliance:*"]'::jsonb,
  is_primary BOOLEAN DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, company_id)
);

-- 3. Multiple Industries & Business Activities per Organisation
CREATE TABLE IF NOT EXISTS organisation_industries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id TEXT NOT NULL REFERENCES organisations(company_id) ON DELETE CASCADE,
  industry_name TEXT NOT NULL,
  business_activities JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_primary BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orgs_owner ON organisations(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_memberships_user ON user_organisation_memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_memberships_company ON user_organisation_memberships(company_id);

-- Row Level Security
ALTER TABLE organisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_organisation_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE organisation_industries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "multi_org_member_read" ON organisations
  FOR SELECT USING (
    owner_user_id = current_setting('request.jwt.claim.sub', true)
    OR EXISTS (
      SELECT 1 FROM user_organisation_memberships m
      WHERE m.company_id = organisations.company_id
        AND m.user_id = current_setting('request.jwt.claim.sub', true)
        AND m.status = 'Active'
    )
    OR current_setting('role', true) = 'service_role'
  );

CREATE POLICY "multi_org_membership_isolation" ON user_organisation_memberships
  FOR ALL USING (
    user_id = current_setting('request.jwt.claim.sub', true)
    OR current_setting('role', true) = 'service_role'
  );
