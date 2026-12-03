"""
Security, RBAC permissions, checksum verification, input validation,
and immutable audit logging for the GOVENICS Versioning Agent.
"""

from datetime import datetime, timezone
import json
from pathlib import Path
import re
from typing import Dict, Any, Optional, List
from urllib.parse import urlparse

try:
    from config import REPORTS_DIR
except ImportError:
    REPORTS_DIR = Path(__file__).resolve().parent.parent / "reports"

from .content_fingerprint import ContentFingerprinter


class PermissionError(Exception):
    """Raised when an actor lacks RBAC permission for a versioning operation."""


class RBACAuthorizer:
    """Role-based access control for regulatory version management."""

    ROLE_PERMISSIONS = {
        "viewer": {"read", "compare"},
        "reviewer": {"read", "compare", "approve", "reject", "request_correction"},
        "admin": {
            "read", "compare", "approve", "reject", "request_correction",
            "ingest", "publish", "sync_kg", "manage_retention", "run_scheduler",
        },
        "system": {"read", "compare", "ingest", "sync_kg", "run_scheduler"},
    }

    @classmethod
    def authorize(cls, role: str, action: str) -> None:
        norm_role = (role or "viewer").strip().lower()
        allowed = cls.ROLE_PERMISSIONS.get(norm_role, set())
        if action not in allowed:
            raise PermissionError(
                f"Role '{norm_role}' is not authorized to perform '{action}'."
            )


class InputValidator:
    """Validates incoming regulatory documents, URLs, and approval payloads."""

    _ALLOWED_SCHEMES = {"http", "https"}
    _APPROVAL_STATES = {"APPROVED", "REJECTED", "CORRECTION_REQUESTED", "PENDING_APPROVAL"}

    @classmethod
    def validate_document_payload(cls, doc: Dict[str, Any]) -> None:
        if not isinstance(doc, dict):
            raise ValueError("Document payload must be a dictionary.")
        title = (doc.get("title") or doc.get("document_name") or "").strip()
        if not title:
            raise ValueError("Document title / document_name is required.")
        text = (doc.get("extracted_text") or doc.get("clean_text") or "").strip()
        if not text:
            raise ValueError("Extracted regulatory text is required.")
        url = (doc.get("source_url") or "").strip()
        if url:
            parsed = urlparse(url)
            if parsed.scheme not in cls._ALLOWED_SCHEMES or not parsed.netloc:
                raise ValueError(f"Invalid source_url: {url}")

    @classmethod
    def validate_approval_action(cls, status: str, reviewer: str) -> None:
        if status not in cls._APPROVAL_STATES:
            raise ValueError(f"Invalid approval status: {status}")
        if not (reviewer or "").strip():
            raise ValueError("Reviewer identifier is required.")

    @classmethod
    def verify_checksum(cls, text: str, expected_sha256: str) -> bool:
        if not expected_sha256:
            return False
        return ContentFingerprinter.sha256_text(text) == expected_sha256


class VersionAuditLogger:
    """Append-only audit logger for all versioning, approval, and sync events."""

    def __init__(self, audit_log_path: Optional[Path] = None):
        self.audit_log_path = audit_log_path or (REPORTS_DIR / "versioning_audit.log.jsonl")
        self.audit_log_path.parent.mkdir(parents=True, exist_ok=True)

    def record(
        self,
        event_type: str,
        actor: str,
        role: str,
        document_code: str,
        version_number: Optional[str] = None,
        details: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        entry = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "event_type": event_type,
            "actor": actor,
            "role": role,
            "document_code": document_code,
            "version_number": version_number,
            "details": details or {},
        }
        entry["entry_hash"] = ContentFingerprinter.sha256_text(
            json.dumps(entry, sort_keys=True)
        )
        with self.audit_log_path.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(entry) + "\n")
        return entry

    def read_logs(self, document_code: Optional[str] = None, limit: int = 100) -> List[Dict[str, Any]]:
        if not self.audit_log_path.exists():
            return []
        entries: List[Dict[str, Any]] = []
        with self.audit_log_path.open("r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    item = json.loads(line)
                    if not document_code or item.get("document_code") == document_code:
                        entries.append(item)
                except json.JSONDecodeError:
                    continue
        return entries[-limit:]
