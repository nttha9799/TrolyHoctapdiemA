-- Migration 0007: Support external Web Links (with optional YouTube embed) in documents table

ALTER TABLE public.documents
  DROP CONSTRAINT IF EXISTS documents_file_type_check;

ALTER TABLE public.documents
  ADD CONSTRAINT documents_file_type_check
  CHECK (
    file_type IN (
      'pdf',
      'image',
      'word',
      'powerpoint',
      'excel',
      'video',
      'audio',
      'text',
      'archive',
      'link'
    )
  );

ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS external_url TEXT;

ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS link_tag TEXT;
