import { beforeEach, describe, expect, it } from "vitest";
import {
  createDemoRepository,
  resetDemoData,
} from "@/lib/data/demo-repository";
import { buildDashboardSummaryFromData } from "@/lib/data/repository";
import {
  buildClarifyResolutionCalloutNode,
  calculateNextReview,
  EBBINGHAUS_INTERVALS,
} from "@/lib/ebbinghaus";
import { addDaysVn, getVnDateString } from "@/lib/timetable";
import type { Chapter, Course, ReviewSchedule, Semester } from "@/types/database";

describe("Phase 4: Ebbinghaus Spaced Repetition Engine", () => {
  const today = "2026-10-15";

  it("defines the standard [1, 3, 7, 14, 30] intervals", () => {
    expect([...EBBINGHAUS_INTERVALS]).toEqual([1, 3, 7, 14, 30]);
  });

  it("computes all 4 ratings accurately across stages", () => {
    // forgot resets to stage 0 (+1 day)
    expect(calculateNextReview(3, "forgot", today)).toEqual({
      stageIndex: 0,
      intervalDays: 1,
      nextReviewDate: "2026-10-16",
      isMastered: false,
    });

    // hard keeps current stage clamped to 0..4
    expect(calculateNextReview(0, "hard", today)).toEqual({
      stageIndex: 0,
      intervalDays: 1,
      nextReviewDate: "2026-10-16",
      isMastered: false,
    });
    expect(calculateNextReview(2, "hard", today)).toEqual({
      stageIndex: 2,
      intervalDays: 7,
      nextReviewDate: "2026-10-22",
      isMastered: false,
    });
    expect(calculateNextReview(4, "hard", today)).toEqual({
      stageIndex: 4,
      intervalDays: 30,
      nextReviewDate: "2026-11-14",
      isMastered: false,
    });

    // good advances +1 stage
    expect(calculateNextReview(0, "good", today)).toEqual({
      stageIndex: 1,
      intervalDays: 3,
      nextReviewDate: "2026-10-18",
      isMastered: false,
    });
    expect(calculateNextReview(3, "good", today)).toEqual({
      stageIndex: 4,
      intervalDays: 30,
      nextReviewDate: "2026-11-14",
      isMastered: false,
    });

    // easy jumps +2 stages
    expect(calculateNextReview(0, "easy", today)).toEqual({
      stageIndex: 2,
      intervalDays: 7,
      nextReviewDate: "2026-10-22",
      isMastered: false,
    });
    expect(calculateNextReview(2, "easy", today)).toEqual({
      stageIndex: 4,
      intervalDays: 30,
      nextReviewDate: "2026-11-14",
      isMastered: false,
    });
  });

  it("graduates to isMastered = true past stage 4", () => {
    expect(calculateNextReview(4, "good", today)).toEqual({
      stageIndex: 4,
      intervalDays: 30,
      nextReviewDate: "2026-11-14",
      isMastered: true,
    });

    expect(calculateNextReview(3, "easy", today)).toEqual({
      stageIndex: 4,
      intervalDays: 30,
      nextReviewDate: "2026-11-14",
      isMastered: true,
    });

    expect(calculateNextReview(4, "easy", today)).toEqual({
      stageIndex: 4,
      intervalDays: 30,
      nextReviewDate: "2026-11-14",
      isMastered: true,
    });
  });

  it("orders overdue reviews before today reviews and excludes mastered/future reviews", () => {
    const now = new Date("2026-10-15T05:00:00.000Z"); // 12:00 VN on 2026-10-15
    const sem: Semester = {
      id: "sem-1",
      user_id: "u-1",
      name: "HK1",
      start_date: "2026-09-01",
      end_date: "2026-12-31",
      is_active: true,
      created_at: "2026-09-01T00:00:00Z",
    };
    const course: Course = {
      id: "c-1",
      user_id: "u-1",
      semester_id: "sem-1",
      code: "MI1111",
      name: "Giải tích 1",
      credits: 4,
      category: "general",
      color_token: "lavender",
      emoji: "📐",
      instructor_name: null,
      target_grade: null,
      created_at: "2026-09-01T00:00:00Z",
    };
    const chapters: Chapter[] = ["ch-1", "ch-2", "ch-3", "ch-4", "ch-5"].map(
      (id, idx) => ({
        id,
        user_id: "u-1",
        course_id: course.id,
        title: `Chương ${idx + 1}`,
        description: null,
        order_index: idx + 1,
        status: "completed",
        completed_at: "2026-10-01T00:00:00Z",
        created_at: "2026-09-01T00:00:00Z",
      })
    );
    const reviewSchedules: ReviewSchedule[] = [
      {
        id: "r-today",
        user_id: "u-1",
        course_id: course.id,
        chapter_id: "ch-1",
        stage_index: 1,
        next_review_date: "2026-10-15",
        last_reviewed_at: null,
        is_mastered: false,
      },
      {
        id: "r-overdue-3d",
        user_id: "u-1",
        course_id: course.id,
        chapter_id: "ch-2",
        stage_index: 2,
        next_review_date: "2026-10-12",
        last_reviewed_at: null,
        is_mastered: false,
      },
      {
        id: "r-overdue-1d",
        user_id: "u-1",
        course_id: course.id,
        chapter_id: "ch-3",
        stage_index: 0,
        next_review_date: "2026-10-14",
        last_reviewed_at: null,
        is_mastered: false,
      },
      {
        id: "r-mastered",
        user_id: "u-1",
        course_id: course.id,
        chapter_id: "ch-4",
        stage_index: 4,
        next_review_date: "2026-10-10",
        last_reviewed_at: null,
        is_mastered: true,
      },
      {
        id: "r-future",
        user_id: "u-1",
        course_id: course.id,
        chapter_id: "ch-5",
        stage_index: 1,
        next_review_date: "2026-10-16",
        last_reviewed_at: null,
        is_mastered: false,
      },
    ];

    const summary = buildDashboardSummaryFromData(
      {
        semesters: [sem],
        courses: [course],
        chapters,
        classSchedules: [],
        scheduleExceptions: [],
        prepChecklists: [],
        clarifyItems: [],
        reviewSchedules,
        questions: [],
      },
      now
    );

    expect(summary.dueReviews.map((d) => d.review.id)).toEqual([
      "r-overdue-3d",
      "r-overdue-1d",
      "r-today",
    ]);
    expect(summary.dueReviews[0].isOverdue).toBe(true);
    expect(summary.dueReviews[1].isOverdue).toBe(true);
    expect(summary.dueReviews[2].isOverdue).toBe(false);
  });
});

describe("Phase 4: DemoRepository Ebbinghaus & Clarify Tracker", () => {
  beforeEach(async () => {
    await resetDemoData();
  });

  it("keeps chapter completion decoupled until user confirms activateChapterEbbinghaus", async () => {
    const repo = createDemoRepository();
    const courses = await repo.listCourses();
    const anatCourse = courses.find((c) => c.course.name === "Giải phẫu học")!;
    const ch2 = anatCourse.chapters.find((ch) => ch.order_index === 2)!;
    const ch3 = anatCourse.chapters.find((ch) => ch.order_index === 3)!;
    const tomorrow = getVnDateString(1);

    // Updating status to completed alone does not silently activate Ebbinghaus before user confirms
    const updatedCh2 = await repo.updateChapter(ch2.id, { status: "completed" });
    expect(updatedCh2.status).toBe("completed");

    const schedulesBeforeConfirm = await repo.listReviewSchedules(
      anatCourse.course.id
    );
    expect(schedulesBeforeConfirm.find((rs) => rs.chapter_id === ch2.id)).toBeUndefined();

    // User confirms -> activateChapterEbbinghaus creates tomorrow's +1d review
    const ch2Review = await repo.activateChapterEbbinghaus(
      anatCourse.course.id,
      ch2.id
    );
    expect(ch2Review.stage_index).toBe(0);
    expect(ch2Review.next_review_date).toBe(tomorrow);
    expect(ch2Review.is_mastered).toBe(false);

    // Direct activation for ch3
    const ch3Review = await repo.activateChapterEbbinghaus(
      anatCourse.course.id,
      ch3.id
    );
    expect(ch3Review.stage_index).toBe(0);
    expect(ch3Review.next_review_date).toBe(tomorrow);
    expect(ch3Review.is_mastered).toBe(false);
  });

  it("submits review ratings and schedules weak chapters for tomorrow", async () => {
    const repo = createDemoRepository();
    const today = getVnDateString(0);
    const tomorrow = getVnDateString(1);

    const initialSchedules = await repo.listReviewSchedules();
    const targetReview = initialSchedules[0];
    expect(targetReview).toBeDefined();

    // Advance with 'good' from stage 0 -> stage 1 (+3 days)
    const afterGood = await repo.submitReviewRating(targetReview.id, "good");
    expect(afterGood.stage_index).toBe(1);
    expect(afterGood.next_review_date).toBe(addDaysVn(today, 3));
    expect(afterGood.last_reviewed_at).not.toBeNull();
    expect(afterGood.is_mastered).toBe(false);

    // Advance with 'easy' from stage 1 -> stage 3 (+14 days)
    const afterEasy = await repo.submitReviewRating(targetReview.id, "easy");
    expect(afterEasy.stage_index).toBe(3);
    expect(afterEasy.next_review_date).toBe(addDaysVn(today, 14));
    expect(afterEasy.is_mastered).toBe(false);

    // Graduate with 'easy' from stage 3 -> mastered (+30 days)
    const afterGraduate = await repo.submitReviewRating(targetReview.id, "easy");
    expect(afterGraduate.stage_index).toBe(4);
    expect(afterGraduate.is_mastered).toBe(true);
    expect(afterGraduate.next_review_date).toBe(addDaysVn(today, 30));

    // Schedule weak chapters resets them back to stage 0 for tomorrow
    const courses = await repo.listCourses();
    const anatCourse = courses.find((c) => c.course.name === "Giải phẫu học")!;
    const ch1 = anatCourse.chapters[0];
    const ch2 = anatCourse.chapters[1];

    const weakScheduled = await repo.scheduleWeakChaptersForTomorrow(
      anatCourse.course.id,
      [ch1.id, ch2.id, ch1.id]
    );
    expect(weakScheduled).toHaveLength(2);
    for (const rs of weakScheduled) {
      expect(rs.stage_index).toBe(0);
      expect(rs.next_review_date).toBe(tomorrow);
      expect(rs.is_mastered).toBe(false);
    }
  });

  it("lists, filters, sorts, updates (resolved_at lifecycle), and deletes clarify items", async () => {
    const repo = createDemoRepository();
    const courses = await repo.listCourses();
    const nursingCourse = courses.find((c) => c.course.name === "Điều dưỡng cơ bản")!;

    const created = await repo.createClarifyItem({
      course_id: nursingCourse.course.id,
      chapter_id: nursingCourse.chapters[0].id,
      title: "Vị trí tiêm bắp cơ mông an toàn",
      detail_markdown: "Chưa rõ cách chia 1/4 trên ngoài để tránh dây thần kinh tọa",
      priority: "urgent",
    });
    expect(created.resolved_at).toBeNull();

    // Urgent open items appear first
    const listAll = await repo.listClarifyItems();
    expect(listAll.length).toBeGreaterThanOrEqual(3);
    expect(listAll[0].item.priority).toBe("urgent");
    expect(listAll[0].item.status).toBe("open");
    expect(listAll[0].course?.id).toBe(nursingCourse.course.id);

    // Resolve -> automatically sets resolved_at
    const resolved = await repo.updateClarifyItem(created.id, {
      status: "resolved",
      resolution_note: "Chia mông làm 4 phần và tiêm vào góc 1/4 trên ngoài.",
    });
    expect(resolved.status).toBe("resolved");
    expect(resolved.resolved_at).not.toBeNull();
    expect(resolved.resolution_note).toBe(
      "Chia mông làm 4 phần và tiêm vào góc 1/4 trên ngoài."
    );

    // Resolved item moves after open/in_progress items
    const sortedAfterResolve = await repo.listClarifyItems();
    expect(sortedAfterResolve[sortedAfterResolve.length - 1].item.id).toBe(
      created.id
    );

    // Reopen -> clears resolved_at
    const reopened = await repo.updateClarifyItem(created.id, {
      status: "in_progress",
    });
    expect(reopened.status).toBe("in_progress");
    expect(reopened.resolved_at).toBeNull();

    // Filter by status & priority
    const urgentOnly = await repo.listClarifyItems({
      courseId: nursingCourse.course.id,
      priority: "urgent",
      status: "in_progress",
    });
    expect(urgentOnly).toHaveLength(1);
    expect(urgentOnly[0].item.id).toBe(created.id);

    await repo.deleteClarifyItem(created.id);
    const afterDelete = await repo.listClarifyItems({
      courseId: nursingCourse.course.id,
    });
    expect(afterDelete.some((e) => e.item.id === created.id)).toBe(false);
  });

  it("keeps ensureTomorrowPrepChecklists in sync when clarify items are created, resolved, or deleted", async () => {
    const repo = createDemoRepository();
    const courses = await repo.listCourses();
    // Điều dưỡng cơ bản has a lecture & lab tomorrow in demo-seed
    const nursingCourse = courses.find((c) => c.course.name === "Điều dưỡng cơ bản")!;

    const clarify = await repo.createClarifyItem({
      course_id: nursingCourse.course.id,
      chapter_id: nursingCourse.chapters[0].id,
      title: "Hỏi giảng viên về hệ số dây truyền vi giọt",
      priority: "urgent",
    });

    const afterCreate = await repo.ensureTomorrowPrepChecklists();
    const nursingChecklist1 = afterCreate.find(
      (entry) => entry.course.id === nursingCourse.course.id
    );
    expect(nursingChecklist1).toBeDefined();
    expect(
      nursingChecklist1!.checklist.items.some(
        (i) =>
          i.id === `prep-clarify-${clarify.id}` &&
          i.text.includes("Hỏi giảng viên về hệ số dây truyền vi giọt")
      )
    ).toBe(true);

    // Rename clarify item -> checklist text updates
    await repo.updateClarifyItem(clarify.id, {
      title: "Hỏi giảng viên cách đổi giọt/phút sang mL/giờ",
    });
    const afterRename = await repo.ensureTomorrowPrepChecklists();
    const nursingChecklist2 = afterRename.find(
      (entry) => entry.course.id === nursingCourse.course.id
    )!;
    expect(
      nursingChecklist2.checklist.items.some(
        (i) =>
          i.id === `prep-clarify-${clarify.id}` &&
          i.text === "Câu hỏi cần hỏi GV: Hỏi giảng viên cách đổi giọt/phút sang mL/giờ"
      )
    ).toBe(true);

    // Resolve clarify item -> removed from tomorrow prep checklist
    await repo.updateClarifyItem(clarify.id, {
      status: "resolved",
      resolution_note: "1 mL/giờ ~ 20/60 giọt/phút với dây chuẩn",
    });
    const afterResolve = await repo.ensureTomorrowPrepChecklists();
    const nursingChecklist3 = afterResolve.find(
      (entry) => entry.course.id === nursingCourse.course.id
    )!;
    expect(
      nursingChecklist3.checklist.items.some(
        (i) => i.id === `prep-clarify-${clarify.id}`
      )
    ).toBe(false);

    // Reopen and then delete -> added back then removed on delete
    await repo.updateClarifyItem(clarify.id, { status: "open" });
    const afterReopen = await repo.ensureTomorrowPrepChecklists();
    expect(
      afterReopen
        .find((entry) => entry.course.id === nursingCourse.course.id)!
        .checklist.items.some((i) => i.id === `prep-clarify-${clarify.id}`)
    ).toBe(true);

    await repo.deleteClarifyItem(clarify.id);
    const afterDelete = await repo.ensureTomorrowPrepChecklists();
    expect(
      afterDelete
        .find((entry) => entry.course.id === nursingCourse.course.id)!
        .checklist.items.some((i) => i.id === `prep-clarify-${clarify.id}`)
    ).toBe(false);
  });

  it("appends a TipTap callout node with clarify resolution to the chapter's primary Note", async () => {
    const repo = createDemoRepository();
    const entries = await repo.listClarifyItems();
    const calcClarify = entries.find(
      (e) => e.item.id === "70000000-0000-4000-8000-000000000001"
    )!;

    const resolved = await repo.updateClarifyItem(calcClarify.item.id, {
      status: "resolved",
      resolution_note:
        "Đạo hàm phải bằng +1 còn đạo hàm trái bằng -1 nên không tồn tại đạo hàm tại 0.",
    });

    const calloutPreview = buildClarifyResolutionCalloutNode(resolved);
    expect(calloutPreview.calloutNode.type).toBe("callout");
    expect(calloutPreview.plainText).toContain(resolved.title);
    expect(calloutPreview.plainText).toContain(resolved.resolution_note!);

    const { note, clarifyItem } =
      await repo.appendClarifyResolutionToChapterNote(resolved.id);

    expect(clarifyItem.id).toBe(resolved.id);
    const contentNodes = (
      note.content_json as { content?: Array<{ type?: string; content?: unknown[] }> }
    ).content;
    expect(Array.isArray(contentNodes)).toBe(true);

    const calloutNodes = contentNodes!.filter((n) => n.type === "callout");
    expect(calloutNodes.length).toBeGreaterThanOrEqual(1);
    const serializedCallout = JSON.stringify(calloutNodes[calloutNodes.length - 1]);
    expect(serializedCallout).toContain(resolved.title);
    expect(serializedCallout).toContain(resolved.resolution_note!);
    expect(note.content_text).toContain(resolved.title);
    expect(note.content_text).toContain(resolved.resolution_note!);

    // Clarify item without chapter_id throws a clear error
    const courses = await repo.listCourses();
    const noChapterClarify = await repo.createClarifyItem({
      course_id: courses[0].course.id,
      chapter_id: null,
      title: "Câu hỏi chung toàn môn",
    });
    await expect(
      repo.appendClarifyResolutionToChapterNote(noChapterClarify.id)
    ).rejects.toThrow("chưa gắn với chương học");
  });

  it("lists chapter questions up to limit for the Ebbinghaus mini-quiz", async () => {
    const repo = createDemoRepository();
    const courses = await repo.listCourses();
    const anatCourse = courses.find((c) => c.course.name === "Giải phẫu học")!;
    const ch2 = anatCourse.chapters.find((ch) => ch.order_index === 2)!;

    const questions = await repo.listChapterQuestions(ch2.id, 5);
    expect(questions.length).toBeGreaterThan(0);
    expect(questions.length).toBeLessThanOrEqual(5);
    expect(questions.every((q) => q.chapter_id === ch2.id)).toBe(true);
    // Question with higher wrong_count should appear first
    expect(questions[0].wrong_count).toBeGreaterThanOrEqual(
      questions[questions.length - 1].wrong_count
    );
  });
});
