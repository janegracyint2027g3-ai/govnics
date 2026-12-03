-- GOVENICS GRC — Migration 004: Browser-Assisted LinkedIn Outreach Queue
-- Stores imported prospects from EEPC workbook (AA01+) and manual operator outreach history.

CREATE TABLE IF NOT EXISTS public.linkedin_prospects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  record_id TEXT NOT NULL UNIQUE,
  worksheet_name TEXT NOT NULL DEFAULT 'AA01',
  full_name TEXT NOT NULL,
  company TEXT NOT NULL,
  designation TEXT,
  industry TEXT,
  location TEXT,
  linkedin_url TEXT NOT NULL UNIQUE,
  outreach_status TEXT NOT NULL DEFAULT 'READY'
    CHECK (outreach_status IN (
      'NEW',
      'READY',
      'OPENED',
      'SENT',
      'PENDING',
      'ACCEPTED',
      'ALREADY_CONNECTED',
      'SKIPPED',
      'INVALID',
      'WITHDRAWN'
    )),
  queue_position INTEGER NOT NULL,
  notes TEXT,
  opened_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_linkedin_prospects_queue
  ON public.linkedin_prospects(worksheet_name, queue_position ASC);

CREATE INDEX IF NOT EXISTS idx_linkedin_prospects_status
  ON public.linkedin_prospects(outreach_status);

CREATE TABLE IF NOT EXISTS public.linkedin_outreach_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id UUID NOT NULL REFERENCES public.linkedin_prospects(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  action_type TEXT NOT NULL,
  action_timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  performed_by TEXT NOT NULL DEFAULT 'operator',
  notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_linkedin_history_prospect
  ON public.linkedin_outreach_history(prospect_id, action_timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_linkedin_history_timestamp
  ON public.linkedin_outreach_history(action_timestamp DESC);

ALTER TABLE public.linkedin_prospects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.linkedin_outreach_history ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON TABLE public.linkedin_prospects TO service_role;
GRANT ALL ON TABLE public.linkedin_outreach_history TO service_role;
