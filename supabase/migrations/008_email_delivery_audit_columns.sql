-- GOVENICS GRC — Migration 008: Extended Execution & Email Delivery Audit Columns
-- Adds execution_mode, reporting_period, report_generation_status,
-- email_delivery_status, recipient, and provider_response to automation_execution_logs.

ALTER TABLE public.automation_execution_logs
  ADD COLUMN IF NOT EXISTS execution_mode TEXT NOT NULL DEFAULT 'SCHEDULED_PRODUCTION',
  ADD COLUMN IF NOT EXISTS reporting_period TEXT,
  ADD COLUMN IF NOT EXISTS report_generation_status TEXT,
  ADD COLUMN IF NOT EXISTS email_delivery_status TEXT,
  ADD COLUMN IF NOT EXISTS recipient TEXT,
  ADD COLUMN IF NOT EXISTS provider_response JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_auto_exec_mode ON public.automation_execution_logs(execution_mode, started_at DESC);
