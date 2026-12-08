-- StudyOS Initial PostgreSQL Schema (Supabase)
-- Includes all 17 core tables, Q7 extensions, indexes, updated_at triggers, and strict RLS policies.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. User Settings & Preferences (Google Drive & AI configuration)
CREATE TABLE IF NOT EXISTS user_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT,
  theme TEXT DEFAULT 'system' CHECK (theme IN ('light', 'dark', 'system')),
  ai_model TEXT DEFAULT 'gemini-2.5-flash',
  encrypted_gemini_key TEXT,
  encrypted_google_refresh_token TEXT,
  google_drive_folder_id TEXT,
  push_enabled BOOLEAN DEFAULT false,
  prep_reminder_time TIME DEFAULT '18:00:00',
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Push Subscriptions (Web Push VAPID for Laptop & iPad Mini 7)
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  device_label TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Semesters
CREATE TABLE IF NOT EXISTS semesters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_active BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 4. Courses
CREATE TABLE IF NOT EXISTS courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  semester_id UUID NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
  code TEXT,
  name TEXT NOT NULL,
  credits SMALLINT DEFAULT 3,
  category TEXT NOT NULL CHECK (category IN ('general', 'foundation', 'major', 'elective', 'other')),
  color_token TEXT NOT NULL DEFAULT 'lavender',
  emoji TEXT DEFAULT '📘',
  instructor_name TEXT,
  target_grade TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 5. Chapters
CREATE TABLE IF NOT EXISTS chapters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  order_index INT NOT NULL DEFAULT 0,
  status TEXT DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'completed')),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 6. Class Schedules
CREATE TABLE IF NOT EXISTS class_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  session_type TEXT NOT NULL CHECK (session_type IN ('lecture', 'lab', 'seminar')),
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  room TEXT,
  instructor TEXT,
  start_week SMALLINT NOT NULL DEFAULT 1,
  end_week SMALLINT NOT NULL DEFAULT 15,
  week_parity TEXT DEFAULT 'all' CHECK (week_parity IN ('all', 'odd', 'even')),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 7. Schedule Exceptions (Cancelled / Rescheduled / Room Changed)
CREATE TABLE IF NOT EXISTS schedule_exceptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  schedule_id UUID NOT NULL REFERENCES class_schedules(id) ON DELETE CASCADE,
  exception_date DATE NOT NULL,
  exception_type TEXT NOT NULL CHECK (exception_type IN ('cancelled', 'rescheduled', 'room_changed')),
  new_date DATE,
  new_start_time TIME,
  new_end_time TIME,
  new_room TEXT,
  note TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 8. Prep Checklists
CREATE TABLE IF NOT EXISTS prep_checklists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  target_date DATE NOT NULL,
  items JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(user_id, course_id, target_date)
);

-- 9. Documents (Metadata in Supabase, Binary in Google Drive)
CREATE TABLE IF NOT EXISTS documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES chapters(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  file_type TEXT NOT NULL CHECK (file_type IN ('pdf', 'image')),
  mime_type TEXT NOT NULL,
  drive_file_id TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL,
  page_count INT,
  last_read_page INT DEFAULT 1,
  is_snapshot BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 10. PDF Annotations (Highlights & Pins)
CREATE TABLE IF NOT EXISTS pdf_annotations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  page_number INT NOT NULL,
  annotation_type TEXT NOT NULL CHECK (annotation_type IN ('highlight', 'pin')),
  color TEXT NOT NULL DEFAULT 'yellow',
  selected_text TEXT,
  note_content TEXT,
  position_data JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 11. Rich-Text Notes (TipTap + KaTeX + Code)
CREATE TABLE IF NOT EXISTS notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES chapters(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  content_json JSONB NOT NULL DEFAULT '{}',
  content_text TEXT,
  updated_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 12. Apple Pencil Canvas Boards (Excalidraw JSON)
CREATE TABLE IF NOT EXISTS canvas_boards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES chapters(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  scene_json JSONB NOT NULL DEFAULT '{"elements": [], "appState": {}}',
  updated_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 13. Clarify Items (Academic Issue Tracker)
CREATE TABLE IF NOT EXISTS clarify_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES chapters(id) ON DELETE SET NULL,
  document_id UUID REFERENCES documents(id) ON DELETE SET NULL,
  page_number INT,
  snapshot_drive_file_id TEXT,
  title TEXT NOT NULL,
  detail_markdown TEXT,
  priority TEXT DEFAULT 'normal' CHECK (priority IN ('normal', 'urgent')),
  status TEXT DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  resolution_note TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

-- 14. Ebbinghaus Spaced Repetition Review Schedules
CREATE TABLE IF NOT EXISTS review_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  chapter_id UUID NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  stage_index SMALLINT DEFAULT 0,
  next_review_date DATE NOT NULL,
  last_reviewed_at TIMESTAMPTZ,
  is_mastered BOOLEAN DEFAULT false,
  UNIQUE(user_id, chapter_id)
);

-- 15. Study Guides
CREATE TABLE IF NOT EXISTS study_guides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES chapters(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  outline_json JSONB NOT NULL DEFAULT '[]',
  source TEXT DEFAULT 'manual' CHECK (source IN ('manual', 'ai_api', 'ai_bridge')),
  updated_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 16. Question Bank
CREATE TABLE IF NOT EXISTS questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES chapters(id) ON DELETE SET NULL,
  question_type TEXT NOT NULL CHECK (question_type IN ('single_choice', 'multi_choice', 'true_false')),
  difficulty TEXT DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  prompt_md TEXT NOT NULL,
  options JSONB NOT NULL,
  correct_option_ids TEXT[] NOT NULL,
  explanation_md TEXT,
  source_page TEXT,
  wrong_count INT DEFAULT 0,
  consecutive_correct INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 17. Exam Sessions
CREATE TABLE IF NOT EXISTS exam_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('exam', 'practice')),
  chapter_ids UUID[] NOT NULL DEFAULT '{}',
  duration_minutes INT,
  started_at TIMESTAMPTZ DEFAULT now(),
  expires_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  tab_switch_count INT DEFAULT 0,
  total_questions INT NOT NULL,
  correct_count INT DEFAULT 0,
  score_10 NUMERIC(4,2),
  question_order JSONB DEFAULT '[]',
  chapter_breakdown JSONB DEFAULT '{}',
  answers_json JSONB DEFAULT '[]'
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_courses_semester ON courses(user_id, semester_id);
CREATE INDEX IF NOT EXISTS idx_chapters_course ON chapters(course_id, order_index);
CREATE INDEX IF NOT EXISTS idx_documents_course ON documents(user_id, course_id);
CREATE INDEX IF NOT EXISTS idx_documents_non_snapshot ON documents(user_id, course_id) WHERE is_snapshot = false;
CREATE INDEX IF NOT EXISTS idx_clarify_status ON clarify_items(user_id, status, course_id);
CREATE INDEX IF NOT EXISTS idx_review_due ON review_schedules(user_id, next_review_date) WHERE is_mastered = false;
CREATE INDEX IF NOT EXISTS idx_questions_bank ON questions(user_id, course_id, chapter_id);
CREATE INDEX IF NOT EXISTS idx_questions_mistakes ON questions(user_id, course_id) WHERE wrong_count > 0 AND consecutive_correct < 2;

-- updated_at Triggers
DROP TRIGGER IF EXISTS trg_user_settings_updated_at ON user_settings;
CREATE TRIGGER trg_user_settings_updated_at
  BEFORE UPDATE ON user_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_documents_updated_at ON documents;
CREATE TRIGGER trg_documents_updated_at
  BEFORE UPDATE ON documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_notes_updated_at ON notes;
CREATE TRIGGER trg_notes_updated_at
  BEFORE UPDATE ON notes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_canvas_boards_updated_at ON canvas_boards;
CREATE TRIGGER trg_canvas_boards_updated_at
  BEFORE UPDATE ON canvas_boards
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_study_guides_updated_at ON study_guides;
CREATE TRIGGER trg_study_guides_updated_at
  BEFORE UPDATE ON study_guides
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Enable Row Level Security (RLS) on all 17 tables
ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE semesters ENABLE ROW LEVEL SECURITY;
ALTER TABLE courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE schedule_exceptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE prep_checklists ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE pdf_annotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE canvas_boards ENABLE ROW LEVEL SECURITY;
ALTER TABLE clarify_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE review_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_guides ENABLE ROW LEVEL SECURITY;
ALTER TABLE questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_sessions ENABLE ROW LEVEL SECURITY;

-- RLS Policies (auth.uid() = user_id)
DROP POLICY IF EXISTS user_settings_owner_all ON user_settings;
CREATE POLICY user_settings_owner_all ON user_settings
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS push_subscriptions_owner_all ON push_subscriptions;
CREATE POLICY push_subscriptions_owner_all ON push_subscriptions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS semesters_owner_all ON semesters;
CREATE POLICY semesters_owner_all ON semesters
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS courses_owner_all ON courses;
CREATE POLICY courses_owner_all ON courses
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS chapters_owner_all ON chapters;
CREATE POLICY chapters_owner_all ON chapters
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS class_schedules_owner_all ON class_schedules;
CREATE POLICY class_schedules_owner_all ON class_schedules
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS schedule_exceptions_owner_all ON schedule_exceptions;
CREATE POLICY schedule_exceptions_owner_all ON schedule_exceptions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS prep_checklists_owner_all ON prep_checklists;
CREATE POLICY prep_checklists_owner_all ON prep_checklists
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS documents_owner_all ON documents;
CREATE POLICY documents_owner_all ON documents
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS pdf_annotations_owner_all ON pdf_annotations;
CREATE POLICY pdf_annotations_owner_all ON pdf_annotations
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS notes_owner_all ON notes;
CREATE POLICY notes_owner_all ON notes
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS canvas_boards_owner_all ON canvas_boards;
CREATE POLICY canvas_boards_owner_all ON canvas_boards
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS clarify_items_owner_all ON clarify_items;
CREATE POLICY clarify_items_owner_all ON clarify_items
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS review_schedules_owner_all ON review_schedules;
CREATE POLICY review_schedules_owner_all ON review_schedules
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS study_guides_owner_all ON study_guides;
CREATE POLICY study_guides_owner_all ON study_guides
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS questions_owner_all ON questions;
CREATE POLICY questions_owner_all ON questions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS exam_sessions_owner_all ON exam_sessions;
CREATE POLICY exam_sessions_owner_all ON exam_sessions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
