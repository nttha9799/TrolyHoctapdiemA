-- Mascot & Gamification Schema + Atomic Anti-Spam RPC (v2.0)
-- THA - Thietbi Hotro diemA

-- 1. Mascot Profiles (1 row per user)
CREATE TABLE IF NOT EXISTS public.mascot_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  total_xp INTEGER NOT NULL DEFAULT 0 CHECK (total_xp >= 0),
  current_level INTEGER NOT NULL DEFAULT 1 CHECK (current_level >= 1),
  current_stage SMALLINT NOT NULL DEFAULT 1 CHECK (current_stage BETWEEN 1 AND 6),
  current_streak INTEGER NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
  longest_streak INTEGER NOT NULL DEFAULT 0 CHECK (longest_streak >= 0),
  streak_freezes SMALLINT NOT NULL DEFAULT 0 CHECK (streak_freezes BETWEEN 0 AND 2),
  last_checkin_date DATE NULL,
  last_freeze_used_date DATE NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. XP Transactions Ledger (Idempotent by UNIQUE (user_id, source_key))
CREATE TABLE IF NOT EXISTS public.xp_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL,
  source_key TEXT NOT NULL,
  study_date DATE NOT NULL,
  base_xp INTEGER NOT NULL CHECK (base_xp > 0),
  multiplier NUMERIC(3,2) NOT NULL DEFAULT 1.00,
  awarded_xp INTEGER NOT NULL CHECK (awarded_xp > 0),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_xp_user_source_key UNIQUE (user_id, source_key)
);

CREATE INDEX IF NOT EXISTS idx_xp_tx_user_study_date
  ON public.xp_transactions (user_id, study_date);

CREATE INDEX IF NOT EXISTS idx_xp_tx_user_action_date
  ON public.xp_transactions (user_id, action_type, study_date);

-- Enable Row Level Security (users can read their own rows; all writes happen via SECURITY DEFINER RPC)
ALTER TABLE public.mascot_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xp_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view own mascot_profile" ON public.mascot_profiles;
CREATE POLICY "Users view own mascot_profile"
  ON public.mascot_profiles FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users view own xp_transactions" ON public.xp_transactions;
CREATE POLICY "Users view own xp_transactions"
  ON public.xp_transactions FOR SELECT
  USING (auth.uid() = user_id);

-- Helper: 5-tier Streak Multiplier
CREATE OR REPLACE FUNCTION public.get_streak_multiplier(p_streak INTEGER)
RETURNS NUMERIC(3,2)
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_streak >= 30 THEN 1.50
    WHEN p_streak >= 14 THEN 1.30
    WHEN p_streak >= 7  THEN 1.20
    WHEN p_streak >= 3  THEN 1.10
    ELSE 1.00
  END;
$$;

-- Helper: Compute Level & Stage from total_xp using xp(L->L+1) = 80 + (L-1)*15
CREATE OR REPLACE FUNCTION public.compute_level_and_stage(p_total_xp INTEGER)
RETURNS TABLE(level INTEGER, stage SMALLINT, level_floor_xp INTEGER, next_level_xp INTEGER)
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  v_lv INTEGER := 1;
  v_acc INTEGER := 0;
  v_req INTEGER := 80;
BEGIN
  WHILE p_total_xp >= v_acc + v_req LOOP
    v_acc := v_acc + v_req;
    v_lv := v_lv + 1;
    v_req := 80 + (v_lv - 1) * 15;
  END LOOP;

  level := v_lv;
  level_floor_xp := v_acc;
  next_level_xp := v_acc + v_req;
  stage := CASE
    WHEN v_lv >= 46 THEN 6
    WHEN v_lv >= 31 THEN 5
    WHEN v_lv >= 21 THEN 4
    WHEN v_lv >= 13 THEN 3
    WHEN v_lv >= 6  THEN 2
    ELSE 1
  END;
  RETURN NEXT;
END;
$$;

-- Atomic RPC: Award Study XP + 03:00 AM VN Cutoff + Daily Base Cap + Proof-of-Study Check-in + Streak Freeze
CREATE OR REPLACE FUNCTION public.award_study_xp(
  p_user_id UUID,
  p_action_type TEXT,
  p_source_key TEXT,
  p_requested_base_xp INTEGER,
  p_action_daily_limit INTEGER DEFAULT 10,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_study_date DATE := ((NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') - INTERVAL '3 hours')::DATE;
  v_profile public.mascot_profiles%ROWTYPE;
  v_daily_base_used INTEGER;
  v_action_count INTEGER;
  v_remaining_base INTEGER;
  v_eligible_base INTEGER;
  v_new_daily_base INTEGER;
  v_streak INTEGER;
  v_freezes SMALLINT;
  v_gap_days INTEGER;
  v_freeze_consumed BOOLEAN := FALSE;
  v_checked_in_now BOOLEAN := FALSE;
  v_multiplier NUMERIC(3,2);
  v_awarded_xp INTEGER := 0;
  v_checkin_bonus_awarded INTEGER := 0;
  v_checkin_bonus_base INTEGER := 0;
  v_old_level INTEGER;
  v_old_stage SMALLINT;
  v_new_total_xp INTEGER;
  v_calc RECORD;
BEGIN
  IF p_requested_base_xp <= 0 THEN
    RETURN jsonb_build_object('status', 'invalid_xp', 'awarded_xp', 0);
  END IF;

  -- Ensure profile row exists and lock it to avoid race conditions
  INSERT INTO public.mascot_profiles (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_profile
  FROM public.mascot_profiles
  WHERE user_id = p_user_id
  FOR UPDATE;

  -- Layer 1: Idempotency check
  IF EXISTS (
    SELECT 1 FROM public.xp_transactions
    WHERE user_id = p_user_id AND source_key = p_source_key
  ) THEN
    RETURN jsonb_build_object('status', 'duplicate_ignored', 'awarded_xp', 0);
  END IF;

  -- Daily action quota check
  SELECT COUNT(*) INTO v_action_count
  FROM public.xp_transactions
  WHERE user_id = p_user_id
    AND action_type = p_action_type
    AND study_date = v_study_date;

  IF v_action_count >= p_action_daily_limit THEN
    RETURN jsonb_build_object('status', 'action_limit_reached', 'awarded_xp', 0);
  END IF;

  -- Layer 3: Daily Base EXP Cap (150 Base XP before Streak multiplier)
  SELECT COALESCE(SUM(base_xp), 0) INTO v_daily_base_used
  FROM public.xp_transactions
  WHERE user_id = p_user_id AND study_date = v_study_date;

  v_remaining_base := GREATEST(0, 150 - v_daily_base_used);
  IF v_remaining_base <= 0 THEN
    RETURN jsonb_build_object('status', 'daily_cap_reached', 'awarded_xp', 0);
  END IF;

  v_eligible_base := LEAST(p_requested_base_xp, v_remaining_base);
  v_new_daily_base := v_daily_base_used + v_eligible_base;

  v_streak := v_profile.current_streak;
  v_freezes := v_profile.streak_freezes;
  v_old_level := v_profile.current_level;
  v_old_stage := v_profile.current_stage;

  -- Proof-of-Study Check-in when daily base XP reaches >= 15
  IF (v_profile.last_checkin_date IS NULL OR v_profile.last_checkin_date < v_study_date)
     AND v_new_daily_base >= 15 THEN
    v_checked_in_now := TRUE;

    IF v_profile.last_checkin_date IS NULL THEN
      v_streak := 1;
    ELSE
      v_gap_days := (v_study_date - v_profile.last_checkin_date) - 1;
      IF v_gap_days = 0 THEN
        v_streak := v_streak + 1;
      ELSIF v_gap_days > 0 AND v_gap_days <= v_freezes THEN
        v_freezes := v_freezes - v_gap_days;
        v_streak := v_streak + 1;
        v_freeze_consumed := TRUE;
      ELSE
        v_streak := 1;
      END IF;
    END IF;

    -- Earn +1 Streak Freeze at every 7-day milestone (max 2 stored)
    IF v_streak > 0 AND (v_streak % 7 = 0) AND v_freezes < 2 THEN
      v_freezes := LEAST(2, v_freezes + 1);
    END IF;
  END IF;

  v_multiplier := public.get_streak_multiplier(GREATEST(v_streak, 1));
  v_awarded_xp := ROUND(v_eligible_base * v_multiplier)::INTEGER;

  INSERT INTO public.xp_transactions (
    user_id, action_type, source_key, study_date, base_xp, multiplier, awarded_xp, metadata
  ) VALUES (
    p_user_id, p_action_type, p_source_key, v_study_date, v_eligible_base, v_multiplier, v_awarded_xp, p_metadata
  );

  -- Auto +5 Base XP check-in bonus if room remains under 150 Base XP cap
  IF v_checked_in_now AND v_new_daily_base < 150 THEN
    v_checkin_bonus_base := LEAST(5, 150 - v_new_daily_base);
    v_checkin_bonus_awarded := ROUND(v_checkin_bonus_base * v_multiplier)::INTEGER;
    INSERT INTO public.xp_transactions (
      user_id, action_type, source_key, study_date, base_xp, multiplier, awarded_xp, metadata
    ) VALUES (
      p_user_id,
      'daily_checkin_bonus',
      'daily_checkin:' || v_study_date::TEXT,
      v_study_date,
      v_checkin_bonus_base,
      v_multiplier,
      v_checkin_bonus_awarded,
      jsonb_build_object('streak', v_streak, 'freeze_consumed', v_freeze_consumed)
    ) ON CONFLICT (user_id, source_key) DO NOTHING;
  END IF;

  v_new_total_xp := v_profile.total_xp + v_awarded_xp + v_checkin_bonus_awarded;
  SELECT * INTO v_calc FROM public.compute_level_and_stage(v_new_total_xp);

  UPDATE public.mascot_profiles
  SET
    total_xp = v_new_total_xp,
    current_level = v_calc.level,
    current_stage = v_calc.stage,
    current_streak = v_streak,
    longest_streak = GREATEST(longest_streak, v_streak),
    streak_freezes = v_freezes,
    last_checkin_date = CASE WHEN v_checked_in_now THEN v_study_date ELSE last_checkin_date END,
    last_freeze_used_date = CASE WHEN v_freeze_consumed THEN v_study_date ELSE last_freeze_used_date END,
    updated_at = NOW()
  WHERE user_id = p_user_id;

  RETURN jsonb_build_object(
    'status', 'awarded',
    'study_date', v_study_date,
    'base_xp', v_eligible_base + v_checkin_bonus_base,
    'action_base_xp', v_eligible_base,
    'checkin_bonus_xp', v_checkin_bonus_awarded,
    'multiplier', v_multiplier,
    'awarded_xp', v_awarded_xp + v_checkin_bonus_awarded,
    'total_xp', v_new_total_xp,
    'level', v_calc.level,
    'stage', v_calc.stage,
    'leveled_up', v_calc.level > v_old_level,
    'evolved', v_calc.stage > v_old_stage,
    'previous_stage', v_old_stage,
    'checked_in_now', v_checked_in_now,
    'freeze_consumed', v_freeze_consumed,
    'current_streak', v_streak,
    'streak_freezes', v_freezes
  );
END;
$$;
