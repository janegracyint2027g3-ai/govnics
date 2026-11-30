"""
GOVENICS — Live Supabase Diagnostic & Single-Record Test
=========================================================
Run:  python scripts/google_sheets_to_supabase/diagnose_live.py

Steps:
  1. Load env and confirm Supabase URL/key are present (never prints values).
  2. Test SELECT on every migration-target table — capture HTTP status + PostgREST error.
  3. Test a minimal INSERT into `leads` (safest table, all fields nullable/defaulted).
  4. Verify that test record actually appears in Supabase via SELECT.
  5. Delete the test record so nothing lingers.
  6. Print a full structured report and save to migration_errors.json.

No credentials or personal data are logged.
"""
import json
import sys
import uuid
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent       # project root
ENV_FILE = ROOT / ".env"
OUTPUT_FILE = Path(__file__).resolve().parent / "migration_errors.json"

# All tables the migration writes to (in order of importance)
MIGRATION_TABLES = [
    "leads",
    "consultation_requests",
    "strategy_sessions",
    "course_enquiries",
    "career_applications",
    "partner_applications",
    "chatbot_leads",
    "registrations",
    "user_logins",
    "user_sessions",
    "app_tokens",
    "estimator_calculations",
    "exit_intent_feedback",
    "traffic_analytics",
    "behavioral_metrics",
    "daily_reports",
    "weekly_reports",
    "monthly_reports",
    "database_summary",
    "automation_logs",
    "migration_logs",
]

# Tables that DO have provenance columns (source_system, source_worksheet, source_record_id)
# migration_logs does NOT have them — it uses batch_id + status
PROVENANCE_TABLES = set(MIGRATION_TABLES) - {"migration_logs"}


def load_env(path: Path) -> dict:
    env = {}
    if not path.exists():
        return env
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, _, v = line.partition("=")
        env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def _parse_error(raw: str) -> dict:
    try:
        obj = json.loads(raw)
        return {
            "pg_code": obj.get("code", ""),
            "message": obj.get("message", ""),
            "details": obj.get("details", ""),
            "hint": obj.get("hint", ""),
        }
    except Exception:
        return {"raw": raw[:600]}


def request(method: str, url: str, key: str, body: bytes = None, extra_headers: dict = None) -> tuple:
    """
    Returns (http_status, response_body_str, error_dict_or_None).
    Never raises.
    """
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Accept": "application/json",
    }
    if body is not None:
        headers["Content-Type"] = "application/json"
    if extra_headers:
        headers.update(extra_headers)
    req = urllib.request.Request(url, data=body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            body_out = resp.read().decode("utf-8", errors="replace")
            return resp.status, body_out, None
    except urllib.error.HTTPError as err:
        body_out = err.read().decode("utf-8", errors="replace")
        return err.code, body_out, _parse_error(body_out)
    except Exception as exc:
        return None, "", {"message": str(exc)}


def step_check_tables(base_url: str, key: str) -> dict:
    print("\n── STEP 1: SELECT access on all 21 tables ──────────────────────")
    results = {}
    for table in MIGRATION_TABLES:
        url = f"{base_url}/rest/v1/{table}?select=id&limit=1"
        status, body, err = request("GET", url, key)
        ok = status in (200, 206) if status else False
        if ok:
            print(f"  ✓  {table:35s} HTTP {status}")
        else:
            print(f"  ✗  {table:35s} HTTP {status}  →  {err}")
        results[table] = {"http_status": status, "accessible": ok, "error": err}
    return results


def step_check_on_conflict(base_url: str, key: str) -> dict:
    """
    Test whether PostgREST accepts ON CONFLICT for the provenance columns.
    Sends a dummy record with on_conflict — expects 200/201/204 or a specific 42P10.
    """
    print("\n── STEP 2: ON CONFLICT constraint check on `leads` ─────────────")
    test_id = f"CONSTRAINT-TEST-{uuid.uuid4().hex[:8]}"
    payload = json.dumps([{
        "source_system": "diagnostic",
        "source_worksheet": "diagnostic",
        "source_record_id": test_id,
        "migration_batch_id": test_id,
        "full_name": "CONSTRAINT TEST — safe to delete",
        "email": "",
        "raw_payload": {},
    }]).encode("utf-8")
    url = f"{base_url}/rest/v1/leads?on_conflict=source_system,source_worksheet,source_record_id"
    status, body, err = request("POST", url, key, body=payload,
                                extra_headers={"Prefer": "resolution=merge-duplicates,return=representation"})
    if status in (200, 201, 204):
        print(f"  ✓  ON CONFLICT works — HTTP {status}")
        # Try to get the inserted id so we can delete it
        inserted_id = None
        try:
            rows = json.loads(body)
            if rows:
                inserted_id = rows[0].get("id")
        except Exception:
            pass
        return {"success": True, "http_status": status, "test_record_id": test_id,
                "inserted_uuid": inserted_id, "error": None}
    else:
        print(f"  ✗  ON CONFLICT FAILED — HTTP {status}")
        print(f"     pg_code : {err.get('pg_code', '?') if err else '?'}")
        print(f"     message : {err.get('message', body[:300]) if err else body[:300]}")
        if err and err.get("pg_code") == "42P10":
            print()
            print("  ► ROOT CAUSE CONFIRMED: 42P10 — there is no UNIQUE constraint matching")
            print("    (source_system, source_worksheet, source_record_id).")
            print("    The SQL migration created PARTIAL unique indexes (WHERE source_record_id IS NOT NULL)")
            print("    but PostgREST ON CONFLICT requires a full UNIQUE constraint.")
            print("    FIX: Run supabase/migrations/002_fix_constraints_and_grants.sql in Supabase SQL Editor.")
        return {"success": False, "http_status": status, "test_record_id": test_id,
                "inserted_uuid": None, "error": err}


def step_plain_insert(base_url: str, key: str) -> dict:
    """
    INSERT without on_conflict — to test basic write permission independently.
    """
    print("\n── STEP 3: Plain INSERT into `leads` (no ON CONFLICT) ──────────")
    test_id = f"PLAIN-INSERT-{uuid.uuid4().hex[:8]}"
    payload = json.dumps([{
        "source_system": "diagnostic",
        "source_worksheet": "diagnostic_plain",
        "source_record_id": test_id,
        "migration_batch_id": test_id,
        "full_name": "PLAIN INSERT TEST — safe to delete",
        "email": "",
        "raw_payload": {},
    }]).encode("utf-8")
    url = f"{base_url}/rest/v1/leads"
    status, body, err = request("POST", url, key, body=payload,
                                extra_headers={"Prefer": "return=representation"})
    inserted_uuid = None
    if status in (200, 201):
        print(f"  ✓  Plain INSERT succeeded — HTTP {status}")
        try:
            rows = json.loads(body)
            if rows:
                inserted_uuid = rows[0].get("id")
                print(f"     Inserted UUID: {inserted_uuid}")
        except Exception:
            pass
        return {"success": True, "http_status": status, "test_record_id": test_id,
                "inserted_uuid": inserted_uuid, "error": None}
    else:
        print(f"  ✗  Plain INSERT FAILED — HTTP {status}")
        print(f"     pg_code : {err.get('pg_code', '?') if err else '?'}")
        print(f"     message : {err.get('message', body[:300]) if err else body[:300]}")
        if err and err.get("pg_code") == "42501":
            print()
            print("  ► ROOT CAUSE CONFIRMED: 42501 — permission denied.")
            print("    The service_role key does not have GRANT on table `leads`.")
            print("    FIX: Run supabase/migrations/002_fix_constraints_and_grants.sql in Supabase SQL Editor.")
        return {"success": False, "http_status": status, "test_record_id": test_id,
                "inserted_uuid": None, "error": err}


def step_verify_record(base_url: str, key: str, inserted_uuid: str) -> dict:
    """SELECT the test record back from Supabase to confirm it really landed."""
    print("\n── STEP 4: Verify test record exists in Supabase ───────────────")
    if not inserted_uuid:
        print("  ⚠  No UUID to verify (insert failed).")
        return {"verified": False, "reason": "insert did not return a UUID"}
    url = f"{base_url}/rest/v1/leads?id=eq.{inserted_uuid}&select=id,source_record_id,full_name"
    status, body, err = request("GET", url, key)
    if status in (200, 206):
        try:
            rows = json.loads(body)
            if rows:
                print(f"  ✓  Record confirmed in Supabase: {rows[0]}")
                return {"verified": True, "record": rows[0]}
        except Exception:
            pass
    print(f"  ✗  Record NOT found — HTTP {status}  err={err}")
    return {"verified": False, "http_status": status, "error": err}


def step_delete_test_records(base_url: str, key: str, test_ids: list) -> None:
    """Delete all diagnostic test records so nothing lingers."""
    print("\n── STEP 5: Cleanup diagnostic test records ─────────────────────")
    for src_id in test_ids:
        if not src_id:
            continue
        url = (f"{base_url}/rest/v1/leads"
               f"?source_record_id=eq.{urllib.parse.quote(src_id, safe='')}"
               f"&source_system=eq.diagnostic")
        status, _, err = request("DELETE", url, key)
        if status in (200, 204):
            print(f"  ✓  Deleted test record: {src_id}")
        else:
            print(f"  ⚠  Could not delete {src_id} — HTTP {status}  err={err}")


def step_traffic_single(base_url: str, key: str) -> dict:
    """
    Attempt to insert ONE real-looking Traffic_Analytics record.
    Shows whether the table is writable and what a production record payload looks like.
    """
    print("\n── STEP 6: Single representative Traffic_Analytics record ───────")
    test_id = f"TRAFFIC-TEST-{uuid.uuid4().hex[:8]}"
    now_iso = datetime.now(timezone.utc).isoformat()
    payload = json.dumps([{
        "source_system": "google_sheets",
        "source_spreadsheet": "1TxCoTbCSnPo6dCZyHoIb399x4P--ov677WgYDFUeErs",
        "source_worksheet": "Traffic_Analytics",
        "source_record_id": test_id,
        "migration_batch_id": f"diag-{test_id}",
        "source_row_number": 999,
        "source_timestamp": now_iso,
        "session_id": "sess-diag-001",
        "visitor_id": "vis-diag-001",
        "page_path": "/diagnostic-test",
        "page_title": "Diagnostic Test Page",
        "referrer": "",
        "traffic_source": "Direct",
        "utm_source": None,
        "utm_medium": None,
        "utm_campaign": None,
        "utm_term": None,
        "utm_content": None,
        "organization": None,
        "ip_location": "Diagnostic",
        "ip_address": None,
        "variant": "Default",
        "raw_payload": {"_diagnostic": True},
    }]).encode("utf-8")
    url = f"{base_url}/rest/v1/traffic_analytics?on_conflict=source_system,source_worksheet,source_record_id"
    status, body, err = request("POST", url, key, body=payload,
                                extra_headers={"Prefer": "resolution=merge-duplicates,return=representation"})
    if status in (200, 201, 204):
        inserted_uuid = None
        try:
            rows = json.loads(body)
            if rows:
                inserted_uuid = rows[0].get("id")
        except Exception:
            pass
        print(f"  ✓  Traffic_Analytics test insert succeeded — HTTP {status}  UUID={inserted_uuid}")
        return {"success": True, "http_status": status, "test_record_id": test_id,
                "inserted_uuid": inserted_uuid, "error": None}
    else:
        print(f"  ✗  Traffic_Analytics insert FAILED — HTTP {status}")
        print(f"     pg_code : {err.get('pg_code', '?') if err else '?'}")
        print(f"     message : {err.get('message', body[:300]) if err else body[:300]}")
        return {"success": False, "http_status": status, "test_record_id": test_id,
                "inserted_uuid": None, "error": err}


def cleanup_traffic(base_url: str, key: str, test_id: str) -> None:
    if not test_id:
        return
    url = (f"{base_url}/rest/v1/traffic_analytics"
           f"?source_record_id=eq.{urllib.parse.quote(test_id, safe='')}"
           f"&source_system=eq.google_sheets")
    status, _, _ = request("DELETE", url, key)
    if status in (200, 204):
        print(f"  ✓  Cleaned up traffic test record: {test_id}")


def main() -> int:
    env = load_env(ENV_FILE)
    sb_url = (env.get("SUPABASE_URL") or env.get("Project_URL") or "").rstrip("/")
    sb_key = env.get("SUPABASE_SECRET_KEY") or env.get("Secret_key") or ""

    print("=" * 65)
    print("GOVENICS — Supabase Live Diagnostic")
    print("=" * 65)
    print(f"  Supabase URL   : {'SET (' + sb_url[:40] + '...)' if sb_url else 'MISSING'}")
    print(f"  Secret key     : {'SET (****' + sb_key[-4:] + ')' if sb_key else 'MISSING'}")

    if not sb_url or not sb_key:
        print("\nERROR: Missing Supabase credentials in .env")
        print("  Required: Project_URL (or SUPABASE_URL) and Secret_key (or SUPABASE_SECRET_KEY)")
        return 1

    # Run all steps
    table_access   = step_check_tables(sb_url, sb_key)
    conflict_test  = step_check_on_conflict(sb_url, sb_key)
    plain_test     = step_plain_insert(sb_url, sb_key)
    verify         = step_verify_record(sb_url, sb_key, plain_test.get("inserted_uuid"))
    traffic_test   = step_traffic_single(sb_url, sb_key)

    # Cleanup in correct order
    test_ids_to_delete = [
        conflict_test.get("test_record_id"),
        plain_test.get("test_record_id"),
    ]
    step_delete_test_records(sb_url, sb_key, test_ids_to_delete)
    if traffic_test.get("test_record_id"):
        cleanup_traffic(sb_url, sb_key, traffic_test.get("test_record_id"))

    # Summarise root cause
    print("\n── DIAGNOSIS SUMMARY ──────────────────────────────────────────")
    inaccessible = [t for t, r in table_access.items() if not r["accessible"]]
    if inaccessible:
        sample_err = table_access[inaccessible[0]]["error"] or {}
        pg_code = sample_err.get("pg_code", "?")
        print(f"  ✗  {len(inaccessible)} tables inaccessible (sample pg_code={pg_code})")
        if pg_code == "42501":
            print("     → service_role GRANT missing. Run: 002_fix_constraints_and_grants.sql")
    else:
        print(f"  ✓  All {len(MIGRATION_TABLES)} tables accessible")

    if not conflict_test["success"]:
        err_code = (conflict_test.get("error") or {}).get("pg_code", "?")
        print(f"  ✗  ON CONFLICT upsert failed (pg_code={err_code})")
        if err_code == "42P10":
            print("     → Partial unique indexes. Run: 002_fix_constraints_and_grants.sql")
    else:
        print("  ✓  ON CONFLICT upsert works (provenance UNIQUE constraint OK)")

    if not plain_test["success"]:
        err_code = (plain_test.get("error") or {}).get("pg_code", "?")
        print(f"  ✗  Plain INSERT failed (pg_code={err_code})")
    else:
        print("  ✓  Plain INSERT works")

    print(f"  {'✓' if verify.get('verified') else '✗'}  Record verification in Supabase: {'CONFIRMED' if verify.get('verified') else 'FAILED'}")
    print(f"  {'✓' if traffic_test['success'] else '✗'}  Traffic_Analytics representative record: {'OK' if traffic_test['success'] else 'FAILED'}")

    # Determine overall fix needed
    print()
    needs_002 = (not conflict_test["success"] and
                 (conflict_test.get("error") or {}).get("pg_code") in ("42P10", "")) or \
                any(
                    (r.get("error") or {}).get("pg_code") in ("42501", "")
                    for r in table_access.values()
                    if not r["accessible"]
                )
    if needs_002:
        print("  ⚠  ACTION REQUIRED: Apply 002_fix_constraints_and_grants.sql in Supabase SQL Editor:")
        print("     https://supabase.com/dashboard/project/zwlkdgtkyvqelgeurvnj/sql/new")
    elif conflict_test["success"] and plain_test["success"] and traffic_test["success"]:
        print("  ✅ Database is READY. You can now run:")
        print("     python scripts/google_sheets_to_supabase/main.py --execute --limit-per-sheet 3")
        print("     (then) python scripts/google_sheets_to_supabase/main.py --execute")

    # Save structured report
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "supabase_url_prefix": sb_url[:40] if sb_url else "MISSING",
        "table_access": table_access,
        "on_conflict_test": conflict_test,
        "plain_insert_test": plain_test,
        "record_verification": verify,
        "traffic_analytics_test": traffic_test,
    }
    OUTPUT_FILE.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\n  Full report saved → {OUTPUT_FILE}")
    print("=" * 65)

    all_ok = (not inaccessible) and conflict_test["success"] and plain_test["success"] and traffic_test["success"]
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())

