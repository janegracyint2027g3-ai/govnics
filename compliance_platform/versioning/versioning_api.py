"""
Programmatic & CLI API facade for the GOVENICS Regulatory Versioning Agent.
"""

import argparse
import json
from typing import Dict, Any, List, Optional

from .version_repository import VersionRepository
from .versioning_agent import VersioningAgent
from .version_audit import RBACAuthorizer


class VersioningAPI:
    """Service facade exposing KPIs, history, comparisons, approvals, and sync triggers."""

    def __init__(self, agent: Optional[VersioningAgent] = None):
        self.agent = agent or VersioningAgent()
        self.repo: VersionRepository = self.agent.repo

    def get_dashboard_summary(self) -> Dict[str, Any]:
        docs = self.repo.list_documents()
        all_versions: List[Dict[str, Any]] = []
        for d in docs:
            all_versions.extend(self.repo.get_versions(d["id"]))
        syncs = self.repo.list_sync_history(limit=50)
        last_success = next((s["processed_at"] for s in syncs if s["sync_status"] in ("SUCCESS", "NO_CHANGE")), None)

        return {
            "total_regulatory_documents": len(docs),
            "total_versions": len(all_versions),
            "new_amendments_detected": sum(
                1 for v in all_versions if v["change_type"] in ("MINOR_AMENDMENT", "MAJOR_REVISION", "CONSOLIDATED")
            ),
            "documents_with_changes": len({v["document_id"] for v in all_versions if v["change_type"] != "INITIAL"}),
            "pending_approvals": sum(1 for v in all_versions if v["approval_status"] == "PENDING_APPROVAL"),
            "repealed_superseded_documents": sum(
                1 for d in docs if d["lifecycle_status"] in ("REPEALED", "SUPERSEDED")
            ),
            "last_successful_synchronization": last_success,
        }

    def list_documents_with_versions(self) -> List[Dict[str, Any]]:
        docs = self.repo.list_documents()
        enriched: List[Dict[str, Any]] = []
        for d in docs:
            versions = self.repo.get_versions(d["id"])
            current = next((v for v in versions if v["is_current"] == 1), None) or (versions[-1] if versions else None)
            prev = versions[-2] if len(versions) >= 2 else None
            enriched.append({
                **d,
                "versions": versions,
                "current_version": current,
                "previous_version": prev,
            })
        return enriched

    def get_comparison(self, version_id: str) -> Dict[str, Any]:
        ver = self.repo.get_version_by_id(version_id)
        if not ver:
            raise ValueError(f"Version {version_id} not found.")
        changes = self.repo.get_changes_for_version(version_id)
        return {
            "version": ver,
            "comparison_report": json.loads(ver.get("comparison_json") or "{}"),
            "semantic_changes": changes,
        }

    def approve(self, version_id: str, reviewer: str, role: str = "reviewer", comments: str = "") -> Dict[str, Any]:
        RBACAuthorizer.authorize(role, "approve")
        return self.agent.approve_version(version_id=version_id, reviewer=reviewer, role=role, comments=comments)

    def reject(self, version_id: str, reviewer: str, role: str = "reviewer", comments: str = "") -> Dict[str, Any]:
        return self.agent.review_version(version_id=version_id, reviewer=reviewer, status="REJECTED", role=role, comments=comments)

    def request_correction(self, version_id: str, reviewer: str, role: str = "reviewer", comments: str = "") -> Dict[str, Any]:
        return self.agent.review_version(version_id=version_id, reviewer=reviewer, status="CORRECTION_REQUESTED", role=role, comments=comments)


def main() -> None:
    parser = argparse.ArgumentParser(description="GOVENICS Regulatory Versioning Agent CLI")
    parser.add_argument("--summary", action="store_true", help="Print dashboard KPI summary")
    parser.add_argument("--export-snapshot", action="store_true", help="Export versioning_state.json")
    args = parser.parse_args()

    api = VersioningAPI()
    if args.export_snapshot:
        snap = api.repo.export_state_snapshot()
        print(json.dumps({"documents": len(snap["documents"]), "versions": len(snap["versions"])}, indent=2))
    elif args.summary:
        print(json.dumps(api.get_dashboard_summary(), indent=2))
    else:
        parser.print_help()


if __name__ == "__main__":
    main()
