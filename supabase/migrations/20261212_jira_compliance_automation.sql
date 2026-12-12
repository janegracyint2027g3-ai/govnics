-- supabase/migrations/20261212_jira_compliance_automation.sql
-- GOVENICS GRC — Automated Compliance Schedule & Jira Task Creation Engine

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. GOVENICS User <-> Jira Account Mapping (Organization-scoped)
CREATE TABLE IF NOT EXISTS jira_user_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id TEXT NOT NULL,
  govenics_user_id TEXT NOT NULL,
  govenics_email TEXT NOT NULL,
  govenics_name TEXT,
  jira_account_id TEXT NOT NULL,
  jira_display_name TEXT,
  role TEXT DEFAULT 'Responsible Officer',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, govenics_user_id)
);

-- 2. Tracked Jira Compliance Tasks & Subtasks (Duplicate-prevented by unique_task_key)
CREATE TABLE IF NOT EXISTS jira_compliance_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id TEXT NOT NULL,
  company_name TEXT,
  obligation_id TEXT NOT NULL,
  compliance_period TEXT NOT NULL,
  unique_task_key TEXT UNIQUE NOT NULL, -- company_id::obligation_id::compliance_period
  jira_issue_key TEXT NOT NULL,
  jira_issue_id TEXT,
  parent_jira_key TEXT,
  issue_type TEXT NOT NULL DEFAULT 'Sub-task', -- Task | Sub-task | Notice | Due | Penalty
  compliance_category TEXT NOT NULL,
  compliance_name TEXT NOT NULL,
  statutory_reference TEXT,
  periodicity TEXT,
  due_date DATE,
  internal_target_date DATE,
  jurisdiction TEXT,
  required_documents TEXT,
  penalty_amount NUMERIC(14,2) DEFAULT 0,
  interest_amount NUMERIC(14,2) DEFAULT 0,
  authority TEXT,
  reference_number TEXT,
  priority TEXT NOT NULL DEFAULT 'Medium',
  risk_level TEXT NOT NULL DEFAULT 'Medium',
  status TEXT NOT NULL DEFAULT 'To Do',
  reporter_account TEXT,
  assignee_user_id TEXT,
  assignee_jira_account_id TEXT,
  evidence_notes TEXT,
  sync_status TEXT NOT NULL DEFAULT 'Synced',
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Immutable Jira Sync & Automation Audit Logs
CREATE TABLE IF NOT EXISTS jira_sync_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id TEXT NOT NULL,
  action TEXT NOT NULL,
  unique_task_key TEXT,
  jira_issue_key TEXT,
  status TEXT NOT NULL DEFAULT 'success',
  http_status INTEGER,
  error_message TEXT,
  actor TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_jira_tasks_company ON jira_compliance_tasks(company_id, compliance_category);
CREATE INDEX IF NOT EXISTS idx_jira_tasks_due ON jira_compliance_tasks(due_date, status);
CREATE INDEX IF NOT EXISTS idx_jira_logs_company ON jira_sync_logs(company_id, created_at DESC);

ALTER TABLE jira_user_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE jira_compliance_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE jira_sync_logs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['jira_user_mappings', 'jira_compliance_tasks', 'jira_sync_logs'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_%I ON %I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_%I ON %I USING (company_id = current_setting(''app.current_company_id'', true) OR current_setting(''role'', true) = ''service_role'')',
      tbl, tbl
    );
  END LOOP;
END $$;
