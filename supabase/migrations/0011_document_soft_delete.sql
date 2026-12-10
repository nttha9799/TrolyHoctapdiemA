-- Migration 0011: Soft-delete Trash column for documents table

ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_documents_user_deleted
  ON public.documents (user_id, course_id, deleted_at);
