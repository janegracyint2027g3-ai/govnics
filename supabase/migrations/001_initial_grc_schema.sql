-- GOVENICS GRC — Initial PostgreSQL Schema Migration
-- Covers all 27 Google Sheets worksheets from GOVENICS_TRAFFIC_PROFILE
-- Includes UUID PKs, provenance metadata, idempotency indexes, and strict RLS.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Helper trigger for updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. Unified Leads (Inbound_Leads, ContactForm, Google_Ad_Leads, youtube_lead, linkedin_lead)
CREATE TABLE IF NOT EXISTS public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_number TEXT,
  full_name TEXT NOT NULL DEFAULT 'Unknown',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT,
  company TEXT,
  designation TEXT,
  industry TEXT,
  company_size TEXT,
  requirement TEXT,
  advisory_scope TEXT,
  preferred_date TEXT,
  lead_source TEXT DEFAULT 'Website',
  source_page TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  utm_term TEXT,
  utm_content TEXT,
  referrer TEXT,
  jira_issue_key TEXT,
  jira_status TEXT,
  jira_url TEXT,
  status TEXT NOT NULL DEFAULT 'New',
  ip_location TEXT,
  ip_address TEXT,
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  source_timestamp TIMESTAMPTZ,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leads_email ON public.leads(email);
CREATE INDEX IF NOT EXISTS idx_leads_created_at ON public.leads(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_source_ts ON public.leads(source_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_leads_status ON public.leads(status);
CREATE UNIQUE INDEX IF NOT EXISTS uq_leads_provenance ON public.leads(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 2. Consultation Requests (Consultation_Requests)
CREATE TABLE IF NOT EXISTS public.consultation_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_number TEXT,
  full_name TEXT NOT NULL DEFAULT 'Unknown',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT,
  company TEXT,
  industry TEXT,
  company_size TEXT,
  offerings TEXT,
  functional_areas TEXT,
  audit_scope TEXT,
  timeline TEXT,
  message TEXT,
  lead_source TEXT DEFAULT 'Schedule GRC Audit Form',
  source_page TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  status TEXT NOT NULL DEFAULT 'New',
  ip_location TEXT,
  ip_address TEXT,
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  source_timestamp TIMESTAMPTZ,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_consult_email ON public.consultation_requests(email);
CREATE INDEX IF NOT EXISTS idx_consult_created ON public.consultation_requests(created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_consult_provenance ON public.consultation_requests(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 3. Strategy Sessions (Strategy_Session_Bookings)
CREATE TABLE IF NOT EXISTS public.strategy_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_number TEXT,
  booking_reference TEXT,
  full_name TEXT NOT NULL DEFAULT 'Unknown',
  business_email TEXT NOT NULL DEFAULT '',
  company TEXT,
  job_title TEXT,
  phone TEXT,
  industry TEXT,
  area_of_interest TEXT,
  business_objective TEXT,
  preferred_date TEXT,
  time_slot TEXT,
  time_zone TEXT DEFAULT 'IST (UTC+5:30)',
  duration_minutes INTEGER DEFAULT 30,
  meeting_format TEXT,
  video_call_link TEXT,
  booking_status TEXT NOT NULL DEFAULT 'Confirmed',
  lead_source TEXT DEFAULT 'Book a Strategy Session',
  source_page TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  ip_location TEXT,
  ip_address TEXT,
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  source_timestamp TIMESTAMPTZ,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_strategy_email ON public.strategy_sessions(business_email);
CREATE INDEX IF NOT EXISTS idx_strategy_ref ON public.strategy_sessions(booking_reference);
CREATE UNIQUE INDEX IF NOT EXISTS uq_strategy_provenance ON public.strategy_sessions(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 4. Course Enquiries (Course_Enquiries)
CREATE TABLE IF NOT EXISTS public.course_enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_number TEXT,
  full_name TEXT NOT NULL DEFAULT 'Unknown',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT,
  organization TEXT,
  role TEXT,
  course_name TEXT,
  experience_level TEXT,
  learning_goal TEXT,
  message TEXT,
  lead_source TEXT DEFAULT 'Course Enquiry',
  status TEXT NOT NULL DEFAULT 'New',
  ip_location TEXT,
  ip_address TEXT,
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  source_timestamp TIMESTAMPTZ,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_course_provenance ON public.course_enquiries(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 5. Career Applications (Career_Applications)
CREATE TABLE IF NOT EXISTS public.career_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role TEXT NOT NULL DEFAULT 'Applicant',
  full_name TEXT NOT NULL DEFAULT 'Unknown',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT,
  experience TEXT,
  portfolio_url TEXT,
  resume_filename TEXT,
  resume_file_link TEXT,
  drive_file_id TEXT,
  cover_note TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  status TEXT NOT NULL DEFAULT 'Received',
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  source_timestamp TIMESTAMPTZ,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_career_provenance ON public.career_applications(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 6. Partner Applications (Partner_Applications)
CREATE TABLE IF NOT EXISTS public.partner_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_number TEXT,
  full_name TEXT NOT NULL DEFAULT 'Unknown',
  email TEXT NOT NULL DEFAULT '',
  company TEXT,
  partnership_type TEXT,
  phone TEXT,
  country_or_location TEXT,
  coverage_scope TEXT,
  message TEXT,
  lead_source TEXT DEFAULT 'Partner Application',
  status TEXT NOT NULL DEFAULT 'New',
  ip_location TEXT,
  ip_address TEXT,
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  source_timestamp TIMESTAMPTZ,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_partner_provenance ON public.partner_applications(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 7. Chatbot Leads (Chatbot_Leads)
CREATE TABLE IF NOT EXISTS public.chatbot_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_number TEXT,
  full_name TEXT NOT NULL DEFAULT 'Unknown',
  email TEXT,
  phone TEXT,
  topic TEXT,
  discussion_summary TEXT,
  lead_source TEXT DEFAULT 'GRC Chatbot',
  utm_source TEXT,
  utm_campaign TEXT,
  ip_location TEXT,
  ip_address TEXT,
  status TEXT NOT NULL DEFAULT 'New',
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  source_timestamp TIMESTAMPTZ,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_chatbot_provenance ON public.chatbot_leads(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 8. Registrations (Registered_Users)
CREATE TABLE IF NOT EXISTS public.registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT,
  lead_number TEXT,
  full_name TEXT NOT NULL DEFAULT 'Unknown',
  business_email TEXT NOT NULL DEFAULT '',
  mobile_number TEXT,
  company_name TEXT,
  official_website TEXT,
  country TEXT,
  state_region TEXT,
  city TEXT,
  industry_sector TEXT,
  sub_industry TEXT,
  company_size TEXT,
  registration_type TEXT,
  business_operations TEXT,
  terms_accepted BOOLEAN DEFAULT TRUE,
  registration_status TEXT DEFAULT 'Active',
  ip_address TEXT,
  user_agent TEXT,
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  source_timestamp TIMESTAMPTZ,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reg_email ON public.registrations(business_email);
CREATE UNIQUE INDEX IF NOT EXISTS uq_reg_provenance ON public.registrations(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 9. User Logins (User_Logins)
CREATE TABLE IF NOT EXISTS public.user_logins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT,
  email TEXT,
  full_name TEXT,
  company TEXT,
  auth_provider TEXT,
  login_status TEXT,
  action TEXT,
  page_path TEXT,
  session_id TEXT,
  token_type TEXT,
  ip_location TEXT,
  ip_address TEXT,
  user_agent TEXT,
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  source_timestamp TIMESTAMPTZ,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_logins_email ON public.user_logins(email);
CREATE UNIQUE INDEX IF NOT EXISTS uq_logins_provenance ON public.user_logins(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 10. User Sessions (User_Sessions & User Sessions)
CREATE TABLE IF NOT EXISTS public.user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id TEXT NOT NULL,
  user_id TEXT,
  email TEXT,
  full_name TEXT,
  company TEXT,
  auth_provider TEXT,
  token_type TEXT,
  masked_token TEXT,
  status TEXT DEFAULT 'Active',
  ip_address TEXT,
  user_agent TEXT,
  last_active TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoked_reason TEXT,
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  source_timestamp TIMESTAMPTZ,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_sid ON public.user_sessions(session_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sessions_provenance ON public.user_sessions(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 11. App Tokens (App Tokens)
CREATE TABLE IF NOT EXISTS public.app_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id TEXT NOT NULL,
  application_name TEXT,
  client_owner TEXT,
  environment TEXT,
  scopes TEXT,
  duration_days INTEGER,
  days_remaining INTEGER,
  expiry_status TEXT,
  masked_key TEXT,
  expires_at TIMESTAMPTZ,
  last_used TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoked_reason TEXT,
  ip_host TEXT,
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  source_timestamp TIMESTAMPTZ,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_tokens_provenance ON public.app_tokens(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 12. Estimator Calculations (Estimator_Calculations)
CREATE TABLE IF NOT EXISTS public.estimator_calculations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_range TEXT,
  state_coverage TEXT,
  selected_modules TEXT,
  ai_slabs TEXT,
  est_monthly_liability TEXT,
  user_email TEXT,
  phone TEXT,
  ip_location TEXT,
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  source_timestamp TIMESTAMPTZ,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_estimator_provenance ON public.estimator_calculations(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 13. Exit Intent Feedback (Exit_Intent_Feedback)
CREATE TABLE IF NOT EXISTS public.exit_intent_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  feedback_type TEXT,
  offer_requested TEXT,
  comments TEXT,
  page_url TEXT,
  time_on_page INTEGER,
  ip_location TEXT,
  ip_address TEXT,
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  source_timestamp TIMESTAMPTZ,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_exit_provenance ON public.exit_intent_feedback(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 14. Traffic Analytics (Traffic_Analytics)
CREATE TABLE IF NOT EXISTS public.traffic_analytics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id TEXT,
  visitor_id TEXT,
  page_path TEXT,
  page_title TEXT,
  referrer TEXT,
  traffic_source TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  utm_term TEXT,
  utm_content TEXT,
  organization TEXT,
  ip_location TEXT,
  ip_address TEXT,
  variant TEXT DEFAULT 'Default',
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  source_timestamp TIMESTAMPTZ,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_traffic_session ON public.traffic_analytics(session_id);
CREATE INDEX IF NOT EXISTS idx_traffic_visitor ON public.traffic_analytics(visitor_id);
CREATE INDEX IF NOT EXISTS idx_traffic_ts ON public.traffic_analytics(source_timestamp DESC, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_traffic_provenance ON public.traffic_analytics(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 15. Behavioral & Engagement Metrics (Behavior_Metrics, User_Behavior, Engagement_Metrics)
CREATE TABLE IF NOT EXISTS public.behavioral_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id TEXT,
  visitor_id TEXT,
  page_url TEXT,
  page_path TEXT,
  category TEXT,
  action TEXT,
  metric_name TEXT,
  metric_value TEXT,
  element_info TEXT,
  scroll_depth NUMERIC,
  time_on_page NUMERIC,
  engagement_score NUMERIC,
  ip_location TEXT,
  ip_address TEXT,
  variant TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  source_timestamp TIMESTAMPTZ,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_behav_session ON public.behavioral_metrics(session_id);
CREATE INDEX IF NOT EXISTS idx_behav_ts ON public.behavioral_metrics(source_timestamp DESC, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_behav_provenance ON public.behavioral_metrics(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 16-18. Historical & Generated Reports (Daily_Reports, Weekly_Reports, Monthly_Reports)
CREATE TABLE IF NOT EXISTS public.daily_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_date TEXT NOT NULL,
  strategy_sessions INTEGER DEFAULT 0,
  inbound_leads INTEGER DEFAULT 0,
  course_enquiries INTEGER DEFAULT 0,
  audit_consultations INTEGER DEFAULT 0,
  partner_apps INTEGER DEFAULT 0,
  career_apps INTEGER DEFAULT 0,
  estimators INTEGER DEFAULT 0,
  registrations INTEGER DEFAULT 0,
  total_actions INTEGER DEFAULT 0,
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_daily_provenance ON public.daily_reports(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.weekly_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  week_period TEXT NOT NULL,
  strategy_sessions INTEGER DEFAULT 0,
  inbound_leads INTEGER DEFAULT 0,
  course_enquiries INTEGER DEFAULT 0,
  audit_consultations INTEGER DEFAULT 0,
  partner_apps INTEGER DEFAULT 0,
  career_apps INTEGER DEFAULT 0,
  estimators INTEGER DEFAULT 0,
  registrations INTEGER DEFAULT 0,
  total_form_submissions INTEGER DEFAULT 0,
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_weekly_provenance ON public.weekly_reports(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.monthly_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  month_label TEXT NOT NULL,
  strategy_sessions INTEGER DEFAULT 0,
  inbound_leads INTEGER DEFAULT 0,
  course_enquiries INTEGER DEFAULT 0,
  audit_consultations INTEGER DEFAULT 0,
  partner_apps INTEGER DEFAULT 0,
  career_apps INTEGER DEFAULT 0,
  estimators INTEGER DEFAULT 0,
  registrations INTEGER DEFAULT 0,
  total_form_submissions INTEGER DEFAULT 0,
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_monthly_provenance ON public.monthly_reports(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 19. Database Summary (Database_Summary)
CREATE TABLE IF NOT EXISTS public.database_summary (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  table_name TEXT NOT NULL,
  total_records INTEGER DEFAULT 0,
  status TEXT,
  table_type TEXT,
  last_updated TEXT,
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_dbsummary_provenance ON public.database_summary(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 20. Automation Logs (Analytics_Email_Log & future email/automation runs)
CREATE TABLE IF NOT EXISTS public.automation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id TEXT,
  report_type TEXT,
  reporting_period TEXT,
  generated_date TEXT,
  recipient TEXT,
  email_subject TEXT,
  delivery_status TEXT,
  delivery_timestamp TIMESTAMPTZ,
  error_message TEXT,
  source_system TEXT NOT NULL DEFAULT 'supabase',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  source_row_number INTEGER,
  source_record_id TEXT,
  migration_batch_id TEXT,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_autologs_provenance ON public.automation_logs(source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL;

-- 21. Migration Logs
CREATE TABLE IF NOT EXISTS public.migration_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'dry_run',
  source_spreadsheet TEXT,
  source_worksheet TEXT,
  destination_table TEXT,
  source_row_count INTEGER DEFAULT 0,
  migrated_count INTEGER DEFAULT 0,
  skipped_count INTEGER DEFAULT 0,
  duplicate_count INTEGER DEFAULT 0,
  failed_count INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'completed',
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security (RLS) on all tables
-- Server routes use Secret_key (service_role), which enforces controlled access via API auth/validation.
-- Anon and authenticated direct Data API access is locked down by default (no permissive public policies).
DO $$
DECLARE
  t TEXT;
  tables TEXT[] := ARRAY[
    'leads','consultation_requests','strategy_sessions','course_enquiries',
    'career_applications','partner_applications','chatbot_leads','registrations',
    'user_logins','user_sessions','app_tokens','estimator_calculations',
    'exit_intent_feedback','traffic_analytics','behavioral_metrics',
    'daily_reports','weekly_reports','monthly_reports','database_summary',
    'automation_logs','migration_logs'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
  END LOOP;
END $$;

