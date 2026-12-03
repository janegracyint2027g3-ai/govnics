-- GOVENICS GRC — Migration 009: Super Admin Portal, RBAC, Immutable Audit Logs & Notifications
-- Reuses existing public.set_updated_at() and keeps RLS enabled on all tables.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. admin_roles
CREATE TABLE IF NOT EXISTS public.admin_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_code TEXT NOT NULL UNIQUE,
  role_name TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. admin_permissions
CREATE TABLE IF NOT EXISTS public.admin_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  permission_code TEXT NOT NULL UNIQUE,
  module TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. admin_role_permissions
CREATE TABLE IF NOT EXISTS public.admin_role_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id UUID NOT NULL REFERENCES public.admin_roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.admin_permissions(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_admin_role_perm UNIQUE (role_id, permission_id)
);

CREATE INDEX IF NOT EXISTS idx_admin_rp_role ON public.admin_role_permissions(role_id);

-- 4. admin_profiles
CREATE TABLE IF NOT EXISTS public.admin_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT 'GOVENICS Administrator',
  password_hash TEXT NOT NULL,
  role_id UUID NOT NULL REFERENCES public.admin_roles(id) ON DELETE RESTRICT,
  role_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_profiles_email ON public.admin_profiles(email);
CREATE INDEX IF NOT EXISTS idx_admin_profiles_role ON public.admin_profiles(role_code, status);

-- 5. admin_activity_logs (append-only immutable audit trail)
CREATE TABLE IF NOT EXISTS public.admin_activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id TEXT NOT NULL UNIQUE,
  admin_user_id UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  admin_email TEXT NOT NULL,
  action TEXT NOT NULL,
  module TEXT NOT NULL,
  record_id TEXT,
  ip_address TEXT,
  result TEXT NOT NULL DEFAULT 'SUCCESS' CHECK (result IN ('SUCCESS', 'FAILURE', 'DENIED')),
  description TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_logs_created ON public.admin_activity_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_logs_module ON public.admin_activity_logs(module, action);
CREATE INDEX IF NOT EXISTS idx_admin_logs_email ON public.admin_activity_logs(admin_email);

-- Protect admin_activity_logs from modification or deletion
CREATE OR REPLACE FUNCTION public.prevent_admin_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'admin_activity_logs are immutable and cannot be modified or deleted.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_immutable_admin_logs ON public.admin_activity_logs;
CREATE TRIGGER trg_immutable_admin_logs
  BEFORE UPDATE OR DELETE ON public.admin_activity_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_admin_audit_mutation();

-- 6. admin_notifications
CREATE TABLE IF NOT EXISTS public.admin_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'INFO' CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL', 'SUCCESS')),
  module TEXT NOT NULL DEFAULT 'system',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  target_role TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_notif_created ON public.admin_notifications(is_read, created_at DESC);

-- updated_at triggers
DROP TRIGGER IF EXISTS trg_admin_roles_updated_at ON public.admin_roles;
CREATE TRIGGER trg_admin_roles_updated_at
  BEFORE UPDATE ON public.admin_roles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_admin_profiles_updated_at ON public.admin_profiles;
CREATE TRIGGER trg_admin_profiles_updated_at
  BEFORE UPDATE ON public.admin_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Seed 7 RBAC Roles idempotently
INSERT INTO public.admin_roles (role_code, role_name, description, is_system)
VALUES
  ('SUPER_ADMIN', 'Super Administrator', 'Full platform control including admin accounts, RBAC, and critical settings.', TRUE),
  ('ADMIN', 'Administrator', 'Operational administration across users, leads, content, and workflows.', TRUE),
  ('CONTENT_MANAGER', 'Content Manager', 'Create, edit, and publish website pages, blogs, and e-books.', TRUE),
  ('LEAD_MANAGER', 'Lead Manager', 'Manage inbound leads, consultations, and assignments.', TRUE),
  ('ANALYST', 'Analytics & Reporting Analyst', 'View executive KPIs, website analytics, and reports.', TRUE),
  ('COMPLIANCE_REVIEWER', 'Compliance Reviewer', 'Review and approve Knowledge Library, versions, and Knowledge Graph.', TRUE),
  ('VIEWER', 'Read-Only Viewer', 'Read-only access to permitted admin dashboards.', TRUE)
ON CONFLICT (role_code) DO NOTHING;

-- Seed Permissions idempotently
INSERT INTO public.admin_permissions (permission_code, module, description)
VALUES
  ('dashboard:view', 'overview', 'View overview dashboard and KPIs'),
  ('users:view', 'users', 'View registered users and login history'),
  ('users:manage', 'users', 'Verify, suspend, activate, edit, or delete users'),
  ('applications:view', 'applications', 'View website applications'),
  ('applications:manage', 'applications', 'Approve, reject, assign, or remark on applications'),
  ('leads:view', 'leads', 'View incoming leads and scores'),
  ('leads:manage', 'leads', 'Assign, stage, and update leads'),
  ('consultations:view', 'consultations', 'View enquiries and consultation bookings'),
  ('consultations:manage', 'consultations', 'Schedule, assign, and update enquiries'),
  ('analytics:view', 'analytics', 'View website traffic and conversion analytics'),
  ('content:view', 'content', 'View website and CMS content'),
  ('content:manage', 'content', 'Create, edit, and publish content'),
  ('knowledge:view', 'knowledge', 'View Knowledge Library and Knowledge Graph'),
  ('knowledge:approve', 'knowledge', 'Approve enriched compliance content and trigger sync'),
  ('agents:view', 'agents', 'View AI agents and execution logs'),
  ('agents:execute', 'agents', 'Trigger, pause, resume, and retry workflows'),
  ('roles:view', 'roles', 'View RBAC roles and permissions'),
  ('roles:manage', 'roles', 'Manage admin accounts, roles, and permissions'),
  ('integrations:view', 'integrations', 'View integration health status'),
  ('integrations:configure', 'integrations', 'Test and configure platform integrations'),
  ('audit_logs:view', 'audit_logs', 'View immutable admin activity logs'),
  ('settings:view', 'settings', 'View platform settings'),
  ('settings:manage', 'settings', 'Modify critical platform settings')
ON CONFLICT (permission_code) DO NOTHING;

-- Assign all permissions to SUPER_ADMIN
INSERT INTO public.admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.admin_roles r
CROSS JOIN public.admin_permissions p
WHERE r.role_code = 'SUPER_ADMIN'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Assign operational permissions to ADMIN (everything except roles:manage & settings:manage)
INSERT INTO public.admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.admin_roles r
JOIN public.admin_permissions p ON p.permission_code NOT IN ('roles:manage', 'settings:manage')
WHERE r.role_code = 'ADMIN'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Assign role-specific permissions
INSERT INTO public.admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.admin_roles r JOIN public.admin_permissions p
  ON (r.role_code = 'CONTENT_MANAGER' AND p.permission_code IN ('dashboard:view', 'content:view', 'content:manage', 'knowledge:view'))
  OR (r.role_code = 'LEAD_MANAGER' AND p.permission_code IN ('dashboard:view', 'leads:view', 'leads:manage', 'consultations:view', 'consultations:manage', 'applications:view'))
  OR (r.role_code = 'ANALYST' AND p.permission_code IN ('dashboard:view', 'analytics:view', 'leads:view', 'knowledge:view'))
  OR (r.role_code = 'COMPLIANCE_REVIEWER' AND p.permission_code IN ('dashboard:view', 'knowledge:view', 'knowledge:approve', 'agents:view'))
  OR (r.role_code = 'VIEWER' AND p.permission_code IN ('dashboard:view', 'analytics:view', 'knowledge:view'))
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Enable Row Level Security
ALTER TABLE public.admin_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_notifications ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON TABLE
  public.admin_roles,
  public.admin_permissions,
  public.admin_role_permissions,
  public.admin_profiles,
  public.admin_activity_logs,
  public.admin_notifications
TO service_role;
