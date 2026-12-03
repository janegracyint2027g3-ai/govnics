-- GOVENICS GRC — Migration 006: Automation Scheduler, Execution Logs, Retry Queue & Report Logs
-- Reuses existing public.set_updated_at() and keeps RLS enabled on all tables.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. automation_jobs
CREATE TABLE IF NOT EXISTS public.automation_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_name TEXT NOT NULL UNIQUE,
  automation_type TEXT NOT NULL CHECK (automation_type IN ('daily', 'weekly', 'monthly')),
  cron_expression TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_run_at TIMESTAMPTZ,
  next_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auto_jobs_type ON public.automation_jobs(automation_type, is_enabled);

-- 2. automation_execution_logs
CREATE TABLE IF NOT EXISTS public.automation_execution_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  execution_id TEXT NOT NULL UNIQUE,
  job_name TEXT NOT NULL,
  automation_type TEXT NOT NULL CHECK (automation_type IN ('daily', 'weekly', 'monthly')),
  execution_status TEXT NOT NULL CHECK (execution_status IN ('RUNNING', 'SUCCESS', 'FAILED', 'SKIPPED')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  duration_ms INTEGER,
  records_processed INTEGER NOT NULL DEFAULT 0,
  records_failed INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auto_exec_job ON public.automation_execution_logs(job_name, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_auto_exec_status ON public.automation_execution_logs(execution_status, started_at DESC);

-- 3. automation_retry_queue
CREATE TABLE IF NOT EXISTS public.automation_retry_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  execution_id TEXT NOT NULL,
  job_name TEXT NOT NULL,
  retry_count INTEGER NOT NULL DEFAULT 0,
  max_retries INTEGER NOT NULL DEFAULT 5,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  retry_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (retry_status IN ('PENDING', 'RETRYING', 'SUCCEEDED', 'FAILED', 'EXHAUSTED')),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auto_retry_status ON public.automation_retry_queue(retry_status, next_retry_at);

-- 4. report_generation_logs
CREATE TABLE IF NOT EXISTS public.report_generation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id TEXT NOT NULL UNIQUE,
  report_type TEXT NOT NULL CHECK (report_type IN ('daily', 'weekly', 'monthly')),
  reporting_period TEXT NOT NULL,
  generation_status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (generation_status IN ('PENDING', 'COMPLETED', 'FAILED')),
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivery_status TEXT NOT NULL DEFAULT 'PENDING',
  error_message TEXT
);

CREATE INDEX IF NOT EXISTS idx_report_gen_type ON public.report_generation_logs(report_type, generated_at DESC);

-- Triggers for updated_at
DROP TRIGGER IF EXISTS trg_auto_jobs_updated_at ON public.automation_jobs;
CREATE TRIGGER trg_auto_jobs_updated_at
  BEFORE UPDATE ON public.automation_jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_auto_retry_updated_at ON public.automation_retry_queue;
CREATE TRIGGER trg_auto_retry_updated_at
  BEFORE UPDATE ON public.automation_retry_queue
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Seed default scheduled jobs idempotently (UTC cron equivalents for IST times)
INSERT INTO public.automation_jobs (job_name, automation_type, cron_expression, timezone, is_enabled)
VALUES
  ('GOVENICS_DAILY_AUTOMATION', 'daily', '30 19 * * *', 'Asia/Kolkata', TRUE),
  ('GOVENICS_WEEKLY_AUTOMATION', 'weekly', '0 20 * * 0', 'Asia/Kolkata', TRUE),
  ('GOVENICS_MONTHLY_AUTOMATION', 'monthly', '30 20 * * *', 'Asia/Kolkata', TRUE)
ON CONFLICT (job_name) DO NOTHING;

-- Enable Row Level Security
ALTER TABLE public.automation_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_execution_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_retry_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_generation_logs ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON TABLE
  public.automation_jobs,
  public.automation_execution_logs,
  public.automation_retry_queue,
  public.report_generation_logs
TO service_role;
