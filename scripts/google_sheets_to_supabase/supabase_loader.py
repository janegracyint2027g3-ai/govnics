"""
Supabase Loader — Batch idempotent upserter via Supabase REST API (using Secret_key).
Includes diagnostic utilities: check_table_access(), test_diagnostic_insert().
"""
import json
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ERRORS_FILE = Path(__file__).resolve().parent / "migration_errors.json"

# Tables that must be accessible for a healthy migration (matching 001_initial_grc_schema.sql)
KNOWN_TABLES = [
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


def _parse_postgrest_error(raw: str) -> Dict[str, Any]:
    """Parse a PostgREST JSON error body into a structured dict."""
    try:
        obj = json.loads(raw)
        return {
            "pg_code": obj.get("code", ""),
            "message": obj.get("message", ""),
            "details": obj.get("details", ""),
            "hint": obj.get("hint", ""),
        }
    except Exception:
        return {"raw": raw[:500]}


class SupabaseLoader:
    def __init__(self, supabase_url: str, secret_key: str):
        self.base_url = supabase_url.rstrip("/")
        self.secret_key = secret_key
        self._structured_errors: List[Dict[str, Any]] = []

    # ------------------------------------------------------------------
    # Diagnostic helpers
    # ------------------------------------------------------------------

    def check_table_access(self) -> Dict[str, Any]:
        """
        HEAD-request every known table and report accessibility.
        Returns a dict: { table_name: {"accessible": bool, "error": str|None} }
        """
        results: Dict[str, Any] = {}
        for table in KNOWN_TABLES:
            url = f"{self.base_url}/rest/v1/{table}?select=id&limit=1"
            req = urllib.request.Request(
                url,
                method="GET",
                headers={
                    "apikey": self.secret_key,
                    "Authorization": f"Bearer {self.secret_key}",
                    "Accept": "application/json",
                },
            )
            try:
                with urllib.request.urlopen(req, timeout=15) as resp:
                    results[table] = {"accessible": resp.status in (200, 206), "http_status": resp.status, "error": None}
            except urllib.error.HTTPError as err:
                body = err.read().decode("utf-8", errors="replace")
                parsed = _parse_postgrest_error(body)
                results[table] = {
                    "accessible": False,
                    "http_status": err.code,
                    "error": parsed,
                }
            except Exception as exc:
                results[table] = {"accessible": False, "http_status": None, "error": str(exc)}
        return results

    def test_diagnostic_insert(self) -> Dict[str, Any]:
        """
        Insert a clearly-labelled diagnostic row into migration_logs.
        Uses a unique batch_id so it won't conflict with real data.
        Returns structured result.
        """
        import uuid as _uuid
        diag_id = f"DIAG-{_uuid.uuid4().hex[:8]}"
        payload = [{
            "batch_id": diag_id,
            "mode": "diagnose",
            "source_spreadsheet": "diagnostic",
            "source_worksheet": "diagnostic",
            "destination_table": "migration_logs",
            "status": "diagnostic",
            "details": {"diagnostic": True, "notes": "Safe diagnostic insertion — can be deleted."},
        }]
        endpoint = f"{self.base_url}/rest/v1/migration_logs"
        body = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            endpoint,
            data=body,
            method="POST",
            headers={
                "apikey": self.secret_key,
                "Authorization": f"Bearer {self.secret_key}",
                "Content-Type": "application/json",
                "Prefer": "return=minimal",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                return {"success": True, "http_status": resp.status, "diag_id": diag_id}
        except urllib.error.HTTPError as err:
            body_str = err.read().decode("utf-8", errors="replace")
            parsed = _parse_postgrest_error(body_str)
            return {"success": False, "http_status": err.code, "error": parsed, "diag_id": diag_id}
        except Exception as exc:
            return {"success": False, "http_status": None, "error": str(exc), "diag_id": diag_id}

    # ------------------------------------------------------------------
    # Core migration
    # ------------------------------------------------------------------

    def upsert_batch(
        self,
        table: str,
        records: List[Dict[str, Any]],
        worksheet_name: str = "",
        batch_size: int = 100,
    ) -> Tuple[int, List[Dict[str, Any]]]:
        if not records:
            return 0, []

        inserted = 0
        failures: List[Dict[str, Any]] = []
        endpoint = f"{self.base_url}/rest/v1/{table}?on_conflict=source_system,source_worksheet,source_record_id"

        for i in range(0, len(records), batch_size):
            chunk = records[i : i + batch_size]
            body = json.dumps(chunk).encode("utf-8")
            req = urllib.request.Request(
                endpoint,
                data=body,
                method="POST",
                headers={
                    "apikey": self.secret_key,
                    "Authorization": f"Bearer {self.secret_key}",
                    "Content-Type": "application/json",
                    "Prefer": "resolution=merge-duplicates,return=minimal",
                },
            )
            try:
                with urllib.request.urlopen(req, timeout=45) as resp:
                    if resp.status in (200, 201, 204):
                        inserted += len(chunk)
            except urllib.error.HTTPError as err:
                err_body = err.read().decode("utf-8", errors="replace")
                parsed = _parse_postgrest_error(err_body)
                failure = {
                    "table": table,
                    "worksheet": worksheet_name,
                    "batch_start_row": i,
                    "record_count": len(chunk),
                    "http_status": err.code,
                    "pg_code": parsed.get("pg_code", ""),
                    "message": parsed.get("message", ""),
                    "details": parsed.get("details", ""),
                    "hint": parsed.get("hint", ""),
                }
                failures.append(failure)
                self._structured_errors.append(failure)
            except Exception as exc:
                failure = {
                    "table": table,
                    "worksheet": worksheet_name,
                    "batch_start_row": i,
                    "record_count": len(chunk),
                    "http_status": None,
                    "pg_code": "",
                    "message": str(exc),
                }
                failures.append(failure)
                self._structured_errors.append(failure)

        return inserted, failures

    def save_errors(self) -> None:
        """Persist all structured errors collected so far to migration_errors.json."""
        ERRORS_FILE.write_text(
            json.dumps({"errors": self._structured_errors}, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )

    def count_rows(self, table: str, source_worksheet: str = "") -> int:
        qs = "?select=id"
        if source_worksheet:
            qs += f"&source_worksheet=eq.{urllib.parse.quote(source_worksheet, safe='')}"
        url = f"{self.base_url}/rest/v1/{table}{qs}"
        req = urllib.request.Request(
            url,
            method="HEAD",
            headers={
                "apikey": self.secret_key,
                "Authorization": f"Bearer {self.secret_key}",
                "Prefer": "count=exact",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                cr = resp.headers.get("Content-Range", "")
                if "/" in cr:
                    total = cr.split("/")[-1]
                    return int(total) if total.isdigit() else 0
        except Exception:
            return -1
        return 0

