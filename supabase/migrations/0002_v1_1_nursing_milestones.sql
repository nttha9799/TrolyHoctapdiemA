-- StudyOS v1.1 Nursing Edition Upgrade Migration
-- Adds 'open_ended' question type, course_milestones table with RLS & index,
-- and updates courses defaults to rose / 🩺.

-- 1. Expand questions.question_type CHECK constraint to support 'open_ended'
ALTER TABLE questions
  DROP CONSTRAINT IF EXISTS questions_question_type_check;

ALTER TABLE questions
  ADD CONSTRAINT questions_question_type_check
  CHECK (question_type IN ('single_choice', 'multi_choice', 'true_false', 'open_ended'));

-- 2. Create course_milestones table for exams, OSCE/practical exams, clinical rotations & deadlines
CREATE TABLE IF NOT EXISTS course_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  milestone_type TEXT NOT NULL CHECK (
    milestone_type IN (
      'theory_exam',
      'practical_exam',
      'clinical_rotation',
      'assignment_deadline'
    )
  ),
  due_at TIMESTAMPTZ NOT NULL,
  location TEXT,
  note TEXT,
  is_done BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_milestones_user_due
  ON course_milestones(user_id, due_at)
  WHERE is_done = false;

ALTER TABLE course_milestones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS course_milestones_owner_all ON course_milestones;
CREATE POLICY course_milestones_owner_all ON course_milestones
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 3. Update courses defaults to Nursing theme (rose / 🩺)
ALTER TABLE courses
  ALTER COLUMN color_token SET DEFAULT 'rose';

ALTER TABLE courses
  ALTER COLUMN emoji SET DEFAULT '🩺';
