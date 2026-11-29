"""
Duplicate Detector — Computes deterministic source_record_id and flags duplicates.
"""
import hashlib
from typing import Any, Dict, List, Set, Tuple


def compute_source_record_id(worksheet_name: str, row: Dict[str, Any]) -> str:
    row_num = row.get("__row_number", 0)
    # Use explicit ID if present, otherwise deterministic hash of row number + key content
    explicit = (
        row.get("lead_id")
        or row.get("Booking Reference")
        or row.get("Session ID")
        or row.get("Token ID")
        or row.get("Report ID")
        or row.get("User ID")
    )
    if explicit and str(explicit).strip().lower() not in {"", "null", "none"}:
        base = f"{worksheet_name}::id::{str(explicit).strip()}::row::{row_num}"
    else:
        sig = "|".join(f"{k}={v}" for k, v in sorted(row.items()) if k != "__row_number")
        digest = hashlib.sha256(sig.encode("utf-8")).hexdigest()[:16]
        base = f"{worksheet_name}::row::{row_num}::{digest}"
    return hashlib.sha256(base.encode("utf-8")).hexdigest()[:32]


def detect_duplicates(worksheet_name: str, rows: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], int]:
    seen_hashes: Set[str] = set()
    dup_count = 0
    annotated = []
    for row in rows:
        content_sig = "|".join(f"{k}={v}" for k, v in sorted(row.items()) if k != "__row_number")
        content_hash = hashlib.sha256(f"{worksheet_name}::{content_sig}".encode("utf-8")).hexdigest()
        is_dup = content_hash in seen_hashes
        if is_dup:
            dup_count += 1
        seen_hashes.add(content_hash)
        r_copy = dict(row)
        r_copy["__source_record_id"] = compute_source_record_id(worksheet_name, row)
        r_copy["__is_duplicate_candidate"] = is_dup
        annotated.append(r_copy)
    return annotated, dup_count

