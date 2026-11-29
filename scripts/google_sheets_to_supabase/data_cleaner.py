"""
Data Cleaner — Normalizes timestamps, booleans, integers, and placeholder 'null' strings.
"""
from datetime import datetime, timezone
import re
from typing import Any, Optional


NULL_STRINGS = {"", "null", "none", "n/a", "na", "undefined", "-"}


def clean_str(val: Any) -> Optional[str]:
    if val is None:
        return None
    s = str(val).strip()
    if s.lower() in NULL_STRINGS:
        return None
    return s


def clean_int(val: Any, default: Optional[int] = None) -> Optional[int]:
    s = clean_str(val)
    if s is None:
        return default
    try:
        return int(float(re.sub(r"[^\d.-]", "", s)))
    except Exception:
        return default


def clean_float(val: Any, default: Optional[float] = None) -> Optional[float]:
    s = clean_str(val)
    if s is None:
        return default
    try:
        return float(re.sub(r"[^\d.-]", "", s))
    except Exception:
        return default


def clean_bool(val: Any, default: bool = False) -> bool:
    s = clean_str(val)
    if s is None:
        return default
    return s.lower() in {"true", "1", "yes", "y", "accepted"}


def parse_timestamp(val: Any) -> Optional[str]:
    s = clean_str(val)
    if s is None:
        return None
    # Try ISO format
    try:
        iso_s = s.replace("Z", "+00:00")
        dt = datetime.fromisoformat(iso_s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.isoformat()
    except Exception:
        pass

    # Try common Google Sheets US/local formats
    for fmt in (
        "%m/%d/%Y, %I:%M:%S %p",
        "%m/%d/%Y %H:%M:%S",
        "%m/%d/%Y %I:%M:%S %p",
        "%d/%m/%Y %H:%M:%S",
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%d",
        "%m/%d/%Y",
    ):
        try:
            dt = datetime.strptime(s, fmt).replace(tzinfo=timezone.utc)
            return dt.isoformat()
        except Exception:
            continue
    return None

