# GOVENICS GRC — Supabase Edge Functions, Automation Scheduler & Reporting Engine Report

**Date:** 2026-12-02  
**Project Reference:** `zwlkdgtkyvqelgeurvnj` (`https://zwlkdgtkyvqelgeurvnj.supabase.co`)  
**Timezone:** `Asia/Kolkata` (IST, UTC+05:30)  
**Deployment Status:** Ready for review — **stopped before production deployment/activation pending approval**

---

## 1. Existing Architecture Audit

- **Reused Infrastructure:**
  - `supabase/migrations/001_initial_grc_schema.sql` & `003_sync_jobs_outbox.sql`: Already define `leads`, `consultation_requests`, `strategy_sessions`, `course_enquiries`, `career_applications`, `partner_applications`, `chatbot_leads`, `registrations`, `user_logins`, `user_sessions`, `traffic_analytics`, `behavioral_metrics`, `daily_reports`, `weekly_reports`, `monthly_reports`, `database_summary`, `automation_logs`, and `sync_jobs`.
  - `api/_lib/dualStorageService.js`: Existing Vercel dual-write & outbox service (`WORKSHEET_TO_TABLE`, `buildSheetPayload`, `retryPendingSyncJobs`, `getSyncStatusSummary`).
  - `govenics-analytics-reporting-engine.js`: Existing Google Apps Script reporting config (`Asia/Kolkata`, `Analytics_Email_Log` deduplication, recipients `bv@trustflow.in`, `poojasri.aram@gmail.com`, `janegracy.int2027g3@gmail.com`).
- **Gaps Identified & Filled:**
  - No `supabase/config.toml` or `supabase/functions/*` Edge Functions existed.
  - No `pg_cron` / `pg_net` / Vault scheduled jobs or `automation_jobs`, `automation_execution_logs`, `automation_retry_queue`, `report_generation_logs` tables existed.
  - No reusable Python reporting package (`compliance_platform/reporting/`) or GRC Automation Monitoring dashboard existed.
- **No Duplication:** Live Vercel form writes continue through `dualStorageService.js`; Edge Functions handle scheduled aggregation, outbox retry (`sync_jobs`), and monitoring.

---

## 2. Edge Functions Created (`supabase/functions/`)

- `supabase/config.toml`
- `supabase/functions/_shared/common.ts`
- `supabase/functions/_shared/reporting.ts`
1. `supabase/functions/govenics-sheets-sync/index.ts`
2. `supabase/functions/govenics-lead-processor/index.ts`
3. `supabase/functions/govenics-analytics-processor/index.ts`
4. `supabase/functions/govenics-sync-monitor/index.ts`
5. `supabase/functions/govenics-daily-automation/index.ts`
6. `supabase/functions/govenics-weekly-automation/index.ts`
7. `supabase/functions/govenics-monthly-automation/index.ts`
8. `supabase/functions/govenics-automation-dispatcher/index.ts`

---

## 3. Function Responsibilities

| Function | Responsibilities |
|---|---|
| `govenics-sheets-sync` | Authenticated sync of `sync_jobs` outbox or direct batches into Google Sheets (`GOVENICS_TRAFFIC_PROFILE`), preserving `source_record_id`, preventing duplicates, bounded exponential backoff retries. |
| `govenics-lead-processor` | Validates email/phone, normalizes fields, scores & categorizes leads, detects 24h duplicates, preserves original records. |
| `govenics-analytics-processor` | Single/batch ingestion for `traffic_analytics` & `behavioral_metrics`, deduplicates by `source_record_id`, excludes `localhost` / `127.0.0.1` / `.local` dev traffic. |
| `govenics-sync-monitor` | Inspects `sync_jobs` (synced/pending/failed/exhausted), calculates sync delay, inspects `automation_retry_queue`, triggers failure alert email when repeated failures occur. |
| `govenics-daily-automation` | Retries eligible `sync_jobs`, aggregates previous IST day's metrics, writes `daily_reports` (idempotent), syncs `Daily_Reports`, sends deduplicated email summary, logs execution. |
| `govenics-weekly-automation` | Aggregates previous 7 complete IST calendar days, compares with prior 7 days, writes `weekly_reports`, syncs `Weekly_Reports`, sends email summary, logs execution. |
| `govenics-monthly-automation` | Gates on `istDayOfMonth === 1` (unless `force=true`) so 28/29/30/31-day months are handled safely; aggregates previous complete IST month, compares with prior month, writes `monthly_reports`, syncs `Monthly_Reports`, sends email summary. |
| `govenics-automation-dispatcher` | Validates `automation_type` (`daily` \| `weekly` \| `monthly`), checks `automation_jobs.is_enabled`, prevents overlapping `RUNNING` executions, dispatches target function, enqueues `automation_retry_queue` on failure. |

---

## 4. Daily, Weekly & Monthly Automation Workflows

- **Daily (`1:00 AM IST` / `30 19 * * *` UTC):** Retry up to 10 eligible `sync_jobs` → collect previous IST day's traffic & leads (excluding localhost) → compare against prior day → insert `daily_reports` (if not present) → sync `Daily_Reports` → send deduplicated email → update `automation_execution_logs` & `report_generation_logs`.
- **Weekly (`Monday 1:30 AM IST` / `0 20 * * 0` UTC):** Collect previous 7 complete IST calendar days (Mon–Sun) → compare against prior 7 days → insert `weekly_reports` → sync `Weekly_Reports` → send email → log execution.
- **Monthly (`1st day of month 2:00 AM IST` / `30 20 * * *` UTC with IST day-1 gate):** Verify `istDayOfMonth === 1` → collect previous complete IST calendar month (safe for 28/29/30/31-day months) → compare against prior month → insert `monthly_reports` → sync `Monthly_Reports` → send email → log execution.

---

## 5. Cron & Timezone Configuration (`007_supabase_cron_and_vault.sql`)

| Job Name | Target IST Time | UTC Cron Expression | Notes |
|---|---|---|---|
| `GOVENICS_DAILY_AUTOMATION` | Every day 1:00 AM IST | `30 19 * * *` | Invokes `invoke_govenics_automation('daily')` |
| `GOVENICS_WEEKLY_AUTOMATION` | Monday 1:30 AM IST | `0 20 * * 0` | Sunday 20:00 UTC = Monday 01:30 IST |
| `GOVENICS_MONTHLY_AUTOMATION` | 1st of month 2:00 AM IST | `30 20 * * *` | Daily 20:30 UTC (02:00 IST); function gates on `istDayOfMonth === 1` |

Vault secrets (`govenics_supabase_url`, `govenics_service_role_key`) are read dynamically via `vault.decrypted_secrets`; zero secrets are hardcoded in SQL.

---

## 6. Database Changes (`006_automation_scheduler_tables.sql`)

Created 4 new tables with indexes, `set_updated_at()` triggers, RLS enabled, and `service_role` grants:
- `public.automation_jobs` (seeded with the 3 jobs)
- `public.automation_execution_logs`
- `public.automation_retry_queue`
- `public.report_generation_logs`

Reused existing tables: `daily_reports`, `weekly_reports`, `monthly_reports`, `automation_logs`, `sync_jobs`, `traffic_analytics`, `behavioral_metrics`, and all lead tables.

---

## 7. Google Sheets & Email Integration

- **Google Sheets (`GOVENICS_TRAFFIC_PROFILE`):** Uses existing `GOOGLE_SHEETS_URL` / `ANALYTICS_SHEET_URL` and preserves all existing worksheet-to-table mappings (`Daily_Reports`, `Weekly_Reports`, `Monthly_Reports`, `Inbound_Leads`, `Traffic_Analytics`, `Behavior_Metrics`, `Analytics_Email_Log`, etc.).
- **Email Notifications:** Reuses configured `GOVENICS_REPORT_RECIPIENTS` (defaulting to the existing `ANALYTICS_CONFIG.recipients` list) and supports `RESEND_API_KEY` or `EMAIL_WEBHOOK_URL`. Every delivery is logged in `automation_logs` and deduplicated by `report_id`.

---

## 8. Retry & Recovery Mechanisms

- Unique `execution_id` per run (`EXEC-DAILY-*`, `EXEC-WEEKLY-*`, `EXEC-MONTHLY-*`).
- Overlapping `RUNNING` execution prevention in `govenics-automation-dispatcher` (15-minute window).
- Exponential backoff (`30 * 2^attempts`, capped at 3600s, max 5 attempts) in `sync_jobs` and `automation_retry_queue`.
- Supabase records are never deleted when Google Sheets or email delivery fails.

---

## 9. Reusable Python Reporting Engine & Monitoring Dashboard

- **Python Reporting (`compliance_platform/reporting/`):** `__init__.py`, `traffic_aggregator.py`, `lead_aggregator.py`, `kpi_calculator.py`, `daily_report.py`, `weekly_report.py`, `monthly_report.py`, `report_exporter.py`.
- **Serverless API (`api/_handlers/automation/index.js`, wired in `api/index.js`):**
  - `GET /api/automation/overview`
  - `POST /api/automation/toggle`
  - `POST /api/automation/trigger`
  - `POST /api/automation/retry`
- **Dashboard (`src/pages/grc/AutomationMonitoringPage.tsx`, route `/grc/automation-monitoring`):** System Overview, Daily/Weekly/Monthly cards, Sync Monitoring, Execution Logs, Generated Reports, and RBAC-protected controls.

---

## 10. Environment Variables & Secrets Required

**Supabase Edge Function Secrets (`supabase secrets set ...`):**
- `SUPABASE_URL` (`https://zwlkdgtkyvqelgeurvnj.supabase.co`)
- `SUPABASE_SERVICE_ROLE_KEY`
- `GOOGLE_SHEETS_URL` (and/or `ANALYTICS_SHEET_URL`)
- `GOVENICS_CRON_SECRET` (optional extra header secret)
- `RESEND_API_KEY` or `EMAIL_WEBHOOK_URL` (for automated email delivery)
- `GOVENICS_REPORT_RECIPIENTS` (comma-separated recipients)

**Supabase Vault Secrets (for `pg_cron`):**
- `govenics_supabase_url`
- `govenics_service_role_key`

---

## 11. Local Testing Results

- **Python Test Suite (`python -m pytest compliance_platform/tests -v`):** **23 passed in 3.43s** (including 6 new tests in `test_reporting_and_automation.py` validating localhost filtering, daily/weekly/monthly IST calculations, leap-year/28/30/31-day month-end handling, Cron expressions, Vault usage, and all 8 Edge Functions).
- **Production Frontend Build (`npm run build`):** Verified via `tsc -b && vite build`.
- **Note:** `supabase` CLI and `deno` are not installed on this local Windows machine, so live Edge Function deployment (`supabase functions deploy`) and live Supabase Cron execution have **not** been run yet.

---

## 12. Deployment Commands & Production Checklist (Awaiting Approval)

```bash
supabase login
supabase link --project-ref zwlkdgtkyvqelgeurvnj

# 1. Set Edge Function secrets
supabase secrets set GOOGLE_SHEETS_URL="<your_url>" RESEND_API_KEY="<your_key>"

# 2. Deploy all 8 Edge Functions
supabase functions deploy govenics-sheets-sync
supabase functions deploy govenics-lead-processor
supabase functions deploy govenics-analytics-processor
supabase functions deploy govenics-sync-monitor
supabase functions deploy govenics-daily-automation
supabase functions deploy govenics-weekly-automation
supabase functions deploy govenics-monthly-automation
supabase functions deploy govenics-automation-dispatcher

# 3. In Supabase SQL Editor, create Vault secrets BEFORE running 007:
# SELECT vault.create_secret('https://zwlkdgtkyvqelgeurvnj.supabase.co', 'govenics_supabase_url');
# SELECT vault.create_secret('<YOUR_SERVICE_ROLE_KEY>', 'govenics_service_role_key');

# 4. Apply migrations 006 and 007
supabase db push
```
