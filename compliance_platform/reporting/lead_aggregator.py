"""
Lead & Conversion Aggregator.
Aggregates inbound leads, consultations, strategy sessions, chatbot leads,
and form submissions by source without inventing missing statistics.
"""

from collections import Counter
from typing import Dict, Any, List


class LeadAggregator:
    """Aggregates lead generation records across GOVENICS conversion tables."""

    @staticmethod
    def aggregate(
        leads: List[Dict[str, Any]] | None = None,
        consultations: List[Dict[str, Any]] | None = None,
        strategy_sessions: List[Dict[str, Any]] | None = None,
        chatbot_leads: List[Dict[str, Any]] | None = None,
        course_enquiries: List[Dict[str, Any]] | None = None,
        partner_apps: List[Dict[str, Any]] | None = None,
        career_apps: List[Dict[str, Any]] | None = None,
        estimators: List[Dict[str, Any]] | None = None,
        registrations: List[Dict[str, Any]] | None = None,
    ) -> Dict[str, Any]:
        leads = leads or []
        consultations = consultations or []
        strategy_sessions = strategy_sessions or []
        chatbot_leads = chatbot_leads or []
        course_enquiries = course_enquiries or []
        partner_apps = partner_apps or []
        career_apps = career_apps or []
        estimators = estimators or []
        registrations = registrations or []

        source_counts: Counter[str] = Counter()
        for item in leads:
            source_counts[str(item.get("lead_source") or "Website")] += 1

        total_leads = (
            len(leads)
            + len(consultations)
            + len(strategy_sessions)
            + len(chatbot_leads)
            + len(course_enquiries)
            + len(partner_apps)
            + len(career_apps)
            + len(estimators)
            + len(registrations)
        )

        return {
            "total_leads": total_leads,
            "inbound_leads": len(leads),
            "consultation_requests": len(consultations),
            "strategy_bookings": len(strategy_sessions),
            "chatbot_leads": len(chatbot_leads),
            "course_enquiries": len(course_enquiries),
            "partner_applications": len(partner_apps),
            "career_applications": len(career_apps),
            "estimator_calculations": len(estimators),
            "registrations": len(registrations),
            "lead_sources": dict(source_counts),
        }
