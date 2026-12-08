import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createDefaultMascotProfile,
  getVietnamStudyDate,
  type MascotProfile,
  type MascotSnapshot,
  type XpTransactionItem,
} from "./gamification";

export function isMissingMigrationError(error: {
  code?: string;
  message?: string;
} | null | undefined): boolean {
  if (!error) return false;
  const code = (error.code ?? "").toUpperCase();
  const msg = (error.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "42883" ||
    code === "PGRST205" ||
    code === "PGRST202" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache") ||
    msg.includes("could not find the table") ||
    msg.includes("could not find the function")
  );
}

export function buildPendingMigrationSnapshot(): MascotSnapshot {
  return {
    profile: createDefaultMascotProfile(),
    studyDate: getVietnamStudyDate(),
    todayBaseXp: 0,
    todayAwardedXp: 0,
    checkedInToday: false,
    todayTransactions: [],
    migrationPending: true,
  };
}

export async function loadServerMascotSnapshot(
  admin: SupabaseClient,
  userId: string
): Promise<MascotSnapshot> {
  const studyDate = getVietnamStudyDate();

  const [profileRes, txRes] = await Promise.all([
    admin
      .from("mascot_profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle(),
    admin
      .from("xp_transactions")
      .select("*")
      .eq("user_id", userId)
      .eq("study_date", studyDate)
      .order("created_at", { ascending: false }),
  ]);

  if (isMissingMigrationError(profileRes.error) || isMissingMigrationError(txRes.error)) {
    return buildPendingMigrationSnapshot();
  }

  if (profileRes.error) {
    throw new Error(profileRes.error.message);
  }
  if (txRes.error) {
    throw new Error(txRes.error.message);
  }

  const profileRow = profileRes.data as Partial<MascotProfile> | null;
  const profile: MascotProfile = profileRow
    ? {
        total_xp: Number(profileRow.total_xp ?? 0),
        current_level: Number(profileRow.current_level ?? 1),
        current_stage: Number(profileRow.current_stage ?? 1),
        current_streak: Number(profileRow.current_streak ?? 0),
        longest_streak: Number(profileRow.longest_streak ?? 0),
        streak_freezes: Number(profileRow.streak_freezes ?? 0),
        last_checkin_date: profileRow.last_checkin_date ?? null,
        last_freeze_used_date: profileRow.last_freeze_used_date ?? null,
        updated_at: profileRow.updated_at ?? new Date().toISOString(),
      }
    : createDefaultMascotProfile();

  const todayTransactions = ((txRes.data ?? []) as XpTransactionItem[]).map((tx) => ({
    ...tx,
    base_xp: Number(tx.base_xp),
    multiplier: Number(tx.multiplier),
    awarded_xp: Number(tx.awarded_xp),
  }));

  const todayBaseXp = todayTransactions.reduce((sum, tx) => sum + tx.base_xp, 0);
  const todayAwardedXp = todayTransactions.reduce((sum, tx) => sum + tx.awarded_xp, 0);
  const checkedInToday = profile.last_checkin_date === studyDate;

  return {
    profile,
    studyDate,
    todayBaseXp,
    todayAwardedXp,
    checkedInToday,
    todayTransactions,
  };
}
