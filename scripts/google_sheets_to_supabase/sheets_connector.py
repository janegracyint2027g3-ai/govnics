"""
Google Sheets Connector — Connects to Google Apps Script metadata & gviz CSV export.
"""
import csv
import io
import json
import os
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Tuple


def load_env(env_path: str = ".env") -> Dict[str, str]:
    env_vars = dict(os.environ)
    if os.path.exists(env_path):
        with open(env_path, "r", encoding="utf-8") as f:
            for line in f:
                s = line.strip()
                if not s or s.startswith("#") or "=" not in s:
                    continue
                k, v = s.split("=", 1)
                k = k.strip()
                v = v.strip().strip('"').strip("'")
                if k not in env_vars or not env_vars[k]:
                    env_vars[k] = v
    return env_vars


class SheetsConnector:
    def __init__(self, apps_script_url: str, spreadsheet_id: str = "1TxCoTbCSnPo6dCZyHoIb399x4P--ov677WgYDFUeErs"):
        self.apps_script_url = apps_script_url
        self.spreadsheet_id = spreadsheet_id

    def fetch_metadata(self) -> Dict[str, Any]:
        req = urllib.request.Request(self.apps_script_url, headers={"User-Agent": "GOVENICS-Migrator/1.0"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        ss = data.get("spreadsheet", {})
        if ss.get("id"):
            self.spreadsheet_id = ss["id"]
        return data

    def fetch_worksheet_rows(self, sheet_name: str) -> Tuple[List[str], List[Dict[str, Any]]]:
        encoded = urllib.parse.quote(sheet_name, safe="")
        url = f"https://docs.google.com/spreadsheets/d/{self.spreadsheet_id}/gviz/tq?tqx=out:csv&sheet={encoded}"
        req = urllib.request.Request(url, headers={"User-Agent": "GOVENICS-Migrator/1.0"})
        with urllib.request.urlopen(req, timeout=45) as resp:
            raw_csv = resp.read().decode("utf-8", errors="replace")

        reader = csv.reader(io.StringIO(raw_csv))
        rows = list(reader)
        if not rows:
            return [], []

        headers = rows[0]
        records: List[Dict[str, Any]] = []
        for idx, row in enumerate(rows[1:], start=2):
            if not any(cell.strip() for cell in row):
                continue
            record: Dict[str, Any] = {"__row_number": idx}
            for col_i, h in enumerate(headers):
                key = h.strip() if h and h.strip() else f"__col_{col_i}"
                val = row[col_i] if col_i < len(row) else ""
                # Preserve first non-empty value if duplicate headers exist
                if key not in record or (not record[key] and val):
                    record[key] = val
            records.append(record)
        return headers, records

