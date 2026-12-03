"""
KPI Calculator & IST (Asia/Kolkata) Period Boundary Engine.
Handles daily, weekly (7 complete days), and monthly (previous complete calendar month,
safe across 28/29/30/31-day months) calculations.
"""

from dataclasses import dataclass, asdict
from datetime import datetime, timedelta, timezone
from typing import Dict, Any, Optional

IST_TZ = timezone(timedelta(hours=5, minutes=30))


@dataclass
class PeriodBounds:
    period_type: str
    report_id: str
    reporting_period: str
    current_start: datetime
    current_end: datetime
    prev_start: datetime
    prev_end: datetime
    ist_day_of_month: int

    def to_dict(self) -> Dict[str, Any]:
        return {
            **asdict(self),
            "current_start": self.current_start.isoformat(),
            "current_end": self.current_end.isoformat(),
            "prev_start": self.prev_start.isoformat(),
            "prev_end": self.prev_end.isoformat(),
        }


def get_ist_period_bounds(period_type: str, ref_dt: Optional[datetime] = None) -> PeriodBounds:
    now_utc = ref_dt.astimezone(timezone.utc) if ref_dt else datetime.now(timezone.utc)
    ist_now = now_utc.astimezone(IST_TZ)
    day_of_month = ist_now.day

    if period_type == "daily":
        y = (ist_now - timedelta(days=1)).date()
        prev = (ist_now - timedelta(days=2)).date()
        return PeriodBounds(
            period_type="daily",
            report_id=f"DAILY_{y.isoformat()}",
            reporting_period=y.isoformat(),
            current_start=datetime(y.year, y.month, y.day, 0, 0, 0, tzinfo=IST_TZ),
            current_end=datetime(y.year, y.month, y.day, 23, 59, 59, 999999, tzinfo=IST_TZ),
            prev_start=datetime(prev.year, prev.month, prev.day, 0, 0, 0, tzinfo=IST_TZ),
            prev_end=datetime(prev.year, prev.month, prev.day, 23, 59, 59, 999999, tzinfo=IST_TZ),
            ist_day_of_month=day_of_month,
        )

    if period_type == "weekly":
        # Previous 7 complete calendar days (Mon..Sun)
        dow = ist_now.weekday()  # Mon=0..Sun=6
        days_to_last_sun = dow + 1
        last_sun = (ist_now - timedelta(days=days_to_last_sun)).date()
        last_mon = last_sun - timedelta(days=6)
        prev_sun = last_mon - timedelta(days=1)
        prev_mon = prev_sun - timedelta(days=6)
        period_str = f"{last_mon.isoformat()} to {last_sun.isoformat()}"
        return PeriodBounds(
            period_type="weekly",
            report_id=f"WEEKLY_{last_mon.isoformat()}_to_{last_sun.isoformat()}",
            reporting_period=period_str,
            current_start=datetime(last_mon.year, last_mon.month, last_mon.day, 0, 0, 0, tzinfo=IST_TZ),
            current_end=datetime(last_sun.year, last_sun.month, last_sun.day, 23, 59, 59, 999999, tzinfo=IST_TZ),
            prev_start=datetime(prev_mon.year, prev_mon.month, prev_mon.day, 0, 0, 0, tzinfo=IST_TZ),
            prev_end=datetime(prev_sun.year, prev_sun.month, prev_sun.day, 23, 59, 59, 999999, tzinfo=IST_TZ),
            ist_day_of_month=day_of_month,
        )

    if period_type == "monthly":
        first_of_this_month = datetime(ist_now.year, ist_now.month, 1, tzinfo=IST_TZ)
        prev_month_end_dt = (first_of_this_month - timedelta(days=1)).date()
        prev_month_start_dt = prev_month_end_dt.replace(day=1)

        prior_month_end_dt = (prev_month_start_dt - timedelta(days=1))
        prior_month_start_dt = prior_month_end_dt.replace(day=1)

        month_label = prev_month_start_dt.strftime("%Y-%m")
        return PeriodBounds(
            period_type="monthly",
            report_id=f"MONTHLY_{month_label}",
            reporting_period=month_label,
            current_start=datetime(prev_month_start_dt.year, prev_month_start_dt.month, 1, 0, 0, 0, tzinfo=IST_TZ),
            current_end=datetime(prev_month_end_dt.year, prev_month_end_dt.month, prev_month_end_dt.day, 23, 59, 59, 999999, tzinfo=IST_TZ),
            prev_start=datetime(prior_month_start_dt.year, prior_month_start_dt.month, 1, 0, 0, 0, tzinfo=IST_TZ),
            prev_end=datetime(prior_month_end_dt.year, prior_month_end_dt.month, prior_month_end_dt.day, 23, 59, 59, 999999, tzinfo=IST_TZ),
            ist_day_of_month=day_of_month,
        )

    raise ValueError(f"Unsupported period_type: {period_type}")


class KPICalculator:
    """Combines traffic & lead metrics into standardized GOVENICS executive reports."""

    @staticmethod
    def build_report(
        bounds: PeriodBounds,
        traffic_metrics: Dict[str, Any],
        lead_metrics: Dict[str, Any],
        previous_traffic: Optional[Dict[str, Any]] = None,
        previous_leads: Optional[Dict[str, Any]] = None,
        sync_status: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        sessions = traffic_metrics.get("total_sessions", 0)
        total_leads = lead_metrics.get("total_leads", 0)
        conversion_rate = round((total_leads / sessions) * 100, 2) if sessions > 0 else 0.0

        comparison = {}
        if previous_traffic is not None and previous_leads is not None:
            comparison = {
                "visitors_delta": traffic_metrics.get("total_visitors", 0) - previous_traffic.get("total_visitors", 0),
                "page_views_delta": traffic_metrics.get("total_page_views", 0) - previous_traffic.get("total_page_views", 0),
                "sessions_delta": sessions - previous_traffic.get("total_sessions", 0),
                "leads_delta": total_leads - previous_leads.get("total_leads", 0),
            }

        return {
            "report_id": bounds.report_id,
            "report_type": bounds.period_type,
            "reporting_period": bounds.reporting_period,
            "generation_timestamp": datetime.now(IST_TZ).isoformat(),
            "total_visitors": traffic_metrics.get("total_visitors", 0),
            "total_page_views": traffic_metrics.get("total_page_views", 0),
            "total_sessions": sessions,
            "total_leads": total_leads,
            "lead_sources": lead_metrics.get("lead_sources", {}),
            "conversion_rate": conversion_rate,
            "engagement_metrics": traffic_metrics.get("engagement_metrics", {}),
            "consultation_requests": lead_metrics.get("consultation_requests", 0),
            "strategy_bookings": lead_metrics.get("strategy_bookings", 0),
            "top_performing_pages": traffic_metrics.get("top_performing_pages", []),
            "synchronization_status": sync_status or {"status": "NOT_RUN"},
            "report_generation_status": "COMPLETED",
            "lead_breakdown": lead_metrics,
            "comparison": comparison,
        }
