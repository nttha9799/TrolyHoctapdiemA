import type {
  ChapterBreakdownEntry,
  Difficulty,
  ExamAnswerRecord,
  Question,
  SelfGradeStatus,
} from "@/types/database";

export interface SelectExamQuestionsOptions {
  courseId: string;
  chapterIds?: string[];
  mistakesOnly?: boolean;
  count: number;
  difficulty?: Difficulty | "all";
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
}

export interface SelectExamQuestionsResult {
  selectedQuestions: Question[];
  questionOrder: string[];
  initialAnswers: ExamAnswerRecord[];
}

export interface QuestionMasteryUpdate {
  questionId: string;
  wrong_count: number;
  consecutive_correct: number;
}

export interface GradeExamSessionResult {
  correctCount: number;
  totalQuestions: number;
  score10: number;
  gradedAnswers: ExamAnswerRecord[];
  chapterBreakdown: Record<string, ChapterBreakdownEntry>;
  weakChapterIds: string[];
  questionMasteryUpdates: QuestionMasteryUpdate[];
}

/**
 * Returns a new array shuffled uniformly using the Fisher-Yates algorithm.
 */
export function shuffleArray<T>(items: T[]): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Filters and selects questions for an exam or practice session, optionally
 * shuffling question order and option order.
 */
export function selectExamQuestions(
  questions: Question[],
  opts: SelectExamQuestionsOptions
): SelectExamQuestionsResult {
  const chapterSet =
    opts.chapterIds && opts.chapterIds.length > 0
      ? new Set(opts.chapterIds)
      : null;

  let pool = questions.filter((q) => {
    if (q.course_id !== opts.courseId) return false;
    if (chapterSet && (!q.chapter_id || !chapterSet.has(q.chapter_id))) {
      return false;
    }
    if (opts.mistakesOnly && !(q.wrong_count > 0 && q.consecutive_correct < 2)) {
      return false;
    }
    if (
      opts.difficulty &&
      opts.difficulty !== "all" &&
      q.difficulty !== opts.difficulty
    ) {
      return false;
    }
    return true;
  });

  if (opts.shuffleQuestions) {
    pool = shuffleArray(pool);
  }

  const safeCount =
    Number.isFinite(opts.count) && opts.count >= 0
      ? Math.trunc(opts.count)
      : pool.length;

  const selectedQuestions = pool.slice(0, safeCount);
  const questionOrder = selectedQuestions.map((q) => q.id);

  const initialAnswers: ExamAnswerRecord[] = selectedQuestions.map((q) => ({
    question_id: q.id,
    selected_ids: [],
    is_correct: false,
    flagged: false,
    ...(opts.shuffleOptions
      ? { option_order: shuffleArray(q.options.map((o) => o.id)) }
      : {}),
  }));

  return {
    selectedQuestions,
    questionOrder,
    initialAnswers,
  };
}

/**
 * Evaluates whether a set of selected option IDs (or self-grade for open_ended) is 100% correct.
 * - `single_choice` / `true_false`: exact single selection matching `correct_option_ids[0]`.
 * - `multi_choice`: all-or-nothing exact set match (no partial credit).
 * - `open_ended`: true only when `selfGrade === "correct"`.
 */
export function isAnswerCorrect(
  question: Pick<Question, "question_type" | "correct_option_ids">,
  selectedIds: string[],
  selfGrade?: SelfGradeStatus
): boolean {
  if (question.question_type === "open_ended") {
    return selfGrade === "correct";
  }

  const uniqueSelected = Array.from(
    new Set(selectedIds.filter((id) => typeof id === "string" && id.length > 0))
  );
  const uniqueCorrect = Array.from(
    new Set(
      question.correct_option_ids.filter(
        (id) => typeof id === "string" && id.length > 0
      )
    )
  );

  if (uniqueSelected.length === 0 || uniqueCorrect.length === 0) {
    return false;
  }

  if (
    question.question_type === "single_choice" ||
    question.question_type === "true_false"
  ) {
    return (
      uniqueSelected.length === 1 &&
      uniqueSelected[0] === question.correct_option_ids[0]
    );
  }

  if (uniqueSelected.length !== uniqueCorrect.length) {
    return false;
  }

  const correctSet = new Set(uniqueCorrect);
  return uniqueSelected.every((id) => correctSet.has(id));
}

/**
 * Grades an exam session, produces chapter weakness breakdown (< 60% flagged),
 * and computes Mistakes Notebook mastery updates for every question.
 */
export function gradeExamSession(
  questions: Question[],
  answers: ExamAnswerRecord[]
): GradeExamSessionResult {
  const answerMap = new Map<string, ExamAnswerRecord>();
  for (const ans of answers) {
    answerMap.set(ans.question_id, ans);
  }

  const totalQuestions = questions.length;
  let correctCount = 0;
  let weightedPoints = 0;

  const gradedAnswers: ExamAnswerRecord[] = [];
  const chapterCounters = new Map<string, { total: number; correct: number }>();
  const questionMasteryUpdates: QuestionMasteryUpdate[] = [];

  for (const question of questions) {
    const existingAnswer = answerMap.get(question.id);
    const selectedIds = Array.from(
      new Set(
        (existingAnswer?.selected_ids ?? []).filter(
          (id) => typeof id === "string" && id.length > 0
        )
      )
    );

    const isOpenEnded = question.question_type === "open_ended";
    const selfGrade = existingAnswer?.self_grade;
    const correct = isAnswerCorrect(question, selectedIds, selfGrade);
    const isPartial = isOpenEnded && !correct && selfGrade === "partial";

    if (correct) {
      correctCount += 1;
      weightedPoints += 1;
    } else if (isPartial) {
      weightedPoints += 0.5;
    }

    const gradedRecord: ExamAnswerRecord = {
      question_id: question.id,
      selected_ids: isOpenEnded ? [] : selectedIds,
      is_correct: correct,
      flagged: Boolean(existingAnswer?.flagged),
      ...(existingAnswer?.option_order
        ? { option_order: [...existingAnswer.option_order] }
        : {}),
      ...(existingAnswer?.checked !== undefined
        ? { checked: existingAnswer.checked }
        : {}),
      ...(selfGrade !== undefined ? { self_grade: selfGrade } : {}),
      ...(existingAnswer?.open_answer_text !== undefined
        ? { open_answer_text: existingAnswer.open_answer_text }
        : {}),
    };
    gradedAnswers.push(gradedRecord);

    const chapterKey = question.chapter_id ?? "unassigned";
    const counter = chapterCounters.get(chapterKey) ?? { total: 0, correct: 0 };
    counter.total += 1;
    if (correct) {
      counter.correct += 1;
    }
    chapterCounters.set(chapterKey, counter);

    questionMasteryUpdates.push({
      questionId: question.id,
      wrong_count: correct ? question.wrong_count : question.wrong_count + 1,
      consecutive_correct: correct ? question.consecutive_correct + 1 : 0,
    });
  }

  const score10 =
    totalQuestions === 0
      ? 0
      : Math.min(
          10,
          Math.max(0, Math.round((weightedPoints / totalQuestions) * 1000) / 100)
        );

  const chapterBreakdown: Record<string, ChapterBreakdownEntry> = {};
  const weakChapterIds: string[] = [];

  for (const [chapterKey, counter] of chapterCounters.entries()) {
    const accuracy_pct =
      counter.total === 0
        ? 0
        : Math.round((counter.correct / counter.total) * 10000) / 100;

    chapterBreakdown[chapterKey] = {
      total: counter.total,
      correct: counter.correct,
      accuracy_pct,
    };

    if (chapterKey !== "unassigned" && accuracy_pct < 60) {
      weakChapterIds.push(chapterKey);
    }
  }

  return {
    correctCount,
    totalQuestions,
    score10,
    gradedAnswers,
    chapterBreakdown,
    weakChapterIds,
    questionMasteryUpdates,
  };
}
