"""
Multi-identifier regulatory document identity resolution and version detection.
Prevents identity drift across URL changes and avoids false version bumps
from publication-date-only or formatting-only differences.
"""

from dataclasses import dataclass, field, asdict
from enum import Enum
import hashlib
import re
from typing import Optional, Dict, Any, List

from .content_fingerprint import ContentFingerprinter, FingerprintBundle


class VersionChangeType(str, Enum):
    INITIAL = "INITIAL"
    IDENTICAL = "IDENTICAL"
    FORMATTING_ONLY = "FORMATTING_ONLY"
    METADATA_CHANGE = "METADATA_CHANGE"
    MINOR_AMENDMENT = "MINOR_AMENDMENT"
    MAJOR_REVISION = "MAJOR_REVISION"
    CONSOLIDATED = "CONSOLIDATED"
    REPEALED = "REPEALED"
    SUPERSEDED = "SUPERSEDED"


@dataclass
class VersionNumberingConfig:
    initial_version: str = "V1.0"
    minor_increment: int = 1
    major_increment: int = 1

    def next_version(self, current_version: Optional[str], change_type: VersionChangeType) -> str:
        if not current_version or change_type == VersionChangeType.INITIAL:
            return self.initial_version

        match = re.match(r"^V?(\d+)\.(\d+)$", current_version.strip(), re.IGNORECASE)
        if not match:
            return self.initial_version
        major, minor = int(match.group(1)), int(match.group(2))

        if change_type in (
            VersionChangeType.IDENTICAL,
            VersionChangeType.FORMATTING_ONLY,
            VersionChangeType.METADATA_CHANGE,
        ):
            return f"V{major}.{minor}"
        if change_type == VersionChangeType.MINOR_AMENDMENT:
            return f"V{major}.{minor + self.minor_increment}"
        # MAJOR_REVISION, CONSOLIDATED, REPEALED, SUPERSEDED
        return f"V{major + self.major_increment}.0"


@dataclass
class VersionDetectionResult:
    document_code: str
    is_new_document: bool
    is_new_version: bool
    change_type: VersionChangeType
    proposed_version_number: str
    previous_version_number: Optional[str]
    official_amendment_number: Optional[str]
    fingerprints: FingerprintBundle
    identity_match_reason: str
    requires_approval: bool
    details: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        data = asdict(self)
        data["change_type"] = self.change_type.value
        return data


class VersionDetector:
    """Resolves persistent document identity and classifies incoming document revisions."""

    _REPEAL_PATTERNS = re.compile(
        r"\b(hereby\s+repealed|stands\s+repealed|repeal\s+of\s+the\s+act|rescinded\s+with\s+effect)\b",
        re.IGNORECASE,
    )
    _SUPERSEDE_PATTERNS = re.compile(
        r"\b(in\s+supersession\s+of|supersedes\s+the\s+earlier|hereby\s+superseded)\b",
        re.IGNORECASE,
    )
    _CONSOLIDATED_PATTERNS = re.compile(
        r"\b(consolidated\s+(version|text|guidelines|master\s+direction)|as\s+amended\s+up\s+to)\b",
        re.IGNORECASE,
    )

    def __init__(self, numbering_config: Optional[VersionNumberingConfig] = None):
        self.numbering = numbering_config or VersionNumberingConfig()

    @staticmethod
    def normalize_name(value: str) -> str:
        return re.sub(r"[^a-z0-9]+", " ", (value or "").lower()).strip()

    @classmethod
    def generate_document_code(cls, doc: Dict[str, Any]) -> str:
        if doc.get("document_code"):
            return str(doc["document_code"]).strip()
        if doc.get("document_id"):
            return str(doc["document_id"]).strip()
        basis = "|".join([
            cls.normalize_name(doc.get("issuing_authority", "")),
            cls.normalize_name(doc.get("title") or doc.get("document_name", "")),
            cls.normalize_name(doc.get("jurisdiction", "India")),
            cls.normalize_name(doc.get("document_number", "")),
        ])
        digest = hashlib.sha256(basis.encode("utf-8")).hexdigest()[:10].upper()
        return f"REG-DOC-{digest}"

    @classmethod
    def resolve_document_identity(
        cls,
        incoming_doc: Dict[str, Any],
        existing_documents: List[Dict[str, Any]],
    ) -> tuple[Optional[Dict[str, Any]], str]:
        """
        Match incoming document against stored regulatory_documents using
        multiple identifiers so URL changes never create duplicate identities.
        """
        inc_code = (incoming_doc.get("document_code") or incoming_doc.get("document_id") or "").strip()
        inc_auth = cls.normalize_name(incoming_doc.get("issuing_authority", ""))
        inc_num = cls.normalize_name(incoming_doc.get("document_number", ""))
        inc_name = cls.normalize_name(incoming_doc.get("document_name") or incoming_doc.get("title", ""))
        inc_jur = cls.normalize_name(incoming_doc.get("jurisdiction", ""))
        inc_url = (incoming_doc.get("source_url") or "").strip().rstrip("/").lower()

        # 1. Exact document_code match
        if inc_code:
            for doc in existing_documents:
                if (doc.get("document_code") or "").strip() == inc_code:
                    return doc, "matched_by_document_code"

        # 2. Issuing authority + official document number
        if inc_auth and inc_num:
            for doc in existing_documents:
                if (
                    cls.normalize_name(doc.get("issuing_authority", "")) == inc_auth
                    and cls.normalize_name(doc.get("document_number", "")) == inc_num
                ):
                    return doc, "matched_by_authority_and_document_number"

        # 3. Normalized document name + jurisdiction (+ authority if present)
        if inc_name:
            for doc in existing_documents:
                doc_name = cls.normalize_name(doc.get("document_name", ""))
                doc_jur = cls.normalize_name(doc.get("jurisdiction", ""))
                doc_auth = cls.normalize_name(doc.get("issuing_authority", ""))
                if doc_name == inc_name and (not inc_jur or doc_jur == inc_jur):
                    if not inc_auth or not doc_auth or doc_auth == inc_auth:
                        return doc, "matched_by_name_and_jurisdiction"

        # 4. Fallback: source URL match
        if inc_url:
            for doc in existing_documents:
                if (doc.get("source_url") or "").strip().rstrip("/").lower() == inc_url:
                    return doc, "matched_by_source_url"

        return None, "new_document_identity"

    def detect(
        self,
        incoming_doc: Dict[str, Any],
        existing_documents: List[Dict[str, Any]],
        latest_version: Optional[Dict[str, Any]] = None,
        file_path: Optional[str] = None,
        file_bytes: Optional[bytes] = None,
    ) -> VersionDetectionResult:
        extracted_text = incoming_doc.get("extracted_text") or incoming_doc.get("clean_text") or ""
        fingerprints = ContentFingerprinter.compute_bundle(
            extracted_text=extracted_text,
            file_path=file_path,
            file_bytes=file_bytes,
        )

        matched_doc, match_reason = self.resolve_document_identity(incoming_doc, existing_documents)
        doc_code = matched_doc["document_code"] if matched_doc else self.generate_document_code(incoming_doc)
        official_amendment = incoming_doc.get("official_amendment_number")

        if not matched_doc or not latest_version:
            return VersionDetectionResult(
                document_code=doc_code,
                is_new_document=matched_doc is None,
                is_new_version=True,
                change_type=VersionChangeType.INITIAL,
                proposed_version_number=self.numbering.initial_version,
                previous_version_number=None,
                official_amendment_number=official_amendment,
                fingerprints=fingerprints,
                identity_match_reason=match_reason,
                requires_approval=True,
                details={"reason": "Initial ingestion of regulatory document"},
            )

        prev_ver_num = latest_version.get("version_number", "V1.0")
        prev_raw_hash = latest_version.get("extracted_text_hash")
        prev_norm_hash = latest_version.get("content_hash")

        # 1. Exact text match
        if prev_raw_hash and fingerprints.extracted_text_hash == prev_raw_hash:
            meta_changed = self._has_non_date_metadata_change(matched_doc, latest_version, incoming_doc)
            if meta_changed:
                return VersionDetectionResult(
                    document_code=doc_code,
                    is_new_document=False,
                    is_new_version=False,
                    change_type=VersionChangeType.METADATA_CHANGE,
                    proposed_version_number=prev_ver_num,
                    previous_version_number=prev_ver_num,
                    official_amendment_number=official_amendment,
                    fingerprints=fingerprints,
                    identity_match_reason=match_reason,
                    requires_approval=False,
                    details={"metadata_fields_changed": meta_changed},
                )
            return VersionDetectionResult(
                document_code=doc_code,
                is_new_document=False,
                is_new_version=False,
                change_type=VersionChangeType.IDENTICAL,
                proposed_version_number=prev_ver_num,
                previous_version_number=prev_ver_num,
                official_amendment_number=official_amendment,
                fingerprints=fingerprints,
                identity_match_reason=match_reason,
                requires_approval=False,
                details={"reason": "Exact SHA-256 text match; publication date alone does not create a version"},
            )

        # 2. Formatting-only change (raw hash differs, normalized legal hash matches)
        if prev_norm_hash and fingerprints.normalized_content_hash == prev_norm_hash:
            return VersionDetectionResult(
                document_code=doc_code,
                is_new_document=False,
                is_new_version=False,
                change_type=VersionChangeType.FORMATTING_ONLY,
                proposed_version_number=prev_ver_num,
                previous_version_number=prev_ver_num,
                official_amendment_number=official_amendment,
                fingerprints=fingerprints,
                identity_match_reason=match_reason,
                requires_approval=False,
                details={"reason": "Normalized legal content hash unchanged; formatting-only difference"},
            )

        # 3. Substantive / structural content change
        change_type = self._classify_content_change(
            incoming_doc=incoming_doc,
            normalized_new=fingerprints.normalized_text,
            latest_version=latest_version,
        )
        proposed_ver = self.numbering.next_version(prev_ver_num, change_type)
        return VersionDetectionResult(
            document_code=doc_code,
            is_new_document=False,
            is_new_version=True,
            change_type=change_type,
            proposed_version_number=proposed_ver,
            previous_version_number=prev_ver_num,
            official_amendment_number=official_amendment,
            fingerprints=fingerprints,
            identity_match_reason=match_reason,
            requires_approval=True,
            details={"reason": f"Normalized content hash changed; classified as {change_type.value}"},
        )

    @staticmethod
    def _has_non_date_metadata_change(
        matched_doc: Dict[str, Any],
        latest_version: Dict[str, Any],
        incoming_doc: Dict[str, Any],
    ) -> List[str]:
        changed: List[str] = []
        if incoming_doc.get("source_url") and incoming_doc["source_url"] != matched_doc.get("source_url"):
            changed.append("source_url")
        if incoming_doc.get("effective_date") and incoming_doc["effective_date"] != latest_version.get("effective_date"):
            changed.append("effective_date")
        if incoming_doc.get("official_amendment_number") and incoming_doc["official_amendment_number"] != latest_version.get("official_amendment_number"):
            changed.append("official_amendment_number")
        return changed

    def _classify_content_change(
        self,
        incoming_doc: Dict[str, Any],
        normalized_new: str,
        latest_version: Dict[str, Any],
    ) -> VersionChangeType:
        lifecycle_hint = (incoming_doc.get("lifecycle_status") or "").lower()
        title_hint = (incoming_doc.get("title") or incoming_doc.get("document_name") or "").lower()

        if lifecycle_hint == "repealed" or self._REPEAL_PATTERNS.search(normalized_new):
            return VersionChangeType.REPEALED
        if lifecycle_hint == "superseded" or self._SUPERSEDE_PATTERNS.search(normalized_new):
            return VersionChangeType.SUPERSEDED
        if "consolidated" in title_hint or self._CONSOLIDATED_PATTERNS.search(normalized_new):
            return VersionChangeType.CONSOLIDATED

        old_text = ContentFingerprinter.normalize_legal_content(
            latest_version.get("extracted_content_text") or ""
        )
        if not old_text:
            return VersionChangeType.MINOR_AMENDMENT

        old_lines = set(old_text.splitlines())
        new_lines = set(normalized_new.splitlines())
        total = max(len(old_lines | new_lines), 1)
        changed_ratio = len(old_lines ^ new_lines) / total

        if changed_ratio >= 0.35 or "overhaul" in title_hint or "substitution" in title_hint:
            return VersionChangeType.MAJOR_REVISION
        return VersionChangeType.MINOR_AMENDMENT
