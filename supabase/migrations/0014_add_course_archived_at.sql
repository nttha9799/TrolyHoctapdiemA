ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_courses_user_archived_at
  ON public.courses (user_id, archived_at);
