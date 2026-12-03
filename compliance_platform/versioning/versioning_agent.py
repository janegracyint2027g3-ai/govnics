"""
Main Regulatory Document Versioning Agent & Automated Scheduler.
Coordinates: Source Discovery -> Crawling/Extraction -> Version Detection ->
Comparison -> Semantic Analysis -> Impact Analysis -> Approval -> CMS Publishing -> KG Sync.
Supports single-document execution, batch processing, retries, and checkpoint/resume.
"""

from datetime import datetime, timezone
import json
import logging
from pathlib import Path
import time
from typing import Dict, Any, List, Optional, Callable

try:
    from config import REPORTS_DIR, DATA_DIR
    from integrations.cms_api_service import CMSAPIService
except ImportError:
    BASE = Path(__file__).resolve().parent.parent
    REPORTS_DIR = BASE / "reports"
    DATA_DIR = BASE / "data"
    CMSAPIService = None

from .version_detector import VersionDetector, VersionChangeType
from .version_comparator import VersionComparator
from .semantic_diff import SemanticDiffAnalyzer
from .version_repository import VersionRepository
from .version_impact_analyzer import VersionImpactAnalyzer
from .version_audit import VersionAuditLogger, RBACAuthorizer, InputValidator

log = logging.getLogger("versioning.agent")


class VersioningAgent:
    """Orchestrates end-to-end regulatory document versioning, approvals, CMS & KG sync."""

    def __init__(
        self,
        repository: Optional[VersionRepository] = None,
        detector: Optional[VersionDetector] = None,
        comparator: Optional[VersionComparator] = None,
        semantic_analyzer: Optional[SemanticDiffAnalyzer] = None,
        impact_analyzer: Optional[VersionImpactAnalyzer] = None,
        audit_logger: Optional[VersionAuditLogger] = None,
        cms_service: Optional[Any] = None,
        checkpoint_path: Optional[Path] = None,
    ):
        self.repo = repository or VersionRepository()
        self.detector = detector or VersionDetector()
        self.comparator = comparator or VersionComparator()
        self.semantic = semantic_analyzer or SemanticDiffAnalyzer()
        self.impact = impact_analyzer or VersionImpactAnalyzer()
        self.audit = audit_logger or VersionAuditLogger()
        self.cms = cms_service if cms_service is not None else (CMSAPIService() if CMSAPIService else None)
        self.checkpoint_path = checkpoint_path or (DATA_DIR / "versioning_checkpoint.json")

    def process_document(
        self,
        incoming_doc: Dict[str, Any],
        actor: str = "system-scheduler",
        role: str = "system",
        auto_approve: bool = False,
        publish_to_cms: bool = False,
        sync_kg: bool = True,
        file_path: Optional[str] = None,
        file_bytes: Optional[bytes] = None,
        source_id: str = "MANUAL",
    ) -> Dict[str, Any]:
        RBACAuthorizer.authorize(role, "ingest")
        InputValidator.validate_document_payload(incoming_doc)

        existing_docs = self.repo.list_documents()
        matched_doc, _ = self.detector.resolve_document_identity(incoming_doc, existing_docs)
        latest_ver = self.repo.get_latest_version(matched_doc["id"]) if matched_doc else None

        detection = self.detector.detect(
            incoming_doc=incoming_doc,
            existing_documents=existing_docs,
            latest_version=latest_ver,
            file_path=file_path,
            file_bytes=file_bytes,
        )

        # Persist or update document identity
        doc_payload = dict(incoming_doc)
        doc_payload["document_code"] = detection.document_code
        stored_doc = self.repo.upsert_document(doc_payload)

        if not detection.is_new_version:
            self.repo.record_sync_event(
                source_id=source_id,
                document_id=stored_doc["id"],
                previous_hash=latest_ver["content_hash"] if latest_ver else None,
                current_hash=detection.fingerprints.normalized_content_hash,
                sync_status="NO_CHANGE",
                detected_changes=0,
            )
            self.audit.record(
                event_type=f"VERSION_{detection.change_type.value}",
                actor=actor,
                role=role,
                document_code=stored_doc["document_code"],
                version_number=detection.proposed_version_number,
                details={"identity_match": detection.identity_match_reason, **detection.details},
            )
            return {
                "document": stored_doc,
                "detection": detection.to_dict(),
                "version": latest_ver,
                "changes": [],
                "comparison_report": None,
                "cms_result": None,
                "kg_result": None,
            }

        # Structured Comparison & Semantic Diff against latest version
        old_text = latest_ver.get("extracted_content_text", "") if latest_ver else ""
        new_text = incoming_doc.get("extracted_text") or incoming_doc.get("clean_text") or ""
        old_meta = {}
        if matched_doc and isinstance(matched_doc.get("metadata_json"), str):
            try:
                old_meta = json.loads(matched_doc["metadata_json"])
            except json.JSONDecodeError:
                old_meta = {}
        if latest_ver:
            old_meta["effective_date"] = latest_ver.get("effective_date")

        comp_report = self.comparator.compare(
            document_code=stored_doc["document_code"],
            old_text=old_text,
            new_text=new_text,
            old_version_number=detection.previous_version_number,
            new_version_number=detection.proposed_version_number,
            old_meta=old_meta,
            new_meta=incoming_doc,
        )
        semantic_changes = self.semantic.analyze(comp_report, source_url=incoming_doc.get("source_url", ""))

        # Save new version as PENDING_APPROVAL (never silently replaces current approved version)
        change_summary = (
            f"{detection.change_type.value}: "
            f"{comp_report.summary_counts.get('added', 0)} added, "
            f"{comp_report.summary_counts.get('modified', 0)} modified, "
            f"{comp_report.summary_counts.get('deleted', 0)} deleted"
        )
        new_ver = self.repo.create_version({
            "document_id": stored_doc["id"],
            "version_number": detection.proposed_version_number,
            "official_amendment_number": detection.official_amendment_number,
            "previous_version_id": latest_ver["id"] if latest_ver else None,
            "content_hash": detection.fingerprints.normalized_content_hash,
            "extracted_text_hash": detection.fingerprints.extracted_text_hash,
            "original_file_hash": detection.fingerprints.original_file_hash,
            "original_file_reference": file_path or incoming_doc.get("source_url"),
            "extracted_content_reference": incoming_doc.get("extracted_content_reference"),
            "extracted_content_text": new_text,
            "publication_date": incoming_doc.get("publication_date"),
            "effective_date": incoming_doc.get("effective_date"),
            "change_type": detection.change_type.value,
            "change_summary": change_summary,
            "approval_status": "PENDING_APPROVAL",
            "is_current": False,
            "comparison_report": comp_report.to_dict(),
        })

        stored_changes = self.repo.record_changes(
            document_id=stored_doc["id"],
            old_version_id=latest_ver["id"] if latest_ver else None,
            new_version_id=new_ver["id"],
            changes=[c.to_dict() for c in semantic_changes],
        )

        self.repo.record_sync_event(
            source_id=source_id,
            document_id=stored_doc["id"],
            previous_hash=latest_ver["content_hash"] if latest_ver else None,
            current_hash=detection.fingerprints.normalized_content_hash,
            sync_status="SUCCESS",
            detected_changes=len(stored_changes),
        )
        self.audit.record(
            event_type="VERSION_DETECTED",
            actor=actor,
            role=role,
            document_code=stored_doc["document_code"],
            version_number=new_ver["version_number"],
            details={"change_type": detection.change_type.value, "changes_count": len(stored_changes)},
        )

        cms_result = None
        kg_result = None
        if auto_approve:
            approval_res = self.approve_version(
                version_id=new_ver["id"],
                reviewer=actor,
                role="admin" if role == "system" else role,
                comments="Auto-approved during authorized initial/pipeline ingestion.",
                publish_to_cms=publish_to_cms,
                sync_kg=sync_kg,
            )
            new_ver = approval_res["version"]
            cms_result = approval_res["cms_result"]
            kg_result = approval_res["kg_result"]

        self.repo.export_state_snapshot()
        return {
            "document": stored_doc,
            "detection": detection.to_dict(),
            "version": new_ver,
            "changes": stored_changes,
            "comparison_report": comp_report.to_dict(),
            "cms_result": cms_result,
            "kg_result": kg_result,
        }

    def approve_version(
        self,
        version_id: str,
        reviewer: str,
        role: str = "reviewer",
        comments: str = "",
        publish_to_cms: bool = True,
        sync_kg: bool = True,
    ) -> Dict[str, Any]:
        RBACAuthorizer.authorize(role, "approve")
        InputValidator.validate_approval_action("APPROVED", reviewer)

        updated_ver = self.repo.record_approval(
            version_id=version_id,
            reviewer=reviewer,
            approval_status="APPROVED",
            comments=comments,
        )
        doc = next((d for d in self.repo.list_documents() if d["id"] == updated_ver["document_id"]), None)
        changes = self.repo.get_changes_for_version(version_id)
        prev_ver = (
            self.repo.get_version_by_id(updated_ver["previous_version_id"])
            if updated_ver.get("previous_version_id")
            else None
        )

        self.audit.record(
            event_type="VERSION_APPROVED",
            actor=reviewer,
            role=role,
            document_code=doc["document_code"] if doc else updated_ver["document_id"],
            version_number=updated_ver["version_number"],
            details={"comments": comments},
        )

        kg_result = None
        if sync_kg and doc:
            kg_result = self.impact.sync_approved_version(
                document=doc,
                version=updated_ver,
                changes=changes,
                previous_version=prev_ver,
            )

        cms_result = None
        if publish_to_cms and self.cms and doc and hasattr(self.cms, "publish_versioned_record"):
            cms_result = self.cms.publish_versioned_record(
                document=doc,
                version=updated_ver,
                changes=changes,
                previous_version=prev_ver,
            )

        self.repo.export_state_snapshot()
        return {
            "version": updated_ver,
            "document": doc,
            "kg_result": kg_result,
            "cms_result": cms_result,
        }

    def review_version(
        self,
        version_id: str,
        reviewer: str,
        status: str,
        role: str = "reviewer",
        comments: str = "",
    ) -> Dict[str, Any]:
        action_map = {"REJECTED": "reject", "CORRECTION_REQUESTED": "request_correction"}
        RBACAuthorizer.authorize(role, action_map.get(status, "reject"))
        InputValidator.validate_approval_action(status, reviewer)

        updated_ver = self.repo.record_approval(
            version_id=version_id,
            reviewer=reviewer,
            approval_status=status,
            comments=comments,
        )
        self.audit.record(
            event_type=f"VERSION_{status}",
            actor=reviewer,
            role=role,
            document_code=updated_ver["document_id"],
            version_number=updated_ver["version_number"],
            details={"comments": comments},
        )
        self.repo.export_state_snapshot()
        return updated_ver

    # ── Batch / Scheduled Execution with Retry & Resume ───────────────────────

    def run_batch(
        self,
        documents: List[Dict[str, Any]],
        max_retries: int = 2,
        resume: bool = True,
        auto_approve: bool = False,
        publish_to_cms: bool = False,
        fetcher: Optional[Callable[[Dict[str, Any]], Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        completed_codes: set[str] = set()
        if resume and self.checkpoint_path.exists():
            try:
                ckpt = json.loads(self.checkpoint_path.read_text(encoding="utf-8"))
                completed_codes = set(ckpt.get("completed_codes", []))
            except json.JSONDecodeError:
                completed_codes = set()

        processed: List[Dict[str, Any]] = []
        failed: List[Dict[str, Any]] = []
        skipped_resumed: List[str] = []

        for raw_doc in documents:
            code = self.detector.generate_document_code(raw_doc)
            if resume and code in completed_codes:
                skipped_resumed.append(code)
                continue

            attempt = 0
            last_err: Optional[str] = None
            while attempt <= max_retries:
                try:
                    doc_payload = fetcher(raw_doc) if fetcher else raw_doc
                    res = self.process_document(
                        doc_payload,
                        auto_approve=auto_approve,
                        publish_to_cms=publish_to_cms,
                        source_id=doc_payload.get("source_id", "BATCH_SCHEDULER"),
                    )
                    processed.append({
                        "document_code": res["document"]["document_code"],
                        "version": res["version"]["version_number"] if res.get("version") else None,
                        "change_type": res["detection"]["change_type"],
                    })
                    completed_codes.add(code)
                    self._save_checkpoint(completed_codes)
                    last_err = None
                    break
                except Exception as exc:
                    attempt += 1
                    last_err = str(exc)
                    if attempt <= max_retries:
                        time.sleep(0.05)

            if last_err is not None:
                self.repo.record_sync_event(
                    source_id=raw_doc.get("source_id", "BATCH_SCHEDULER"),
                    document_id=None,
                    previous_hash=None,
                    current_hash=None,
                    sync_status="FAILED",
                    detected_changes=0,
                    error_details=last_err,
                )
                failed.append({"document_code": code, "error": last_err})

        if not failed and self.checkpoint_path.exists():
            self.checkpoint_path.unlink(missing_ok=True)

        return {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "total_input": len(documents),
            "processed_count": len(processed),
            "resumed_skipped_count": len(skipped_resumed),
            "failed_count": len(failed),
            "processed": processed,
            "failed": failed,
        }

    def _save_checkpoint(self, completed_codes: set[str]) -> None:
        self.checkpoint_path.parent.mkdir(parents=True, exist_ok=True)
        self.checkpoint_path.write_text(
            json.dumps({"completed_codes": sorted(completed_codes), "updated_at": datetime.now(timezone.utc).isoformat()}),
            encoding="utf-8",
        )
