# GOVENICS GRC — Google Sheets to Supabase Migration Audit Report

**Audit Date:** 2026-11-29  
**Target Project:** GOVENICS GRC (`https://govenics.com/` / `https://govnics-murex.vercel.app/`)  
**Supabase Project URL:** `https://zwlkdgtkyvqelgeurvnj.supabase.co` (verified REST 200 OK)  
**Source Spreadsheet:** `GOVENICS_TRAFFIC_PROFILE` (ID: `1TxCoTbCSnPo6dCZyHoIb399x4P--ov677WgYDFUeErs`)

---

## 1. Existing Architecture

- **Frontend:** React 19 + TypeScript + Vite 8 + Tailwind CSS + React Router 7 (`src/`).
- **Backend / Vercel Serverless:** Consolidated Node.js API Gateway in `api/index.js` dispatching to handlers under `api/_handlers/*` and services under `api/_lib/*`.
- **Session & Operational Cache:** Upstash Redis (`api/_lib/redis.js`) with an in-memory fallback for local dev. Stores JWT sessions (`govenics:session:*`), user/company profiles, GRC checklists/assessments/gaps/risks/CAPAs, and API tokens.
- **Current Persistent Lead/Analytics Store:** Google Sheets (`1TxCoTbCSnPo6dCZyHoIb399x4P--ov677WgYDFUeErs`) accessed via Google Apps Script Web App (`govenics-apps-script.js` `doPost`/`doGet`) and automated email reporting (`govenics-analytics-reporting-engine.js`).
- **Analytics UI (`src/pages/AnalyticsPage.tsx`):** Currently reads browser `localStorage` (`govenics_telemetry_events`) rather than querying a central backend database.

---

## 2. Environment Variables (Names Only)

Verified in `.env` (no secret values included):
- `VITE_TELEMETRY_WEBHOOK_URL` (client-side Google Apps Script webhook URL)
- `GOOGLE_SHEETS_URL` (server-side Google Apps Script webhook URL)
- `ANALYTICS_SHEET_URL` (Sheet 2 / analytics Apps Script URL)
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `WORDPRESS_API_URL`, `WORDPRESS_USERNAME`, `WORDPRESS_APP_PASSWORD`
- `Project_URL` (Supabase URL)
- `Publishable_key` (Supabase publishable/anon key)
- `Secret_key` (Supabase service_role/secret key)

> **Note:** New Supabase modules will support both standard `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_SECRET_KEY` and the existing `Project_URL` / `Publishable_key` / `Secret_key` names.

---

## 3. Data-Writing & Data-Reading Locations

### Frontend Forms & Telemetry Writers (Currently POSTing to `VITE_TELEMETRY_WEBHOOK_URL` with `mode: "no-cors"`)
1. `src/components/contact/GrcContact.tsx` → `Consultation_Requests`
2. `src/components/contact/StrategySessionForm.tsx` → `Strategy Session Bookings` (aliased to `Strategy_Session_Bookings`)
3. `src/components/lead/LeadCaptureForm.tsx` → `Inbound_Leads`
4. `src/pages/CareersPage.tsx` → `Career_Applications` (includes base64 resume upload)
5. `src/pages/PartnersPage.tsx` → `Partner_Applications`
6. `src/hooks/useGrcChat.ts` → `Chatbot_Leads`
7. `src/components/ui/GrcExitIntentPopup.tsx` → `Exit_Intent_Feedback`
8. `src/components/ui/QuickInquiry.tsx` → `Inbound_Leads` / `Contact_Form`
9. `src/pages/SgrcEstimatorPage.tsx` (via analytics/webhook) → `Estimator_Calculations`
10. `src/utils/analytics.ts` → `Traffic_Analytics`, `Behavior_Metrics`, `User_Behaviour`, `Engagement_Metrics`
11. `src/context/AuthContext.tsx`, `src/pages/LoginPage.tsx`, `src/pages/RegisterPage.tsx` → auth telemetry

### Backend Server Writers (Currently POSTing to `GOOGLE_SHEETS_URL` alongside Redis)
1. `api/_handlers/auth/register.js` → `Registered_Users`
2. `api/_handlers/auth/login.js` → `User_Logins`
3. `api/_handlers/auth/logout.js` → `User_Logins` (logout event)
4. `api/_lib/auth.js` → `User_Sessions`
5. `api/_lib/tokens/tokenManagementService.js` → `App_Tokens`

### Data-Reading Locations
1. `src/pages/AnalyticsPage.tsx` → Reads `localStorage` via `src/utils/analytics.ts`
2. `govenics-analytics-reporting-engine.js` → Reads Google Sheets tabs directly in Apps Script for Daily, Weekly, and Monthly email reports.

---

## 4. Live Worksheet Inventory (`GOVENICS_TRAFFIC_PROFILE` — 27 Worksheets, 1,417 Total Rows)

Verified live via `doGet` and `gviz/tq?tqx=out:csv`:

| # | Worksheet Name | Live Rows | Proposed Supabase Table |
|---|---|---|---|
| 1 | `ContactForm` | 1 | `leads` (or `contact_submissions` / unified `leads`) |
| 2 | `Inbound_Leads` | 6 | `leads` |
| 3 | `Consultation_Requests` | 2 | `consultation_requests` |
| 4 | `Strategy_Session_Bookings` | 7 | `strategy_sessions` |
| 5 | `Course_Enquiries` | 0 | `course_enquiries` |
| 6 | `Career_Applications` | 0 | `career_applications` |
| 7 | `Partner_Applications` | 0 | `partner_applications` |
| 8 | `Chatbot_Leads` | 7 | `chatbot_leads` |
| 9 | `Google_Ad_Leads` | 0 | `leads` (`lead_source = 'Google Ads'`) |
| 10 | `youtube_lead` | 0 | `leads` (`lead_source = 'YouTube'`) |
| 11 | `linkedin_lead` | 0 | `leads` (`lead_source = 'LinkedIn'`) |
| 12 | `Registered_Users` | 9 | `registrations` |
| 13 | `User_Logins` | 24 | `user_logins` |
| 14 | `User_Sessions` | 5 | `user_sessions` |
| 15 | `User Sessions` | 1 | `user_sessions` (merged duplicate tab) |
| 16 | `App Tokens` | 6 | `app_tokens` |
| 17 | `Estimator_Calculations` | 0 | `estimator_calculations` |
| 18 | `Exit_Intent_Feedback` | 0 | `exit_intent_feedback` |
| 19 | `Traffic_Analytics` | 1,284 | `traffic_analytics` |
| 20 | `Behavior_Metrics` | 2 | `behavioral_metrics` |
| 21 | `User_Behavior` | 5 | `behavioral_metrics` |
| 22 | `Engagement_Metrics` | 0 | `behavioral_metrics` |
| 23 | `Daily_Reports` | 4 | `daily_reports` |
| 24 | `Weekly_Reports` | 2 | `weekly_reports` |
| 25 | `Monthly_Reports` | 2 | `monthly_reports` |
| 26 | `Database_Summary` | 16 | `database_summary` |
| 27 | `Analytics_Email_Log` | 34 | `automation_logs` |

---

## 5. Observed Column Header Drift & Mapping Risks

Live inspection revealed multiple overlapping/case-variant columns in Google Sheets that require explicit normalization during migration and API writes:
1. **Duplicate/Case-Variant Headers:** `Inbound_Leads` has both `Timestamp` & `submitted_at`, `Name` & `name` & `Full Name`, `Email` & `email`, `Phone` & `phone`, `Company` & `company`, `Lead_Source` & `lead_source` & `source`. `Traffic_Analytics` has both `timestamp` and `Timestamp`.
2. **Field Naming Mismatches:** `name` vs `Full Name`, `requirement` vs `Audit Scope`, `Organization` vs `Company`, `Service Interest` vs `Offerings`.
3. **Duplicate Tab Names:** Both `User_Sessions` (5 rows) and `User Sessions` (1 row) exist. Both `User_Behavior` (live) and `User_Behaviour` (Apps Script config) appear in code.
4. **Placeholder/Null Strings:** Some rows contain literal `"null"` strings (e.g. `Inbound_Leads` row 1) that must be cleaned to SQL `NULL` during migration.
5. **No-CORS Client Writes:** Frontend currently posts directly to Apps Script with `mode: "no-cors"`, hiding errors and exposing webhook URLs. Moving writes to `/api/leads/submit` and `/api/analytics/track` (Vercel serverless -> Supabase `Secret_key`) solves security, validation, and error handling.

---

## 6. Recommended Implementation Sequence

1. **Phase 2:** Create Supabase client & query foundation (`api/_lib/supabase.js` for server, `src/lib/supabase/client.ts` for browser where needed, plus typed interfaces).
2. **Phase 3:** Create version-controlled SQL migrations (`supabase/migrations/001_initial_grc_schema.sql`) with UUID PKs, provenance columns, indexes, and strict RLS policies; apply to Supabase.
3. **Phase 4 & 5:** Build `scripts/google_sheets_to_supabase/` migration utility (dry-run mode, batch upsert/idempotency, duplicate detection, reconciliation validator) and run dry-run → live migration → validation report (`GOVENICS_SUPABASE_MIGRATION_REPORT.md`).
4. **Phase 6 & 7 & 8:** Migrate all frontend form writes and telemetry to new/updated `/api/*` endpoints backed by Supabase; update `AnalyticsPage.tsx` and automated reporting endpoints to read from Supabase.
5. **Phase 9–12:** Retain Upstash Redis for 30m JWT session caching & rate limiting; run full test suite and production build (`npm run build`); document cutover in `GOVENICS_SUPABASE_CUTOVER_GUIDE.md`.

