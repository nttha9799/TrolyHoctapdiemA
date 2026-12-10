import {
  computeLevelAndStage,
  computeTimerGoalBaseXp,
  createDefaultMascotProfile,
  diffStudyDays,
  GAMIFICATION_RULES,
  getStageMeta,
  getStreakMultiplier,
  getVietnamStudyDate,
  type AwardActionPayload,
  type AwardXpResponse,
  type DemoActionContext,
  type GamificationActionType,
  type MascotProfile,
  type MascotSnapshot,
  type XpTransactionItem,
} from "./gamification";

const DEMO_MASCOT_STORAGE_KEY = "tha_demo_mascot_state_v1";

export interface DemoMascotState {
  profile: MascotProfile;
  transactions: XpTransactionItem[];
}

export interface AwardInputInternal {
  actionType: GamificationActionType;
  sourceKey: string;
  requestedBaseXp: number;
  dailyLimit: number;
  metadata?: Record<string, unknown>;
}

function createEmptyState(): DemoMascotState {
  return {
    profile: createDefaultMascotProfile(),
    transactions: [],
  };
}

function makeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `xp_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function toSnapshot(
  state: DemoMascotState,
  now: Date = new Date()
): MascotSnapshot {
  const studyDate = getVietnamStudyDate(now);
  const todayTransactions = state.transactions
    .filter((tx) => tx.study_date === studyDate)
    .slice()
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const todayBaseXp = todayTransactions.reduce((sum, tx) => sum + tx.base_xp, 0);
  const todayAwardedXp = todayTransactions.reduce((sum, tx) => sum + tx.awarded_xp, 0);
  const checkedInToday = state.profile.last_checkin_date === studyDate;

  return {
    profile: state.profile,
    studyDate,
    todayBaseXp,
    todayAwardedXp,
    checkedInToday,
    todayTransactions,
  };
}

/**
 * Pure deterministic replica of PostgreSQL `award_study_xp` RPC so Demo Mode
 * and unit tests share exact anti-spam, 03:00 AM study date, Base Cap, and Streak Freeze rules.
 */
export function applyAwardToDemoState(
  prevState: DemoMascotState,
  input: AwardInputInternal,
  now: Date = new Date()
): { nextState: DemoMascotState; response: AwardXpResponse } {
  if (input.requestedBaseXp <= 0) {
    return {
      nextState: prevState,
      response: { status: "invalid_xp", awarded_xp: 0 },
    };
  }

  const studyDate = getVietnamStudyDate(now);
  const profile = { ...prevState.profile };
  const transactions = prevState.transactions.slice();

  // Layer 1: Idempotency check
  if (transactions.some((tx) => tx.source_key === input.sourceKey)) {
    return {
      nextState: prevState,
      response: {
        status: "duplicate_ignored",
        awarded_xp: 0,
        snapshot: toSnapshot(prevState, now),
      },
    };
  }

  // Daily action quota
  const actionCount = transactions.filter(
    (tx) => tx.study_date === studyDate && tx.action_type === input.actionType
  ).length;
  if (actionCount >= input.dailyLimit) {
    return {
      nextState: prevState,
      response: {
        status: "action_limit_reached",
        awarded_xp: 0,
        snapshot: toSnapshot(prevState, now),
      },
    };
  }

  // Layer 3: 150 Base XP daily cap (before Streak multiplier)
  const dailyBaseUsed = transactions
    .filter((tx) => tx.study_date === studyDate)
    .reduce((sum, tx) => sum + tx.base_xp, 0);

  const remainingBase = Math.max(0, GAMIFICATION_RULES.dailyBaseXpCap - dailyBaseUsed);
  if (remainingBase <= 0) {
    return {
      nextState: prevState,
      response: {
        status: "daily_cap_reached",
        awarded_xp: 0,
        message: "Hôm nay mèo đã no kiến thức (150/150 Base XP), giữ sức mai học tiếp nhé!",
        snapshot: toSnapshot(prevState, now),
      },
    };
  }

  const eligibleBase = Math.min(input.requestedBaseXp, remainingBase);
  const newDailyBase = dailyBaseUsed + eligibleBase;

  let streak = profile.current_streak;
  let freezes = profile.streak_freezes;
  const oldLevel = profile.current_level;
  const oldStage = profile.current_stage;
  let checkedInNow = false;
  let freezeConsumed = false;

  if (
    (profile.last_checkin_date === null || profile.last_checkin_date < studyDate) &&
    newDailyBase >= GAMIFICATION_RULES.proofOfStudyCheckinBaseXp
  ) {
    checkedInNow = true;
    if (profile.last_checkin_date === null) {
      streak = 1;
    } else {
      const gapDays = diffStudyDays(profile.last_checkin_date, studyDate) - 1;
      if (gapDays === 0) {
        streak += 1;
      } else if (gapDays > 0 && gapDays <= freezes) {
        freezes -= gapDays;
        streak += 1;
        freezeConsumed = true;
      } else {
        streak = 1;
      }
    }

    if (
      streak > 0 &&
      streak % GAMIFICATION_RULES.freezeEarnIntervalDays === 0 &&
      freezes < GAMIFICATION_RULES.maxStreakFreezes
    ) {
      freezes = Math.min(GAMIFICATION_RULES.maxStreakFreezes, freezes + 1);
    }
  }

  const multiplier = getStreakMultiplier(Math.max(streak, 1));
  const awardedXp = Math.round(eligibleBase * multiplier);
  const nowIso = now.toISOString();

  transactions.push({
    id: makeId(),
    action_type: input.actionType,
    source_key: input.sourceKey,
    study_date: studyDate,
    base_xp: eligibleBase,
    multiplier,
    awarded_xp: awardedXp,
    metadata: input.metadata ?? {},
    created_at: nowIso,
  });

  let checkinBonusBase = 0;
  let checkinBonusAwarded = 0;
  if (checkedInNow && newDailyBase < GAMIFICATION_RULES.dailyBaseXpCap) {
    const checkinSourceKey = `daily_checkin:${studyDate}`;
    if (!transactions.some((tx) => tx.source_key === checkinSourceKey)) {
      checkinBonusBase = Math.min(
        GAMIFICATION_RULES.dailyCheckinBonusBaseXp,
        GAMIFICATION_RULES.dailyBaseXpCap - newDailyBase
      );
      checkinBonusAwarded = Math.round(checkinBonusBase * multiplier);
      transactions.push({
        id: makeId(),
        action_type: "daily_checkin_bonus",
        source_key: checkinSourceKey,
        study_date: studyDate,
        base_xp: checkinBonusBase,
        multiplier,
        awarded_xp: checkinBonusAwarded,
        metadata: { streak, freeze_consumed: freezeConsumed },
        created_at: nowIso,
      });
    }
  }

  const newTotalXp = profile.total_xp + awardedXp + checkinBonusAwarded;
  const calc = computeLevelAndStage(newTotalXp);

  const nextProfile: MascotProfile = {
    total_xp: newTotalXp,
    current_level: calc.level,
    current_stage: calc.stage,
    current_streak: streak,
    longest_streak: Math.max(profile.longest_streak, streak),
    streak_freezes: freezes,
    last_checkin_date: checkedInNow ? studyDate : profile.last_checkin_date,
    last_freeze_used_date: freezeConsumed ? studyDate : profile.last_freeze_used_date,
    updated_at: nowIso,
  };

  // Prune old demo ledger entries older than 7 days to keep storage tiny
  const trimmedTransactions = transactions.filter(
    (tx) => diffStudyDays(tx.study_date, studyDate) <= 7
  );

  const nextState: DemoMascotState = {
    profile: nextProfile,
    transactions: trimmedTransactions,
  };

  return {
    nextState,
    response: {
      status: "awarded",
      base_xp: eligibleBase + checkinBonusBase,
      multiplier,
      awarded_xp: awardedXp + checkinBonusAwarded,
      total_xp: newTotalXp,
      level: calc.level,
      stage: calc.stage,
      previous_stage: oldStage,
      leveled_up: calc.level > oldLevel,
      evolved: calc.stage > oldStage,
      checked_in_now: checkedInNow,
      freeze_consumed: freezeConsumed,
      current_streak: streak,
      streak_freezes: freezes,
      snapshot: toSnapshot(nextState, now),
    },
  };
}

/**
 * Evaluates Q3 Practical Quality Gates against Demo Mode context and runs `applyAwardToDemoState`.
 */
export function evaluateAndApplyDemoAction(
  prevState: DemoMascotState,
  payload: AwardActionPayload,
  ctx: DemoActionContext = {},
  now: Date = new Date()
): { nextState: DemoMascotState; response: AwardXpResponse } {
  const studyDate = getVietnamStudyDate(now);

  switch (payload.actionType) {
    case "exam_mode_submit": {
      const totalQ = ctx.totalQuestions ?? 0;
      const elapsed = ctx.elapsedSeconds ?? 0;
      if (ctx.mode !== "exam" || totalQ < 5 || elapsed < totalQ * 5) {
        return {
          nextState: prevState,
          response: {
            status: "quality_gate_failed",
            awarded_xp: 0,
            message:
              totalQ < 5
                ? "Đề thi cần tối thiểu 5 câu để nhận EXP."
                : "Thời gian làm bài chưa đạt ngưỡng tối thiểu để tính EXP.",
            snapshot: toSnapshot(prevState, now),
          },
        };
      }

      const primary = applyAwardToDemoState(
        prevState,
        {
          actionType: "exam_mode_submit",
          sourceKey: `exam_attempt:${payload.entityId}`,
          requestedBaseXp: 40,
          dailyLimit: 2,
          metadata: { score10: ctx.score10 ?? null },
        },
        now
      );

      let finalState = primary.nextState;
      const merged = { ...primary.response };

      if (primary.response.status === "awarded" && (ctx.score10 ?? 0) >= 8) {
        const bonus = applyAwardToDemoState(
          finalState,
          {
            actionType: "exam_high_score_bonus",
            sourceKey: `exam_bonus:${payload.entityId}`,
            requestedBaseXp: 15,
            dailyLimit: 2,
            metadata: { score10: ctx.score10 },
          },
          now
        );
        if (bonus.response.status === "awarded") {
          finalState = bonus.nextState;
          merged.awarded_xp = (merged.awarded_xp ?? 0) + bonus.response.awarded_xp;
          merged.base_xp = (merged.base_xp ?? 0) + (bonus.response.base_xp ?? 0);
          merged.bonus_awarded_xp = bonus.response.awarded_xp;
          merged.total_xp = bonus.response.total_xp;
          merged.level = bonus.response.level;
          merged.stage = bonus.response.stage;
          merged.leveled_up = Boolean(merged.leveled_up || bonus.response.leveled_up);
          merged.evolved = Boolean(merged.evolved || bonus.response.evolved);
          merged.snapshot = bonus.response.snapshot;
        }
      }

      return { nextState: finalState, response: merged };
    }

    case "practice_mode_complete": {
      if ((ctx.answeredCount ?? 0) < 5) {
        return {
          nextState: prevState,
          response: {
            status: "quality_gate_failed",
            awarded_xp: 0,
            message: "Hoàn thành tối thiểu 5 câu trong phiên ôn luyện để nhận EXP.",
            snapshot: toSnapshot(prevState, now),
          },
        };
      }
      return applyAwardToDemoState(
        prevState,
        {
          actionType: "practice_mode_complete",
          sourceKey: `practice_session:${payload.entityId}`,
          requestedBaseXp: 20,
          dailyLimit: 3,
        },
        now
      );
    }

    case "wrong_book_retry": {
      const totalQ = ctx.totalQuestions ?? 0;
      const mistakes = ctx.mistakeQuestionCount ?? 0;
      const accuracy = totalQ > 0 ? (ctx.correctCount ?? 0) / totalQ : 0;
      if (totalQ < 5 || mistakes < 5 || accuracy < 0.8) {
        return {
          nextState: prevState,
          response: {
            status: "quality_gate_failed",
            awarded_xp: 0,
            message: "Cần làm tối thiểu 5 câu sai và đạt đúng ≥ 80% để nhận thưởng Sổ tay câu sai.",
            snapshot: toSnapshot(prevState, now),
          },
        };
      }
      return applyAwardToDemoState(
        prevState,
        {
          actionType: "wrong_book_retry",
          sourceKey: `wrong_retry:${payload.entityId}`,
          requestedBaseXp: 15,
          dailyLimit: 2,
        },
        now
      );
    }

    case "spaced_review_done": {
      const effectiveDue = ctx.dueDate ?? payload.dueDate ?? studyDate;
      if (effectiveDue > studyDate) {
        return {
          nextState: prevState,
          response: {
            status: "quality_gate_failed",
            awarded_xp: 0,
            message: "Bài ôn này chưa đến hạn lịch Ebbinghaus hôm nay.",
            snapshot: toSnapshot(prevState, now),
          },
        };
      }
      return applyAwardToDemoState(
        prevState,
        {
          actionType: "spaced_review_done",
          sourceKey: `ebbinghaus:${payload.entityId}:${effectiveDue}`,
          requestedBaseXp: 20,
          dailyLimit: 3,
        },
        now
      );
    }

    case "clarify_resolved": {
      const trimmedNote = (ctx.resolutionNote ?? "").trim();
      const createdMs = ctx.createdAt ? Date.parse(ctx.createdAt) : 0;
      const ageMinutes = createdMs > 0 ? (now.getTime() - createdMs) / 60000 : 0;
      if (
        trimmedNote.length < GAMIFICATION_RULES.clarifyMinNoteLength ||
        ageMinutes < GAMIFICATION_RULES.clarifyMinAgeMinutes
      ) {
        return {
          nextState: prevState,
          response: {
            status: "quality_gate_failed",
            awarded_xp: 0,
            message:
              trimmedNote.length < GAMIFICATION_RULES.clarifyMinNoteLength
                ? `Đã chuyển Đã thông! Cần ghi chú giải đáp ≥ ${GAMIFICATION_RULES.clarifyMinNoteLength} ký tự để nhận EXP.`
                : `Đã chuyển Đã thông! Mục mới tạo chưa đủ ${GAMIFICATION_RULES.clarifyMinAgeMinutes} phút nên chưa cộng EXP.`,
            snapshot: toSnapshot(prevState, now),
          },
        };
      }
      return applyAwardToDemoState(
        prevState,
        {
          actionType: "clarify_resolved",
          sourceKey: `clarify_resolved:${payload.entityId}`,
          requestedBaseXp: 20,
          dailyLimit: 3,
        },
        now
      );
    }

    case "lesson_prep_done": {
      if (!ctx.allItemsDone || (ctx.itemCount ?? 0) <= 0) {
        return {
          nextState: prevState,
          response: {
            status: "quality_gate_failed",
            awarded_xp: 0,
            snapshot: toSnapshot(prevState, now),
          },
        };
      }
      return applyAwardToDemoState(
        prevState,
        {
          actionType: "lesson_prep_done",
          sourceKey: `lesson_prep:${payload.entityId}`,
          requestedBaseXp: 10,
          dailyLimit: 3,
        },
        now
      );
    }

    case "online_checkin_3m": {
      return applyAwardToDemoState(
        prevState,
        {
          actionType: "online_checkin_3m",
          sourceKey: `online_checkin:${studyDate}`,
          requestedBaseXp: 15,
          dailyLimit: 1,
          metadata: { active_seconds: 180 },
        },
        now
      );
    }

    case "timer_goal_reached": {
      const targetMin = payload.targetMinutes ?? 0;
      const baseXp = computeTimerGoalBaseXp(targetMin);
      if (baseXp <= 0) {
        return {
          nextState: prevState,
          response: {
            status: "quality_gate_failed",
            awarded_xp: 0,
            message: "Mục tiêu tối thiểu 30 phút mới được tính thưởng EXP.",
            snapshot: toSnapshot(prevState, now),
          },
        };
      }
      return applyAwardToDemoState(
        prevState,
        {
          actionType: "timer_goal_reached",
          sourceKey: `timer_goal:${payload.entityId}`,
          requestedBaseXp: baseXp,
          dailyLimit: 10,
          metadata: { target_minutes: targetMin },
        },
        now
      );
    }
  }
}

function readDemoState(): DemoMascotState {
  if (typeof window === "undefined") return createEmptyState();
  try {
    const raw = window.localStorage.getItem(DEMO_MASCOT_STORAGE_KEY);
    if (!raw) return createEmptyState();
    const parsed = JSON.parse(raw) as Partial<DemoMascotState>;
    if (!parsed.profile) return createEmptyState();
    return {
      profile: {
        ...createDefaultMascotProfile(),
        ...parsed.profile,
      },
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
    };
  } catch {
    return createEmptyState();
  }
}

function writeDemoState(state: DemoMascotState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEMO_MASCOT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDemoMascotSnapshot(): MascotSnapshot {
  return toSnapshot(readDemoState());
}

export function awardDemoAction(
  payload: AwardActionPayload,
  ctx: DemoActionContext = {}
): AwardXpResponse {
  const prev = readDemoState();
  const { nextState, response } = evaluateAndApplyDemoAction(prev, payload, ctx);
  if (response.status === "awarded") {
    writeDemoState(nextState);
  }
  return response;
}

/**
 * Demo-only quick helper for localhost preview testing (grants test XP without leaking stage spoilers).
 */
export function demoGrantTestXp(amount: number): AwardXpResponse {
  const safeAmount = Math.max(1, Math.min(500, Math.floor(amount)));
  const prev = readDemoState();
  const { nextState, response } = applyAwardToDemoState(prev, {
    actionType: "practice_mode_complete",
    sourceKey: `demo_test:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`,
    requestedBaseXp: safeAmount,
    dailyLimit: 99,
    metadata: { demoTest: true },
  });
  if (response.status === "awarded") {
    writeDemoState(nextState);
  }
  return response;
}

/**
 * Demo-only helper: jumps cleanly to the next stage threshold to preview evolution modal & stage artwork
 * without revealing hidden stage roadmap details beforehand.
 */
export function demoAdvanceNextEvolution(): AwardXpResponse {
  const prev = readDemoState();
  const nextStageNum = prev.profile.current_stage + 1;
  const nextStageMeta = getStageMeta(nextStageNum);
  if (nextStageNum > 6 || nextStageMeta.stage <= prev.profile.current_stage) {
    return {
      status: "action_limit_reached",
      awarded_xp: 0,
      message: "Linh vật đã đạt cấp độ tiến hóa cao nhất hiện tại!",
      snapshot: toSnapshot(prev),
    };
  }

  const targetTotalXp = nextStageMeta.minTotalXp;
  const delta = Math.max(1, targetTotalXp - prev.profile.total_xp);
  const oldLevel = prev.profile.current_level;
  const oldStage = prev.profile.current_stage;
  const calc = computeLevelAndStage(targetTotalXp);
  const studyDate = getVietnamStudyDate();
  const nowIso = new Date().toISOString();

  const nextProfile: MascotProfile = {
    ...prev.profile,
    total_xp: targetTotalXp,
    current_level: calc.level,
    current_stage: calc.stage,
    current_streak: Math.max(1, prev.profile.current_streak),
    longest_streak: Math.max(prev.profile.longest_streak, 1),
    last_checkin_date: studyDate,
    updated_at: nowIso,
  };

  const nextState: DemoMascotState = {
    profile: nextProfile,
    transactions: prev.transactions,
  };
  writeDemoState(nextState);

  return {
    status: "awarded",
    base_xp: delta,
    multiplier: 1,
    awarded_xp: delta,
    total_xp: targetTotalXp,
    level: calc.level,
    stage: calc.stage,
    previous_stage: oldStage,
    leveled_up: calc.level > oldLevel,
    evolved: calc.stage > oldStage,
    checked_in_now: prev.profile.last_checkin_date !== studyDate,
    current_streak: nextProfile.current_streak,
    streak_freezes: nextProfile.streak_freezes,
    snapshot: toSnapshot(nextState),
  };
}

export function demoResetMascot(): MascotSnapshot {
  const empty = createEmptyState();
  writeDemoState(empty);
  return toSnapshot(empty);
}
