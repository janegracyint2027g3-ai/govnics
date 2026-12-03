"""
Semantic Change Detection layer for Regulatory Document Versioning.
Supports optional LLM classification (Gemini / OpenAI via env vars) with
strict source-evidence gating, plus deterministic fallback flagging
semantic_analysis_pending=True when LLM services are unavailable.
"""

from dataclasses import dataclass, asdict
from enum import Enum
import json
import logging
import os
import re
from typing import Dict, Any, List, Optional
import requests

from .version_comparator import ComparisonReport, SectionDiff

log = logging.getLogger("versioning.semantic_diff")


class SemanticCategory(str, Enum):
    ADMINISTRATIVE = "Administrative"
    EDITORIAL = "Editorial"
    CLARIFICATION = "Clarification"
    SUBSTANTIVE = "Substantive"
    AMENDMENT = "Amendment"
    REPEAL = "Repeal"
    SUPERSESSION = "Supersession"
    EFFECTIVE_DATE_MODIFICATION = "Effective-date modification"


@dataclass
class SemanticChange:
    section_reference: str
    change_category: str
    old_content: str
    new_content: str
    impact_description: str
    confidence_score: float
    source_evidence: str
    analysis_mode: str = "deterministic"
    semantic_analysis_pending: bool = True

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


class SemanticDiffAnalyzer:
    """Classifies regulatory changes by legal meaning and compliance obligation impact."""

    _REPEAL_EVIDENCE_RE = re.compile(r"\b(repeal(?:ed)?|rescind(?:ed)?|omitted)\b", re.IGNORECASE)
    _SUPERSEDE_EVIDENCE_RE = re.compile(r"\b(supersed(?:e|ed|ing|es)|in\s+supersession\s+of)\b", re.IGNORECASE)
    _AMEND_EVIDENCE_RE = re.compile(
        r"\b(amend(?:ed|ment)?|substitut(?:e|ed)|insert(?:ed)?|shall|must|fine|penalty|₹|Rs\.?|Crore|Lakh|%)\b",
        re.IGNORECASE,
    )

    def __init__(self, llm_enabled: Optional[bool] = None):
        self.gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()
        self.openai_key = os.environ.get("OPENAI_API_KEY", "").strip()
        if llm_enabled is None:
            self.llm_enabled = bool(
                (self.gemini_key and "your_" not in self.gemini_key)
                or (self.openai_key and "your_" not in self.openai_key)
            )
        else:
            self.llm_enabled = llm_enabled

    def analyze(self, report: ComparisonReport, source_url: str = "") -> List[SemanticChange]:
        changes: List[SemanticChange] = []

        # Effective date metadata change
        for eff in report.changed_effective_dates:
            changes.append(
                SemanticChange(
                    section_reference="Effective Date",
                    change_category=SemanticCategory.EFFECTIVE_DATE_MODIFICATION.value,
                    old_content=str(eff.get("old", "")),
                    new_content=str(eff.get("new", "")),
                    impact_description=f"Effective date modified from {eff.get('old')} to {eff.get('new')}.",
                    confidence_score=0.95,
                    source_evidence=f"Effective date metadata change ({source_url or report.document_code})",
                    analysis_mode="deterministic",
                    semantic_analysis_pending=not self.llm_enabled,
                )
            )

        for diff in report.section_diffs:
            if diff.change_type == "UNCHANGED":
                continue

            if self.llm_enabled:
                llm_res = self._try_llm_classify(diff, source_url)
                if llm_res is not None:
                    changes.append(llm_res)
                    continue

            changes.append(self._deterministic_classify(diff, source_url, pending=not self.llm_enabled))

        return changes

    def _deterministic_classify(self, diff: SectionDiff, source_url: str, pending: bool = True) -> SemanticChange:
        combined = f"{diff.old_content}\n{diff.new_content}"
        signals = diff.detected_signals or []

        if self._REPEAL_EVIDENCE_RE.search(diff.new_content) or diff.change_type == "DELETED":
            cat = SemanticCategory.REPEAL if self._REPEAL_EVIDENCE_RE.search(diff.new_content) else SemanticCategory.AMENDMENT
            evidence = self._extract_evidence(diff.new_content or diff.old_content, source_url)
            desc = "Provision repealed or deleted; compliance obligations under this section require legal review."
            conf = 0.88 if cat == SemanticCategory.REPEAL else 0.82
        elif self._SUPERSEDE_EVIDENCE_RE.search(diff.new_content):
            cat = SemanticCategory.SUPERSESSION
            evidence = self._extract_evidence(diff.new_content, source_url)
            desc = "Provision supersedes an earlier statutory directive."
            conf = 0.86
        elif diff.change_type == "RENUMBERED":
            cat = SemanticCategory.ADMINISTRATIVE
            evidence = f"Renumbered from {diff.old_reference} to {diff.section_reference}"
            desc = f"Provision renumbered ({diff.old_reference} -> {diff.section_reference}) without substantive text change."
            conf = 0.90
        elif any("Monetary" in s or "Penalty" in s or "Compliance obligation" in s for s in signals):
            cat = SemanticCategory.SUBSTANTIVE
            evidence = self._extract_evidence(diff.new_content or diff.old_content, source_url)
            desc = f"Substantive modification affecting obligations, penalties, or thresholds ({'; '.join(signals)})."
            conf = 0.84
        elif any("Date modified" in s for s in signals):
            cat = SemanticCategory.EFFECTIVE_DATE_MODIFICATION
            evidence = self._extract_evidence(diff.new_content, source_url)
            desc = "Date or compliance timeline modified within provision."
            conf = 0.80
        elif diff.change_type == "ADDED":
            cat = SemanticCategory.AMENDMENT
            evidence = self._extract_evidence(diff.new_content, source_url)
            desc = "New statutory provision added."
            conf = 0.82
        else:
            # Check if only minor wording/clarification
            if "clarif" in combined.lower() or "explanation" in combined.lower():
                cat = SemanticCategory.CLARIFICATION
                desc = "Clarificatory text update."
                conf = 0.75
            else:
                cat = SemanticCategory.EDITORIAL
                desc = "Textual modification without detected threshold/penalty signals."
                conf = 0.70
            evidence = self._extract_evidence(diff.new_content or diff.old_content, source_url)

        return SemanticChange(
            section_reference=diff.section_reference,
            change_category=cat.value,
            old_content=diff.old_content,
            new_content=diff.new_content,
            impact_description=desc,
            confidence_score=conf,
            source_evidence=evidence,
            analysis_mode="deterministic",
            semantic_analysis_pending=pending,
        )

    def _try_llm_classify(self, diff: SectionDiff, source_url: str) -> Optional[SemanticChange]:
        prompt = (
            "Classify the regulatory change below into one of: Administrative, Editorial, Clarification, "
            "Substantive, Amendment, Repeal, Supersession, Effective-date modification. "
            "Return strict JSON with keys: change_category, impact_description, confidence_score (0..1), source_evidence.\n"
            f"Section: {diff.section_reference}\nOld:\n{diff.old_content[:1200]}\nNew:\n{diff.new_content[:1200]}"
        )
        raw_json: Optional[Dict[str, Any]] = None
        try:
            if self.openai_key and "your_" not in self.openai_key:
                resp = requests.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {self.openai_key}", "Content-Type": "application/json"},
                    json={
                        "model": "gpt-4o-mini",
                        "messages": [{"role": "user", "content": prompt}],
                        "response_format": {"type": "json_object"},
                        "temperature": 0.0,
                    },
                    timeout=15,
                )
                if resp.status_code == 200:
                    raw_json = json.loads(resp.json()["choices"][0]["message"]["content"])
            elif self.gemini_key and "your_" not in self.gemini_key:
                resp = requests.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={self.gemini_key}",
                    json={"contents": [{"parts": [{"text": prompt}]}]},
                    timeout=15,
                )
                if resp.status_code == 200:
                    text_out = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
                    text_out = re.sub(r"^```json\s*|\s*```$", "", text_out.strip())
                    raw_json = json.loads(text_out)
        except Exception as exc:
            log.warning("LLM semantic diff fallback triggered: %s", exc)
            return None

        if not raw_json:
            return None

        proposed_cat = str(raw_json.get("change_category", SemanticCategory.EDITORIAL.value))
        evidence = str(raw_json.get("source_evidence") or "").strip()

        # Guardrail: Never allow an LLM to independently declare Repeal or Amendment without supporting source evidence
        if proposed_cat == SemanticCategory.REPEAL.value and not (
            self._REPEAL_EVIDENCE_RE.search(diff.new_content) or diff.change_type == "DELETED"
        ):
            return self._deterministic_classify(diff, source_url, pending=False)

        if proposed_cat in (SemanticCategory.AMENDMENT.value, SemanticCategory.SUPERSESSION.value) and not evidence:
            return self._deterministic_classify(diff, source_url, pending=False)

        valid_cats = {c.value for c in SemanticCategory}
        if proposed_cat not in valid_cats:
            proposed_cat = SemanticCategory.EDITORIAL.value

        return SemanticChange(
            section_reference=diff.section_reference,
            change_category=proposed_cat,
            old_content=diff.old_content,
            new_content=diff.new_content,
            impact_description=str(raw_json.get("impact_description") or "LLM-classified regulatory modification."),
            confidence_score=min(max(float(raw_json.get("confidence_score", 0.75)), 0.0), 1.0),
            source_evidence=evidence or self._extract_evidence(diff.new_content or diff.old_content, source_url),
            analysis_mode="llm",
            semantic_analysis_pending=False,
        )

    @staticmethod
    def _extract_evidence(text: str, source_url: str) -> str:
        snippet = " ".join((text or "").split())[:220]
        return f"{snippet} | Source: {source_url}" if source_url else snippet
