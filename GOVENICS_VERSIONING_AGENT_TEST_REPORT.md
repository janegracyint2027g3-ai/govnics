# GOVENICS GRC — Regulatory Document Versioning Agent Test Report

**Date:** 2026-12-01  
**Test Suite:** `compliance_platform/tests/test_versioning_agent.py` + `compliance_platform/tests/test_agents.py`  
**Build Check:** `npm run build` (`tsc -b && vite build`)

---

## 1. Automated Python Test Results

Command executed after final code edits:
```powershell
python -m pytest compliance_platform/tests -v
```

Result: **17 passed in 2.04s** (0 failed, 0 skipped).

| Test Function | Scenario Covered | Status |
|---|---|---|
| `test_content_extraction_agent_parses_provisions_and_penalties` | Existing Extraction Agent regression | PASSED |
| `test_content_nurturing_agent_synthesizes_assets` | Existing Nurturing Agent regression | PASSED |
| `test_01_first_time_ingestion` | First-time ingestion (`INITIAL`, `V1.0`, approved current) | PASSED |
| `test_02_identical_document_and_pub_date_only` | Identical content + new publication date -> no new version | PASSED |
| `test_03_formatting_only_change` | Whitespace/punctuation/page-marker changes -> `FORMATTING_ONLY` | PASSED |
| `test_04_minor_amendment_detection` | Minor amendment (`V1.1`) + `official_amendment_number` | PASSED |
| `test_05_major_amendment_detection` | Major revision (`V2.0`) | PASSED |
| `test_06_to_10_section_deleted_added_threshold_effective_date` | Section diff (`MODIFIED`, `DELETED`, `ADDED`), monetary thresholds, effective date | PASSED |
| `test_11_and_12_duplicate_url_and_identity_preservation` | Identity preserved across URL change (`matched_by_authority_and_document_number`) | PASSED |
| `test_13_version_history_retrieval` | Version history retrieval (`current_version`, `previous_version`) | PASSED |
| `test_14_approval_workflow_and_rbac` | RBAC enforcement + unapproved version never replaces current approved version | PASSED |
| `test_15_cms_synchronization_approved_only` | Approved-only WordPress CMS publishing (mocked `CMSAPIService`) | PASSED |
| `test_16_knowledge_graph_synchronization` | `HAS_VERSION`, `SUPERSEDES`, `AMENDS`, `AFFECTS`, `ISSUED_BY`, `APPLIES_TO`, `APPLIES_IN` | PASSED |
| `test_17_interrupted_job_recovery` | Checkpoint & resume after simulated network failure | PASSED |
| `test_18_concurrent_processing` | Concurrent multi-thread ingestion (`ThreadPoolExecutor`) | PASSED |
| `test_19_failed_source_download_logging` | Retry exhaustion & `FAILED` record in `regulatory_sync_history` | PASSED |
| `test_20_historical_version_integrity` | `ImmutableVersionError` on attempt to overwrite existing version | PASSED |

All tests used synthetic regulatory documents and isolated temporary SQLite/JSON stores (`tmp_path`), leaving production records untouched.

---

## 2. Production Build Verification

Command executed after final frontend edits:
```powershell
npm run build
```

Result: **Exit code 0** (`tsc -b && vite build` succeeded, `3089 modules transformed`, built in `3.86s`).
