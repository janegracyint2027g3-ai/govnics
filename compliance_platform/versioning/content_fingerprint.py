"""
SHA-256 content fingerprinting with legally-preserving normalization.
Ensures formatting-only changes do not trigger substantive version bumps
while preserving section numbers, dates, amounts, thresholds, and clauses.
"""

from dataclasses import dataclass, asdict
import hashlib
from pathlib import Path
import re
from typing import Optional, Dict, Any
import unicodedata


@dataclass
class FingerprintBundle:
    original_file_hash: Optional[str]
    extracted_text_hash: str
    normalized_content_hash: str
    normalized_text: str

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


class ContentFingerprinter:
    """Generates SHA-256 fingerprints for files, raw extracted text, and normalized legal text."""

    _SMART_QUOTES = str.maketrans({
        "\u2018": "'",
        "\u2019": "'",
        "\u201c": '"',
        "\u201d": '"',
        "\u2013": "-",
        "\u2014": "-",
        "\u00a0": " ",
    })

    @staticmethod
    def sha256_bytes(data: bytes) -> str:
        return hashlib.sha256(data).hexdigest()

    @classmethod
    def sha256_text(cls, text: str) -> str:
        return cls.sha256_bytes((text or "").encode("utf-8"))

    @classmethod
    def hash_file(cls, file_path: str | Path) -> str:
        path = Path(file_path)
        h = hashlib.sha256()
        with path.open("rb") as fh:
            for chunk in iter(lambda: fh.read(65536), b""):
                h.update(chunk)
        return h.hexdigest()

    @classmethod
    def normalize_legal_content(cls, text: str) -> str:
        """
        Normalize whitespace, unicode punctuation, and layout artifacts
        WITHOUT stripping legally significant tokens (section numbers, dates,
        monetary thresholds, percentages, or clause boundaries).
        """
        if not text:
            return ""
        normalized = unicodedata.normalize("NFKC", text).translate(cls._SMART_QUOTES)
        # Normalize line endings
        normalized = normalized.replace("\r\n", "\n").replace("\r", "\n")
        # Strip zero-width / invisible characters
        normalized = re.sub(r"[\u200b-\u200d\ufeff]", "", normalized)
        # Collapse runs of spaces/tabs within each line, drop empty decorative lines
        lines = []
        for raw_line in normalized.split("\n"):
            line = re.sub(r"[ \t]+", " ", raw_line).strip()
            # Drop pure page-divider or decorative lines (e.g. "---", "===", "Page 1 of 5")
            if not line or re.fullmatch(r"[-_=*]{3,}", line):
                continue
            if re.fullmatch(r"[-_=*\s]*page\s+\d+(\s+of\s+\d+)?[-_=*\s]*", line, flags=re.IGNORECASE):
                continue
            lines.append(line)
        return "\n".join(lines)

    @classmethod
    def compute_bundle(
        cls,
        extracted_text: str,
        file_path: Optional[str | Path] = None,
        file_bytes: Optional[bytes] = None,
    ) -> FingerprintBundle:
        orig_hash: Optional[str] = None
        if file_bytes is not None:
            orig_hash = cls.sha256_bytes(file_bytes)
        elif file_path is not None and Path(file_path).is_file():
            orig_hash = cls.hash_file(file_path)

        raw_hash = cls.sha256_text(extracted_text)
        norm_text = cls.normalize_legal_content(extracted_text)
        norm_hash = cls.sha256_text(norm_text)

        return FingerprintBundle(
            original_file_hash=orig_hash,
            extracted_text_hash=raw_hash,
            normalized_content_hash=norm_hash,
            normalized_text=norm_text,
        )
