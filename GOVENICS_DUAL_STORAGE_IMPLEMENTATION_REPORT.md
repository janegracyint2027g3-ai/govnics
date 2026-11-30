# GOVENICS GRC — Dual Database Storage Implementation Report

**Date:** 2026-11-29  
**Architecture:** Supabase PostgreSQL (Primary Source of Truth) + Google Sheets (`GOVENICS_TRAFFIC_PROFILE` Synchronized Mirror)

---

## 1. Files Created & Modified

### Created
- [`api/_lib/dualStorageService.js`](api/_lib/dualStorageService.js) — Centralized dual-write service, worksheet/table mapper, outbox job manager, exponential-backoff retry processor, analytics batch queue, and monitoring aggregator.
- [`api/_handlers/supabase/sync-status.js`](api/_handlers/supabase/sync-status.js) — Monitoring & manual retry/flush API endpoint (`/api/supabase/sync-status`).
- [`supabase/migrations/003_sync_jobs_outbox.sql`](supabase/migrations/003_sync_jobs_outbox.sql) — Outbox table (`public.sync_jobs`) with RLS enabled and `service_role` grants.
- [`test/dual_storage_test.js`](test/dual_storage_test.js) — Live 10-step integration test covering Supabase + Google Sheets dual-write, duplicate prevention, outage retention, retry recovery, and monitoring.

### Modified
- [`api/index.js`](api/index.js) — Registered `/api/supabase/sync-status`.
- [`api/_handlers/supabase/submit.js`](api/_handlers/supabase/submit.js) — Switched all public form submissions from Supabase-only insert to `writeDualRecord()`.
- [`api/_handlers/supabase/analytics.js`](api/_handlers/supabase/analytics.js) — Switched `Traffic_Analytics` and `Behavior_Metrics` / `User_Behavior` telemetry to `writeDualRecord(..., { batchToSheets: true })`.
- [`api/_handlers/supabase/reports.js`](api/_handlers/supabase/reports.js) — Added dual-write persistence for `POST` report generation (`Daily_Reports`, `Weekly_Reports`, `Monthly_Reports`).
- [`api/_lib/auth.js`](api/_lib/auth.js) — Updated `syncSessionToGoogleSheet()` to use `writeDualRecord()` for `User_Sessions` → `user_sessions`.
- [`api/_handlers/auth/register.js`](api/_handlers/auth/register.js) — Replaced direct Google Sheets webhook call with `writeDualRecord()` for `Registered_Users` → `registrations`.
- [`api/_handlers/auth/login.js`](api/_handlers/auth/login.js) — Replaced direct Google Sheets webhook call with `writeDualRecord()` for `User_Logins` → `user_logins`.
- [`src/pages/AboutPage.tsx`](src/pages/AboutPage.tsx) — Migrated `Career_Applications` form submission from direct browser `no-cors` webhook to `/api/supabase/submit`.

---

## 2. Existing Endpoints & Forms Integrated

| Form / Flow | Frontend / Auth Source | API Endpoint | Supabase Table | Google Sheets Worksheet |
|---|---|---|---|---|
| Contact Form | `GrcContact.tsx` | `/api/supabase/submit` | `leads` | `ContactForm` |
| Inbound Leads / Quick Inquiry | `LeadCaptureForm.tsx`, `QuickInquiry.tsx` | `/api/supabase/submit` | `leads` | `Inbound_Leads` |
| Consultation Requests | `GrcContact.tsx` / Audit Form | `/api/supabase/submit` | `consultation_requests` | `Consultation_Requests` |
| Strategy Sessions | `StrategySessionForm.tsx` | `/api/supabase/submit` | `strategy_sessions` | `Strategy_Session_Bookings` |
| Careers Application | `CareersPage.tsx`, `AboutPage.tsx` | `/api/supabase/submit` | `career_applications` | `Career_Applications` |
| Partner Application | `PartnersPage.tsx` | `/api/supabase/submit` | `partner_applications` | `Partner_Applications` |
| Course Enquiries | Course Forms | `/api/supabase/submit` | `course_enquiries` | `Course_Enquiries` |
| Chatbot Leads | `useGrcChat.ts` | `/api/supabase/submit` | `chatbot_leads` | `Chatbot_Leads` |
| Exit Intent Feedback | `GrcExitIntentPopup.tsx` | `/api/supabase/submit` | `exit_intent_feedback` | `Exit_Intent_Feedback` |
| Estimator Calculations | `analytics.ts` | `/api/supabase/submit` | `estimator_calculations` | `Estimator_Calculations` |
| User Registrations | `api/_handlers/auth/register.js` | `/api/auth/register` | `registrations` | `Registered_Users` |
| User Logins | `api/_handlers/auth/login.js` | `/api/auth/login` | `user_logins` | `User_Logins` |
| User Sessions | `api/_lib/auth.js` | Auth session lifecycle | `user_sessions` | `User_Sessions` |
| Traffic Analytics (Batched) | `analytics.ts` | `/api/supabase/track` | `traffic_analytics` | `Traffic_Analytics` |
| Behavioral Metrics (Batched) | `analytics.ts` | `/api/supabase/track` | `behavioral_metrics` | `Behavior_Metrics` / `User_Behavior` |
| Reports | `api/_handlers/supabase/reports.js` | `POST /api/supabase/reports` | `daily_reports` / `weekly_reports` / `monthly_reports` | `Daily_Reports` / `Weekly_Reports` / `Monthly_Reports` |

---

## 3. Synchronization & Retry Architecture

1. **Authoritative Write:** `writeDualRecord()` generates a UUID (`crypto.randomUUID()`), sets `id`, `source_system = 'supabase'`, `source_worksheet`, and `source_record_id = id`, and upserts into Supabase using `onConflict: "source_system,source_worksheet,source_record_id"`.
2. **Idempotency & Duplicate Prevention:** Re-submitting the same `recordId` updates/merges the single Supabase row (`count = 1`) and uses a `UNIQUE (supabase_table, record_id, worksheet_name)` constraint on `sync_jobs`.
3. **Outbox & Exponential Backoff:**
   - Every Supabase write creates a `sync_jobs` record (`status: 'pending'`).
   - Immediate syncs post to `GOOGLE_SHEETS_URL` with a 12s timeout; on success, `status = 'synced'` and `synced_at` is recorded.
   - On failure, the Supabase record is **never rolled back**. The job remains `pending` with `next_retry_at` computed via exponential backoff (`30s * 2^(attempts-1)`, capped at `3600s`, max `5` attempts before `dead_letter`).
4. **Analytics Batching:** High-volume `Traffic_Analytics` and `Behavior_Metrics` events write immediately to Supabase and queue their Google Sheets payloads in Upstash Redis (`dual:analytics_sheets_queue`), flushing in batches of 10 or via `POST /api/supabase/sync-status?action=flush`.

---

## 4. Security Implementation

- **Server-Side Secrets Only:** `Secret_key` (`service_role`) and `GOOGLE_SHEETS_URL` are only accessed in `api/_lib/*` and `api/_handlers/*`, never exposed in frontend code.
- **Rate Limiting & Spam Protection:** `/api/supabase/submit` enforces Redis-backed IP rate limiting (30 req/min) and honeypot filtering.
- **RLS Preserved:** All tables including `sync_jobs` keep Row Level Security enabled; `service_role` has explicit `GRANT` privileges.
- **Sanitized Error Logging:** Bearer tokens and API keys are redacted before storing `last_error` in `sync_jobs` or returning monitoring summaries.

---

## 5. Verification & Test Results

- **Production Build (`npm run build`):** Passed (`✓ built in 5.34s`).
- **Live Integration Test (`node --env-file=.env test/dual_storage_test.js`):**
  1. `ContactForm` submission → Supabase `leads` + Google Sheets `ContactForm` (`syncStatus: "synced"`) ✅
  2. Verified `ContactForm` record in Supabase by `id` ✅
  3. `Consultation_Requests` submission → Supabase `consultation_requests` + Google Sheets `Consultation_Requests` (`syncStatus: "synced"`) ✅
  4. Duplicate prevention verified (`count = 1` for repeated `recordId`) ✅
  5. Simulated Google Sheets outage → Supabase record retained (`syncStatus: "pending_retry"`) ✅
  6. Recovery sync to Google Sheets succeeded ✅
  7. Monitoring endpoint `/api/supabase/sync-status` returned accurate counts ✅

---

## 6. Remaining Manual Configuration

1. **Apply `003_sync_jobs_outbox.sql` in Supabase SQL Editor:**
   Run [`supabase/migrations/003_sync_jobs_outbox.sql`](supabase/migrations/003_sync_jobs_outbox.sql) at `https://supabase.com/dashboard/project/zwlkdgtkyvqelgeurvnj/sql/new` to enable persistent PostgreSQL outbox tracking (`sync_jobs`). Until applied, the service gracefully falls back to Redis stats (`outboxTableReady: false`).
2. **Verify Vercel Environment Variables:**
   Ensure `Project_URL`, `Secret_key`, `Publishable_key`, `GOOGLE_SHEETS_URL`, `UPSTASH_REDIS_REST_URL`, and `UPSTASH_REDIS_REST_TOKEN` are set in your Vercel project settings.

