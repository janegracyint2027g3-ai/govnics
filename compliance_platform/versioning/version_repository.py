"""
Persistent Version Repository for Regulatory Documents, Versions, Changes,
Approvals, and Sync History.
Uses thread-safe SQLite (WAL mode) locally for deterministic execution and tests,
with optional Supabase PostgREST synchronization when enabled.
"""

from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sqlite3
import threading
from typing import Dict, Any, List, Optional
import uuid
import requests

try:
    from config import DATA_DIR, REPORTS_DIR
except ImportError:
    BASE = Path(__file__).resolve().parent.parent
    DATA_DIR = BASE / "data"
    REPORTS_DIR = BASE / "reports"
    DATA_DIR.mkdir(exist_ok=True)
    REPORTS_DIR.mkdir(exist_ok=True)


class ImmutableVersionError(Exception):
    """Raised on any attempt to overwrite or delete a historical version record."""


class VersionRepository:
    """Thread-safe repository mirroring supabase/migrations/005_regulatory_versioning_schema.sql."""

    def __init__(self, db_path: Optional[Path | str] = None, sync_to_supabase: bool = False):
        self.db_path = Path(db_path) if db_path else (DATA_DIR / "regulatory_versioning.db")
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self.sync_to_supabase = sync_to_supabase
        self._supabase_url = (os.environ.get("SUPABASE_URL") or os.environ.get("Project_URL") or "").strip().rstrip("/")
        self._supabase_key = (os.environ.get("SUPABASE_SECRET_KEY") or os.environ.get("Secret_key") or "").strip()
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=30, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA journal_mode = WAL;")
        return conn

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS regulatory_documents (
                    id TEXT PRIMARY KEY,
                    document_code TEXT NOT NULL UNIQUE,
                    document_name TEXT NOT NULL,
                    issuing_authority TEXT NOT NULL,
                    jurisdiction TEXT NOT NULL DEFAULT 'India',
                    state TEXT,
                    document_type TEXT NOT NULL DEFAULT 'Acts',
                    document_number TEXT,
                    source_url TEXT,
                    current_version_id TEXT,
                    lifecycle_status TEXT NOT NULL DEFAULT 'ACTIVE',
                    metadata_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS regulatory_document_versions (
                    id TEXT PRIMARY KEY,
                    document_id TEXT NOT NULL REFERENCES regulatory_documents(id),
                    version_number TEXT NOT NULL,
                    official_amendment_number TEXT,
                    previous_version_id TEXT REFERENCES regulatory_document_versions(id),
                    content_hash TEXT NOT NULL,
                    extracted_text_hash TEXT NOT NULL,
                    original_file_hash TEXT,
                    original_file_reference TEXT,
                    extracted_content_reference TEXT,
                    extracted_content_text TEXT NOT NULL DEFAULT '',
                    publication_date TEXT,
                    effective_date TEXT,
                    detection_date TEXT NOT NULL,
                    change_type TEXT NOT NULL,
                    change_summary TEXT,
                    approval_status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
                    is_current INTEGER NOT NULL DEFAULT 0,
                    comparison_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL,
                    UNIQUE(document_id, version_number)
                );

                CREATE UNIQUE INDEX IF NOT EXISTS uq_sqlite_single_current
                    ON regulatory_document_versions(document_id)
                    WHERE is_current = 1;

                CREATE TABLE IF NOT EXISTS regulatory_version_changes (
                    id TEXT PRIMARY KEY,
                    document_id TEXT NOT NULL REFERENCES regulatory_documents(id),
                    old_version_id TEXT REFERENCES regulatory_document_versions(id),
                    new_version_id TEXT NOT NULL REFERENCES regulatory_document_versions(id),
                    section_reference TEXT NOT NULL,
                    change_category TEXT NOT NULL,
                    old_content TEXT,
                    new_content TEXT,
                    impact_description TEXT,
                    confidence_score REAL NOT NULL DEFAULT 0.0,
                    source_evidence TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS regulatory_version_approvals (
                    id TEXT PRIMARY KEY,
                    document_version_id TEXT NOT NULL REFERENCES regulatory_document_versions(id),
                    reviewer TEXT NOT NULL,
                    approval_status TEXT NOT NULL,
                    comments TEXT,
                    reviewed_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS regulatory_sync_history (
                    id TEXT PRIMARY KEY,
                    source_id TEXT NOT NULL,
                    document_id TEXT REFERENCES regulatory_documents(id),
                    previous_hash TEXT,
                    current_hash TEXT,
                    sync_status TEXT NOT NULL,
                    detected_changes INTEGER NOT NULL DEFAULT 0,
                    processed_at TEXT NOT NULL,
                    error_details TEXT
                );
                """
            )

    @staticmethod
    def _now() -> str:
        return datetime.now(timezone.utc).isoformat()

    # ── Document Operations ───────────────────────────────────────────────────

    def list_documents(self) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute("SELECT * FROM regulatory_documents ORDER BY updated_at DESC").fetchall()
            return [dict(r) for r in rows]

    def get_document_by_code(self, document_code: str) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM regulatory_documents WHERE document_code = ?",
                (document_code,),
            ).fetchone()
            return dict(row) if row else None

    def upsert_document(self, doc: Dict[str, Any]) -> Dict[str, Any]:
        now = self._now()
        doc_code = doc["document_code"]
        with self._lock, self._connect() as conn:
            existing = conn.execute(
                "SELECT * FROM regulatory_documents WHERE document_code = ?",
                (doc_code,),
            ).fetchone()
            meta = {
                "offering": doc.get("offering", "Regulatory Compliance"),
                "industry": doc.get("industry", "Cross-Industry"),
                "government_level": doc.get("government_level", "Central"),
                "key_sections": doc.get("key_sections", []),
            }
            if existing:
                conn.execute(
                    """
                    UPDATE regulatory_documents
                    SET document_name = ?,
                        issuing_authority = ?,
                        jurisdiction = ?,
                        state = ?,
                        document_type = ?,
                        document_number = COALESCE(?, document_number),
                        source_url = COALESCE(?, source_url),
                        metadata_json = ?,
                        updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        doc.get("document_name") or doc.get("title") or existing["document_name"],
                        doc.get("issuing_authority") or existing["issuing_authority"],
                        doc.get("jurisdiction") or existing["jurisdiction"],
                        doc.get("state"),
                        doc.get("document_type") or existing["document_type"],
                        doc.get("document_number"),
                        doc.get("source_url"),
                        json.dumps(meta),
                        now,
                        existing["id"],
                    ),
                )
                row = conn.execute("SELECT * FROM regulatory_documents WHERE id = ?", (existing["id"],)).fetchone()
            else:
                doc_id = str(uuid.uuid4())
                conn.execute(
                    """
                    INSERT INTO regulatory_documents (
                        id, document_code, document_name, issuing_authority, jurisdiction,
                        state, document_type, document_number, source_url, current_version_id,
                        lifecycle_status, metadata_json, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)
                    """,
                    (
                        doc_id,
                        doc_code,
                        doc.get("document_name") or doc.get("title") or doc_code,
                        doc.get("issuing_authority") or "Unknown Authority",
                        doc.get("jurisdiction") or "India",
                        doc.get("state"),
                        doc.get("document_type") or "Acts",
                        doc.get("document_number"),
                        doc.get("source_url"),
                        doc.get("lifecycle_status") or "ACTIVE",
                        json.dumps(meta),
                        now,
                        now,
                    ),
                )
                row = conn.execute("SELECT * FROM regulatory_documents WHERE id = ?", (doc_id,)).fetchone()
            result = dict(row)
        self._maybe_sync_supabase("regulatory_documents", result)
        return result

    # ── Version Operations ────────────────────────────────────────────────────

    def get_versions(self, document_id: str) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM regulatory_document_versions WHERE document_id = ? ORDER BY created_at ASC",
                (document_id,),
            ).fetchall()
            return [dict(r) for r in rows]

    def get_version_by_id(self, version_id: str) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM regulatory_document_versions WHERE id = ?",
                (version_id,),
            ).fetchone()
            return dict(row) if row else None

    def get_latest_version(self, document_id: str) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM regulatory_document_versions WHERE document_id = ? ORDER BY created_at DESC LIMIT 1",
                (document_id,),
            ).fetchone()
            return dict(row) if row else None

    def get_current_approved_version(self, document_id: str) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM regulatory_document_versions WHERE document_id = ? AND is_current = 1",
                (document_id,),
            ).fetchone()
            return dict(row) if row else None

    def create_version(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Insert an immutable version record. Unapproved versions NEVER have is_current=1."""
        now = self._now()
        ver_id = str(uuid.uuid4())
        approval_status = payload.get("approval_status", "PENDING_APPROVAL")
        is_current = 1 if (payload.get("is_current") and approval_status == "APPROVED") else 0

        with self._lock, self._connect() as conn:
            existing = conn.execute(
                "SELECT id FROM regulatory_document_versions WHERE document_id = ? AND version_number = ?",
                (payload["document_id"], payload["version_number"]),
            ).fetchone()
            if existing:
                raise ImmutableVersionError(
                    f"Version {payload['version_number']} already exists for document {payload['document_id']}; historical versions cannot be overwritten."
                )

            if is_current == 1:
                conn.execute(
                    "UPDATE regulatory_document_versions SET is_current = 0 WHERE document_id = ? AND is_current = 1",
                    (payload["document_id"],),
                )

            conn.execute(
                """
                INSERT INTO regulatory_document_versions (
                    id, document_id, version_number, official_amendment_number, previous_version_id,
                    content_hash, extracted_text_hash, original_file_hash, original_file_reference,
                    extracted_content_reference, extracted_content_text, publication_date, effective_date,
                    detection_date, change_type, change_summary, approval_status, is_current,
                    comparison_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ver_id,
                    payload["document_id"],
                    payload["version_number"],
                    payload.get("official_amendment_number"),
                    payload.get("previous_version_id"),
                    payload["content_hash"],
                    payload["extracted_text_hash"],
                    payload.get("original_file_hash"),
                    payload.get("original_file_reference"),
                    payload.get("extracted_content_reference"),
                    payload.get("extracted_content_text", ""),
                    payload.get("publication_date"),
                    payload.get("effective_date"),
                    now,
                    payload.get("change_type", "INITIAL"),
                    payload.get("change_summary", ""),
                    approval_status,
                    is_current,
                    json.dumps(payload.get("comparison_report", {})),
                    now,
                ),
            )
            if is_current == 1:
                conn.execute(
                    "UPDATE regulatory_documents SET current_version_id = ?, updated_at = ? WHERE id = ?",
                    (ver_id, now, payload["document_id"]),
                )
            row = conn.execute("SELECT * FROM regulatory_document_versions WHERE id = ?", (ver_id,)).fetchone()
            result = dict(row)
        self._maybe_sync_supabase("regulatory_document_versions", result)
        return result

    def record_changes(
        self,
        document_id: str,
        old_version_id: Optional[str],
        new_version_id: str,
        changes: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        now = self._now()
        inserted: List[Dict[str, Any]] = []
        with self._lock, self._connect() as conn:
            for ch in changes:
                cid = str(uuid.uuid4())
                conn.execute(
                    """
                    INSERT INTO regulatory_version_changes (
                        id, document_id, old_version_id, new_version_id, section_reference,
                        change_category, old_content, new_content, impact_description,
                        confidence_score, source_evidence, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        cid,
                        document_id,
                        old_version_id,
                        new_version_id,
                        ch.get("section_reference", "Document"),
                        ch.get("change_category", "Editorial"),
                        ch.get("old_content", ""),
                        ch.get("new_content", ""),
                        ch.get("impact_description", ""),
                        float(ch.get("confidence_score", 0.0)),
                        ch.get("source_evidence", ""),
                        now,
                    ),
                )
                row = conn.execute("SELECT * FROM regulatory_version_changes WHERE id = ?", (cid,)).fetchone()
                inserted.append(dict(row))
        return inserted

    def get_changes_for_version(self, version_id: str) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM regulatory_version_changes WHERE new_version_id = ? ORDER BY created_at ASC",
                (version_id,),
            ).fetchall()
            return [dict(r) for r in rows]

    # ── Approval Operations ───────────────────────────────────────────────────

    def record_approval(
        self,
        version_id: str,
        reviewer: str,
        approval_status: str,
        comments: str = "",
    ) -> Dict[str, Any]:
        now = self._now()
        app_id = str(uuid.uuid4())
        with self._lock, self._connect() as conn:
            ver = conn.execute("SELECT * FROM regulatory_document_versions WHERE id = ?", (version_id,)).fetchone()
            if not ver:
                raise ValueError(f"Version {version_id} not found.")

            conn.execute(
                """
                INSERT INTO regulatory_version_approvals (
                    id, document_version_id, reviewer, approval_status, comments, reviewed_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (app_id, version_id, reviewer, approval_status, comments, now),
            )

            if approval_status == "APPROVED":
                conn.execute(
                    "UPDATE regulatory_document_versions SET is_current = 0 WHERE document_id = ? AND is_current = 1",
                    (ver["document_id"],),
                )
                conn.execute(
                    "UPDATE regulatory_document_versions SET approval_status = 'APPROVED', is_current = 1 WHERE id = ?",
                    (version_id,),
                )
                lifecycle = "ACTIVE"
                if ver["change_type"] == "REPEALED":
                    lifecycle = "REPEALED"
                elif ver["change_type"] == "SUPERSEDED":
                    lifecycle = "SUPERSEDED"
                elif ver["change_type"] in ("MINOR_AMENDMENT", "MAJOR_REVISION", "CONSOLIDATED"):
                    lifecycle = "AMENDED"
                conn.execute(
                    "UPDATE regulatory_documents SET current_version_id = ?, lifecycle_status = ?, updated_at = ? WHERE id = ?",
                    (version_id, lifecycle, now, ver["document_id"]),
                )
            else:
                conn.execute(
                    "UPDATE regulatory_document_versions SET approval_status = ?, is_current = 0 WHERE id = ?",
                    (approval_status, version_id),
                )

            updated_ver = dict(
                conn.execute("SELECT * FROM regulatory_document_versions WHERE id = ?", (version_id,)).fetchone()
            )
        return updated_ver

    def get_approvals(self, version_id: Optional[str] = None) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            if version_id:
                rows = conn.execute(
                    "SELECT * FROM regulatory_version_approvals WHERE document_version_id = ? ORDER BY reviewed_at DESC",
                    (version_id,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM regulatory_version_approvals ORDER BY reviewed_at DESC"
                ).fetchall()
            return [dict(r) for r in rows]

    # ── Sync History Operations ───────────────────────────────────────────────

    def record_sync_event(
        self,
        source_id: str,
        document_id: Optional[str],
        previous_hash: Optional[str],
        current_hash: Optional[str],
        sync_status: str,
        detected_changes: int = 0,
        error_details: Optional[str] = None,
    ) -> Dict[str, Any]:
        now = self._now()
        sid = str(uuid.uuid4())
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO regulatory_sync_history (
                    id, source_id, document_id, previous_hash, current_hash,
                    sync_status, detected_changes, processed_at, error_details
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (sid, source_id, document_id, previous_hash, current_hash, sync_status, detected_changes, now, error_details),
            )
            row = conn.execute("SELECT * FROM regulatory_sync_history WHERE id = ?", (sid,)).fetchone()
            return dict(row)

    def list_sync_history(self, limit: int = 100) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM regulatory_sync_history ORDER BY processed_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]

    # ── Dashboard & Snapshot Helpers ──────────────────────────────────────────

    def export_state_snapshot(self, output_path: Optional[Path] = None) -> Dict[str, Any]:
        with self._lock, self._connect() as conn:
            docs = [dict(r) for r in conn.execute("SELECT * FROM regulatory_documents ORDER BY updated_at DESC").fetchall()]
            versions = [dict(r) for r in conn.execute("SELECT * FROM regulatory_document_versions ORDER BY created_at DESC").fetchall()]
            changes = [dict(r) for r in conn.execute("SELECT * FROM regulatory_version_changes ORDER BY created_at DESC").fetchall()]
            approvals = [dict(r) for r in conn.execute("SELECT * FROM regulatory_version_approvals ORDER BY reviewed_at DESC").fetchall()]
            syncs = [dict(r) for r in conn.execute("SELECT * FROM regulatory_sync_history ORDER BY processed_at DESC LIMIT 50").fetchall()]

        snapshot = {
            "generated_at": self._now(),
            "documents": docs,
            "versions": versions,
            "changes": changes,
            "approvals": approvals,
            "sync_history": syncs,
        }
        target = output_path or (REPORTS_DIR / "versioning_state.json")
        target.write_text(json.dumps(snapshot, indent=2), encoding="utf-8")
        return snapshot

    def _maybe_sync_supabase(self, table: str, row: Dict[str, Any]) -> None:
        if not self.sync_to_supabase or not self._supabase_url or not self._supabase_key:
            return
        try:
            clean_row = {k: v for k, v in row.items() if k not in ("metadata_json", "extracted_content_text", "comparison_json")}
            if "is_current" in clean_row:
                clean_row["is_current"] = bool(clean_row["is_current"])
            requests.post(
                f"{self._supabase_url}/rest/v1/{table}",
                headers={
                    "apikey": self._supabase_key,
                    "Authorization": f"Bearer {self._supabase_key}",
                    "Content-Type": "application/json",
                    "Prefer": "resolution=merge-duplicates",
                },
                json=clean_row,
                timeout=8,
            )
        except Exception:
            # Non-blocking best-effort sync
            pass
