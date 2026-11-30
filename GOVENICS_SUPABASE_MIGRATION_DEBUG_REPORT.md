# GOVENICS Supabase Migration — Debug Report

**Generated:** 2026-11-29  
**Project:** `https://zwlkdgtkyvqelgeurvnj.supabase.co`  
**Status:** **ROOT CAUSES IDENTIFIED & SQL FIX PREPARED — AWAITING SQL APPLICATION IN SUPABASE**

---

## 1. Executive Summary

The dry run (`python scripts/google_sheets_to_supabase/main.py --dry-run`) succeeded across all 27 worksheets and 1,417 rows with 0 mapping errors. However, `--execute` failed on every non-empty worksheet with **0 rows inserted**.

Live diagnostics ([`diagnose_live.py`](scripts/google_sheets_to_supabase/diagnose_live.py), output saved in [`migration_errors.json`](scripts/google_sheets_to_supabase/migration_errors.json)) confirmed **two database-level root causes** in Supabase — not a Python mapping or credential issue:

1. **Primary Upsert Failure (`42P10` / HTTP 400):** `001_initial_grc_schema.sql` created **partial unique indexes** (`WHERE source_record_id IS NOT NULL`), which PostgREST's `?on_conflict=source_system,source_worksheet,source_record_id` cannot match.
2. **Role Permission Failure (`42501` / HTTP 403):** All 21 tables in `public` lack explicit `GRANT` privileges for `service_role`. Both `SELECT`, plain `INSERT`, `DELETE`, and `HEAD` count checks fail with `permission denied for table <name>`.

---

## 2. Step-by-Step Findings

### Step 1: Migration Loader Inspection ([`supabase_loader.py`](scripts/google_sheets_to_supabase/supabase_loader.py))

- **Endpoint used:** `POST {base_url}/rest/v1/{table}?on_conflict=source_system,source_worksheet,source_record_id`
- **Authentication:** Loads `SUPABASE_SECRET_KEY` or `Secret_key` from `.env` (`****ft9r` confirmed present) and sends it in both `apikey` and `Authorization: Bearer <key>` headers.
- **Schema:** Default `public` schema via PostgREST `/rest/v1/{table}`.
- **Error Handling (Previously vs. Now):**
  - Previously, `upsert_batch()` truncated raw error strings and did not write `migration_errors.json`.
  - Updated `supabase_loader.py` now parses PostgREST JSON error payloads (`pg_code`, `message`, `details`, `hint`) and saves structured error details to `scripts/google_sheets_to_supabase/migration_errors.json` without logging credentials or PII.
  - Also fixed `KNOWN_TABLES` (aligned to the exact 21 tables in `001_initial_grc_schema.sql`) and `test_diagnostic_insert()` (aligned to `migration_logs` columns `batch_id`, `mode`, `details`).

### Step 2 & 3: Live Database Connection & Actual Errors Captured

Running `python scripts/google_sheets_to_supabase/diagnose_live.py` against `https://zwlkdgtkyvqelgeurvnj.supabase.co` produced:

- **Harmless `SELECT` check (`GET /rest/v1/{table}?select=id&limit=1`) across all 21 tables:**
  - **HTTP Status:** `403 Forbidden` on all 21 tables
  - **PostgREST / PostgreSQL Code:** `42501`
  - **Error Message:** `permission denied for table <table_name>`
  - **Hint:** `Grant the required privileges to the current role with: GRANT SELECT ON public.<table_name> TO service_role;`

- **Plain `INSERT` check (`POST /rest/v1/leads`, no `on_conflict`):**
  - **HTTP Status:** `403 Forbidden`
  - **PostgREST / PostgreSQL Code:** `42501`
  - **Error Message:** `permission denied for table leads`

- **`ON CONFLICT` Upsert check (`POST /rest/v1/leads?on_conflict=source_system,source_worksheet,source_record_id`):**
  - **HTTP Status:** `400 Bad Request`
  - **PostgREST / PostgreSQL Code:** `42P10`
  - **Error Message:** `there is no unique or exclusion constraint matching the ON CONFLICT specification`

### Failed API Request Details (Secrets Redacted)

```http
POST https://zwlkdgtkyvqelgeurvnj.supabase.co/rest/v1/traffic_analytics?on_conflict=source_system,source_worksheet,source_record_id
apikey: [REDACTED_SECRET_KEY]
Authorization: Bearer [REDACTED_SECRET_KEY]
Content-Type: application/json
Prefer: resolution=merge-duplicates,return=minimal
```

**Response:**
```json
{
  "pg_code": "42P10",
  "message": "there is no unique or exclusion constraint matching the ON CONFLICT specification",
  "details": "",
  "hint": ""
}
```

### Step 4: Schema Compatibility Verification

A static verification script cross-checked every column returned by `schema_mapper.map_row()` for all 27 worksheets against `supabase/migrations/001_initial_grc_schema.sql`:

- **Result:** **27 / 27 worksheets matched** destination PostgreSQL column names (`0` column mismatches).
- `raw_payload` is emitted as a JSON object (`JSONB NOT NULL DEFAULT '{}'::jsonb`).
- `source_timestamp` is normalized to ISO-8601 UTC (`TIMESTAMPTZ`) via `data_cleaner.parse_timestamp()`.
- No foreign key constraints exist in `001_initial_grc_schema.sql` that would block independent table inserts.
- RLS is enabled on all 21 tables; `service_role` bypasses RLS once granted table privileges.

### Step 5: Single Representative `Traffic_Analytics` Record Test

- Attempted to upsert 1 representative `Traffic_Analytics` record (`TRAFFIC-TEST-...`) into `public.traffic_analytics`.
- **Result:** **FAILED** — HTTP `400`, PostgreSQL error `42P10` (`there is no unique or exclusion constraint matching the ON CONFLICT specification`).
- **Confirmation in Supabase:** **0 records exist** from this test in `public.traffic_analytics` (insertion did not succeed, and subsequent `SELECT` checks return `403` / `42501`).

---

## 3. Required Correction

Run [`supabase/migrations/002_fix_constraints_and_grants.sql`](supabase/migrations/002_fix_constraints_and_grants.sql) in the Supabase SQL Editor:
`https://supabase.com/dashboard/project/zwlkdgtkyvqelgeurvnj/sql/new`

What `002_fix_constraints_and_grants.sql` does (without disabling RLS or dropping data):
1. Grants `USAGE` on `public` and `ALL` on all tables/sequences in `public` to `service_role` (plus default privileges), fixing `42501`. RLS remains **ENABLED** for `anon` and `authenticated`.
2. Replaces the 20 partial unique indexes (`WHERE source_record_id IS NOT NULL`) with full `UNIQUE (source_system, source_worksheet, source_record_id)` constraints, fixing `42P10`.

---

## 4. Verification Sequence (After Running `002_fix_constraints_and_grants.sql`)

```powershell
# 1. Verify all 21 tables are accessible, ON CONFLICT works, and 1 Traffic_Analytics test record inserts + verifies + cleans up
python scripts/google_sheets_to_supabase/diagnose_live.py

# 2. Controlled small-batch test (3 rows per sheet)
python scripts/google_sheets_to_supabase/main.py --execute --limit-per-sheet 3

# 3. Full idempotent migration (1,417 rows)
python scripts/google_sheets_to_supabase/main.py --execute
```

