"""
Traffic & Engagement Aggregator.
Filters out localhost / development traffic and computes unique visitors,
page views, sessions, bounce rate, average engagement score, and top pages.
"""

from collections import Counter
from typing import Dict, Any, List


_DEV_MARKERS = ("localhost", "127.0.0.1", "0.0.0.0", ".local")


def is_localhost_traffic(row: Dict[str, Any]) -> bool:
    combined = " ".join(
        str(row.get(k) or "").lower()
        for k in ("page_path", "page_url", "referrer", "organization", "ip_address")
    )
    return any(marker in combined for marker in _DEV_MARKERS)


class TrafficAggregator:
    """Aggregates website traffic and behavioral metrics from real telemetry records."""

    @staticmethod
    def aggregate(
        traffic_rows: List[Dict[str, Any]],
        behavioral_rows: List[Dict[str, Any]] | None = None,
    ) -> Dict[str, Any]:
        prod_traffic = [r for r in (traffic_rows or []) if not is_localhost_traffic(r)]
        prod_behav = [r for r in (behavioral_rows or []) if not is_localhost_traffic(r)]

        visitors = set()
        session_page_counts: Counter[str] = Counter()
        page_counts: Counter[str] = Counter()

        for row in prod_traffic:
            if row.get("visitor_id"):
                visitors.add(str(row["visitor_id"]))
            if row.get("session_id"):
                session_page_counts[str(row["session_id"])] += 1
            page_counts[str(row.get("page_path") or "/")] += 1

        sessions = len(session_page_counts)
        single_page_sessions = sum(1 for c in session_page_counts.values() if c == 1)
        bounce_rate_pct = round((single_page_sessions / sessions) * 100, 2) if sessions > 0 else 0.0

        scores = []
        for b in prod_behav:
            val = b.get("engagement_score")
            if val is not None:
                try:
                    scores.append(float(val))
                except (TypeError, ValueError):
                    pass
        avg_engagement = round(sum(scores) / len(scores), 2) if scores else 0.0

        top_pages = [{"page": page, "views": views} for page, views in page_counts.most_common(10)]

        return {
            "total_visitors": len(visitors),
            "total_page_views": len(prod_traffic),
            "total_sessions": sessions,
            "engagement_metrics": {
                "bounce_rate_pct": bounce_rate_pct,
                "avg_engagement_score": avg_engagement,
                "behavioral_events": len(prod_behav),
            },
            "top_performing_pages": top_pages,
            "excluded_localhost_events": len(traffic_rows or []) - len(prod_traffic),
        }
