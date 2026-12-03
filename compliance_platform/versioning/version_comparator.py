"""
Structured regulatory document comparison across Document, Chapter, Section,
Clause, and Schedule/Annexure levels. Extracts added/deleted/modified/renumbered
provisions, changed dates, monetary thresholds, definitions, obligations, and penalties.
"""

from dataclasses import dataclass, field, asdict
import difflib
import re
from typing import Dict, Any, List, Optional


@dataclass
class SectionDiff:
    level: str  # Document | Chapter | Section | Clause | Schedule
    section_reference: str
    change_type: str  # ADDED | DELETED | MODIFIED | RENUMBERED | UNCHANGED
    old_content: str = ""
    new_content: str = ""
    old_reference: Optional[str] = None
    detected_signals: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class ComparisonReport:
    document_code: str
    old_version_number: Optional[str]
    new_version_number: str
    summary_counts: Dict[str, int]
    section_diffs: List[SectionDiff]
    changed_dates: List[Dict[str, Any]] = field(default_factory=list)
    changed_effective_dates: List[Dict[str, Any]] = field(default_factory=list)
    changed_monetary_thresholds: List[Dict[str, Any]] = field(default_factory=list)
    changed_definitions: List[Dict[str, Any]] = field(default_factory=list)
    changed_obligations: List[Dict[str, Any]] = field(default_factory=list)
    changed_penalties: List[Dict[str, Any]] = field(default_factory=list)
    renumbered_provisions: List[Dict[str, Any]] = field(default_factory=list)
    line_diff: List[Dict[str, Any]] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        data = asdict(self)
        return data

    def to_markdown(self) -> str:
        lines = [
            f"# Regulatory Version Comparison Report: {self.document_code}",
            f"- **Previous Version:** {self.old_version_number or 'None (Initial)'}",
            f"- **New Version:** {self.new_version_number}",
            f"- **Summary:** Added={self.summary_counts.get('added', 0)}, "
            f"Deleted={self.summary_counts.get('deleted', 0)}, "
            f"Modified={self.summary_counts.get('modified', 0)}, "
            f"Renumbered={self.summary_counts.get('renumbered', 0)}",
            "",
        ]
        if self.changed_effective_dates:
            lines.append("## Effective Date Changes")
            for item in self.changed_effective_dates:
                lines.append(f"- `{item.get('old')}` → `{item.get('new')}`")
            lines.append("")
        if self.changed_monetary_thresholds:
            lines.append("## Monetary Threshold / Penalty Amount Changes")
            for item in self.changed_monetary_thresholds:
                lines.append(f"- **{item.get('section')}**: `{item.get('old')}` → `{item.get('new')}`")
            lines.append("")
        if self.section_diffs:
            lines.append("## Structural Section Differences")
            for diff in self.section_diffs:
                if diff.change_type == "UNCHANGED":
                    continue
                lines.append(f"### [{diff.change_type}] {diff.section_reference} ({diff.level})")
                if diff.old_content:
                    lines.append(f"- **Old:** {diff.old_content}")
                if diff.new_content:
                    lines.append(f"- **New:** {diff.new_content}")
                if diff.detected_signals:
                    lines.append(f"- **Signals:** {', '.join(diff.detected_signals)}")
                lines.append("")
        return "\n".join(lines)


class VersionComparator:
    """Performs multi-level structural and legal-signal comparison between two document versions."""

    _HEADING_RE = re.compile(
        r"^(?P<kind>Chapter|Section|Rule|Regulation|Clause|Sub-clause|Paragraph|Schedule|Annexure)\s+"
        r"(?P<num>[A-Za-z0-9().\-/]+)\s*(?:[:\-–]\s*(?P<title>.*))?$",
        re.IGNORECASE,
    )
    _MONEY_RE = re.compile(
        r"(?:₹|Rs\.?|INR)\s*[\d,]+(?:\.\d+)?(?:\s*(?:Lakhs?|Lacs?|Crores?|Thousand))?|"
        r"\b\d+(?:\.\d+)?\s*(?:per\s*cent\.?|%|Lakhs?|Crores?)\b",
        re.IGNORECASE,
    )
    _DATE_RE = re.compile(
        r"\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|"
        r"\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|"
        r"Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4})\b",
        re.IGNORECASE,
    )
    _PENALTY_RE = re.compile(r"\b(penalt(?:y|ies)|fine|imprisonment|punishable|contravention|prosecution)\b", re.IGNORECASE)
    _OBLIGATION_RE = re.compile(r"\b(shall|must|mandatory|required\s+to|obliged\s+to|ensure|comply)\b", re.IGNORECASE)
    _DEFINITION_RE = re.compile(r"\b(means|defined\s+as|definition|\"[A-Za-z\s]+\"\s+means)\b", re.IGNORECASE)

    @classmethod
    def parse_structure(cls, text: str, key_sections: Optional[List[Dict[str, Any]]] = None) -> List[Dict[str, str]]:
        """Parse regulatory text into ordered structural blocks."""
        blocks: List[Dict[str, str]] = []
        current: Optional[Dict[str, str]] = None

        for raw_line in (text or "").splitlines():
            line = raw_line.strip()
            if not line:
                continue
            m = cls._HEADING_RE.match(line)
            if m:
                if current:
                    blocks.append(current)
                kind = m.group("kind").title()
                level = cls._map_level(kind)
                ref = f"{kind} {m.group('num')}".strip()
                title = (m.group("title") or "").strip()
                current = {
                    "level": level,
                    "reference": ref,
                    "title": title,
                    "content": line,
                }
            else:
                if current:
                    current["content"] += "\n" + line
                else:
                    current = {
                        "level": "Document",
                        "reference": "Preamble / General",
                        "title": "General Provisions",
                        "content": line,
                    }
        if current:
            blocks.append(current)

        # Supplement with structured key_sections if text had no explicit headings
        if key_sections and (not blocks or all(b["level"] == "Document" for b in blocks)):
            blocks = []
            for sec in key_sections:
                ref = sec.get("section") or sec.get("section_number") or "Section"
                title = sec.get("title") or sec.get("section_title") or ""
                body = sec.get("obligation") or sec.get("provision_text") or ""
                blocks.append({
                    "level": cls._map_level(ref.split()[0] if ref else "Section"),
                    "reference": ref,
                    "title": title,
                    "content": f"{ref} - {title}\n{body}".strip(),
                })
        return blocks

    @staticmethod
    def _map_level(kind: str) -> str:
        k = (kind or "").lower()
        if "chapter" in k:
            return "Chapter"
        if "clause" in k or "sub-clause" in k:
            return "Clause"
        if "schedule" in k or "annexure" in k:
            return "Schedule"
        if "section" in k or "rule" in k or "regulation" in k or "paragraph" in k:
            return "Section"
        return "Document"

    def compare(
        self,
        document_code: str,
        old_text: str,
        new_text: str,
        old_version_number: Optional[str] = None,
        new_version_number: str = "V1.0",
        old_meta: Optional[Dict[str, Any]] = None,
        new_meta: Optional[Dict[str, Any]] = None,
    ) -> ComparisonReport:
        old_meta = old_meta or {}
        new_meta = new_meta or {}

        old_blocks = self.parse_structure(old_text, old_meta.get("key_sections"))
        new_blocks = self.parse_structure(new_text, new_meta.get("key_sections"))

        old_by_ref = {b["reference"]: b for b in old_blocks}
        new_by_ref = {b["reference"]: b for b in new_blocks}

        section_diffs: List[SectionDiff] = []
        changed_dates: List[Dict[str, Any]] = []
        changed_thresholds: List[Dict[str, Any]] = []
        changed_definitions: List[Dict[str, Any]] = []
        changed_obligations: List[Dict[str, Any]] = []
        changed_penalties: List[Dict[str, Any]] = []
        renumbered: List[Dict[str, Any]] = []

        matched_old_refs = set()
        matched_new_refs = set()

        # 1. Exact reference matches
        for ref, new_b in new_by_ref.items():
            if ref in old_by_ref:
                old_b = old_by_ref[ref]
                matched_old_refs.add(ref)
                matched_new_refs.add(ref)
                if old_b["content"].strip() == new_b["content"].strip():
                    section_diffs.append(
                        SectionDiff(
                            level=new_b["level"],
                            section_reference=ref,
                            change_type="UNCHANGED",
                            old_content=old_b["content"],
                            new_content=new_b["content"],
                        )
                    )
                else:
                    signals = self._extract_signals(
                        ref, old_b["content"], new_b["content"],
                        changed_dates, changed_thresholds, changed_definitions,
                        changed_obligations, changed_penalties,
                    )
                    section_diffs.append(
                        SectionDiff(
                            level=new_b["level"],
                            section_reference=ref,
                            change_type="MODIFIED",
                            old_content=old_b["content"],
                            new_content=new_b["content"],
                            detected_signals=signals,
                        )
                    )

        # 2. Detect renumbered provisions among unmatched blocks
        unmatched_old = [b for b in old_blocks if b["reference"] not in matched_old_refs]
        unmatched_new = [b for b in new_blocks if b["reference"] not in matched_new_refs]

        for new_b in list(unmatched_new):
            new_body = self._strip_heading(new_b["content"])
            for old_b in list(unmatched_old):
                old_body = self._strip_heading(old_b["content"])
                ratio = difflib.SequenceMatcher(None, old_body, new_body).ratio()
                if ratio >= 0.85 and new_body:
                    matched_old_refs.add(old_b["reference"])
                    matched_new_refs.add(new_b["reference"])
                    unmatched_old.remove(old_b)
                    unmatched_new.remove(new_b)
                    renumbered.append({
                        "old_reference": old_b["reference"],
                        "new_reference": new_b["reference"],
                        "similarity": round(ratio, 3),
                    })
                    section_diffs.append(
                        SectionDiff(
                            level=new_b["level"],
                            section_reference=new_b["reference"],
                            change_type="RENUMBERED",
                            old_content=old_b["content"],
                            new_content=new_b["content"],
                            old_reference=old_b["reference"],
                            detected_signals=["Renumbered provision"],
                        )
                    )
                    break

        # 3. Remaining deleted & added sections
        for old_b in unmatched_old:
            signals = self._extract_signals(
                old_b["reference"], old_b["content"], "",
                changed_dates, changed_thresholds, changed_definitions,
                changed_obligations, changed_penalties,
            )
            section_diffs.append(
                SectionDiff(
                    level=old_b["level"],
                    section_reference=old_b["reference"],
                    change_type="DELETED",
                    old_content=old_b["content"],
                    new_content="",
                    detected_signals=signals or ["Provision deleted"],
                )
            )

        for new_b in unmatched_new:
            signals = self._extract_signals(
                new_b["reference"], "", new_b["content"],
                changed_dates, changed_thresholds, changed_definitions,
                changed_obligations, changed_penalties,
            )
            section_diffs.append(
                SectionDiff(
                    level=new_b["level"],
                    section_reference=new_b["reference"],
                    change_type="ADDED",
                    old_content="",
                    new_content=new_b["content"],
                    detected_signals=signals or ["New provision added"],
                )
            )

        # 4. Effective date metadata diff
        changed_effective_dates: List[Dict[str, Any]] = []
        old_eff = old_meta.get("effective_date")
        new_eff = new_meta.get("effective_date")
        if new_eff and old_eff and old_eff != new_eff:
            changed_effective_dates.append({"old": old_eff, "new": new_eff})

        # 5. Line-by-line diff for side-by-side viewer
        line_diff = self._compute_line_diff(old_text, new_text)

        counts = {
            "added": sum(1 for d in section_diffs if d.change_type == "ADDED"),
            "deleted": sum(1 for d in section_diffs if d.change_type == "DELETED"),
            "modified": sum(1 for d in section_diffs if d.change_type == "MODIFIED"),
            "renumbered": sum(1 for d in section_diffs if d.change_type == "RENUMBERED"),
            "unchanged": sum(1 for d in section_diffs if d.change_type == "UNCHANGED"),
        }

        return ComparisonReport(
            document_code=document_code,
            old_version_number=old_version_number,
            new_version_number=new_version_number,
            summary_counts=counts,
            section_diffs=section_diffs,
            changed_dates=changed_dates,
            changed_effective_dates=changed_effective_dates,
            changed_monetary_thresholds=changed_thresholds,
            changed_definitions=changed_definitions,
            changed_obligations=changed_obligations,
            changed_penalties=changed_penalties,
            renumbered_provisions=renumbered,
            line_diff=line_diff,
        )

    @classmethod
    def _strip_heading(cls, content: str) -> str:
        lines = content.splitlines()
        return "\n".join(lines[1:]).strip() if len(lines) > 1 else content.strip()

    @classmethod
    def _extract_signals(
        cls,
        ref: str,
        old_text: str,
        new_text: str,
        changed_dates: List[Dict[str, Any]],
        changed_thresholds: List[Dict[str, Any]],
        changed_definitions: List[Dict[str, Any]],
        changed_obligations: List[Dict[str, Any]],
        changed_penalties: List[Dict[str, Any]],
    ) -> List[str]:
        signals: List[str] = []
        old_money = cls._MONEY_RE.findall(old_text)
        new_money = cls._MONEY_RE.findall(new_text)
        if old_money != new_money:
            signals.append("Monetary threshold/amount changed")
            changed_thresholds.append({"section": ref, "old": ", ".join(old_money), "new": ", ".join(new_money)})

        old_dates = cls._DATE_RE.findall(old_text)
        new_dates = cls._DATE_RE.findall(new_text)
        if old_dates != new_dates:
            signals.append("Date modified")
            changed_dates.append({"section": ref, "old": ", ".join(old_dates), "new": ", ".join(new_dates)})

        if cls._PENALTY_RE.search(old_text) or cls._PENALTY_RE.search(new_text):
            signals.append("Penalty provision affected")
            changed_penalties.append({"section": ref, "old": old_text, "new": new_text})

        if cls._OBLIGATION_RE.search(old_text) or cls._OBLIGATION_RE.search(new_text):
            signals.append("Compliance obligation affected")
            changed_obligations.append({"section": ref, "old": old_text, "new": new_text})

        if cls._DEFINITION_RE.search(old_text) or cls._DEFINITION_RE.search(new_text):
            signals.append("Definition affected")
            changed_definitions.append({"section": ref, "old": old_text, "new": new_text})

        return signals

    @staticmethod
    def _compute_line_diff(old_text: str, new_text: str) -> List[Dict[str, Any]]:
        old_lines = (old_text or "").splitlines()
        new_lines = (new_text or "").splitlines()
        sm = difflib.SequenceMatcher(None, old_lines, new_lines)
        entries: List[Dict[str, Any]] = []
        for tag, i1, i2, j1, j2 in sm.get_opcodes():
            if tag == "equal":
                for line in old_lines[i1:i2]:
                    entries.append({"type": "unchanged", "old_line": line, "new_line": line})
            elif tag == "delete":
                for line in old_lines[i1:i2]:
                    entries.append({"type": "deleted", "old_line": line, "new_line": ""})
            elif tag == "insert":
                for line in new_lines[j1:j2]:
                    entries.append({"type": "added", "old_line": "", "new_line": line})
            elif tag == "replace":
                old_chunk = old_lines[i1:i2]
                new_chunk = new_lines[j1:j2]
                max_len = max(len(old_chunk), len(new_chunk))
                for idx in range(max_len):
                    entries.append({
                        "type": "modified",
                        "old_line": old_chunk[idx] if idx < len(old_chunk) else "",
                        "new_line": new_chunk[idx] if idx < len(new_chunk) else "",
                    })
        return entries
