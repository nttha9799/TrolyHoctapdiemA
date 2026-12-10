import { beforeEach, describe, expect, it } from "vitest";
import { createDemoRepository, resetDemoData } from "@/lib/data/demo-repository";
import { playSfx, unlockAudioContext } from "@/lib/sfx";
import { getVnDateString } from "@/lib/timetable";

describe("Study Timer, Daily/Repeat Goals & Bell SFX", () => {
  beforeEach(async () => {
    await resetDemoData();
  });

  it("creates study sessions and filters by date range accurately", async () => {
    const repo = createDemoRepository();
    const timetable = await repo.getTimetableData();
    const courseId = timetable.courses[0].id;
    const today = getVnDateString(0);

    const created = await repo.createStudySession({
      course_id: courseId,
      mode: "pomodoro",
      phase: "focus",
      planned_seconds: 1500,
      actual_seconds: 1500,
      started_at: new Date(Date.now() - 1500_000).toISOString(),
      ended_at: new Date().toISOString(),
      study_date: today,
      completed: true,
    });

    expect(created.id).toBeTruthy();
    const list = await repo.listStudySessions(today, today);
    expect(list.some((s) => s.id === created.id && s.actual_seconds === 1500)).toBe(true);
  });

  it("supports per-date and repeat_daily study goals with upsert & delete", async () => {
    const repo = createDemoRepository();
    const timetable = await repo.getTimetableData();
    const courseId = timetable.courses[1]?.id ?? timetable.courses[0].id;
    const today = getVnDateString(0);
    const tomorrow = getVnDateString(1);

    const dailyGoal = await repo.upsertStudyGoal({
      course_id: courseId,
      target_date: today,
      repeat_daily: true,
      target_minutes: 90,
    });
    expect(dailyGoal.repeat_daily).toBe(true);
    expect(dailyGoal.target_minutes).toBe(90);

    // Repeating daily goal appears for future dates as well
    const tomorrowGoals = await repo.listStudyGoals(tomorrow);
    expect(tomorrowGoals.some((g) => g.id === dailyGoal.id)).toBe(true);

    // Upserting same course + repeat_daily updates instead of duplicating
    const updated = await repo.upsertStudyGoal({
      course_id: courseId,
      target_date: today,
      repeat_daily: true,
      target_minutes: 120,
    });
    expect(updated.id).toBe(dailyGoal.id);
    expect(updated.target_minutes).toBe(120);

    await repo.deleteStudyGoal(dailyGoal.id);
    const afterDelete = await repo.listStudyGoals(tomorrow);
    expect(afterDelete.some((g) => g.id === dailyGoal.id)).toBe(false);
  });

  it("handles timer bell SFX types safely without throwing in SSR/Node", () => {
    expect(() => unlockAudioContext()).not.toThrow();
    expect(playSfx("bell_break")).toBe(false);
    expect(playSfx("bell_resume")).toBe(false);
    expect(playSfx("bell_goal")).toBe(false);
  });
});
