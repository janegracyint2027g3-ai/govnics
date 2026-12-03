-- GOVENICS GRC — Migration 005: Regulatory Document Versioning Schema
-- Adds persistent regulatory document identity, immutable version history,
-- section-level semantic changes, approval workflows, and sync history.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. regulatory_documents
CREATE TABLE IF NOT EXISTS public.regulatory_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_code TEXT NOT NULL UNIQUE,
  document_name TEXT NOT NULL,
  issuing_authority TEXT NOT NULL,
  jurisdiction TEXT NOT NULL DEFAULT 'India',
  state TEXT,
  document_type TEXT NOT NULL DEFAULT 'Acts',
  document_number TEXT,
  source_url TEXT,
  current_version_id UUID,
  lifecycle_status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (lifecycle_status IN ('ACTIVE', 'AMENDED', 'REPEALED', 'SUPERSEDED', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reg_docs_authority ON public.regulatory_documents(issuing_authority);
CREATE INDEX IF NOT EXISTS idx_reg_docs_jurisdiction ON public.regulatory_documents(jurisdiction, state);
CREATE INDEX IF NOT EXISTS idx_reg_docs_type ON public.regulatory_documents(document_type);
CREATE INDEX IF NOT EXISTS idx_reg_docs_lifecycle ON public.regulatory_documents(lifecycle_status);

-- 2. regulatory_document_versions (immutable historical records)
CREATE TABLE IF NOT EXISTS public.regulatory_document_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES public.regulatory_documents(id) ON DELETE RESTRICT,
  version_number TEXT NOT NULL,
  official_amendment_number TEXT,
  previous_version_id UUID REFERENCES public.regulatory_document_versions(id) ON DELETE RESTRICT,
  content_hash TEXT NOT NULL,
  extracted_text_hash TEXT NOT NULL,
  original_file_hash TEXT,
  original_file_reference TEXT,
  extracted_content_reference TEXT,
  publication_date DATE,
  effective_date DATE,
  detection_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  change_type TEXT NOT NULL DEFAULT 'INITIAL'
    CHECK (change_type IN (
      'INITIAL', 'IDENTICAL', 'FORMATTING_ONLY', 'METADATA_CHANGE',
      'MINOR_AMENDMENT', 'MAJOR_REVISION', 'CONSOLIDATED', 'REPEALED', 'SUPERSEDED'
    )),
  change_summary TEXT,
  approval_status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL'
    CHECK (approval_status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CORRECTION_REQUESTED')),
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_reg_doc_version_number UNIQUE (document_id, version_number),
  CONSTRAINT chk_current_must_be_approved CHECK (is_current = FALSE OR approval_status = 'APPROVED')
);

-- Enforce that at most ONE approved current version exists per document
CREATE UNIQUE INDEX IF NOT EXISTS uq_reg_doc_single_current
  ON public.regulatory_document_versions(document_id)
  WHERE is_current = TRUE;

CREATE INDEX IF NOT EXISTS idx_reg_ver_doc ON public.regulatory_document_versions(document_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reg_ver_approval ON public.regulatory_document_versions(approval_status);
CREATE INDEX IF NOT EXISTS idx_reg_ver_hash ON public.regulatory_document_versions(content_hash);

-- Add deferred FK from regulatory_documents.current_version_id -> regulatory_document_versions.id
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_reg_docs_current_version'
  ) THEN
    ALTER TABLE public.regulatory_documents
      ADD CONSTRAINT fk_reg_docs_current_version
      FOREIGN KEY (current_version_id)
      REFERENCES public.regulatory_document_versions(id)
      ON DELETE RESTRICT;
  END IF;
END $$;

-- 3. regulatory_version_changes
CREATE TABLE IF NOT EXISTS public.regulatory_version_changes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES public.regulatory_documents(id) ON DELETE RESTRICT,
  old_version_id UUID REFERENCES public.regulatory_document_versions(id) ON DELETE RESTRICT,
  new_version_id UUID NOT NULL REFERENCES public.regulatory_document_versions(id) ON DELETE RESTRICT,
  section_reference TEXT NOT NULL,
  change_category TEXT NOT NULL
    CHECK (change_category IN (
      'Administrative', 'Editorial', 'Clarification', 'Substantive',
      'Amendment', 'Repeal', 'Supersession', 'Effective-date modification'
    )),
  old_content TEXT,
  new_content TEXT,
  impact_description TEXT,
  confidence_score NUMERIC(4,3) NOT NULL DEFAULT 0.000,
  source_evidence TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reg_changes_doc ON public.regulatory_version_changes(document_id, new_version_id);
CREATE INDEX IF NOT EXISTS idx_reg_changes_cat ON public.regulatory_version_changes(change_category);

-- 4. regulatory_version_approvals
CREATE TABLE IF NOT EXISTS public.regulatory_version_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_version_id UUID NOT NULL REFERENCES public.regulatory_document_versions(id) ON DELETE RESTRICT,
  reviewer TEXT NOT NULL,
  approval_status TEXT NOT NULL
    CHECK (approval_status IN ('APPROVED', 'REJECTED', 'CORRECTION_REQUESTED')),
  comments TEXT,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reg_approvals_ver ON public.regulatory_version_approvals(document_version_id, reviewed_at DESC);

-- 5. regulatory_sync_history
CREATE TABLE IF NOT EXISTS public.regulatory_sync_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id TEXT NOT NULL,
  document_id UUID REFERENCES public.regulatory_documents(id) ON DELETE SET NULL,
  previous_hash TEXT,
  current_hash TEXT,
  sync_status TEXT NOT NULL CHECK (sync_status IN ('SUCCESS', 'NO_CHANGE', 'FAILED', 'RESUMED')),
  detected_changes INTEGER NOT NULL DEFAULT 0,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  error_details TEXT
);

CREATE INDEX IF NOT EXISTS idx_reg_sync_source ON public.regulatory_sync_history(source_id, processed_at DESC);
CREATE INDEX IF NOT EXISTS idx_reg_sync_doc ON public.regulatory_sync_history(document_id, processed_at DESC);

-- Immutability guard: prevent overwriting historical version content or deleting versions
CREATE OR REPLACE FUNCTION public.prevent_historical_version_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Historical regulatory document versions are immutable and cannot be deleted.';
  END IF;
  IF OLD.content_hash IS DISTINCT FROM NEW.content_hash
     OR OLD.extracted_text_hash IS DISTINCT FROM NEW.extracted_text_hash
     OR OLD.version_number IS DISTINCT FROM NEW.version_number THEN
    RAISE EXCEPTION 'Immutable version fields (version_number, content_hash, extracted_text_hash) cannot be overwritten.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_immutable_reg_versions ON public.regulatory_document_versions;
CREATE TRIGGER trg_immutable_reg_versions
  BEFORE UPDATE OR DELETE ON public.regulatory_document_versions
  FOR EACH ROW EXECUTE FUNCTION public.prevent_historical_version_mutation();

-- updated_at trigger on regulatory_documents (reuses public.set_updated_at from 001)
DROP TRIGGER IF EXISTS trg_reg_docs_updated_at ON public.regulatory_documents;
CREATE TRIGGER trg_reg_docs_updated_at
  BEFORE UPDATE ON public.regulatory_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Row Level Security
ALTER TABLE public.regulatory_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.regulatory_document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.regulatory_version_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.regulatory_version_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.regulatory_sync_history ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON TABLE
  public.regulatory_documents,
  public.regulatory_document_versions,
  public.regulatory_version_changes,
  public.regulatory_version_approvals,
  public.regulatory_sync_history
TO service_role;
