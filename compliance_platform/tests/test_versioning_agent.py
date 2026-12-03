"""
Automated test suite for GOVENICS Regulatory Document Versioning Agent.
Covers all 20 required scenarios using isolated synthetic regulatory documents
and temporary SQLite/JSON stores (never modifying production records).
"""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sys
from unittest.mock import MagicMock

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from versioning import (
    VersioningAgent,
    VersioningAPI,
    VersionRepository,
    VersionImpactAnalyzer,
    VersionAuditLogger,
    SemanticDiffAnalyzer,
    VersionChangeType,
    PermissionError as VersioningPermissionError,
)
from versioning.version_repository import ImmutableVersionError
from integrations.cms_api_service import CMSAPIService


SYNTH_V1_TEXT = """
THE SYNTHETIC INDUSTRIAL SAFETY ACT, 2020
Ministry of Labour & Employment

Section 4 - Safety Officer Appointment
Every factory employing 500 or more workers shall appoint a qualified Safety Officer.

Section 8 - Monetary Penalty for Contravention
Whoever contravenes Section 4 shall be punishable with fine of ₹5,000 for each offence.

Section 12 - Annual Compliance Return
Every occupier shall submit Form S-1 annually before 31-03-2025.
""".strip()


def _make_agent(tmp_path: Path, cms_mock=None) -> VersioningAgent:
    repo = VersionRepository(db_path=tmp_path / "test_versioning.db", sync_to_supabase=False)
    impact = VersionImpactAnalyzer(kg_path=tmp_path / "test_kg.json")
    audit = VersionAuditLogger(audit_log_path=tmp_path / "test_audit.jsonl")
    semantic = SemanticDiffAnalyzer(llm_enabled=False)
    return VersioningAgent(
        repository=repo,
        impact_analyzer=impact,
        audit_logger=audit,
        semantic_analyzer=semantic,
        cms_service=cms_mock,
        checkpoint_path=tmp_path / "test_ckpt.json",
    )


def _base_doc(**overrides):
    doc = {
        "document_code": "SYNTH-ACT-2020",
        "title": "The Synthetic Industrial Safety Act, 2020",
        "issuing_authority": "Ministry of Labour & Employment",
        "jurisdiction": "India",
        "government_level": "Central",
        "document_type": "Acts",
        "document_number": "Act No. 12 of 2020",
        "source_url": "https://labour.gov.in/synthetic-safety-act-2020",
        "publication_date": "2020-05-01",
        "effective_date": "2020-07-01",
        "extracted_text": SYNTH_V1_TEXT,
    }
    doc.update(overrides)
    return doc


def test_01_first_time_ingestion(tmp_path):
    agent = _make_agent(tmp_path)
    res = agent.process_document(_base_doc(), auto_approve=True)
    assert res["detection"]["is_new_document"] is True
    assert res["detection"]["change_type"] == VersionChangeType.INITIAL.value
    assert res["version"]["version_number"] == "V1.0"
    assert res["version"]["approval_status"] == "APPROVED"
    assert res["version"]["is_current"] == 1


def test_02_identical_document_and_pub_date_only(tmp_path):
    agent = _make_agent(tmp_path)
    agent.process_document(_base_doc(), auto_approve=True)
    res2 = agent.process_document(_base_doc(publication_date="2026-01-15"))
    assert res2["detection"]["is_new_version"] is False
    assert res2["detection"]["change_type"] == VersionChangeType.IDENTICAL.value
    assert len(agent.repo.get_versions(res2["document"]["id"])) == 1


def test_03_formatting_only_change(tmp_path):
    agent = _make_agent(tmp_path)
    agent.process_document(_base_doc(), auto_approve=True)
    formatted_text = SYNTH_V1_TEXT.replace("  ", " ").replace("-", "\u2013") + "\n\n--- Page 1 of 2 ---\n"
    res2 = agent.process_document(_base_doc(extracted_text=formatted_text))
    assert res2["detection"]["is_new_version"] is False
    assert res2["detection"]["change_type"] == VersionChangeType.FORMATTING_ONLY.value


def test_04_minor_amendment_detection(tmp_path):
    agent = _make_agent(tmp_path)
    agent.process_document(_base_doc(), auto_approve=True)
    minor_text = SYNTH_V1_TEXT.replace("₹5,000", "₹15,000")
    res2 = agent.process_document(
        _base_doc(extracted_text=minor_text, official_amendment_number="G.S.R. 45(E)")
    )
    assert res2["detection"]["is_new_version"] is True
    assert res2["detection"]["change_type"] == VersionChangeType.MINOR_AMENDMENT.value
    assert res2["version"]["version_number"] == "V1.1"
    assert res2["version"]["official_amendment_number"] == "G.S.R. 45(E)"


def test_05_major_amendment_detection(tmp_path):
    agent = _make_agent(tmp_path)
    agent.process_document(_base_doc(), auto_approve=True)
    major_text = """
THE SYNTHETIC INDUSTRIAL SAFETY ACT, 2020 (OVERHAUL)
Ministry of Labour & Employment

Section 4 - Chief Safety Director
Every establishment with 100 or more workers must appoint a Chief Safety Director.

Section 9 - Digital Incident Reporting
All workplace accidents must be reported within 6 hours to the portal.

Section 15 - Enhanced Penalties
Contravention carries fine of ₹2,50,000 and imprisonment up to 2 years.
""".strip()
    res2 = agent.process_document(_base_doc(extracted_text=major_text))
    assert res2["detection"]["change_type"] == VersionChangeType.MAJOR_REVISION.value
    assert res2["version"]["version_number"] == "V2.0"


def test_06_to_10_section_deleted_added_threshold_effective_date(tmp_path):
    agent = _make_agent(tmp_path)
    agent.process_document(_base_doc(), auto_approve=True)
    updated_text = """
THE SYNTHETIC INDUSTRIAL SAFETY ACT, 2020
Ministry of Labour & Employment

Section 4 - Safety Officer Appointment
Every factory employing 500 or more workers shall appoint a qualified Safety Officer.

Section 8 - Monetary Penalty for Contravention
Whoever contravenes Section 4 shall be punishable with fine of ₹50,000 for each offence.

Section 14 - Mandatory Safety Audit
Annual third-party safety audit is mandatory for all hazardous units.
""".strip()
    res2 = agent.process_document(_base_doc(extracted_text=updated_text, effective_date="2026-04-01"))
    report = res2["comparison_report"]
    diffs = {d["section_reference"]: d["change_type"] for d in report["section_diffs"]}
    assert diffs["Section 8"] == "MODIFIED"
    assert diffs["Section 12"] == "DELETED"
    assert diffs["Section 14"] == "ADDED"
    assert len(report["changed_monetary_thresholds"]) >= 1
    assert report["changed_effective_dates"] == [{"old": "2020-07-01", "new": "2026-04-01"}]


def test_11_and_12_duplicate_url_and_identity_preservation(tmp_path):
    agent = _make_agent(tmp_path)
    r1 = agent.process_document(_base_doc(), auto_approve=True)
    # Same authority + document_number + title, but DIFFERENT URL and no document_code
    moved = _base_doc(source_url="https://egazette.gov.in/archived/safety-act-2020")
    moved.pop("document_code")
    r2 = agent.process_document(moved)
    assert r2["document"]["id"] == r1["document"]["id"]
    assert r2["detection"]["identity_match_reason"] == "matched_by_authority_and_document_number"
    assert r2["detection"]["is_new_version"] is False


def test_13_version_history_retrieval(tmp_path):
    agent = _make_agent(tmp_path)
    api = VersioningAPI(agent=agent)
    agent.process_document(_base_doc(), auto_approve=True)
    agent.process_document(_base_doc(extracted_text=SYNTH_V1_TEXT.replace("₹5,000", "₹10,000")), auto_approve=True)
    docs = api.list_documents_with_versions()
    assert len(docs) == 1
    assert len(docs[0]["versions"]) == 2
    assert docs[0]["current_version"]["version_number"] == "V1.1"
    assert docs[0]["previous_version"]["version_number"] == "V1.0"


def test_14_approval_workflow_and_rbac(tmp_path):
    agent = _make_agent(tmp_path)
    r1 = agent.process_document(_base_doc(), auto_approve=True)
    r2 = agent.process_document(_base_doc(extracted_text=SYNTH_V1_TEXT.replace("₹5,000", "₹25,000")), auto_approve=False)

    # Unapproved V1.1 must NOT replace approved V1.0
    current = agent.repo.get_current_approved_version(r1["document"]["id"])
    assert current["version_number"] == "V1.0"

    # Viewer cannot approve
    with pytest.raises(VersioningPermissionError):
        agent.approve_version(r2["version"]["id"], reviewer="viewer-user", role="viewer")

    # Reviewer approves -> V1.1 becomes current
    approved = agent.approve_version(r2["version"]["id"], reviewer="legal-counsel", role="reviewer", publish_to_cms=False)
    assert approved["version"]["is_current"] == 1
    assert agent.repo.get_current_approved_version(r1["document"]["id"])["version_number"] == "V1.1"


def test_15_cms_synchronization_approved_only(tmp_path):
    cms_mock = MagicMock(spec=CMSAPIService)
    cms_mock.publish_versioned_record.return_value = {"success": True, "action": "updated", "wp_id": 42}
    agent = _make_agent(tmp_path, cms_mock=cms_mock)

    r1 = agent.process_document(_base_doc(), auto_approve=True, publish_to_cms=True)
    assert r1["cms_result"]["wp_id"] == 42

    # Direct CMS guard against unapproved version
    real_cms = CMSAPIService()
    blocked = real_cms.publish_versioned_record(r1["document"], {"approval_status": "PENDING_APPROVAL", "version_number": "V1.1"})
    assert blocked["success"] is False
    assert blocked["status_code"] == 403


def test_16_knowledge_graph_synchronization(tmp_path):
    agent = _make_agent(tmp_path)
    r1 = agent.process_document(_base_doc(), auto_approve=True)
    r2 = agent.process_document(_base_doc(extracted_text=SYNTH_V1_TEXT.replace("₹5,000", "₹30,000")), auto_approve=True)

    kg = agent.impact._load_kg()
    rels = {(e["source"], e["target"], e["relation"]) for e in kg["edges"]}
    doc_node = f"ACT_{r1['document']['document_code']}"
    v1_node = f"VER_{r1['document']['document_code']}_V1.0"
    v2_node = f"VER_{r1['document']['document_code']}_V1.1"

    assert (doc_node, v1_node, "HAS_VERSION") in rels
    assert (doc_node, v2_node, "HAS_VERSION") in rels
    assert (v2_node, v1_node, "SUPERSEDES") in rels
    assert any(r[2] == "AMENDS" for r in rels)
    assert any(r[2] == "AFFECTS" for r in rels)
    assert any(r[2] == "ISSUED_BY" for r in rels)
    assert any(r[2] == "APPLIES_TO" for r in rels)
    assert any(r[2] == "APPLIES_IN" for r in rels)


def test_17_interrupted_job_recovery(tmp_path):
    agent = _make_agent(tmp_path)
    docs = [
        _base_doc(document_code="DOC-A", title="Act A"),
        _base_doc(document_code="DOC-B", title="Act B"),
    ]
    calls = {"count": 0}

    def flaky_fetcher(d):
        calls["count"] += 1
        if d["document_code"] == "DOC-B" and calls["count"] <= 2:
            raise RuntimeError("Simulated network interruption")
        return d

    first_run = agent.run_batch(docs, max_retries=0, resume=True, fetcher=flaky_fetcher)
    assert first_run["processed_count"] == 1
    assert first_run["failed_count"] == 1

    # Resume skips DOC-A and processes DOC-B
    second_run = agent.run_batch(docs, max_retries=1, resume=True)
    assert second_run["resumed_skipped_count"] == 1
    assert second_run["processed_count"] == 1
    assert second_run["failed_count"] == 0


def test_18_concurrent_processing(tmp_path):
    agent = _make_agent(tmp_path)
    docs = [
        _base_doc(document_code=f"CONC-{i}", document_number=f"No-{i}", title=f"Concurrent Act {i}", source_url=f"https://labour.gov.in/act-{i}")
        for i in range(6)
    ]
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda d: agent.process_document(d, auto_approve=True), docs))
    assert len(results) == 6
    assert len(agent.repo.list_documents()) == 6


def test_19_failed_source_download_logging(tmp_path):
    agent = _make_agent(tmp_path)

    def failing_fetcher(_doc):
        raise ConnectionError("404 Government Portal Unavailable")

    res = agent.run_batch([_base_doc()], max_retries=1, resume=False, fetcher=failing_fetcher)
    assert res["failed_count"] == 1
    syncs = agent.repo.list_sync_history()
    assert any(s["sync_status"] == "FAILED" and "404" in (s["error_details"] or "") for s in syncs)


def test_20_historical_version_integrity(tmp_path):
    agent = _make_agent(tmp_path)
    r1 = agent.process_document(_base_doc(), auto_approve=True)
    with pytest.raises(ImmutableVersionError):
        agent.repo.create_version({
            "document_id": r1["document"]["id"],
            "version_number": "V1.0",
            "content_hash": "tampered",
            "extracted_text_hash": "tampered",
        })
