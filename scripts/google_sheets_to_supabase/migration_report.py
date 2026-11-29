"""
Migration Report — Generates JSON and Markdown reports (GOVENICS_SUPABASE_MIGRATION_REPORT.md).
"""
import json
from datetime import datetime, timezone
from typing import Any, Dict, List


def write_reports(
    batch_id: str,
    mode: str,
    summaries: List[Dict[str, Any]],
    failures: List[Dict[str, Any]],
    md_path: str = "GOVENICS_SUPABASE_MIGRATION_REPORT.md",
    json_path: str = "scripts/google_sheets_to_supabase/migration_report.json",
) -> None:
    generated_at = datetime.now(timezone.utc).isoformat()
    total_source = sum(s["source_row_count"] for s in summaries)
    total_migrated = sum(s["migrated_count"] for s in summaries)
    total_dups = sum(s["duplicate_candidates"] for s in summaries)
    total_failed = sum(s["failed_count"] for s in summaries)

    payload = {
        "batch_id": batch_id,
        "mode": mode,
        "generated_at": generated_at,
        "totals": {
            "worksheets": len(summaries),
            "source_rows": total_source,
            "migrated_rows": total_migrated,
            "duplicate_candidates": total_dups,
            "failed_rows": total_failed,
        },
        "worksheets": summaries,
        "failures": failures,
    }

    with open(json_path, "w", encoding="utf-8") as jf:
        json.dump(payload, jf, indent=2)

    lines = [
        "# GOVENICS GRC — Google Sheets to Supabase Migration Report",
        "",
        f"- **Batch ID:** `{batch_id}`",
        f"- **Mode:** `{mode}`",
        f"- **Generated At:** `{generated_at}`",
        f"- **Total Worksheets Discovered:** {len(summaries)}",
        f"- **Total Source Rows:** {total_source}",
        f"- **Total Migrated / Ready Rows:** {total_migrated}",
        f"- **Duplicate Candidates Flagged:** {total_dups}",
        f"- **Failed Rows:** {total_failed}",
        "",
        "## Worksheet Reconciliation",
        "",
        "| Worksheet | Destination Table | Source Rows | Migrated | Skipped | Duplicates | Failed | Supabase Count | Status |",
        "|---|---|---:|---:|---:|---:|---:|---:|---|",
    ]

    for s in summaries:
        sb_count = s.get("supabase_destination_count", "N/A")
        status = "DRY_RUN" if mode == "dry_run" else ("RECONCILED" if s.get("reconciled") else "PENDING_CHECK")
        lines.append(
            f"| `{s['worksheet_name']}` | `{s['destination_table']}` | {s['source_row_count']} | "
            f"{s['migrated_count']} | {s['skipped_count']} | {s['duplicate_candidates']} | "
            f"{s['failed_count']} | {sb_count} | {status} |"
        )

    if failures:
        lines.extend(["", "## Failures", ""])
        for f in failures:
            lines.append(f"- `{f.get('table')}` batch {f.get('batch_start')}: {f.get('error')}")

    with open(md_path, "w", encoding="utf-8") as mf:
        mf.write("\n".join(lines) + "\n")

