import { describe, expect, it } from "vitest";
import {
  computeLevelAndStage,
  computeTimerGoalBaseXp,
  createDefaultMascotProfile,
  getNextEvolutionTarget,
  getStreakMultiplier,
  getUnlockedStages,
  getVietnamStudyDate,
  totalXpForLevel,
  xpToNextLevel,
} from "@/lib/gamification";
import {
  applyAwardToDemoState,
  evaluateAndApplyDemoAction,
  type DemoMascotState,
} from "@/lib/gamification-demo";

function createState(overrides: Partial<DemoMascotState["profile"]> = {}): DemoMascotState {
  return {
    profile: {
      ...createDefaultMascotProfile(),
      ...overrides,
    },
    transactions: [],
  };
}

describe("Mascot & Gamification Engine", () => {
  it("computes level & stage thresholds matching spec", () => {
    expect(xpToNextLevel(1)).toBe(80);
    expect(xpToNextLevel(2)).toBe(95);
    expect(totalXpForLevel(1)).toBe(0);
    expect(totalXpForLevel(6)).toBe(550);
    expect(totalXpForLevel(13)).toBe(1950);
    expect(totalXpForLevel(21)).toBe(4450);
    expect(totalXpForLevel(31)).toBe(8925);
    expect(totalXpForLevel(46)).toBe(18450);

    expect(computeLevelAndStage(0)).toMatchObject({ level: 1, stage: 1 });
    expect(computeLevelAndStage(550)).toMatchObject({ level: 6, stage: 2 });
    expect(computeLevelAndStage(1950)).toMatchObject({ level: 13, stage: 3 });
    expect(computeLevelAndStage(4450)).toMatchObject({ level: 21, stage: 4 });
    expect(computeLevelAndStage(8925)).toMatchObject({ level: 31, stage: 5 });
    expect(computeLevelAndStage(18450)).toMatchObject({ level: 46, stage: 6 });
  });

  it("applies 03:00 AM Vietnam study date boundary", () => {
    const at0130 = new Date("2026-12-09T01:30:00+07:00");
    const at0259 = new Date("2026-12-09T02:59:59+07:00");
    const at0300 = new Date("2026-12-09T03:00:00+07:00");

    expect(getVietnamStudyDate(at0130)).toBe("2026-12-08");
    expect(getVietnamStudyDate(at0259)).toBe("2026-12-08");
    expect(getVietnamStudyDate(at0300)).toBe("2026-12-09");
  });

  it("enforces Layer 1 idempotency on duplicate source_key", () => {
    const now = new Date("2026-12-09T10:00:00+07:00");
    const initial = createState();

    const first = applyAwardToDemoState(
      initial,
      {
        actionType: "clarify_resolved",
        sourceKey: "clarify_resolved:item-1",
        requestedBaseXp: 20,
        dailyLimit: 3,
      },
      now
    );

    expect(first.response.status).toBe("awarded");
    // 20 Base + 5 Check-in bonus = 25 XP at x1.0
    expect(first.response.awarded_xp).toBe(25);
    expect(first.response.checked_in_now).toBe(true);

    const second = applyAwardToDemoState(
      first.nextState,
      {
        actionType: "clarify_resolved",
        sourceKey: "clarify_resolved:item-1",
        requestedBaseXp: 20,
        dailyLimit: 3,
      },
      now
    );

    expect(second.response.status).toBe("duplicate_ignored");
    expect(second.response.awarded_xp).toBe(0);
    expect(second.nextState.profile.total_xp).toBe(25);
  });

  it("enforces Q3 practical quality gates for clarify_resolved (5m age + >= 20 chars)", () => {
    const now = new Date("2026-12-09T10:00:00+07:00");
    const initial = createState();

    // Too recent (< 5 minutes)
    const tooRecent = evaluateAndApplyDemoAction(
      initial,
      { actionType: "clarify_resolved", entityId: "c1" },
      {
        createdAt: new Date(now.getTime() - 2 * 60 * 1000).toISOString(),
        resolutionNote: "Đây là câu trả lời đầy đủ trên hai mươi ký tự.",
      },
      now
    );
    expect(tooRecent.response.status).toBe("quality_gate_failed");
    expect(tooRecent.response.awarded_xp).toBe(0);

    // Note too short (< 20 chars)
    const tooShort = evaluateAndApplyDemoAction(
      initial,
      { actionType: "clarify_resolved", entityId: "c2" },
      {
        createdAt: new Date(now.getTime() - 10 * 60 * 1000).toISOString(),
        resolutionNote: "Đã hiểu rồi",
      },
      now
    );
    expect(tooShort.response.status).toBe("quality_gate_failed");
    expect(tooShort.response.awarded_xp).toBe(0);

    // Valid (>= 5 minutes & >= 20 trimmed chars)
    const valid = evaluateAndApplyDemoAction(
      initial,
      { actionType: "clarify_resolved", entityId: "c3" },
      {
        createdAt: new Date(now.getTime() - 6 * 60 * 1000).toISOString(),
        resolutionNote: "Đã tra cứu tài liệu và hiểu rõ cơ chế bệnh sinh rồi.",
      },
      now
    );
    expect(valid.response.status).toBe("awarded");
    expect(valid.response.awarded_xp).toBe(25);
  });

  it("caps daily Base XP at 150 BEFORE applying x1.5 Streak multiplier (= 225 XP max)", () => {
    const now = new Date("2026-12-09T14:00:00+07:00");
    expect(getStreakMultiplier(30)).toBe(1.5);

    // Streak 30 (already checked in for today's study_date; e.g. carried from streak 30)
    // Submitting 4 x 40 = 160 Base XP -> capped at 150 Base XP (= 40+40+40+30) -> 225 XP total
    let state = createState({
      current_streak: 30,
      longest_streak: 30,
      last_checkin_date: "2026-12-09",
    });

    const awards = [
      { key: "k1", xp: 40 },
      { key: "k2", xp: 40 },
      { key: "k3", xp: 40 },
      { key: "k4", xp: 40 }, // Exceeds 150 Base cap -> only 30 Base remains -> +45 XP
    ];

    for (const a of awards) {
      const res = applyAwardToDemoState(
        state,
        {
          actionType: "exam_mode_submit",
          sourceKey: a.key,
          requestedBaseXp: a.xp,
          dailyLimit: 10,
        },
        now
      );
      state = res.nextState;
    }

    const totalBaseToday = state.transactions.reduce((s, t) => s + t.base_xp, 0);
    const totalAwardedToday = state.transactions.reduce((s, t) => s + t.awarded_xp, 0);
    expect(totalBaseToday).toBe(150);
    expect(totalAwardedToday).toBe(225);

    const fifth = applyAwardToDemoState(
      state,
      {
        actionType: "practice_mode_complete",
        sourceKey: "k5",
        requestedBaseXp: 20,
        dailyLimit: 10,
      },
      now
    );
    expect(fifth.response.status).toBe("daily_cap_reached");
    expect(fifth.response.awarded_xp).toBe(0);
  });

  it("auto-consumes Streak Freeze after 1 missed day and earns freeze on 7th day (max 2)", () => {
    const now = new Date("2026-12-10T10:00:00+07:00"); // 2026-12-10; missed 2026-12-09 (gap = 1 day)
    const stateWithFreeze = createState({
      current_streak: 7,
      longest_streak: 7,
      streak_freezes: 1,
      last_checkin_date: "2026-12-08",
    });

    const res = applyAwardToDemoState(
      stateWithFreeze,
      {
        actionType: "practice_mode_complete",
        sourceKey: "p1",
        requestedBaseXp: 20,
        dailyLimit: 3,
      },
      now
    );

    expect(res.response.status).toBe("awarded");
    expect(res.response.freeze_consumed).toBe(true);
    expect(res.nextState.profile.current_streak).toBe(8);
    expect(res.nextState.profile.streak_freezes).toBe(0);

    // Reaching day 7 from day 6 earns +1 freeze (capped at 2)
    const day6State = createState({
      current_streak: 6,
      longest_streak: 6,
      streak_freezes: 1,
      last_checkin_date: "2026-12-09",
    });
    const res7 = applyAwardToDemoState(
      day6State,
      {
        actionType: "practice_mode_complete",
        sourceKey: "p7",
        requestedBaseXp: 20,
        dailyLimit: 3,
      },
      now
    );
    expect(res7.nextState.profile.current_streak).toBe(7);
    expect(res7.nextState.profile.streak_freezes).toBe(2);
  });

  it("never leaks locked stage names or total stage count", () => {
    const unlocked1 = getUnlockedStages(1);
    expect(unlocked1).toHaveLength(1);
    expect(unlocked1[0].stage).toBe(1);

    const nextTarget = getNextEvolutionTarget(1, 0, 1);
    expect(nextTarget).toEqual({
      nextLevel: 6,
      xpRemaining: 550,
      estimatedDays: 6,
    });
    expect(Object.keys(nextTarget!)).toEqual(["nextLevel", "xpRemaining", "estimatedDays"]);

    expect(getNextEvolutionTarget(6, 18450, 30)).toBeNull();
  });

  it("awards 15 XP once per day for 3-minute online check-in and scales timer goal XP (min 30m, 15 XP per 30m)", () => {
    const now = new Date("2026-12-10T13:00:00+07:00");
    const initial = createState();

    // Online 3-minute check-in -> +15 XP + auto +5 checkin bonus (= 20 XP total), streak = 1
    const checkinRes = evaluateAndApplyDemoAction(
      initial,
      { actionType: "online_checkin_3m", entityId: "2026-12-10" },
      {},
      now
    );
    expect(checkinRes.response.status).toBe("awarded");
    expect(checkinRes.response.checked_in_now).toBe(true);
    expect(checkinRes.response.base_xp).toBe(20);
    expect(checkinRes.nextState.profile.current_streak).toBe(1);

    // Duplicate online check-in same day is ignored
    const dupCheckin = evaluateAndApplyDemoAction(
      checkinRes.nextState,
      { actionType: "online_checkin_3m", entityId: "2026-12-10" },
      {},
      now
    );
    expect(dupCheckin.response.status).toBe("duplicate_ignored");

    // Timer Goal XP formula
    expect(computeTimerGoalBaseXp(20)).toBe(0);
    expect(computeTimerGoalBaseXp(30)).toBe(15);
    expect(computeTimerGoalBaseXp(45)).toBe(15);
    expect(computeTimerGoalBaseXp(60)).toBe(30);
    expect(computeTimerGoalBaseXp(90)).toBe(45);

    // Goal < 30 minutes fails quality gate
    const shortGoal = evaluateAndApplyDemoAction(
      checkinRes.nextState,
      {
        actionType: "timer_goal_reached",
        entityId: "course-1:2026-12-10",
        targetMinutes: 25,
      },
      {},
      now
    );
    expect(shortGoal.response.status).toBe("quality_gate_failed");

    // Goal = 60 minutes awards 30 Base XP
    const goal60 = evaluateAndApplyDemoAction(
      checkinRes.nextState,
      {
        actionType: "timer_goal_reached",
        entityId: "course-1:2026-12-10",
        targetMinutes: 60,
      },
      {},
      now
    );
    expect(goal60.response.status).toBe("awarded");
    expect(goal60.response.base_xp).toBe(30);

    // Same course + day cannot earn timer_goal_reached twice
    const dupGoal = evaluateAndApplyDemoAction(
      goal60.nextState,
      {
        actionType: "timer_goal_reached",
        entityId: "course-1:2026-12-10",
        targetMinutes: 60,
      },
      {},
      now
    );
    expect(dupGoal.response.status).toBe("duplicate_ignored");
  });
});
