import { beforeEach, describe, expect, it } from "vitest";
import {
  createDemoRepository,
  resetDemoData,
} from "@/lib/data/demo-repository";
import { buildDashboardSummaryFromData } from "@/lib/data/repository";
import { buildUpcomingMilestoneReminderCandidates } from "@/lib/push-reminders";
import { expandClassesForDate } from "@/lib/timetable";
import type {
  Chapter,
  ClarifyItem,
  ClassSchedule,
  Course,
  CourseMilestone,
  PrepChecklist,
  ReviewSchedule,
  ScheduleException,
  Semester,
} from "@/types/database";

const BASE_SEMESTER: Semester = {
  id: "sem-1",
  user_id: "u-1",
  name: "HK1 2026",
  start_date: "2026-09-07",
  end_date: "2027-01-15",
  is_active: true,
  created_at: "2026-09-01T00:00:00.000Z",
};

function makeCourse(overrides: Partial<Course> = {}): Course {
  return {
    id: "course-arch",
    user_id: "u-1",
    semester_id: BASE_SEMESTER.id,
    code: "GP01",
    name: "Giải phẫu",
    credits: 3,
    category: "major",
    color_token: "rose",
    emoji: "🩺",
    instructor_name: "TS. A",
    target_grade: "A",
    archived_at: null,
    created_at: "2026-09-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("course archiving (Đã kết thúc / Đã thi xong)", () => {
  beforeEach(async () => {
    await resetDemoData();
  });

  it("keeps past class sessions before archived_at VN date and stops sessions on/after it", () => {
    // 2026-12-30T10:00:00Z is 2026-12-30 17:00 VN (Wednesday, day 3)
    const archivedCourse = makeCourse({
      archived_at: "2026-12-30T10:00:00.000Z",
    });
    const schedule: ClassSchedule = {
      id: "sch-1",
      user_id: "u-1",
      course_id: archivedCourse.id,
      session_type: "lecture",
      day_of_week: 3,
      start_time: "08:00",
      end_time: "10:00",
      room: "A101",
      instructor: null,
      start_week: 1,
      end_week: 20,
      week_parity: "all",
      recurrence_type: "weekly",
      start_date: "2026-09-07",
      repeat_until: "2027-01-15",
      repeat_days: [3],
      created_at: "2026-09-01T00:00:00.000Z",
    };
    const rescheduledFuture: ScheduleException = {
      id: "ex-1",
      user_id: "u-1",
      schedule_id: schedule.id,
      exception_date: "2026-12-23",
      exception_type: "rescheduled",
      new_date: "2026-12-31",
      new_start_time: "13:00",
      new_end_time: "15:00",
      new_room: "B202",
      note: null,
      created_at: "2026-12-20T00:00:00.000Z",
    };
    const courseMap = new Map([[archivedCourse.id, archivedCourse]]);

    // Past Wednesday 2026-12-16 -> preserved
    const pastItems = expandClassesForDate(
      "2026-12-16",
      BASE_SEMESTER,
      [schedule],
      [rescheduledFuture],
      courseMap
    );
    expect(pastItems).toHaveLength(1);

    // Same VN day as archived_at (2026-12-30) -> hidden
    const sameDayItems = expandClassesForDate(
      "2026-12-30",
      BASE_SEMESTER,
      [schedule],
      [rescheduledFuture],
      courseMap
    );
    expect(sameDayItems).toHaveLength(0);

    // Incoming rescheduled session on 2026-12-31 (after archive) -> hidden
    const rescheduledItems = expandClassesForDate(
      "2026-12-31",
      BASE_SEMESTER,
      [schedule],
      [rescheduledFuture],
      courseMap
    );
    expect(rescheduledItems).toHaveLength(0);
  });

  it("excludes archived courses from dashboard reviews, milestones, clarify items, and prep checklists", () => {
    const activeCourse = makeCourse({ id: "course-active", name: "Sinh lý" });
    const archivedCourse = makeCourse({
      id: "course-archived",
      name: "Giải phẫu cũ",
      archived_at: "2026-12-30T08:00:00.000Z",
    });

    const chapters: Chapter[] = [
      {
        id: "ch-active",
        user_id: "u-1",
        course_id: activeCourse.id,
        title: "Chương 1 Sinh lý",
        description: null,
        order_index: 0,
        status: "completed",
        completed_at: "2026-12-20T00:00:00.000Z",
        created_at: "2026-09-01T00:00:00.000Z",
      },
      {
        id: "ch-archived",
        user_id: "u-1",
        course_id: archivedCourse.id,
        title: "Chương 1 Giải phẫu",
        description: null,
        order_index: 0,
        status: "completed",
        completed_at: "2026-12-20T00:00:00.000Z",
        created_at: "2026-09-01T00:00:00.000Z",
      },
    ];

    const reviewSchedules: ReviewSchedule[] = [
      {
        id: "rev-active",
        user_id: "u-1",
        course_id: activeCourse.id,
        chapter_id: "ch-active",
        stage_index: 1,
        next_review_date: "2026-12-29",
        last_reviewed_at: null,
        is_mastered: false,
      },
      {
        id: "rev-archived",
        user_id: "u-1",
        course_id: archivedCourse.id,
        chapter_id: "ch-archived",
        stage_index: 1,
        next_review_date: "2026-12-28",
        last_reviewed_at: null,
        is_mastered: false,
      },
    ];

    const milestones: CourseMilestone[] = [
      {
        id: "ms-active",
        user_id: "u-1",
        course_id: activeCourse.id,
        title: "Thi Sinh lý",
        milestone_type: "theory_exam",
        due_at: "2027-01-05T01:00:00.000Z",
        location: "Hội trường A",
        note: null,
        is_done: false,
        created_at: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "ms-archived",
        user_id: "u-1",
        course_id: archivedCourse.id,
        title: "Thi Giải phẫu",
        milestone_type: "theory_exam",
        due_at: "2027-01-02T01:00:00.000Z",
        location: "Phòng B1",
        note: null,
        is_done: false,
        created_at: "2026-12-01T00:00:00.000Z",
      },
    ];

    const clarifyItems: ClarifyItem[] = [
      {
        id: "cl-active",
        user_id: "u-1",
        course_id: activeCourse.id,
        chapter_id: "ch-active",
        document_id: null,
        page_number: null,
        snapshot_drive_file_id: null,
        title: "Câu hỏi Sinh lý",
        detail_markdown: "",
        priority: "normal",
        status: "open",
        resolution_note: null,
        created_at: "2026-12-20T00:00:00.000Z",
        resolved_at: null,
      },
      {
        id: "cl-archived",
        user_id: "u-1",
        course_id: archivedCourse.id,
        chapter_id: "ch-archived",
        document_id: null,
        page_number: null,
        snapshot_drive_file_id: null,
        title: "Câu hỏi Giải phẫu",
        detail_markdown: "",
        priority: "urgent",
        status: "open",
        resolution_note: null,
        created_at: "2026-12-21T00:00:00.000Z",
        resolved_at: null,
      },
    ];

    const prepChecklists: PrepChecklist[] = [
      {
        id: "prep-archived",
        user_id: "u-1",
        course_id: archivedCourse.id,
        target_date: "2027-01-01",
        items: [{ id: "p-1", text: "Đọc lại chương 1", done: false }],
        created_at: "2026-12-30T00:00:00.000Z",
      },
    ];

    const summary = buildDashboardSummaryFromData(
      {
        semesters: [BASE_SEMESTER],
        courses: [activeCourse, archivedCourse],
        chapters,
        classSchedules: [],
        scheduleExceptions: [],
        reviewSchedules,
        clarifyItems,
        prepChecklists,
        milestones,
        questions: [],
        documents: [],
      },
      new Date("2026-12-31T02:00:00.000Z")
    );

    expect(summary.dueReviews.map((r) => r.course.id)).toEqual([activeCourse.id]);
    expect(summary.overdueReviewCount).toBe(1);
    expect(summary.upcomingMilestones.map((m) => m.course.id)).toEqual([activeCourse.id]);
    expect(summary.openClarifyCount).toBe(1);
    expect(summary.recentClarifyItems.map((c) => c.item.id)).toEqual(["cl-active"]);
    expect(summary.tomorrowPrepChecklists).toHaveLength(0);
  });

  it("skips push reminder candidates for archived course milestones", () => {
    const activeCourse = makeCourse({ id: "c-active", name: "Active" });
    const archivedCourse = makeCourse({
      id: "c-archived",
      name: "Archived",
      archived_at: "2026-12-30T00:00:00.000Z",
    });
    const now = new Date("2026-12-31T01:05:00.000Z");
    const dueAt = "2027-01-01T01:00:00.000Z";

    const candidates = buildUpcomingMilestoneReminderCandidates({
      now,
      milestones: [
        {
          id: "m-1",
          user_id: "u-1",
          course_id: activeCourse.id,
          title: "Thi active",
          milestone_type: "theory_exam",
          due_at: dueAt,
          location: null,
          note: null,
          is_done: false,
          created_at: "2026-12-01T00:00:00.000Z",
        },
        {
          id: "m-2",
          user_id: "u-1",
          course_id: archivedCourse.id,
          title: "Thi archived",
          milestone_type: "theory_exam",
          due_at: dueAt,
          location: null,
          note: null,
          is_done: false,
          created_at: "2026-12-01T00:00:00.000Z",
        },
      ],
      courseMap: new Map([
        [activeCourse.id, activeCourse],
        [archivedCourse.id, archivedCourse],
      ]),
      offsetsMinutes: [1440],
      windowMinutes: 15,
    });

    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.title).toContain("Thi active");
  });

  it("archives a course in DemoRepository, auto-completes unfinished milestones, preserves hub data, and restores cleanly", async () => {
    const repo = createDemoRepository();
    const list = await repo.listCourses();
    const targetCourse = list[0]?.course;
    expect(targetCourse).toBeTruthy();

    const createdMs = await repo.createMilestone({
      course_id: targetCourse!.id,
      title: "Thi kết thúc test",
      milestone_type: "theory_exam",
      due_at: "2027-01-20T01:00:00.000Z",
    });
    const beforeHub = await repo.getCourseHubData(targetCourse!.id);
    const beforeDocsCount = beforeHub?.documents.length ?? 0;
    const beforeChaptersCount = beforeHub?.chapters.length ?? 0;

    const archivedResult = await repo.setCourseArchived(targetCourse!.id, true);
    expect(archivedResult.course.archived_at).toBeTruthy();
    expect(archivedResult.completedMilestonesCount).toBeGreaterThanOrEqual(1);

    const milestonesAfter = await repo.listMilestones(targetCourse!.id);
    expect(milestonesAfter.find((m) => m.id === createdMs.id)?.is_done).toBe(true);

    const archivedHub = await repo.getCourseHubData(targetCourse!.id);
    expect(archivedHub?.documents.length).toBe(beforeDocsCount);
    expect(archivedHub?.chapters.length).toBe(beforeChaptersCount);

    const restored = await repo.setCourseArchived(targetCourse!.id, false);
    expect(restored.course.archived_at).toBeNull();
    expect(restored.completedMilestonesCount).toBe(0);
  });
});
