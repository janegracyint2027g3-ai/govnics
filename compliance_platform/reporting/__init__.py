"""
GOVENICS GRC — Reusable Reporting Engine Package.
Provides IST-aware period calculations, localhost-filtered traffic aggregation,
lead-source aggregation, KPI calculation, and Daily/Weekly/Monthly report builders.
"""

from .traffic_aggregator import TrafficAggregator, is_localhost_traffic
from .lead_aggregator import LeadAggregator
from .kpi_calculator import KPICalculator, PeriodBounds, get_ist_period_bounds
from .daily_report import generate_daily_report
from .weekly_report import generate_weekly_report
from .monthly_report import generate_monthly_report
from .report_exporter import ReportExporter

__all__ = [
    "TrafficAggregator",
    "is_localhost_traffic",
    "LeadAggregator",
    "KPICalculator",
    "PeriodBounds",
    "get_ist_period_bounds",
    "generate_daily_report",
    "generate_weekly_report",
    "generate_monthly_report",
    "ReportExporter",
]
