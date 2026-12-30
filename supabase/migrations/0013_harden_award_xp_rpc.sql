-- Harden SECURITY DEFINER RPC: restrict direct execution to service_role only.
-- Prevents anon/authenticated clients from mutating XP/streak directly via PostgREST RPC.

REVOKE ALL ON FUNCTION public.award_study_xp(UUID, TEXT, TEXT, INTEGER, INTEGER, JSONB)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.award_study_xp(UUID, TEXT, TEXT, INTEGER, INTEGER, JSONB)
  TO service_role;
