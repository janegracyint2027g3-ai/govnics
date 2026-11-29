# GOVENICS GRC — Supabase Cutover & Operations Guide

## Cutover Sequence

1. **Apply SQL Schema in Supabase Dashboard:**
   - Open your Supabase project (`https://zwlkdgtkyvqelgeurvnj.supabase.co`) → **SQL Editor**.
   - Paste and execute the contents of `supabase/migrations/001_initial_grc_schema.sql`.
   - Verify all 21 tables are created with RLS enabled.

2. **Execute Historical Data Migration:**
   ```bash
   python scripts/google_sheets_to_supabase/main.py --dry-run
   python scripts/google_sheets_to_supabase/main.py --execute
   ```
   - Review `GOVENICS_SUPABASE_MIGRATION_REPORT.md` to confirm 100% row reconciliation (`1,417` rows across 27 worksheets).

3. **Configure Vercel Environment Variables:**
   - Ensure `Project_URL` (or `SUPABASE_URL`), `Publishable_key` (or `SUPABASE_PUBLISHABLE_KEY`), and `Secret_key` (or `SUPABASE_SECRET_KEY`) are set in Vercel Project Settings.
   - Never expose `Secret_key` / `SUPABASE_SECRET_KEY` with a `VITE_` prefix.

4. **Deploy & Verify Production:**
   - Deploy to Vercel and test `/api/supabase/health`.
   - Submit a test contact/consultation form and verify the row appears in Supabase (`consultation_requests` / `leads`).
   - Verify `AnalyticsPage` (`/analytics`) shows live Supabase counts.

5. **Retain Google Sheets as Read-Only Backup:**
   - Keep `GOOGLE_SHEETS_URL` as a read-only historical archive.
   - Only set `ENABLE_SHEETS_BACKUP_WRITE=true` if temporary dual-write for `user_sessions` is required during transition.

