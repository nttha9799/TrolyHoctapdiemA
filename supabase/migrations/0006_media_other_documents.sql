-- Migration 0006: Expand documents.file_type to support video, audio, text, and archive files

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
      'archive'
    )
  );
