"""Monthly Report Builder (Previous Complete IST Calendar Month)."""

from datetime import datetime
from typing import Dict, Any, Optional
from .report_exporter import build_period_report


def generate_monthly_report(
    current_data: Dict[str, Any],
    previous_data: Optional[Dict[str, Any]] = None,
    sync_status: Optional[Dict[str, Any]] = None,
    ref_dt: Optional[datetime] = None,
) -> Dict[str, Any]:
    return build_period_report("monthly", current_data, previous_data, sync_status, ref_dt)
