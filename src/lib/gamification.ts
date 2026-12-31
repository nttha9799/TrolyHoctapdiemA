import mascotConfigJson from "../../public/mascots/mascot-config.json";

export type GamificationActionType =
  | "exam_mode_submit"
  | "exam_high_score_bonus"
  | "practice_mode_complete"
  | "spaced_review_done"
  | "clarify_resolved"
  | "wrong_book_retry"
  | "lesson_prep_done"
  | "daily_checkin_bonus"
  | "online_checkin_3m"
  | "timer_goal_reached";

export type MascotIdleAnimation =
  | "squish-breathe"
  | "subtle-sway"
  | "float-hover";

export interface MascotStageMeta {
  stage: number;
  minLevel: number;
  maxLevel: number | null;
  minTotalXp: number;
  name: string;
  subtitle: string;
  asset: string;
  idleAnimation: MascotIdleAnimation;
  dialogues: string[];
}

export interface MascotProfile {
  total_xp: number;
  current_level: number;
  current_stage: number;
  current_streak: number;
  longest_streak: number;
  streak_freezes: number;
  last_checkin_date: string | null;
  last_freeze_used_date: string | null;
  updated_at: string;
}

export interface XpTransactionItem {
  id: string;
  action_type: GamificationActionType;
  source_key: string;
  study_date: string;
  base_xp: number;
  multiplier: number;
  awarded_xp: number;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface MascotSnapshot {
  profile: MascotProfile;
  studyDate: string;
  todayBaseXp: number;
  todayAwardedXp: number;
  checkedInToday: boolean;
  todayTransactions: XpTransactionItem[];
  migrationPending?: boolean;
}

export type AwardStatus =
  | "awarded"
  | "duplicate_ignored"
  | "action_limit_reached"
  | "daily_cap_reached"
  | "quality_gate_failed"
  | "invalid_xp"
  | "not_migrated";

export interface AwardXpResponse {
  status: AwardStatus;
  awarded_xp: number;
  base_xp?: number;
  multiplier?: number;
  total_xp?: number;
  level?: number;
  stage?: number;
  previous_stage?: number;
  leveled_up?: boolean;
  evolved?: boolean;
  checked_in_now?: boolean;
  freeze_consumed?: boolean;
  current_streak?: number;
  streak_freezes?: number;
  bonus_awarded_xp?: number;
  message?: string;
  migrationPending?: boolean;
  snapshot?: MascotSnapshot;
}

export interface AwardActionPayload {
  actionType: Exclude<
    GamificationActionType,
    "exam_high_score_bonus" | "daily_checkin_bonus"
  >;
  entityId: string;
  dueDate?: string | null;
  targetMinutes?: number;
}

export interface DemoActionContext {
  // Exam / Practice / Wrong-retry context
  mode?: "exam" | "practice";
  totalQuestions?: number;
  answeredCount?: number;
  correctCount?: number;
  score10?: number | null;
  elapsedSeconds?: number;
  mistakeQuestionCount?: number;
  // Clarify context
  createdAt?: string;
  resolutionNote?: string | null;
  // Spaced review context
  dueDate?: string | null;
  // Prep checklist context
  targetDate?: string;
  allItemsDone?: boolean;
  itemCount?: number;
}

export const GAMIFICATION_RULES = {
  studyDayCutoffHour: mascotConfigJson.rules.studyDayCutoffHour,
  timezone: mascotConfigJson.rules.timezone,
  proofOfStudyCheckinBaseXp: mascotConfigJson.rules.proofOfStudyCheckinBaseXp,
  dailyCheckinBonusBaseXp: mascotConfigJson.rules.dailyCheckinBonusBaseXp,
  dailyBaseXpCap: mascotConfigJson.rules.dailyBaseXpCap,
  maxStreakFreezes: mascotConfigJson.rules.maxStreakFreezes,
  freezeEarnIntervalDays: mascotConfigJson.rules.freezeEarnIntervalDays,
  clarifyMinAgeMinutes: 5,
  clarifyMinNoteLength: 20,
} as const;

const MASCOT_STAGES: MascotStageMeta[] = mascotConfigJson.stages.map((s) => ({
  stage: s.stage,
  minLevel: s.minLevel,
  maxLevel: s.maxLevel,
  minTotalXp: s.minTotalXp,
  name: s.name,
  subtitle: s.subtitle,
  asset: s.asset,
  idleAnimation: s.idleAnimation as MascotIdleAnimation,
  dialogues: s.dialogues,
}));

export const ACTION_LABELS_VI: Record<GamificationActionType, string> = {
  exam_mode_submit: "Nộp bài Phòng thi",
  exam_high_score_bonus: "Thưởng điểm giỏi (≥ 8.0)",
  practice_mode_complete: "Hoàn thành phiên Ôn luyện",
  spaced_review_done: "Ôn tập nhắc lại Ebbinghaus",
  clarify_resolved: "Thông suốt thắc mắc",
  wrong_book_retry: "Sửa đúng Sổ tay câu sai",
  lesson_prep_done: "Chuẩn bị bài trước giờ học",
  daily_checkin_bonus: "Thưởng điểm danh học thật",
  online_checkin_3m: "Điểm danh online (3 phút)",
  timer_goal_reached: "Đạt mục tiêu giờ học môn",
};

/**
 * Goal reward rule: minimum 30 minutes target, awarding 15 Base XP per 30 minutes.
 */
export function computeTimerGoalBaseXp(targetMinutes: number): number {
  if (!Number.isFinite(targetMinutes) || targetMinutes < 30) {
    return 0;
  }
  return Math.floor(targetMinutes / 30) * 15;
}

export function xpToNextLevel(level: number): number {
  const safeLv = Math.max(1, Math.floor(level));
  return 80 + (safeLv - 1) * 15;
}

export function totalXpForLevel(level: number): number {
  const safeLv = Math.max(1, Math.floor(level));
  if (safeLv <= 1) return 0;
  return (safeLv - 1) * 80 + (15 * (safeLv - 1) * (safeLv - 2)) / 2;
}

export function getStageForLevel(level: number): number {
  if (level >= 46) return 6;
  if (level >= 31) return 5;
  if (level >= 21) return 4;
  if (level >= 13) return 3;
  if (level >= 6) return 2;
  return 1;
}

export function computeLevelAndStage(totalXp: number): {
  level: number;
  stage: number;
  levelFloorXp: number;
  nextLevelXp: number;
  xpIntoLevel: number;
  xpRequiredForLevel: number;
  xpToNext: number;
  progressPercent: number;
} {
  const safeXp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  let floorXp = 0;
  let req = xpToNextLevel(1);

  while (safeXp >= floorXp + req) {
    floorXp += req;
    level += 1;
    req = xpToNextLevel(level);
  }

  const xpIntoLevel = safeXp - floorXp;
  const xpToNext = Math.max(0, req - xpIntoLevel);
  const progressPercent = req > 0 ? Math.min(100, Math.round((xpIntoLevel / req) * 100)) : 0;

  return {
    level,
    stage: getStageForLevel(level),
    levelFloorXp: floorXp,
    nextLevelXp: floorXp + req,
    xpIntoLevel,
    xpRequiredForLevel: req,
    xpToNext,
    progressPercent,
  };
}

export function getStreakMultiplier(streak: number): number {
  if (streak >= 30) return 1.5;
  if (streak >= 14) return 1.3;
  if (streak >= 7) return 1.2;
  if (streak >= 3) return 1.1;
  return 1.0;
}

/**
 * Computes Vietnam study date with 03:00 AM cutoff:
 * (`Asia/Ho_Chi_Minh` = UTC+7, shifted -3h = UTC+4).
 * Matches PostgreSQL: `((NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') - INTERVAL '3 hours')::DATE`.
 */
export function getVietnamStudyDate(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + 4 * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function diffStudyDays(earlierDate: string, laterDate: string): number {
  const t1 = Date.parse(`${earlierDate}T00:00:00Z`);
  const t2 = Date.parse(`${laterDate}T00:00:00Z`);
  if (Number.isNaN(t1) || Number.isNaN(t2)) return 0;
  return Math.round((t2 - t1) / (24 * 60 * 60 * 1000));
}

export function getStageMeta(stage: number): MascotStageMeta {
  const found = MASCOT_STAGES.find((item) => item.stage === stage);
  return found ?? MASCOT_STAGES[0];
}

/**
 * STRICT NO-SPOILER helper:
 * Only returns stages the user has already unlocked (stage <= currentStage).
 * Never exposes future stage names, assets, or total stage count.
 */
export function getUnlockedStages(currentStage: number): MascotStageMeta[] {
  const safeStage = Math.max(1, Math.floor(currentStage));
  return MASCOT_STAGES.filter((item) => item.stage <= safeStage);
}

/**
 * STRICT NO-SPOILER helper:
 * Returns ONLY numeric target (`nextLevel`, `xpRemaining`, `estimatedDays`) for the next
 * unseen stage when one exists, NEVER its name, asset, stage number, or total stages.
 */
export function getNextEvolutionTarget(
  currentStage: number,
  totalXp: number,
  currentStreak: number
): { nextLevel: number; xpRemaining: number; estimatedDays: number } | null {
  const nextStage = MASCOT_STAGES.find((item) => item.stage === currentStage + 1);
  if (!nextStage) return null;

  const xpRemaining = Math.max(0, nextStage.minTotalXp - Math.max(0, Math.floor(totalXp)));
  const multiplier = getStreakMultiplier(Math.max(1, currentStreak));
  const dailyPace = Math.round(100 * multiplier);
  const estimatedDays = Math.max(1, Math.ceil(xpRemaining / Math.max(1, dailyPace)));

  return {
    nextLevel: nextStage.minLevel,
    xpRemaining,
    estimatedDays,
  };
}

export function pickStageDialogue(stage: number, index?: number): string {
  const meta = getStageMeta(stage);
  if (meta.dialogues.length === 0) return "";
  if (typeof index === "number" && Number.isFinite(index)) {
    const idx = Math.abs(Math.floor(index)) % meta.dialogues.length;
    return meta.dialogues[idx];
  }
  const idx = Math.floor(Math.random() * meta.dialogues.length);
  return meta.dialogues[idx];
}

export function getMascotAssetForTheme(
  stageMeta: Pick<MascotStageMeta, "stage" | "asset">,
  seasonalTheme: "default" | "noel" | "tet"
): string {
  if (seasonalTheme === "tet") {
    return `/mascots/tet/stage-${stageMeta.stage}.png`;
  }
  return stageMeta.asset;
}

export function createDefaultMascotProfile(): MascotProfile {
  return {
    total_xp: 0,
    current_level: 1,
    current_stage: 1,
    current_streak: 0,
    longest_streak: 0,
    streak_freezes: 0,
    last_checkin_date: null,
    last_freeze_used_date: null,
    updated_at: new Date().toISOString(),
  };
}
