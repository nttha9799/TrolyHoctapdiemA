import { beforeEach, describe, expect, it } from "vitest";
import { parseQuestionsCsv } from "@/lib/csv-questions";
import {
  createDemoRepository,
  resetDemoData,
} from "@/lib/data/demo-repository";
import {
  calculateCatchUpSpread,
  compressReviewsForUpcomingExams,
} from "@/lib/ebbinghaus";
import { gradeExamSession, isAnswerCorrect } from "@/lib/exam-engine";
import {
  QuizImportQuestionSchema,
  sanitizeAndParseAiJson,
} from "@/lib/schemas/ai-import";
import {
  addDaysVn,
  buildTomorrowPrepItems,
  findCurrentOrNextCourseForCapture,
} from "@/lib/timetable";
import type {
  Chapter,
  ClassSchedule,
  Course,
  CourseMilestone,
  ExamAnswerRecord,
  Question,
  ReviewSchedule,
  ScheduleException,
  Semester,
} from "@/types/database";

describe("StudyOS v1.1 Nursing Edition — Core Backend Features", () => {
  beforeEach(async () => {
    await resetDemoData();
  });

  it("seeds the Vietnamese Nursing Demo Dataset with 3 courses (no codes), 3 milestones, and 12 questions (3 open_ended)", async () => {
    const repo = createDemoRepository();
    const courses = await repo.listCourses();
    expect(courses).toHaveLength(3);
    expect(courses.map((c) => c.course.name)).toEqual([
      "Giải phẫu học",
      "Sinh lý học",
      "Điều dưỡng cơ bản",
    ]);
    expect(courses.every((c) => c.course.code === null)).toBe(true);

    const questions = await repo.listQuestions();
    expect(questions).toHaveLength(12);
    expect(
      questions.filter((q) => q.question_type === "open_ended")
    ).toHaveLength(3);

    const milestones = await repo.listMilestones();
    expect(milestones).toHaveLength(3);

    const guides = await repo.listStudyGuides();
    expect(guides.length).toBeGreaterThanOrEqual(1);
    expect(guides[0].title).toContain("Dấu hiệu sinh tồn & Truyền dịch");
  });

  it("#1 searchAll searches across notes, highlights, clarify, study_guides, and questions", async () => {
    const repo = createDemoRepository();

    const empty = await repo.searchAll("   ");
    expect(empty.total).toBe(0);
    expect(empty.hits).toEqual([]);

    // Query hitting Nursing content across multiple categories
    const infusionRes = await repo.searchAll("truyền dịch");
    expect(infusionRes.total).toBeGreaterThanOrEqual(2);
    expect(infusionRes.counts.note).toBeGreaterThanOrEqual(1);
    expect(infusionRes.counts.study_guide).toBeGreaterThanOrEqual(1);

    const veinRes = await repo.searchAll("tĩnh mạch");
    expect(veinRes.total).toBeGreaterThanOrEqual(3);
    expect(veinRes.counts.note).toBeGreaterThanOrEqual(1);
    expect(veinRes.counts.question).toBeGreaterThanOrEqual(1);

    // Unaccented search query also matches Vietnamese content
    const unaccentedRes = await repo.searchAll("van hai la");
    expect(unaccentedRes.counts.highlight).toBeGreaterThanOrEqual(1);

    // Search hitting clarify items & open_ended questions
    const phoiRes = await repo.searchAll("phế quản");
    expect(phoiRes.counts.highlight).toBeGreaterThanOrEqual(1);
    expect(phoiRes.counts.question).toBeGreaterThanOrEqual(1);

    const clarifyRes = await repo.searchAll("phơi nhiễm kim tiêm");
    expect(clarifyRes.counts.clarify).toBeGreaterThanOrEqual(1);
  });

  it("#2 grades open_ended questions with correct (1.0), partial (0.5), and wrong/unset (0) self-grade", async () => {
    const q1: Question = {
      id: "q-open-1",
      user_id: "u-1",
      course_id: "c-1",
      chapter_id: "ch-1",
      question_type: "open_ended",
      difficulty: "hard",
      prompt_md: "Nêu xử trí phản vệ độ II.",
      options: [],
      correct_option_ids: [],
      explanation_md: "Ngừng thuốc, tiêm bắp Adrenalin 0.5 mg.",
      source_page: "Trang 10",
      wrong_count: 0,
      consecutive_correct: 0,
      created_at: "2026-10-01T00:00:00Z",
    };
    const q2: Question = { ...q1, id: "q-open-2", wrong_count: 1, consecutive_correct: 1 };
    const q3: Question = { ...q1, id: "q-open-3" };
    const q4: Question = {
      ...q1,
      id: "q-sc-4",
      question_type: "single_choice",
      options: [
        { id: "A", text_md: "Đúng" },
        { id: "B", text_md: "Sai" },
      ],
      correct_option_ids: ["A"],
    };

    expect(isAnswerCorrect(q1, [], "correct")).toBe(true);
    expect(isAnswerCorrect(q1, [], "partial")).toBe(false);
    expect(isAnswerCorrect(q1, [], "wrong")).toBe(false);
    expect(isAnswerCorrect(q1, [])).toBe(false);

    const answers: ExamAnswerRecord[] = [
      {
        question_id: "q-open-1",
        selected_ids: [],
        is_correct: false,
        flagged: false,
        self_grade: "partial",
        open_answer_text: "Ngừng thuốc truyền và gọi bác sĩ.",
      },
      {
        question_id: "q-open-2",
        selected_ids: [],
        is_correct: false,
        flagged: false,
        self_grade: "correct",
        open_answer_text: "Ngừng thuốc, tiêm bắp Adrenalin 0.5mg, thở oxy.",
      },
      {
        question_id: "q-open-3",
        selected_ids: [],
        is_correct: false,
        flagged: false,
        self_grade: "wrong",
      },
      {
        question_id: "q-sc-4",
        selected_ids: ["A"],
        is_correct: false,
        flagged: false,
      },
    ];

    const graded = gradeExamSession([q1, q2, q3, q4], answers);

    // 2 fully correct (q2, q4) + 1 partial (0.5 on q1) => 2.5 / 4 * 10 = 6.25
    expect(graded.correctCount).toBe(2);
    expect(graded.totalQuestions).toBe(4);
    expect(graded.score10).toBe(6.25);

    expect(graded.gradedAnswers[0].is_correct).toBe(false);
    expect(graded.gradedAnswers[0].self_grade).toBe("partial");
    expect(graded.gradedAnswers[0].open_answer_text).toBe(
      "Ngừng thuốc truyền và gọi bác sĩ."
    );
    expect(graded.gradedAnswers[1].is_correct).toBe(true);

    // Partial counts toward Mistakes Notebook (wrong_count + 1, consecutive_correct = 0)
    expect(graded.questionMasteryUpdates).toEqual([
      { questionId: "q-open-1", wrong_count: 1, consecutive_correct: 0 },
      { questionId: "q-open-2", wrong_count: 1, consecutive_correct: 2 },
      { questionId: "q-open-3", wrong_count: 1, consecutive_correct: 0 },
      { questionId: "q-sc-4", wrong_count: 0, consecutive_correct: 1 },
    ]);

    // Also verify end-to-end via DemoRepository
    const repo = createDemoRepository();
    const courses = await repo.listCourses();
    const nursing = courses.find((c) => c.course.name === "Điều dưỡng cơ bản")!;
    const session = await repo.createExamSession({
      course_id: nursing.course.id,
      mode: "practice",
      count: 4,
      shuffle_questions: false,
    });
    const detail = await repo.getExamSession(session.id);
    expect(detail!.questions.some((q) => q.question_type === "open_ended")).toBe(
      true
    );

    const submitted = await repo.submitExamSession(
      session.id,
      detail!.questions.map((q) =>
        q.question_type === "open_ended"
          ? {
              question_id: q.id,
              selected_ids: [],
              is_correct: false,
              flagged: false,
              self_grade: "partial",
              open_answer_text: "Ý chính phản vệ",
            }
          : {
              question_id: q.id,
              selected_ids: q.correct_option_ids,
              is_correct: false,
              flagged: false,
            }
      )
    );
    // 3 objective correct (3.0) + 1 open_ended partial (0.5) = 3.5 / 4 * 10 = 8.75
    expect(submitted.session.correct_count).toBe(3);
    expect(submitted.session.score_10).toBe(8.75);
  });

  it("#5 compresses reviews for upcoming exams (<= 14d) and spreads >= 5 overdue reviews across +1..+3 days", async () => {
    const today = "2026-10-15";
    const milestones: CourseMilestone[] = [
      {
        id: "m-exam-5d",
        user_id: "u-1",
        course_id: "c-nursing",
        title: "Thi OSCE Tiêm bắp & Truyền dịch",
        milestone_type: "practical_exam",
        due_at: "2026-10-20T08:00:00+07:00", // +5 days
        location: "P.204",
        note: null,
        is_done: false,
        created_at: "2026-10-01T00:00:00Z",
      },
      {
        id: "m-clinical-2d",
        user_id: "u-1",
        course_id: "c-anat",
        title: "Đi lâm sàng Khoa Nội",
        milestone_type: "clinical_rotation", // NOT theory_exam / practical_exam
        due_at: "2026-10-17T07:00:00+07:00",
        location: "BV",
        note: null,
        is_done: false,
        created_at: "2026-10-01T00:00:00Z",
      },
      {
        id: "m-exam-16d",
        user_id: "u-1",
        course_id: "c-physio",
        title: "Thi Sinh lý (xa > 14 ngày)",
        milestone_type: "theory_exam",
        due_at: "2026-10-31T08:00:00+07:00", // +16 days (> 14d)
        location: null,
        note: null,
        is_done: false,
        created_at: "2026-10-01T00:00:00Z",
      },
    ];

    const reviews: ReviewSchedule[] = [
      {
        id: "r-due-today",
        user_id: "u-1",
        course_id: "c-nursing",
        chapter_id: "ch-n1",
        stage_index: 1,
        next_review_date: today,
        last_reviewed_at: null,
        is_mastered: false,
      },
      {
        id: "r-pulled-stage2",
        user_id: "u-1",
        course_id: "c-nursing",
        chapter_id: "ch-n2",
        stage_index: 2,
        next_review_date: "2026-10-18", // <= 2026-10-20 examDate
        last_reviewed_at: null,
        is_mastered: false,
      },
      {
        id: "r-pulled-stage0",
        user_id: "u-1",
        course_id: "c-nursing",
        chapter_id: "ch-n3",
        stage_index: 0,
        next_review_date: "2026-10-20", // <= examDate, earlier stage -> prioritized before stage 2
        last_reviewed_at: null,
        is_mastered: false,
      },
      {
        id: "r-after-exam",
        user_id: "u-1",
        course_id: "c-nursing",
        chapter_id: "ch-n4",
        stage_index: 3,
        next_review_date: "2026-10-21", // > examDate -> excluded
        last_reviewed_at: null,
        is_mastered: false,
      },
      {
        id: "r-anat-future",
        user_id: "u-1",
        course_id: "c-anat",
        chapter_id: "ch-a1",
        stage_index: 0,
        next_review_date: "2026-10-16", // clinical_rotation does not trigger compression
        last_reviewed_at: null,
        is_mastered: false,
      },
      {
        id: "r-physio-future",
        user_id: "u-1",
        course_id: "c-physio",
        chapter_id: "ch-p1",
        stage_index: 0,
        next_review_date: "2026-10-25", // exam > 14d -> not compressed
        last_reviewed_at: null,
        is_mastered: false,
      },
    ];

    const compressed = compressReviewsForUpcomingExams(
      reviews,
      milestones,
      today
    );
    expect(compressed.map((r) => r.id)).toEqual([
      "r-due-today",
      "r-pulled-stage0",
      "r-pulled-stage2",
    ]);
    expect(compressed.every((r) => r.isExamCompressed === true)).toBe(true);
    expect(compressed[0].daysUntilExam).toBe(5);
    expect(compressed[0].upcomingExamTitle).toBe(
      "Thi OSCE Tiêm bắp & Truyền dịch"
    );

    // Overdue Catch-Up Spread for >= 5 overdue reviews
    const overdue: ReviewSchedule[] = Array.from({ length: 6 }, (_, i) => ({
      id: `overdue-${i + 1}`,
      user_id: "u-1",
      course_id: "c-nursing",
      chapter_id: `ch-${i + 1}`,
      stage_index: 0,
      next_review_date: addDaysVn(today, -(6 - i)),
      last_reviewed_at: null,
      is_mastered: false,
    }));

    const spread = calculateCatchUpSpread(overdue, today, 3);
    expect(spread).toHaveLength(6);
    const countsByDate = new Map<string, number>();
    for (const item of spread) {
      countsByDate.set(
        item.next_review_date,
        (countsByDate.get(item.next_review_date) ?? 0) + 1
      );
    }
    expect(countsByDate.get(addDaysVn(today, 1))).toBe(2);
    expect(countsByDate.get(addDaysVn(today, 2))).toBe(2);
    expect(countsByDate.get(addDaysVn(today, 3))).toBe(2);

    // Also test repository spreadOverdueReviews & milestone CRUD
    const repo = createDemoRepository();
    const createdMilestone = await repo.createMilestone({
      course_id: "20000000-0000-4000-8000-000000000002",
      title: "Nộp báo cáo thực tập Sinh lý",
      milestone_type: "assignment_deadline",
      due_at: new Date(Date.now() + 3 * 86_400_000).toISOString(),
    });
    expect(createdMilestone.is_done).toBe(false);
    const toggledMilestone = await repo.updateMilestone(createdMilestone.id, {
      is_done: true,
    });
    expect(toggledMilestone.is_done).toBe(true);
    await repo.deleteMilestone(createdMilestone.id);
  });

  it("#7 findCurrentOrNextCourseForCapture selects active, ±45m, or upcoming class and Nursing prep items", () => {
    const semester: Semester = {
      id: "sem-1",
      user_id: "u-1",
      name: "HK1",
      start_date: "2026-09-07", // Monday
      end_date: "2026-12-27",
      is_active: true,
      created_at: "2026-09-01T00:00:00Z",
    };

    const anatCourse: Course = {
      id: "c-anat",
      user_id: "u-1",
      semester_id: "sem-1",
      code: null,
      name: "Giải phẫu học",
      credits: 4,
      category: "general",
      color_token: "rose",
      emoji: "🩺",
      instructor_name: null,
      target_grade: null,
      created_at: "2026-09-01T00:00:00Z",
    };

    const nursingCourse: Course = {
      id: "c-nursing",
      user_id: "u-1",
      semester_id: "sem-1",
      code: null,
      name: "Điều dưỡng cơ bản",
      credits: 4,
      category: "major",
      color_token: "peach",
      emoji: "💉",
      instructor_name: null,
      target_grade: null,
      created_at: "2026-09-01T00:00:00Z",
    };

    const chapters: Chapter[] = [
      {
        id: "ch-a1",
        user_id: "u-1",
        course_id: "c-anat",
        title: "Chương 1",
        description: null,
        order_index: 1,
        status: "completed",
        completed_at: "2026-09-08T00:00:00Z",
        created_at: "2026-09-01T00:00:00Z",
      },
      {
        id: "ch-a2",
        user_id: "u-1",
        course_id: "c-anat",
        title: "Chương 2",
        description: null,
        order_index: 2,
        status: "in_progress",
        completed_at: null,
        created_at: "2026-09-01T00:00:00Z",
      },
      {
        id: "ch-n1",
        user_id: "u-1",
        course_id: "c-nursing",
        title: "Chương 1 ĐD",
        description: null,
        order_index: 1,
        status: "not_started",
        completed_at: null,
        created_at: "2026-09-01T00:00:00Z",
      },
    ];

    // Monday 2026-09-07 (day_of_week = 1)
    const schedules: ClassSchedule[] = [
      {
        id: "sc-morning",
        user_id: "u-1",
        course_id: "c-anat",
        session_type: "lecture",
        day_of_week: 1,
        start_time: "08:00:00",
        end_time: "10:00:00",
        room: "GĐ-A201",
        instructor: null,
        start_week: 1,
        end_week: 15,
        week_parity: "all",
        created_at: "2026-09-01T00:00:00Z",
      },
      {
        id: "sc-afternoon",
        user_id: "u-1",
        course_id: "c-nursing",
        session_type: "lab",
        day_of_week: 1,
        start_time: "14:00:00",
        end_time: "16:30:00",
        room: "Lab 204",
        instructor: null,
        start_week: 1,
        end_week: 15,
        week_parity: "all",
        created_at: "2026-09-01T00:00:00Z",
      },
    ];

    // 1. Active class at 08:30 VN
    const activePick = findCurrentOrNextCourseForCapture(
      semester,
      schedules,
      [],
      [anatCourse, nursingCourse],
      chapters,
      new Date("2026-09-07T08:30:00+07:00")
    );
    expect(activePick).toEqual({
      courseId: "c-anat",
      chapterId: "ch-a2",
      sessionLabel: "Giải phẫu học • Lý thuyết (08:00–10:00 • GĐ-A201)",
    });

    // 2. Within +30 mins after morning class ended (10:30 VN) -> picks morning class (within ±45m)
    const justEndedPick = findCurrentOrNextCourseForCapture(
      semester,
      schedules,
      [],
      [anatCourse, nursingCourse],
      chapters,
      new Date("2026-09-07T10:30:00+07:00")
    );
    expect(justEndedPick?.courseId).toBe("c-anat");

    // 3. At 11:30 VN (> 45m after 10:00, before 14:00) -> picks nearest upcoming afternoon class
    const upcomingPick = findCurrentOrNextCourseForCapture(
      semester,
      schedules,
      [],
      [anatCourse, nursingCourse],
      chapters,
      new Date("2026-09-07T11:30:00+07:00")
    );
    expect(upcomingPick).toEqual({
      courseId: "c-nursing",
      chapterId: "ch-n1",
      sessionLabel: "Điều dưỡng cơ bản • Tiền lâm sàng (14:00–16:30 • Lab 204)",
    });

    // 4. Cancelled afternoon class -> returns null at 11:30 VN
    const cancelAfternoon: ScheduleException = {
      id: "ex-cancel",
      user_id: "u-1",
      schedule_id: "sc-afternoon",
      exception_date: "2026-09-07",
      exception_type: "cancelled",
      new_date: null,
      new_start_time: null,
      new_end_time: null,
      new_room: null,
      note: null,
      created_at: "2026-09-07T00:00:00Z",
    };
    const afterCancel = findCurrentOrNextCourseForCapture(
      semester,
      schedules,
      [cancelAfternoon],
      [anatCourse, nursingCourse],
      chapters,
      new Date("2026-09-07T11:30:00+07:00")
    );
    expect(afterCancel).toBeNull();

    // 5. Nursing lab & seminar prep hints + milestone <= 2 days
    const prepItems = buildTomorrowPrepItems(
      "c-nursing",
      chapters,
      [],
      [],
      {
        sessionTypes: ["lab", "seminar"],
        todayVnDate: "2026-09-07",
        milestones: [
          {
            id: "ms-1",
            user_id: "u-1",
            course_id: "c-nursing",
            title: "Đi lâm sàng Khoa Nội",
            milestone_type: "clinical_rotation",
            due_at: "2026-09-09T07:00:00+07:00",
            location: "Khoa Nội",
            note: null,
            is_done: false,
            created_at: "2026-09-01T00:00:00Z",
          },
        ],
      }
    );
    expect(
      prepItems.some((i) =>
        i.text.includes("Chuẩn bị bảng kiểm quy trình & dụng cụ thực hành")
      )
    ).toBe(true);
    expect(
      prepItems.some((i) =>
        i.text.includes("Mang áo blouse, ống nghe & sổ tay lâm sàng")
      )
    ).toBe(true);
    expect(
      prepItems.some((i) => i.text.includes("Đi lâm sàng Khoa Nội"))
    ).toBe(true);
  });

  it("validates open_ended questions in AI JSON import and CSV parser", () => {
    const validOpenEnded = QuizImportQuestionSchema.safeParse({
      question_type: "open_ended",
      difficulty: "hard",
      prompt_md: "Nêu quy trình rửa tay thường quy 6 bước của Bộ Y tế.",
      options: [],
      correct_option_ids: [],
      explanation_md: "Barêm: Đủ 6 bước chà lòng, mu, kẽ, mặt ngoài, ngón cái, đầu ngón tay.",
    });
    expect(validOpenEnded.success).toBe(true);

    // Rejects open_ended without barêm explanation_md
    const missingExplanation = QuizImportQuestionSchema.safeParse({
      question_type: "open_ended",
      difficulty: "medium",
      prompt_md: "Câu hỏi tự luận thiếu barêm",
      options: [],
      correct_option_ids: [],
      explanation_md: "",
    });
    expect(missingExplanation.success).toBe(false);

    // Rejects open_ended with non-empty options
    const withOptions = QuizImportQuestionSchema.safeParse({
      question_type: "open_ended",
      difficulty: "medium",
      prompt_md: "Câu hỏi tự luận có options",
      options: [{ id: "A", text_md: "Sai" }],
      correct_option_ids: [],
      explanation_md: "Barêm đáp án.",
    });
    expect(withOptions.success).toBe(false);

    const parsedAi = sanitizeAndParseAiJson(
      JSON.stringify({
        version: "1.0",
        type: "quiz_batch",
        questions: [
          {
            question_type: "open_ended",
            difficulty: "medium",
            prompt_md: "Trình bày cách xác định mạch quay và các chỉ số cần ghi nhận.",
            options: [],
            correct_option_ids: [],
            explanation_md: "Barêm: Tần số (lần/phút), nhịp đều/không đều, cường độ (mạnh/yếu).",
          },
        ],
      }),
      "quiz_batch"
    );
    expect(parsedAi.ok).toBe(true);

    const csvWithOpenEnded = [
      "question_type,difficulty,prompt_md,option_a,option_b,option_c,option_d,correct_option_ids,explanation_md,source_page",
      '"open_ended","hard","Nêu 3 dấu hiệu nhận biết thoát mạch khi truyền dịch?","","","","","","Barêm: Sưng nề, đau rát tại vị trí tiêm, dịch chảy chậm hoặc ngừng chảy.","Trang 40"',
    ].join("\n");
    const csvOk = parseQuestionsCsv(csvWithOpenEnded);
    expect(csvOk.ok).toBe(true);
    if (csvOk.ok) {
      expect(csvOk.questions[0].question_type).toBe("open_ended");
      expect(csvOk.questions[0].options).toEqual([]);
      expect(csvOk.questions[0].correct_option_ids).toEqual([]);
    }

    const csvInvalidOpenEnded = [
      "question_type,difficulty,prompt_md,option_a,option_b,option_c,option_d,correct_option_ids,explanation_md,source_page",
      '"open_ended","hard","Thiếu barêm đáp án","","","","","","",""',
    ].join("\n");
    const csvErr = parseQuestionsCsv(csvInvalidOpenEnded);
    expect(csvErr.ok).toBe(false);
    if (!csvErr.ok) {
      expect(csvErr.errors[0].message).toContain("explanation_md");
    }
  });
});
