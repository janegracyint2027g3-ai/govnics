# GOVENICS GRC — Edge Function Email Delivery Diagnostic & Fix Report

**Date:** 2026-12-02  
**Project:** `zwlkdgtkyvqelgeurvnj` (`https://zwlkdgtkyvqelgeurvnj.supabase.co`)  
**Timezone:** `Asia/Kolkata` (IST)

---

## 1. Root Cause Analysis

### Why `govenics-monthly-automation` did not send an email
1. **Scheduled Day-1 Guard (`istDayOfMonth: 2`):**
   - On 2026-12-02 IST, `govenics-monthly-automation` evaluated `bounds.istDayOfMonth !== 1` and returned `{ success: true, skipped: true, istDayOfMonth: 2 }` before generating a report or invoking `sendEmailSummary`.
   - Previously, there was no dedicated `testMode` to test the monthly workflow on non-1st days without risking duplicate production rows or emailing production recipients.
2. **Email Provider Rejection (`Resend HTTP 403`):**
   - When `govenics-daily-automation` ran (`EXEC-DAILY-490c9844-e38b-4735-87e9-7a5606146a1e`), `emailDelivery` returned `sent: false, error: "Resend HTTP 403"`.
   - Resend returns HTTP `403` when:
     - The `from` domain (`reports@govenics.com`) is not verified in Resend **Domains**, OR
     - Using Resend's sandbox sender (`onboarding@resend.dev`) while sending to external recipients other than the Resend account owner's email.
3. **Insufficient Provider Error Capture:**
   - `sendEmailSummary` previously only recorded `Resend HTTP ${resp.status}` without parsing the JSON error body or verifying `parsed.id` from Resend.

---

## 2. Supabase Secrets Audit (`npx supabase secrets list`)

Verified present in linked project `zwlkdgtkyvqelgeurvnj`:
- `RESEND_API_KEY` (present)
- `GOVENICS_FROM_EMAIL` (present)
- `GOVENICS_REPORT_RECIPIENTS` (present)
- `GOOGLE_SHEETS_URL` & `ANALYTICS_SHEET_URL` (present)
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `Secret_key` (present)

---

## 3. Changes Implemented

1. **Safe Manual Testing Mode (`testMode` + `testRecipient` + `mode`):**
   - Updated `supabase/functions/_shared/common.ts`, `supabase/functions/_shared/reporting.ts`, `govenics-daily-automation/index.ts`, `govenics-weekly-automation/index.ts`, `govenics-monthly-automation/index.ts`, and `govenics-automation-dispatcher/index.ts`.
   - Normal scheduled runs (`testMode !== true && force !== true`) of `govenics-monthly-automation` remain strictly restricted to `istDayOfMonth === 1`.
   - Authenticated manual tests (`apikey: <Secret_key>`) with `{"testMode": true, "testRecipient": "<your-email>", "mode": "full" | "report_only" | "email_only"}`:
     - Prefix `report_id` with `TEST_` and subject with `[TEST]`.
     - Skip inserting into production `daily_reports` / `weekly_reports` / `monthly_reports` and Google Sheets.
     - Require an explicit `testRecipient` (or `GOVENICS_TEST_RECIPIENT`) and fail safely (`FAILED_NO_TEST_RECIPIENT`) rather than emailing production recipients.
     - Record `execution_mode = 'MANUAL_TEST'` vs `'SCHEDULED_PRODUCTION'`.
2. **Full Provider Diagnostics & Audit Logging:**
   - `sendEmailSummary` parses Resend's JSON response (`providerResponse`) and only marks `SENT` / `TEST_SENT` when `resp.ok && parsed.id` is confirmed.
   - Created `supabase/migrations/008_email_delivery_audit_columns.sql` adding `execution_mode`, `reporting_period`, `report_generation_status`, `email_delivery_status`, `recipient`, and `provider_response` to `automation_execution_logs`.

---

## 4. Local Verification Results

Executed after all edits:
```powershell
python -m pytest compliance_platform/tests -v
```
- **Result:** **24 passed in 3.45s** (including `test_email_delivery_test_mode_and_audit_columns`).
- **Production protection:** Production Cron schedules were not modified, and no emails were sent to production recipients.

---

## 5. Remaining Deployment & Live Verification Steps

1. Apply `supabase/migrations/008_email_delivery_audit_columns.sql` in **Supabase SQL Editor**.
2. Re-deploy the updated Edge Functions:
   ```powershell
   npx supabase functions deploy govenics-daily-automation govenics-weekly-automation govenics-monthly-automation govenics-automation-dispatcher
   ```
3. Ensure `govenics.com` is verified in **Resend Dashboard → Domains** (or for sandbox testing, ensure `GOVENICS_FROM_EMAIL="GOVENICS GRC <onboarding@resend.dev>"` and pass `"testRecipient": "<your-resend-account-email>"`).
4. Test all 3 workflows safely from **Edge Functions → Test** (header `apikey: <Secret_key>`):
   ```json
   {
     "testMode": true,
     "testRecipient": "<your-resend-account-email>",
     "mode": "full"
   }
   ```
   Confirm `emailDelivery.sent === true` and `emailDelivery.providerResponse.id` is returned for Daily, Weekly, and Monthly.
