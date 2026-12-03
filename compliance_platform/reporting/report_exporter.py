"""
Report Exporter & Shared Period Report Builder.
Exports JSON & Markdown executive reports and optionally posts to Supabase/Sheets.
"""

from datetime import datetime
import json
from pathlib import Path
from typing import Dict, Any, Optional

try:
    from config import REPORTS_DIR
except ImportError:
    REPORTS_DIR = Path(__file__).resolve().parent.parent / "reports"

from .kpi_calculator import KPICalculator, get_ist_period_bounds
from .traffic_aggregator import TrafficAggregator
from .lead_aggregator import LeadAggregator


def build_period_report(
    period_type: str,
    current_data: Dict[str, Any],
    previous_data: Optional[Dict[str, Any]] = None,
    sync_status: Optional[Dict[str, Any]] = None,
    ref_dt: Optional[datetime] = None,
) -> Dict[str, Any]:
    bounds = get_ist_period_bounds(period_type, ref_dt=ref_dt)
    cur_traffic = TrafficAggregator.aggregate(
        current_data.get("traffic_analytics", []),
        current_data.get("behavioral_metrics", []),
    )
    cur_leads = LeadAggregator.aggregate(
        leads=current_data.get("leads"),
        consultations=current_data.get("consultation_requests"),
        strategy_sessions=current_data.get("strategy_sessions"),
        chatbot_leads=current_data.get("chatbot_leads"),
        course_enquiries=current_data.get("course_enquiries"),
        partner_apps=current_data.get("partner_applications"),
        career_apps=current_data.get("career_applications"),
        estimators=current_data.get("estimator_calculations"),
        registrations=current_data.get("registrations"),
    )

    prev_traffic = None
    prev_leads = None
    if previous_data is not None:
        prev_traffic = TrafficAggregator.aggregate(
            previous_data.get("traffic_analytics", []),
            previous_data.get("behavioral_metrics", []),
        )
        prev_leads = LeadAggregator.aggregate(
            leads=previous_data.get("leads"),
            consultations=previous_data.get("consultation_requests"),
            strategy_sessions=previous_data.get("strategy_sessions"),
            chatbot_leads=previous_data.get("chatbot_leads"),
            course_enquiries=previous_data.get("course_enquiries"),
            partner_apps=previous_data.get("partner_applications"),
            career_apps=previous_data.get("career_applications"),
            estimators=previous_data.get("estimator_calculations"),
            registrations=previous_data.get("registrations"),
        )

    return KPICalculator.build_report(
        bounds=bounds,
        traffic_metrics=cur_traffic,
        lead_metrics=cur_leads,
        previous_traffic=prev_traffic,
        previous_leads=prev_leads,
        sync_status=sync_status,
    )


class ReportExporter:
    """Exports generated reports to JSON and Markdown artifacts."""

    def __init__(self, output_dir: Optional[Path] = None):
        self.output_dir = output_dir or (REPORTS_DIR / "generated_reports")
        self.output_dir.mkdir(parents=True, exist_ok=True)

    def export_json(self, report: Dict[str, Any]) -> Path:
        target = self.output_dir / f"{report['report_id']}.json"
        target.write_text(json.dumps(report, indent=2), encoding="utf-8")
        return target

    def export_markdown(self, report: Dict[str, Any]) -> Path:
        lines = [
            f"# GOVENICS {report['report_type'].title()} Report — {report['reporting_period']}",
            f"- **Report ID:** `{report['report_id']}`",
            f"- **Generated At (IST):** `{report['generation_timestamp']}`",
            f"- **Status:** `{report['report_generation_status']}`",
            "",
            "## Key Performance Indicators",
            f"- **Total Visitors:** {report['total_visitors']}",
            f"- **Total Page Views:** {report['total_page_views']}",
            f"- **Total Sessions:** {report['total_sessions']}",
            f"- **Total Leads:** {report['total_leads']}",
            f"- **Conversion Rate:** {report['conversion_rate']}%",
            f"- **Consultation Requests:** {report['consultation_requests']}",
            f"- **Strategy Bookings:** {report['strategy_bookings']}",
            "",
        ]
        target = self.output_dir / f"{report['report_id']}.md"
        target.write_text("\n".join(lines), encoding="utf-8")
        return target
