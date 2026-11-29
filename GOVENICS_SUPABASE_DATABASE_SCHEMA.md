# GOVENICS GRC — Supabase PostgreSQL Database Schema Documentation

**Migration File:** [001_initial_grc_schema.sql](file:///c:/Users/janeg/Downloads/govnics-main/govnics-main/supabase/migrations/001_initial_grc_schema.sql)  
**Target:** Supabase PostgreSQL (`https://zwlkdgtkyvqelgeurvnj.supabase.co`)

---

## Design Principles

1. **UUID Primary Keys:** Every table uses `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`.
2. **Full Provenance:** All migrated tables include `source_system`, `source_spreadsheet`, `source_worksheet`, `source_row_number`, `source_record_id`, `migration_batch_id`, `source_timestamp`, and `raw_payload JSONB`.
3. **Idempotent Upsert Key:** Partial unique index `ON (source_system, source_worksheet, source_record_id) WHERE source_record_id IS NOT NULL` prevents duplicate imports on reruns without blocking legitimate repeated form submissions.
4. **Row Level Security (RLS):** Enabled on all 21 tables. Direct `anon` and `authenticated` Data API access is denied by default; all writes and admin reads execute server-side via `api/_lib/supabase.js` (`Secret_key`).

---

## Table Inventory (21 Tables)

| # | Table Name | Source Google Sheets Tab(s) | Purpose |
|---|---|---|---|
| 1 | `leads` | `Inbound_Leads`, `ContactForm`, `Google_Ad_Leads`, `youtube_lead`, `linkedin_lead` | Unified inbound & campaign leads |
| 2 | `consultation_requests` | `Consultation_Requests` | GRC audit & consultation bookings |
| 3 | `strategy_sessions` | `Strategy_Session_Bookings` | Executive strategy session bookings |
| 4 | `course_enquiries` | `Course_Enquiries` | Academy / CDAC-MEPZ course enquiries |
| 5 | `career_applications` | `Career_Applications` | Candidate applications & resume links |
| 6 | `partner_applications` | `Partner_Applications` | Alliance & partner onboarding requests |
| 7 | `chatbot_leads` | `Chatbot_Leads` | GRC AI chatbot lead captures |
| 8 | `registrations` | `Registered_Users` | Enterprise account registrations |
| 9 | `user_logins` | `User_Logins` | Login & logout audit events |
| 10 | `user_sessions` | `User_Sessions`, `User Sessions` | Active & revoked 30m JWT sessions |
| 11 | `app_tokens` | `App Tokens` | API & integration tokens |
| 12 | `estimator_calculations` | `Estimator_Calculations` | SGRC readiness & cost estimator runs |
| 13 | `exit_intent_feedback` | `Exit_Intent_Feedback` | Exit-intent popup feedback |
| 14 | `traffic_analytics` | `Traffic_Analytics` | Page views, UTM & referrer telemetry |
| 15 | `behavioral_metrics` | `Behavior_Metrics`, `User_Behavior`, `Engagement_Metrics` | Clicks, scroll depth, dwell time, events |
| 16 | `daily_reports` | `Daily_Reports` | Daily summary rollups |
| 17 | `weekly_reports` | `Weekly_Reports` | Weekly summary rollups |
| 18 | `monthly_reports` | `Monthly_Reports` | Monthly summary rollups |
| 19 | `database_summary` | `Database_Summary` | Historical table count snapshots |
| 20 | `automation_logs` | `Analytics_Email_Log` | Scheduled email report delivery logs |
| 21 | `migration_logs` | — | Migration batch audit & reconciliation logs |

