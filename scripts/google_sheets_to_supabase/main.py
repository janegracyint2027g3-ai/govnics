"""
Main CLI Runner for GOVENICS Google Sheets -> Supabase Migration.
Usage:
  python scripts/google_sheets_to_supabase/main.py --dry-run
  python scripts/google_sheets_to_supabase/main.py --execute
  python scripts/google_sheets_to_supabase/main.py --diagnose
  python scripts/google_sheets_to_supabase/main.py --execute --limit-per-sheet 3
"""
import argparse
import json
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from duplicate_detector import detect_duplicates
from migration_report import write_reports
from migration_validator import validate_migration
from schema_mapper import WORKSHEET_TO_TABLE, map_row
from sheets_connector import SheetsConnector, load_env
from supabase_loader import SupabaseLoader
from worksheet_discovery import discover_worksheets

ERRORS_FILE = Path(__file__).resolve().parent / "migration_errors.json"


def run_diagnose(loader: SupabaseLoader) -> int:
    """Run diagnostic checks without migrating any real data."""
    print("\n=== DIAGNOSE MODE ===")
    print("\n[1/2] Checking table access for all known tables...")
    access = loader.check_table_access()
    ok_count = 0
    fail_count = 0
    for table, result in access.items():
        if result["accessible"]:
            print(f"  ✓  {table} (HTTP {result['http_status']})")
            ok_count += 1
        else:
            print(f"  ✗  {table} (HTTP {result.get('http_status', '?')}) — {result.get('error', '')}")
            fail_count += 1
    print(f"\n  Tables OK: {ok_count} / {ok_count + fail_count}")

    print("\n[2/2] Testing diagnostic insert into migration_logs...")
    result = loader.test_diagnostic_insert()
    if result["success"]:
        print(f"  ✓  Diagnostic insert succeeded (HTTP {result['http_status']}, id={result['diag_id']})")
        print("     → You may delete this row from migration_logs where source_record_id LIKE 'DIAG-%'")
    else:
        print(f"  ✗  Diagnostic insert FAILED (HTTP {result.get('http_status', '?')})")
        print(f"     Error: {result.get('error', '')}")

    # Save diagnostics
    report = {"table_access": access, "diagnostic_insert": result}
    ERRORS_FILE.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\nDiagnostic report saved to: {ERRORS_FILE}")

    return 0 if (fail_count == 0 and result["success"]) else 1


def main() -> int:
    parser = argparse.ArgumentParser(description="GOVENICS Google Sheets to Supabase Migration")
    parser.add_argument("--dry-run", action="store_true", help="Discover and validate without writing to Supabase")
    parser.add_argument("--execute", action="store_true", help="Execute migration into Supabase")
    parser.add_argument("--diagnose", action="store_true", help="Run connectivity and permission diagnostics only")
    parser.add_argument(
        "--limit-per-sheet",
        type=int,
        default=0,
        metavar="N",
        help="Limit rows per worksheet (useful for small batch tests)",
    )
    args = parser.parse_args()

    env = load_env(".env")
    sheets_url = env.get("GOOGLE_SHEETS_URL", "")
    sb_url = env.get("SUPABASE_URL") or env.get("Project_URL") or ""
    sb_key = env.get("SUPABASE_SECRET_KEY") or env.get("Secret_key") or ""

    if not sheets_url and not args.diagnose:
        print("ERROR: GOOGLE_SHEETS_URL not found in .env")
        return 1

    if args.diagnose:
        if not sb_url or not sb_key:
            print("ERROR: Supabase URL/key missing in .env (need Project_URL and Secret_key)")
            return 1
        loader = SupabaseLoader(sb_url, sb_key)
        return run_diagnose(loader)

    mode = "execute" if args.execute and not args.dry_run else "dry_run"
    limit = args.limit_per_sheet

    batch_id = f"batch-{uuid.uuid4().hex[:12]}"
    label = f"{mode.upper()}" + (f" (limit {limit}/sheet)" if limit else "")
    print(f"=== GOVENICS Migration ({label}) | Batch: {batch_id} ===")

    connector = SheetsConnector(sheets_url)
    worksheets = discover_worksheets(connector)
    loader = SupabaseLoader(sb_url, sb_key) if (mode == "execute" and sb_url and sb_key) else None

    summaries = []
    all_failures = []

    for ws in worksheets:
        name = ws["worksheet_name"]
        table = WORKSHEET_TO_TABLE.get(name)
        rows = ws["rows"]
        if limit:
            rows = rows[:limit]

        annotated, dup_count = detect_duplicates(name, rows)

        mapped_records = []
        skipped = 0
        for r in annotated:
            rec = map_row(name, r, ws["spreadsheet_id"], batch_id)
            if rec is None:
                skipped += 1
            else:
                mapped_records.append(rec)

        migrated = 0
        failed = 0
        ws_failures = []
        if mode == "execute" and loader and table and mapped_records:
            migrated, ws_failures = loader.upsert_batch(table, mapped_records, worksheet_name=name)
            if ws_failures:
                failed = sum(f.get("record_count", f.get("count", 0)) for f in ws_failures)
                all_failures.extend(ws_failures)
        elif mode == "dry_run":
            migrated = len(mapped_records)

        summary = {
            "worksheet_name": name,
            "destination_table": table or "UNMAPPED",
            "source_row_count": len(rows),
            "migrated_count": migrated,
            "skipped_count": skipped,
            "duplicate_candidates": dup_count,
            "failed_count": failed,
        }
        summaries.append(summary)
        status = "✓" if failed == 0 else "✗"
        print(f"  {status} [{name}] -> {table or 'UNMAPPED'} | rows={len(rows)} mapped={len(mapped_records)} dups={dup_count} migrated={migrated} failed={failed}")

    if mode == "execute" and loader:
        summaries = validate_migration(loader, summaries)
        if all_failures:
            loader.save_errors()
            print(f"\n⚠  Structured errors saved to: {ERRORS_FILE}")

    write_reports(batch_id, mode, summaries, all_failures)
    print(f"\nReports written: GOVENICS_SUPABASE_MIGRATION_REPORT.md & scripts/google_sheets_to_supabase/migration_report.json")

    total_migrated = sum(s["migrated_count"] for s in summaries)
    total_failed = sum(s["failed_count"] for s in summaries)
    print(f"\n=== SUMMARY: {total_migrated} migrated | {total_failed} failed ===")
    return 0 if not all_failures else 2


if __name__ == "__main__":
    raise SystemExit(main())

