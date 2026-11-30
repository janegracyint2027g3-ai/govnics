-- GOVENICS GRC — Migration 003: Dual-Storage Outbox (sync_jobs)
-- Tracks Supabase -> Google Sheets synchronization status, retries, and exponential backoff.

CREATE TABLE IF NOT EXISTS public.sync_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  record_id UUID NOT NULL,
  supabase_table TEXT NOT NULL,
  worksheet_name TEXT NOT NULL,
  operation TEXT NOT NULL DEFAULT 'insert',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_sync_jobs_record UNIQUE (supabase_table, record_id, worksheet_name)
);

CREATE INDEX IF NOT EXISTS idx_sync_jobs_status ON public.sync_jobs(status, next_retry_at);
CREATE INDEX IF NOT EXISTS idx_sync_jobs_worksheet ON public.sync_jobs(worksheet_name);
CREATE INDEX IF NOT EXISTS idx_sync_jobs_created ON public.sync_jobs(created_at DESC);

ALTER TABLE public.sync_jobs ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON TABLE public.sync_jobs TO service_role;

