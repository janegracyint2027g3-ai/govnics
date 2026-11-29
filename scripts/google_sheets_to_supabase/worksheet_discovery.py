"""
Worksheet Discovery — Discovers all tabs, headers, and row counts from the spreadsheet.
"""
from typing import Any, Dict, List
from sheets_connector import SheetsConnector


def discover_worksheets(connector: SheetsConnector) -> List[Dict[str, Any]]:
    meta = connector.fetch_metadata()
    ss = meta.get("spreadsheet", {})
    sheet_names = ss.get("sheets", [])
    discovered = []
    for name in sheet_names:
        headers, rows = connector.fetch_worksheet_rows(name)
        discovered.append({
            "spreadsheet_id": ss.get("id", connector.spreadsheet_id),
            "spreadsheet_name": ss.get("name", "GOVENICS_TRAFFIC_PROFILE"),
            "worksheet_name": name,
            "headers": headers,
            "row_count": len(rows),
            "rows": rows,
        })
    return discovered

