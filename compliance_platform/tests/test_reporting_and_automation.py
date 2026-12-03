"""
Local automated tests for GOVENICS Reporting Engine, IST Period Boundaries,
Cron Schedule Validation, SQL Migrations, and Supabase Edge Functions.
"""

from datetime import datetime, timezone
from pathlib import Path
import re
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from reporting import (
    generate_daily_report,
    generate_weekly_report,
    generate_monthly_report,
    get_ist_period_bounds,
    is_localhost_traffic,
    ReportExporter,
)

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent


def _sample_data(visitors=3, leads=2):
    traffic = [
        {"visitor_id": f"v-{i}", "session_id": f"s-{i}", "page_path": "/grc/overview", "ip_address": "203.0.113.1"}
        for i in range(visitors)
    ]
    # Add localhost traffic that MUST be excluded
    traffic.append({"visitor_id": "v-local", "session_id": "s-local", "page_path": "http://localhost:5173/"})
    return {
        "traffic_analytics": traffic,
        "behavioral_metrics": [{"session_id": "s-0", "engagement_score": 82.5, "ip_address": "203.0.113.1"}],
        "leads": [{"lead_source": "LinkedIn"} for _ in range(leads)],
        "consultation_requests": [{"id": "c-1"}],
        "strategy_sessions": [{"id": "st-1"}],
    }


def test_localhost_traffic_excluded():
    assert is_localhost_traffic({"page_url": "http://localhost:3000/grc"}) is True
    assert is_localhost_traffic({"ip_address": "127.0.0.1"}) is True
    assert is_localhost_traffic({"page_path": "/grc/overview", "ip_address": "203.0.113.5"}) is False


def test_daily_report_and_kpis(tmp_path):
    ref = datetime(2026, 12, 1, 19, 30, tzinfo=timezone.utc)  # 2026-12-02 01:00 IST
    rep = generate_daily_report(_sample_data(visitors=4, leads=2), _sample_data(visitors=2, leads=1), ref_dt=ref)
    assert rep["report_id"] == "DAILY_2026-12-01"
    assert rep["total_visitors"] == 4
    assert rep["total_page_views"] == 4
    assert rep["total_leads"] == 4  # 2 inbound + 1 consult + 1 strategy
    assert rep["conversion_rate"] == 100.0
    assert rep["comparison"]["visitors_delta"] == 2

    exporter = ReportExporter(output_dir=tmp_path)
    assert exporter.export_json(rep).exists()
    assert exporter.export_markdown(rep).exists()


def test_weekly_report_7_day_window():
    # Monday 2026-12-07 01:30 IST -> Sunday 2026-12-06 20:00 UTC
    ref = datetime(2026, 12, 6, 20, 0, tzinfo=timezone.utc)
    rep = generate_weekly_report(_sample_data(), _sample_data(visitors=1, leads=0), ref_dt=ref)
    assert rep["reporting_period"] == "2026-11-30 to 2026-12-06"
    assert rep["report_id"] == "WEEKLY_2026-11-30_to_2026-12-06"


def test_monthly_report_handles_feb_leap_and_30_31_day_months():
    # March 1 2024 02:00 IST -> leap-year Feb 2024 (29 days)
    bounds_leap = get_ist_period_bounds("monthly", datetime(2024, 2, 29, 20, 30, tzinfo=timezone.utc))
    assert bounds_leap.reporting_period == "2024-02"
    assert bounds_leap.current_end.day == 29

    # March 1 2025 02:00 IST -> non-leap Feb 2025 (28 days)
    bounds_non_leap = get_ist_period_bounds("monthly", datetime(2025, 2, 28, 20, 30, tzinfo=timezone.utc))
    assert bounds_non_leap.reporting_period == "2025-02"
    assert bounds_non_leap.current_end.day == 28

    # May 1 2026 02:00 IST -> April 2026 (30 days)
    rep_apr = generate_monthly_report(_sample_data(), ref_dt=datetime(2026, 4, 30, 20, 30, tzinfo=timezone.utc))
    assert rep_apr["reporting_period"] == "2026-04"


def test_cron_migrations_and_vault_security():
    m6 = (PROJECT_ROOT / "supabase" / "migrations" / "006_automation_scheduler_tables.sql").read_text(encoding="utf-8")
    m7 = (PROJECT_ROOT / "supabase" / "migrations" / "007_supabase_cron_and_vault.sql").read_text(encoding="utf-8")

    for tbl in ("automation_jobs", "automation_execution_logs", "automation_retry_queue", "report_generation_logs"):
        assert f"CREATE TABLE IF NOT EXISTS public.{tbl}" in m6
        assert f"ALTER TABLE public.{tbl} ENABLE ROW LEVEL SECURITY" in m6

    assert "'30 19 * * *'" in m7
    assert "'0 20 * * 0'" in m7
    assert "'30 20 * * *'" in m7
    assert "vault.decrypted_secrets" in m7
    assert "cron.unschedule" in m7
    assert not re.search(r"eyJ[A-Za-z0-9_-]{20,}", m7), "Hardcoded JWT/key detected in migration!"


def test_all_8_edge_functions_present_and_hardened():
    expected = [
        "govenics-sheets-sync",
        "govenics-lead-processor",
        "govenics-analytics-processor",
        "govenics-sync-monitor",
        "govenics-daily-automation",
        "govenics-weekly-automation",
        "govenics-monthly-automation",
        "govenics-automation-dispatcher",
    ]
    for fn in expected:
        fn_path = PROJECT_ROOT / "supabase" / "functions" / fn / "index.ts"
        assert fn_path.is_file(), f"Missing Edge Function: {fn_path}"
        content = fn_path.read_text(encoding="utf-8")
        assert "verifyServiceAuth" in content
        assert "CORS_HEADERS" in content
        assert not re.search(r"eyJ[A-Za-z0-9_-]{20,}", content), f"Hardcoded secret in {fn}"


def test_email_delivery_test_mode_and_audit_columns():
    m8 = (PROJECT_ROOT / "supabase" / "migrations" / "008_email_delivery_audit_columns.sql").read_text(encoding="utf-8")
    for col in ("execution_mode", "reporting_period", "report_generation_status", "email_delivery_status", "recipient", "provider_response"):
        assert col in m8

    common_ts = (PROJECT_ROOT / "supabase" / "functions" / "_shared" / "common.ts").read_text(encoding="utf-8")
    reporting_ts = (PROJECT_ROOT / "supabase" / "functions" / "_shared" / "reporting.ts").read_text(encoding="utf-8")
    monthly_ts = (PROJECT_ROOT / "supabase" / "functions" / "govenics-monthly-automation" / "index.ts").read_text(encoding="utf-8")

    assert "FAILED_NO_TEST_RECIPIENT" in common_ts
    assert "providerResponse" in common_ts
    assert "report_only" in reporting_ts
    assert "email_only" in reporting_ts
    assert "MANUAL_TEST" in monthly_ts
    assert "bounds.istDayOfMonth !== 1" in monthly_ts
