-- StudyOS v1.2 Upgrade Migration
-- Adds student profile fields to user_settings, date-based recurrence & online class
-- fields to class_schedules, and switched_online support to schedule_exceptions.

-- 1. Extend user_settings with student profile fields
ALTER TABLE user_settings
  ADD COLUMN IF NOT EXISTS student_id TEXT,
  ADD COLUMN IF NOT EXISTS major TEXT,
  ADD COLUMN IF NOT EXISTS school TEXT,
  ADD COLUMN IF NOT EXISTS academic_year TEXT,
  ADD COLUMN IF NOT EXISTS bio TEXT,
  ADD COLUMN IF NOT EXISTS avatar_emoji TEXT DEFAULT '🎓',
  ADD COLUMN IF NOT EXISTS profile_completed BOOLEAN DEFAULT false;

-- 2. Extend class_schedules with date-based recurrence & online delivery mode
ALTER TABLE class_schedules
  ADD COLUMN IF NOT EXISTS recurrence_type TEXT NOT NULL DEFAULT 'weekly'
    CHECK (recurrence_type IN ('once', 'weekly')),
  ADD COLUMN IF NOT EXISTS start_date DATE,
  ADD COLUMN IF NOT EXISTS repeat_until DATE,
  ADD COLUMN IF NOT EXISTS repeat_days SMALLINT[],
  ADD COLUMN IF NOT EXISTS delivery_mode TEXT NOT NULL DEFAULT 'offline'
    CHECK (delivery_mode IN ('offline', 'online')),
  ADD COLUMN IF NOT EXISTS meeting_url TEXT,
  ADD COLUMN IF NOT EXISTS meeting_platform TEXT;

-- 3. Extend schedule_exceptions for switched_online overrides
ALTER TABLE schedule_exceptions
  ADD COLUMN IF NOT EXISTS new_delivery_mode TEXT
    CHECK (new_delivery_mode IN ('offline', 'online')),
  ADD COLUMN IF NOT EXISTS new_meeting_url TEXT;

ALTER TABLE schedule_exceptions
  DROP CONSTRAINT IF EXISTS schedule_exceptions_exception_type_check;

ALTER TABLE schedule_exceptions
  ADD CONSTRAINT schedule_exceptions_exception_type_check
  CHECK (exception_type IN ('cancelled', 'rescheduled', 'room_changed', 'switched_online'));
