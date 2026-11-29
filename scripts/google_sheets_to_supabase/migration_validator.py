"""
Migration Validator — Reconciles source Google Sheets row counts against Supabase destination counts.
"""
from typing import Any, Dict, List
from supabase_loader import SupabaseLoader


def validate_migration(loader: SupabaseLoader, worksheet_summaries: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    results = []
    for ws in worksheet_summaries:
        table = ws["destination_table"]
        sheet = ws["worksheet_name"]
        dest_count = loader.count_rows(table, source_worksheet=sheet) if table else -1
        results.append({
            "worksheet_name": sheet,
            "destination_table": table,
            "source_row_count": ws["source_row_count"],
            "migrated_count": ws["migrated_count"],
            "skipped_count": ws["skipped_count"],
            "duplicate_candidates": ws["duplicate_candidates"],
            "failed_count": ws["failed_count"],
            "supabase_destination_count": dest_count,
            "reconciled": dest_count == ws["source_row_count"] if dest_count >= 0 else False,
        })
    return results

