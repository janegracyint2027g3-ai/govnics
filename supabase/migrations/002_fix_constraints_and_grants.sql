-- GOVENICS GRC — Migration 002: Fix Provenance Unique Constraints & service_role Grants
-- Root Cause 1: Partial unique indexes (WHERE source_record_id IS NOT NULL) cannot be matched by
--               PostgREST ?on_conflict=source_system,source_worksheet,source_record_id (throws 42P10).
--               Full UNIQUE constraints allow multiple NULLs for live app inserts while matching ON CONFLICT.
-- Root Cause 2: Server-side Secret_key (service_role) requires explicit schema/table/sequence GRANTs.
--               RLS remains ENABLED on all tables; anon/authenticated remain locked down.

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;

DO $$
DECLARE
  rec RECORD;
  pairs TEXT[][] := ARRAY[
    ARRAY['leads', 'uq_leads_provenance'],
    ARRAY['consultation_requests', 'uq_consult_provenance'],
    ARRAY['strategy_sessions', 'uq_strategy_provenance'],
    ARRAY['course_enquiries', 'uq_course_provenance'],
    ARRAY['career_applications', 'uq_career_provenance'],
    ARRAY['partner_applications', 'uq_partner_provenance'],
    ARRAY['chatbot_leads', 'uq_chatbot_provenance'],
    ARRAY['registrations', 'uq_reg_provenance'],
    ARRAY['user_logins', 'uq_logins_provenance'],
    ARRAY['user_sessions', 'uq_sessions_provenance'],
    ARRAY['app_tokens', 'uq_tokens_provenance'],
    ARRAY['estimator_calculations', 'uq_estimator_provenance'],
    ARRAY['exit_intent_feedback', 'uq_exit_provenance'],
    ARRAY['traffic_analytics', 'uq_traffic_provenance'],
    ARRAY['behavioral_metrics', 'uq_behav_provenance'],
    ARRAY['daily_reports', 'uq_daily_provenance'],
    ARRAY['weekly_reports', 'uq_weekly_provenance'],
    ARRAY['monthly_reports', 'uq_monthly_provenance'],
    ARRAY['database_summary', 'uq_dbsummary_provenance'],
    ARRAY['automation_logs', 'uq_autologs_provenance']
  ];
  tbl TEXT;
  idx TEXT;
BEGIN
  FOR i IN 1 .. array_length(pairs, 1) LOOP
    tbl := pairs[i][1];
    idx := pairs[i][2];

    -- Drop old partial unique index if it exists
    EXECUTE format('DROP INDEX IF EXISTS public.%I;', idx);

    -- Add full UNIQUE constraint if not already present
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = idx AND conrelid = format('public.%I', tbl)::regclass
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I UNIQUE (source_system, source_worksheet, source_record_id);',
        tbl, idx
      );
    END IF;
  END LOOP;
END $$;

