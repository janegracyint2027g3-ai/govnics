-- GOVENICS GRC — Migration 007: Supabase Cron (pg_cron + pg_net) & Vault Integration
-- IMPORTANT:
-- 1. Supabase Cron runs in UTC. All expressions below convert Asia/Kolkata (UTC+05:30) to UTC:
--    - Daily   01:00 AM IST -> 19:30 UTC daily         -> '30 19 * * *'
--    - Weekly  01:30 AM IST Mon -> 20:00 UTC Sunday    -> '0 20 * * 0'
--    - Monthly 02:00 AM IST Day 1 -> 20:30 UTC daily   -> '30 20 * * *' (Edge Function gates on IST day == 1)
-- 2. NEVER hardcode secrets in migrations. Store secrets in Supabase Vault before enabling:
--    SELECT vault.create_secret('https://zwlkdgtkyvqelgeurvnj.supabase.co', 'govenics_supabase_url');
--    SELECT vault.create_secret('<YOUR_SERVICE_ROLE_KEY>', 'govenics_service_role_key');

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Secure dispatcher helper reading URL & service key from Supabase Vault
CREATE OR REPLACE FUNCTION public.invoke_govenics_automation(p_automation_type TEXT)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_url TEXT;
  v_key TEXT;
  v_request_id BIGINT;
BEGIN
  SELECT decrypted_secret INTO v_url
  FROM vault.decrypted_secrets
  WHERE name = 'govenics_supabase_url'
  LIMIT 1;

  SELECT decrypted_secret INTO v_key
  FROM vault.decrypted_secrets
  WHERE name = 'govenics_service_role_key'
  LIMIT 1;

  IF v_url IS NULL OR v_key IS NULL THEN
    RAISE EXCEPTION 'Missing Vault secrets: govenics_supabase_url or govenics_service_role_key';
  END IF;

  SELECT net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/govenics-automation-dispatcher',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', v_key
    ),
    body := jsonb_build_object('automation_type', p_automation_type)
  ) INTO v_request_id;

  RETURN v_request_id;
END;
$$;

-- Idempotent registration: remove existing job with same name before scheduling
DO $$
DECLARE
  v_job_id BIGINT;
BEGIN
  FOR v_job_id IN
    SELECT jobid FROM cron.job
    WHERE jobname IN (
      'GOVENICS_DAILY_AUTOMATION',
      'GOVENICS_WEEKLY_AUTOMATION',
      'GOVENICS_MONTHLY_AUTOMATION'
    )
  LOOP
    PERFORM cron.unschedule(v_job_id);
  END LOOP;
END $$;

SELECT cron.schedule(
  'GOVENICS_DAILY_AUTOMATION',
  '30 19 * * *',
  $$SELECT public.invoke_govenics_automation('daily');$$
);

SELECT cron.schedule(
  'GOVENICS_WEEKLY_AUTOMATION',
  '0 20 * * 0',
  $$SELECT public.invoke_govenics_automation('weekly');$$
);

SELECT cron.schedule(
  'GOVENICS_MONTHLY_AUTOMATION',
  '30 20 * * *',
  $$SELECT public.invoke_govenics_automation('monthly');$$
);

-- Management & Monitoring Queries (for operators):
-- View registered jobs:        SELECT jobid, jobname, schedule, active FROM cron.job;
-- View recent Cron runs:       SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 25;
-- Disable a job:               UPDATE cron.job SET active = FALSE WHERE jobname = 'GOVENICS_DAILY_AUTOMATION';
-- Enable a job:                UPDATE cron.job SET active = TRUE WHERE jobname = 'GOVENICS_DAILY_AUTOMATION';
