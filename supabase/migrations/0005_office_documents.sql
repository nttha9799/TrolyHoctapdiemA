-- Office Document Formats (Word, PowerPoint, Excel) + Linked Document Pairing
-- THA - Thietbi Hotro diemA

DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  SELECT c.conname INTO v_constraint_name
  FROM pg_constraint c
  JOIN pg_class t ON c.conrelid = t.oid
  JOIN pg_namespace n ON t.relnamespace = n.oid
  WHERE n.nspname = 'public'
    AND t.relname = 'documents'
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) LIKE '%file_type%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.documents DROP CONSTRAINT %I', v_constraint_name);
  END IF;
END $$;

ALTER TABLE public.documents
  ADD CONSTRAINT documents_file_type_check
  CHECK (file_type IN ('pdf', 'image', 'word', 'powerpoint', 'excel'));

ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS linked_document_id UUID REFERENCES public.documents(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_documents_linked
  ON public.documents (user_id, linked_document_id)
  WHERE linked_document_id IS NOT NULL;
