-- Migration 0008: Study Timer / Pomodoro sessions & daily per-course goals

CREATE TABLE IF NOT EXISTS public.study_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('pomodoro', 'countdown', 'stopwatch')),
  phase TEXT NOT NULL DEFAULT 'focus' CHECK (phase IN ('focus', 'short_break', 'long_break')),
  planned_seconds INTEGER NOT NULL DEFAULT 1500 CHECK (planned_seconds >= 0),
  actual_seconds INTEGER NOT NULL DEFAULT 0 CHECK (actual_seconds >= 0),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  study_date DATE NOT NULL,
  completed BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_study_sessions_user_date
  ON public.study_sessions (user_id, study_date DESC);

ALTER TABLE public.study_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "study_sessions_owner_all" ON public.study_sessions;
CREATE POLICY "study_sessions_owner_all" ON public.study_sessions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.study_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  target_date DATE NOT NULL,
  repeat_daily BOOLEAN NOT NULL DEFAULT FALSE,
  target_minutes INTEGER NOT NULL CHECK (target_minutes >= 5 AND target_minutes <= 1440),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_study_goals_user_course
  ON public.study_goals (user_id, course_id, target_date);

ALTER TABLE public.study_goals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "study_goals_owner_all" ON public.study_goals;
CREATE POLICY "study_goals_owner_all" ON public.study_goals
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
