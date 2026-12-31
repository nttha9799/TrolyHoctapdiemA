import { beforeEach, describe, expect, it } from "vitest";
import {
  createDemoRepository,
  resetDemoData,
} from "@/lib/data/demo-repository";
import { createExamSessionSchema } from "@/lib/data/repository";
import {
  gradeExamSession,
  isAnswerCorrect,
  selectExamQuestions,
  shuffleArray,
} from "@/lib/exam-engine";
import type { ExamAnswerRecord, Question } from "@/types/database";

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: "q-1",
    user_id: "user-1",
    course_id: "course-1",
    chapter_id: "chap-1",
    question_type: "single_choice",
    difficulty: "medium",
    prompt_md: "Câu hỏi mẫu?",
    options: [
      { id: "a", text_md: "A" },
      { id: "b", text_md: "B" },
      { id: "c", text_md: "C" },
      { id: "d", text_md: "D" },
    ],
    correct_option_ids: ["a"],
    explanation_md: "Giải thích",
    source_page: "tr. 10",
    wrong_count: 0,
    consecutive_correct: 0,
    created_at: "2026-10-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("Phase 6: Exam Simulator Engine", () => {
  beforeEach(async () => {
    await resetDemoData();
  });

  it("shuffleArray returns a permutation without mutating the source array", () => {
    const source = [1, 2, 3, 4, 5, 6];
    const snapshot = [...source];
    const shuffled = shuffleArray(source);

    expect(source).toEqual(snapshot);
    expect(shuffled).toHaveLength(source.length);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(snapshot);
  });

  it("selectExamQuestions filters correctly and generates option_order when requested", () => {
    const bank: Question[] = [
      makeQuestion({
        id: "q-1",
        course_id: "c-1",
        chapter_id: "ch-1",
        difficulty: "easy",
        wrong_count: 2,
        consecutive_correct: 0,
      }),
      makeQuestion({
        id: "q-2",
        course_id: "c-1",
        chapter_id: "ch-2",
        difficulty: "hard",
        wrong_count: 1,
        consecutive_correct: 2, // graduated out of mistakes
      }),
      makeQuestion({
        id: "q-3",
        course_id: "c-1",
        chapter_id: "ch-1",
        difficulty: "hard",
        wrong_count: 1,
        consecutive_correct: 1, // still in mistakes
      }),
      makeQuestion({
        id: "q-4",
        course_id: "c-2",
        chapter_id: "ch-9",
        difficulty: "hard",
      }),
    ];

    const filtered = selectExamQuestions(bank, {
      courseId: "c-1",
      chapterIds: ["ch-1"],
      mistakesOnly: true,
      difficulty: "hard",
      count: 10,
      shuffleQuestions: false,
      shuffleOptions: true,
    });

    expect(filtered.selectedQuestions.map((q) => q.id)).toEqual(["q-3"]);
    expect(filtered.questionOrder).toEqual(["q-3"]);
    expect(filtered.initialAnswers).toHaveLength(1);
    expect(filtered.initialAnswers[0].option_order).toBeDefined();
    expect([...filtered.initialAnswers[0].option_order!].sort()).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);

    const noShuffleOpts = selectExamQuestions(bank, {
      courseId: "c-1",
      count: 2,
      shuffleQuestions: false,
      shuffleOptions: false,
    });
    expect(noShuffleOpts.selectedQuestions).toHaveLength(2);
    expect(noShuffleOpts.initialAnswers[0].option_order).toBeUndefined();
  });

  it("grades single_choice and true_false strictly", () => {
    const sc = makeQuestion({
      question_type: "single_choice",
      correct_option_ids: ["b"],
    });
    expect(isAnswerCorrect(sc, ["b"])).toBe(true);
    expect(isAnswerCorrect(sc, ["a"])).toBe(false);
    expect(isAnswerCorrect(sc, ["a", "b"])).toBe(false);
    expect(isAnswerCorrect(sc, [])).toBe(false);

    const tf = makeQuestion({
      question_type: "true_false",
      options: [
        { id: "true", text_md: "Đúng" },
        { id: "false", text_md: "Sai" },
      ],
      correct_option_ids: ["true"],
    });
    expect(isAnswerCorrect(tf, ["true"])).toBe(true);
    expect(isAnswerCorrect(tf, ["false"])).toBe(false);
    expect(isAnswerCorrect(tf, [])).toBe(false);
  });

  it("grades multi_choice with all-or-nothing logic (no partial credit)", () => {
    const mc = makeQuestion({
      question_type: "multi_choice",
      correct_option_ids: ["a", "c"],
    });

    // Exact match regardless of order or duplicate entries
    expect(isAnswerCorrect(mc, ["c", "a"])).toBe(true);
    expect(isAnswerCorrect(mc, ["a", "c", "a"])).toBe(true);

    // Partial credit is disallowed
    expect(isAnswerCorrect(mc, ["a"])).toBe(false);
    expect(isAnswerCorrect(mc, ["c"])).toBe(false);

    // Extra wrong option is disallowed
    expect(isAnswerCorrect(mc, ["a", "b", "c"])).toBe(false);
    expect(isAnswerCorrect(mc, ["b", "d"])).toBe(false);
    expect(isAnswerCorrect(mc, [])).toBe(false);
  });

  it("computes score_10 precision, < 60% weak chapter flagging, and mastery updates", () => {
    const questions: Question[] = [
      // ch-weak: 1/2 = 50% (< 60% -> weak)
      makeQuestion({
        id: "q-1",
        chapter_id: "ch-weak",
        correct_option_ids: ["a"],
        wrong_count: 0,
        consecutive_correct: 0,
      }),
      makeQuestion({
        id: "q-2",
        chapter_id: "ch-weak",
        correct_option_ids: ["b"],
        wrong_count: 1,
        consecutive_correct: 1,
      }),
      // ch-strong: 1/1 = 100% (not weak)
      makeQuestion({
        id: "q-3",
        chapter_id: "ch-strong",
        correct_option_ids: ["c"],
        wrong_count: 2,
        consecutive_correct: 1, // answering right -> consecutive_correct = 2 (graduates!)
      }),
      // unassigned: 0/1 = 0% (must NOT appear in weakChapterIds)
      makeQuestion({
        id: "q-4",
        chapter_id: null,
        correct_option_ids: ["d"],
        wrong_count: 0,
        consecutive_correct: 0,
      }),
    ];

    const answers: ExamAnswerRecord[] = [
      { question_id: "q-1", selected_ids: ["a"], is_correct: false, flagged: false }, // correct
      { question_id: "q-2", selected_ids: ["a"], is_correct: false, flagged: true }, // wrong
      { question_id: "q-3", selected_ids: ["c"], is_correct: false, flagged: false }, // correct
      // q-4 omitted -> unanswered -> wrong
    ];

    const result = gradeExamSession(questions, answers);

    // 2 / 4 = 5.00
    expect(result.correctCount).toBe(2);
    expect(result.totalQuestions).toBe(4);
    expect(result.score10).toBe(5);
    expect(result.chapterBreakdown).toEqual({
      "ch-weak": { total: 2, correct: 1, accuracy_pct: 50 },
      "ch-strong": { total: 1, correct: 1, accuracy_pct: 100 },
      unassigned: { total: 1, correct: 0, accuracy_pct: 0 },
    });
    expect(result.weakChapterIds).toEqual(["ch-weak"]);

    expect(result.questionMasteryUpdates).toEqual([
      { questionId: "q-1", wrong_count: 0, consecutive_correct: 1 },
      { questionId: "q-2", wrong_count: 2, consecutive_correct: 0 },
      { questionId: "q-3", wrong_count: 2, consecutive_correct: 2 },
      { questionId: "q-4", wrong_count: 1, consecutive_correct: 0 },
    ]);

    // Verify score_10 2-decimal precision on 2/3 -> 6.67
    const threeQ = questions.slice(0, 3);
    const twoOfThree = gradeExamSession(threeQ, answers.slice(0, 3));
    expect(twoOfThree.score10).toBe(6.67);
  });

  it("runs full DemoRepository exam lifecycle with Mistakes Notebook graduation and idempotent submit", async () => {
    const repo = createDemoRepository();
    const courses = await repo.listCourses();
    const calc = courses.find((c) => c.course.name === "Giải phẫu học")!;
    const ch1 = await repo.createChapter({
      course_id: calc.course.id,
      title: "Chương Test Lifecycle",
    });

    // Create 2 clean questions in ch1 for a deterministic lifecycle test
    const q1 = await repo.createQuestion({
      course_id: calc.course.id,
      chapter_id: ch1.id,
      question_type: "single_choice",
      difficulty: "easy",
      prompt_md: "Đạo hàm của $x^2$ là gì?",
      options: [
        { id: "a", text_md: "$2x$" },
        { id: "b", text_md: "$x$" },
      ],
      correct_option_ids: ["a"],
    });

    const q2 = await repo.createQuestion({
      course_id: calc.course.id,
      chapter_id: ch1.id,
      question_type: "multi_choice",
      difficulty: "medium",
      prompt_md: "Chọn các hàm liên tục trên $\\mathbb{R}$:",
      options: [
        { id: "a", text_md: "$\\sin x$" },
        { id: "b", text_md: "$\\cos x$" },
        { id: "c", text_md: "$1/x$" },
      ],
      correct_option_ids: ["a", "b"],
    });

    // Session 1: Exam mode with timer -> fails q2 (partial selection), passes q1
    const session1 = await repo.createExamSession({
      course_id: calc.course.id,
      title: "Kiểm tra nhanh Chương 1",
      mode: "exam",
      chapter_ids: [ch1.id],
      count: 2,
      shuffle_questions: true,
      shuffle_options: true,
      duration_minutes: 30,
    });

    expect(session1.mode).toBe("exam");
    expect(session1.expires_at).not.toBeNull();
    expect(session1.submitted_at).toBeNull();
    expect(session1.question_order).toHaveLength(2);
    expect(session1.answers_json.every((a) => Array.isArray(a.option_order))).toBe(
      true
    );

    const detail1 = await repo.getExamSession(session1.id);
    expect(detail1).not.toBeNull();
    expect(detail1!.questions.map((q) => q.id)).toEqual(session1.question_order);

    // Save progress mid-exam
    const savedProgress = await repo.saveExamProgress(session1.id, {
      tab_switch_count: 2,
      answers_json: session1.question_order.map((qId) => ({
        question_id: qId,
        selected_ids: ["a"], // right for q1, partial (wrong) for q2
        is_correct: false,
        flagged: qId === q2.id,
      })),
    });
    expect(savedProgress.tab_switch_count).toBe(2);

    // Submit session 1
    const submitted1 = await repo.submitExamSession(
      session1.id,
      savedProgress.answers_json,
      3
    );
    expect(submitted1.session.submitted_at).not.toBeNull();
    expect(submitted1.session.correct_count).toBe(1);
    expect(submitted1.session.score_10).toBe(5);
    expect(submitted1.session.tab_switch_count).toBe(3);
    expect(submitted1.session.chapter_breakdown[ch1.id]).toEqual({
      total: 2,
      correct: 1,
      accuracy_pct: 50,
    });

    // Saving progress after submission is a no-op
    const afterSubmitSave = await repo.saveExamProgress(session1.id, {
      tab_switch_count: 99,
    });
    expect(afterSubmitSave.tab_switch_count).toBe(3);

    // Re-submitting is idempotent (must not increment wrong_count again)
    const resubmitted1 = await repo.submitExamSession(
      session1.id,
      savedProgress.answers_json,
      99
    );
    expect(resubmitted1.session.submitted_at).toBe(submitted1.session.submitted_at);
    const mistakesAfter1 = await repo.listQuestions({
      courseId: calc.course.id,
      mistakesOnly: true,
    });
    const q2Mistake = mistakesAfter1.find((q) => q.id === q2.id);
    expect(q2Mistake).toBeDefined();
    expect(q2Mistake!.wrong_count).toBe(1);
    expect(q2Mistake!.consecutive_correct).toBe(0);

    // Practice session 2: answer q2 correctly 1st time -> still in Mistakes Notebook
    const practice1 = await repo.createExamSession({
      course_id: calc.course.id,
      mode: "practice",
      chapter_ids: [ch1.id],
      mistakes_only: true,
      count: 10,
      duration_minutes: 0,
    });
    expect(practice1.expires_at).toBeNull();
    expect(practice1.question_order).toContain(q2.id);

    await repo.submitExamSession(
      practice1.id,
      practice1.question_order.map((qId) => ({
        question_id: qId,
        selected_ids: qId === q2.id ? ["a", "b"] : [],
        is_correct: false,
        flagged: false,
      }))
    );

    const mistakesAfter2 = await repo.listQuestions({
      courseId: calc.course.id,
      mistakesOnly: true,
    });
    const q2AfterFirstCorrect = mistakesAfter2.find((q) => q.id === q2.id);
    expect(q2AfterFirstCorrect).toBeDefined();
    expect(q2AfterFirstCorrect!.consecutive_correct).toBe(1);

    // Practice session 3: answer q2 correctly 2nd consecutive time -> graduates!
    const practice2 = await repo.createExamSession({
      course_id: calc.course.id,
      mode: "practice",
      chapter_ids: [ch1.id],
      mistakes_only: true,
      count: 10,
    });
    await repo.submitExamSession(
      practice2.id,
      practice2.question_order.map((qId) => ({
        question_id: qId,
        selected_ids: qId === q2.id ? ["a", "b"] : [],
        is_correct: false,
        flagged: false,
      }))
    );

    const mistakesAfter3 = await repo.listQuestions({
      courseId: calc.course.id,
      mistakesOnly: true,
    });
    expect(mistakesAfter3.some((q) => q.id === q2.id)).toBe(false);

    const allQuestions = await repo.listQuestions({ courseId: calc.course.id });
    const graduatedQ2 = allQuestions.find((q) => q.id === q2.id)!;
    expect(graduatedQ2.wrong_count).toBe(1);
    expect(graduatedQ2.consecutive_correct).toBe(2);
  });

  it("allows up to 1000 questions per exam session and rejects 0 or 1001", () => {
    expect(
      createExamSessionSchema.safeParse({
        course_id: "c1",
        mode: "exam",
        count: 250,
      }).success
    ).toBe(true);
    expect(
      createExamSessionSchema.safeParse({
        course_id: "c1",
        mode: "practice",
        count: 1000,
      }).success
    ).toBe(true);
    expect(
      createExamSessionSchema.safeParse({
        course_id: "c1",
        mode: "exam",
        count: 0,
      }).success
    ).toBe(false);
    expect(
      createExamSessionSchema.safeParse({
        course_id: "c1",
        mode: "exam",
        count: 1001,
      }).success
    ).toBe(false);
  });
});
