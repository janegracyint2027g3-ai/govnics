# GOVENICS GRC — Regulatory Document Versioning Agent Audit

**Date:** 2026-12-01  
**Workspace:** `c:\Users\janeg\Downloads\govnics-main\govnics-main`

---

## 1. Existing Architecture

The GOVENICS Compliance Content Platform is a hybrid architecture consisting of:

1. **Python Multi-Agent Compliance Pipeline (`compliance_platform/`)**:
   - `config.py`: Central configuration loading `.env.local` and `.env`, WordPress REST API credentials (`WORDPRESS_API_URL`, `WORDPRESS_USERNAME`, `WORDPRESS_APP_PASSWORD`), output directories (`reports/`, `schemas/`, `data/`), `GOVENICS_OFFERINGS` (12), and `GOVENICS_INDUSTRIES` (15).
   - `source_registry/registry.py`: Approved Central and State government sources (`APPROVED_SOURCES`, `get_active_sources()`), covering MoLE, CPCB, MCA, MeitY, DGFT, SEBI, RBI, FSSAI, and Maharashtra Labour Department.
   - `agents/content_extraction_agent.py`: `ContentExtractionAgent` parses URLs, raw text, and local files into `ExtractedContentRecord` with `content_id`, `fingerprint`, `provisions` (`StatutoryProvision`), `penalties_summary`, `statutory_forms`, and taxonomy tags.
   - `agents/content_nurturing_agent.py`: `ContentNurturingAgent` transforms extracted records into `NurturedContentAsset` (HTML articles, checklists, FAQs, SEO metadata, LinkedIn snippets) and optionally publishes to WordPress.
   - `orchestrator/pipeline.py`: `CompliancePipelineOrchestrator` coordinates 9 stages (`Source Discovery` → `Document Extraction` → `Metadata Classification` → `Source Verification` → `Duplicate Detection` → `CMS Publishing` → `Knowledge Graph Builder` → `Enterprise Search Indexer` → `Monitoring & Synchronization`).
   - `integrations/cms_api_service.py`: `CMSAPIService` integrates with WordPress REST API v2 (`/wp-json/wp/v2`) using Basic Auth, providing `health_check`, `find_post_by_source_id`, `create_or_update_compliance_record`, `ensure_category`, and `ensure_tag`.

2. **Node.js / Vercel Serverless API Gateway (`api/`)**:
   - `api/index.js`: Single-entry serverless router enforcing security headers and dispatching `/api/*` routes.
   - `api/_lib/supabase.js`: Server-side Supabase PostgreSQL client (`getSupabaseAdmin()`).
   - `api/_lib/redis.js`: Upstash Redis client for caching, rate limiting, and job state.
   - `api/_lib/auth.js` & `api/_lib/jwt.js`: JWT authentication, session management, and rate limiting.
   - `api/_lib/regulatory/`: Existing regulatory JS services including `changeDetectionAgent.js` (basic field-level diffing), `extractionJobManager.js` (job lifecycle & retry scaffolding), `monitoringService.js` (source registry and update approval staging), and `canonicalSchema.js`.

3. **Database & Storage (`supabase/migrations/`)**:
   - Migrations `001_initial_grc_schema.sql` through `004_linkedin_outreach_queue.sql` manage GRC leads, sessions, assessments, sync outbox (`sync_jobs`), and LinkedIn outreach queue.
   - Local JSON/file artifacts are persisted in `compliance_platform/reports/` (including `knowledge_graph.json`, `cms_content_mapping.json`, `extracted_compliance_content.json`, `synchronization_report.json`, `workflow_pipeline_map.json`).

4. **Frontend (`src/`)**:
   - React + TypeScript + Vite + Tailwind CSS + Lucide icons + Recharts.
   - GRC admin pages under `src/pages/grc/` (including `RegulatoryMonitoringPage.tsx`, `AuditTrailPage.tsx`, etc.) routed via `src/App.tsx` and linked in `src/components/layout/Header.tsx`.

---

## 2. Existing Document Storage Mechanism

- **Extracted Records**: Persisted as JSON files in `compliance_platform/reports/extracted_content/EXT-*.json` and aggregated in `compliance_platform/reports/extracted_compliance_content.json`.
- **Nurtured Assets**: Persisted in `compliance_platform/reports/nurtured_content/NURT-*.json`.
- **CMS State**: WordPress posts mapped in `compliance_platform/reports/cms_content_mapping.json`.
- **Knowledge Graph**: Stored as JSON in `compliance_platform/reports/knowledge_graph.json` (currently v3.5.0 with 134 nodes and 258 edges).
- **Relational DB**: Supabase PostgreSQL is active in `.env` (`Project_URL`, `Secret_key`, `Publishable_key`), though no tables currently store regulatory document versions, diffs, approvals, or sync history.

---

## 3. Existing Document Identifiers

- **Orchestrator (`pipeline.py`)**: Uses structured `document_id` codes such as `ACT-IND-LABOUR-1948`, `ACT-IND-ENV-1986`, `ACT-IND-DPDP-2023`, `REG-SEBI-LODR-BRSR-2023`, `ACT-MH-SHOPS-2017`, etc., alongside `title`, `issuing_authority`, `government_level`, `jurisdiction`, `document_type`, `source_url`, `publication_date`, `effective_date`, and a truncated 16-char `content_hash`.
- **Extraction Agent (`content_extraction_agent.py`)**: Generates `EXT-<PREFIX>-<8-char-sha256>` as `content_id` and a `fingerprint` field.
- **Gap**: `document_id` is not backed by a persistent multi-identifier resolution index, so URL changes or slightly different titles can cause identity drift; `content_hash` in `pipeline.py` is truncated to 16 chars and only covers raw `extracted_text` without normalization or original file hashing.

---

## 4. Existing Agent Integration Points

1. **`CompliancePipelineOrchestrator` (`compliance_platform/orchestrator/pipeline.py`)**:
   - `run_agent_duplicate_detection()` currently only deduplicates by `document_id` in memory. This is the natural hook to invoke the **Versioning Agent** (`VersionDetector` + `ContentFingerprint` + `VersionComparator` + `SemanticDiff` + `VersionImpactAnalyzer`).
   - `run_agent_cms_publishing()` calls `CMSAPIService.create_or_update_compliance_record()`. Must be gated on `approval_status == 'APPROVED'` and extended to preserve previous version references and amendment summaries.
   - `run_agent_knowledge_graph_builder()` builds `knowledge_graph.json`. Must be extended with `HAS_VERSION`, `SUPERSEDES`, `AMENDS`, `AFFECTS`, `ISSUED_BY`, `APPLIES_TO`, `APPLIES_IN` relationships while preserving historical version nodes/edges.
2. **`CMSAPIService` (`compliance_platform/integrations/cms_api_service.py`)**:
   - Reused directly for WordPress REST API v2 authentication, post lookup (`find_post_by_source_id`), category/tag management, and post creation/update.
3. **`ExtractionJobManager` (`api/_lib/regulatory/extractionJobManager.js`) & Python Scheduler**:
   - Existing job lifecycle (`PENDING` → `RUNNING` → `COMPLETED` / `FAILED`) and retry pattern can be extended to trigger and track versioning runs.

---

## 5. Database Compatibility Assessment

- **Existing Infrastructure**: Supabase PostgreSQL (`supabase/migrations/001`–`004`) + Upstash Redis + local SQLite/JSON fallback for offline/test execution.
- **Missing Tables**: None of the 5 required regulatory versioning tables exist in `supabase/migrations/`:
  1. `regulatory_documents`
  2. `regulatory_document_versions`
  3. `regulatory_version_changes`
  4. `regulatory_version_approvals`
  5. `regulatory_sync_history`
- **Compatibility**: Adding `supabase/migrations/005_regulatory_versioning_schema.sql` using `gen_random_uuid()`, `TIMESTAMPTZ`, `JSONB`, `public.set_updated_at()` trigger (from `001_initial_grc_schema.sql`), RLS policies, and a partial unique index `WHERE is_current = TRUE` on `regulatory_document_versions(document_id)` is 100% compatible with the existing Supabase schema.
- **No New DB Engines Needed**: Reuse Supabase PostgreSQL for production and Python's built-in `sqlite3` (plus JSON state export for the serverless API fallback) for local/test isolation without introducing any external database dependency.

---

## 6. Required New Modules

### Python (`compliance_platform/versioning/`)
- `__init__.py`
- `content_fingerprint.py`: SHA-256 hashing for original files, extracted text, and legally-preserving normalized content.
- `version_detector.py`: Multi-identifier document resolution + version classification (`INITIAL`, `IDENTICAL`, `FORMATTING_ONLY`, `METADATA_CHANGE`, `MINOR_AMENDMENT`, `MAJOR_REVISION`, `CONSOLIDATED`, `REPEALED`, `SUPERSEDED`) and configurable `V1.0` / `V1.1` / `V2.0` numbering.
- `version_comparator.py`: Structured diffing across Document, Chapter, Section, Clause, and Schedule/Annexure levels, extracting dates, monetary thresholds, definitions, obligations, penalties, effective dates, and renumbered provisions; outputs JSON and human-readable Markdown/text reports.
- `semantic_diff.py`: LLM-assisted semantic classification (`Administrative`, `Editorial`, `Clarification`, `Substantive`, `Amendment`, `Repeal`, `Supersession`, `Effective-date modification`) with deterministic fallback (`semantic_analysis_pending = True`) when LLM keys (`GEMINI_API_KEY` / `OPENAI_API_KEY`) are unavailable, and strict evidence-gating against unverified repeal/amendment claims.
- `version_repository.py`: Dual-capable persistence (SQLite local/test store + optional Supabase PostgREST sync) enforcing immutable historical versions, single approved current version per document, and `regulatory_sync_history`.
- `version_impact_analyzer.py`: Maps changed sections/provisions to Knowledge Graph `Compliance_Obligation`, `Govenics_Offering`, and `Applicable_Industry` nodes, flags outdated mappings for review, and updates the Knowledge Graph non-destructively.
- `version_audit.py`: Immutable audit trail logger, RBAC permission enforcement (`viewer`, `reviewer`, `admin`), checksum verification, and input validation.
- `versioning_agent.py`: Main orchestrator & automated scheduler supporting single-document, batch, incremental sync, retry, and checkpoint/resume.
- `versioning_api.py`: Clean Python service/API facade + CLI for programmatic and HTTP integration.

### Database, Node API & Frontend
- `supabase/migrations/005_regulatory_versioning_schema.sql`
- `api/_handlers/versioning/index.js` + route registration in `api/index.js` (`/api/versioning/*`)
- `src/pages/grc/RegulatoryVersionIntelligencePage.tsx` + route `/grc/version-intelligence` in `src/App.tsx` and nav item in `src/components/layout/Header.tsx`.

---

## 7. Implementation Plan

1. **Phase 2**: Implement `compliance_platform/versioning/` core modules (`content_fingerprint`, `version_detector`, `version_comparator`, `semantic_diff`, `version_audit`, `version_repository`, `version_impact_analyzer`, `versioning_agent`, `versioning_api`).
2. **Phase 3**: Create `supabase/migrations/005_regulatory_versioning_schema.sql` and verify SQLite/Supabase repository parity.
3. **Phase 4–6**: Integrate with Knowledge Graph (`knowledge_graph.json`), `CMSAPIService` (`cms_api_service.py`), and `CompliancePipelineOrchestrator` (`pipeline.py`) + scheduled/batch runner.
4. **Phase 7–8**: Expose `/api/versioning/*` in `api/index.js` with RBAC and build the `Regulatory Version Intelligence` dashboard in `src/pages/grc/RegulatoryVersionIntelligencePage.tsx`.
5. **Phase 9–10**: Write and run 20+ automated tests in `compliance_platform/tests/test_versioning_agent.py`, run existing regression tests and `npm run build`, and produce final reports.
