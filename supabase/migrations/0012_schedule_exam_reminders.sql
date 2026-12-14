-- THA configurable class schedule & exam push reminders (Migration 0012)

ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS class_reminder_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS class_reminder_offsets_minutes INTEGER[] NOT NULL DEFAULT '{1440}',
  ADD COLUMN IF NOT EXISTS exam_reminder_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS exam_reminder_offsets_minutes INTEGER[] NOT NULL DEFAULT '{1440}';

CREATE TABLE IF NOT EXISTS public.push_notification_dispatches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  dispatch_key TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('class', 'milestone', 'daily_review')),
  scheduled_for TIMESTAMPTZ NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, dispatch_key)
);

CREATE INDEX IF NOT EXISTS idx_push_notification_dispatches_sent_at
  ON public.push_notification_dispatches(sent_at);

ALTER TABLE public.push_notification_dispatches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "push_notification_dispatches_select_own"
  ON public.push_notification_dispatches;

CREATE POLICY "push_notification_dispatches_select_own"
  ON public.push_notification_dispatches
  FOR SELECT
  USING (auth.uid() = user_id);
