import { addDaysVn, diffDaysVn, getVnDateString } from "@/lib/timetable";
import type {
  ClarifyItem,
  CourseMilestone,
  ReviewRating,
  ReviewSchedule,
} from "@/types/database";

export const EBBINGHAUS_INTERVALS = [1, 3, 7, 14, 30] as const;

export interface NextReviewCalculation {
  stageIndex: number;
  intervalDays: number;
  nextReviewDate: string;
  isMastered: boolean;
}

export interface TipTapTextNode {
  type: "text";
  text: string;
  marks?: Array<{ type: "bold" | "italic" | "code" }>;
}

export interface TipTapParagraphNode {
  type: "paragraph";
  content?: TipTapTextNode[];
}

export interface TipTapCalloutNode {
  type: "callout";
  attrs: {
    variant: "info" | "tip" | "warning";
  };
  content: TipTapParagraphNode[];
}

export interface ClarifyResolutionCalloutResult {
  calloutNode: TipTapCalloutNode;
  plainText: string;
}

function clampStage(stage: number): number {
  if (!Number.isFinite(stage)) return 0;
  const truncated = Math.trunc(stage);
  return Math.min(EBBINGHAUS_INTERVALS.length - 1, Math.max(0, truncated));
}

/**
 * Computes the next Ebbinghaus review stage, interval, VN date, and mastery status.
 */
export function calculateNextReview(
  currentStage: number,
  rating: ReviewRating,
  todayVnDate = getVnDateString(0)
): NextReviewCalculation {
  const maxIndex = EBBINGHAUS_INTERVALS.length - 1;
  const clampedStage = clampStage(currentStage);

  if (rating === "forgot") {
    const intervalDays = EBBINGHAUS_INTERVALS[0];
    return {
      stageIndex: 0,
      intervalDays,
      nextReviewDate: addDaysVn(todayVnDate, intervalDays),
      isMastered: false,
    };
  }

  if (rating === "hard") {
    const intervalDays = EBBINGHAUS_INTERVALS[clampedStage];
    return {
      stageIndex: clampedStage,
      intervalDays,
      nextReviewDate: addDaysVn(todayVnDate, intervalDays),
      isMastered: false,
    };
  }

  const step = rating === "easy" ? 2 : 1;
  const nextStage = clampedStage + step;

  if (nextStage >= EBBINGHAUS_INTERVALS.length) {
    const intervalDays = EBBINGHAUS_INTERVALS[maxIndex];
    return {
      stageIndex: maxIndex,
      intervalDays,
      nextReviewDate: addDaysVn(todayVnDate, intervalDays),
      isMastered: true,
    };
  }

  const intervalDays = EBBINGHAUS_INTERVALS[nextStage];
  return {
    stageIndex: nextStage,
    intervalDays,
    nextReviewDate: addDaysVn(todayVnDate, intervalDays),
    isMastered: false,
  };
}

/**
 * Builds a TipTap `callout` node and plain text summary from a Clarify item
 * so resolved doubts can be appended directly to a chapter's primary Note.
 */
export function buildClarifyResolutionCalloutNode(
  item: ClarifyItem
): ClarifyResolutionCalloutResult {
  const title = item.title.trim() || "Kiến thức cần làm rõ";
  const detail = item.detail_markdown?.trim() ?? "";
  const resolution = item.resolution_note?.trim() ?? "";

  const paragraphs: TipTapParagraphNode[] = [
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          marks: [{ type: "bold" }],
          text: `Làm rõ: ${title}`,
        },
      ],
    },
  ];

  const plainLines: string[] = [`Làm rõ: ${title}`];

  if (detail) {
    paragraphs.push({
      type: "paragraph",
      content: [
        {
          type: "text",
          text: `Chi tiết: ${detail}`,
        },
      ],
    });
    plainLines.push(`Chi tiết: ${detail}`);
  }

  if (resolution) {
    paragraphs.push({
      type: "paragraph",
      content: [
        {
          type: "text",
          text: `Lời giải đáp: ${resolution}`,
        },
      ],
    });
    plainLines.push(`Lời giải đáp: ${resolution}`);
  }

  return {
    calloutNode: {
      type: "callout",
      attrs: { variant: "info" },
      content: paragraphs,
    },
    plainText: plainLines.join("\n"),
  };
}

function isEmptyParagraphNode(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  const candidate = node as { type?: unknown; content?: unknown };
  if (candidate.type !== "paragraph") return false;
  return !Array.isArray(candidate.content) || candidate.content.length === 0;
}

/**
 * Appends a TipTap callout node and its plain text representation to an existing Note body.
 */
export function appendCalloutToTipTapNote(
  existingContentJson: Record<string, unknown> | null | undefined,
  existingContentText: string | null | undefined,
  callout: ClarifyResolutionCalloutResult
): {
  content_json: Record<string, unknown>;
  content_text: string;
} {
  const rawContent = Array.isArray(existingContentJson?.content)
    ? (existingContentJson.content as unknown[])
    : [];

  // Avoid keeping a lone empty placeholder paragraph above the first appended callout
  const baseNodes =
    rawContent.length === 1 && isEmptyParagraphNode(rawContent[0])
      ? []
      : rawContent.slice();

  const nextContentJson: Record<string, unknown> = {
    ...(existingContentJson && typeof existingContentJson === "object"
      ? existingContentJson
      : {}),
    type: "doc",
    content: [...baseNodes, callout.calloutNode, { type: "paragraph" }],
  };

  const trimmedExisting = (existingContentText ?? "").trim();
  const nextContentText = trimmedExisting
    ? `${trimmedExisting}\n\n${callout.plainText}`
    : callout.plainText;

  return {
    content_json: nextContentJson,
    content_text: nextContentText,
  };
}

export interface ExamCompressionFields {
  isExamCompressed?: boolean;
  daysUntilExam?: number;
  upcomingExamTitle?: string;
}

export interface CompressReviewsOptions<T> {
  extraReviews?: T[];
  chapterAccuracyMap?: Map<string, number>;
}

type ReviewLike = ReviewSchedule | { review: ReviewSchedule; isOverdue?: boolean };

function extractReviewRecord(item: ReviewLike): ReviewSchedule {
  return "review" in item ? item.review : item;
}

/**
 * Exam Compression Mode:
 * If a course has an undone exam milestone (`theory_exam` or `practical_exam`)
 * within `<= 14 days` (`0 <= daysUntil <= 14`), marks matching/upcoming reviews
 * with `isExamCompressed: true`, `daysUntilExam`, `upcomingExamTitle`, and pulls
 * in any non-mastered review of that course whose `next_review_date <= examDate`
 * (prioritizing `<60%` / earlier stages first).
 */
export function compressReviewsForUpcomingExams<T extends ReviewLike>(
  dueReviews: T[],
  milestones: CourseMilestone[],
  todayVnDate = getVnDateString(0),
  options?: CompressReviewsOptions<T>
): Array<T & ExamCompressionFields> {
  const soonestExamByCourse = new Map<
    string,
    { milestone: CourseMilestone; examDate: string; daysUntil: number }
  >();

  for (const milestone of milestones) {
    if (
      milestone.is_done ||
      (milestone.milestone_type !== "theory_exam" &&
        milestone.milestone_type !== "practical_exam")
    ) {
      continue;
    }

    const parsedDue = new Date(milestone.due_at);
    if (Number.isNaN(parsedDue.getTime())) continue;

    const examDate = getVnDateString(0, parsedDue);
    const daysUntil = diffDaysVn(todayVnDate, examDate);
    if (daysUntil < 0 || daysUntil > 14) continue;

    const existing = soonestExamByCourse.get(milestone.course_id);
    if (
      !existing ||
      daysUntil < existing.daysUntil ||
      (daysUntil === existing.daysUntil &&
        milestone.due_at < existing.milestone.due_at)
    ) {
      soonestExamByCourse.set(milestone.course_id, {
        milestone,
        examDate,
        daysUntil,
      });
    }
  }

  const dedupedById = new Map<string, T>();
  for (const item of dueReviews) {
    const rev = extractReviewRecord(item);
    if (!dedupedById.has(rev.id)) {
      dedupedById.set(rev.id, item);
    }
  }
  for (const item of options?.extraReviews ?? []) {
    const rev = extractReviewRecord(item);
    if (!dedupedById.has(rev.id)) {
      dedupedById.set(rev.id, item);
    }
  }

  const accuracyMap = options?.chapterAccuracyMap;
  const results: Array<T & ExamCompressionFields> = [];

  for (const item of dedupedById.values()) {
    const rev = extractReviewRecord(item);
    if (rev.is_mastered) continue;

    const examInfo = soonestExamByCourse.get(rev.course_id);
    const isDueTodayOrOverdue = rev.next_review_date <= todayVnDate;
    const isWithinExamWindow =
      examInfo !== undefined && rev.next_review_date <= examInfo.examDate;

    if (!isDueTodayOrOverdue && !isWithinExamWindow) {
      continue;
    }

    if (isWithinExamWindow && examInfo) {
      results.push({
        ...item,
        isExamCompressed: true,
        daysUntilExam: examInfo.daysUntil,
        upcomingExamTitle: examInfo.milestone.title,
      });
    } else {
      results.push({ ...item });
    }
  }

  return results.sort((a, b) => {
    const revA = extractReviewRecord(a);
    const revB = extractReviewRecord(b);

    const aDue = revA.next_review_date <= todayVnDate;
    const bDue = revB.next_review_date <= todayVnDate;
    if (aDue !== bDue) {
      return aDue ? -1 : 1;
    }

    if (aDue && bDue) {
      const dateCmp = revA.next_review_date.localeCompare(revB.next_review_date);
      if (dateCmp !== 0) return dateCmp;

      const aWeak = (accuracyMap?.get(revA.chapter_id) ?? 100) < 60 ? 0 : 1;
      const bWeak = (accuracyMap?.get(revB.chapter_id) ?? 100) < 60 ? 0 : 1;
      if (aWeak !== bWeak) return aWeak - bWeak;

      return revA.stage_index - revB.stage_index;
    }

    // Pulled-in upcoming reviews before exam: prioritize <60% chapters and earlier stages
    const aWeak = (accuracyMap?.get(revA.chapter_id) ?? 100) < 60 ? 0 : 1;
    const bWeak = (accuracyMap?.get(revB.chapter_id) ?? 100) < 60 ? 0 : 1;
    if (aWeak !== bWeak) return aWeak - bWeak;

    if (revA.stage_index !== revB.stage_index) {
      return revA.stage_index - revB.stage_index;
    }

    const dateCmp = revA.next_review_date.localeCompare(revB.next_review_date);
    if (dateCmp !== 0) return dateCmp;

    return (a.daysUntilExam ?? 99) - (b.daysUntilExam ?? 99);
  });
}

export interface CatchUpSpreadUpdate {
  id: string;
  next_review_date: string;
}

/**
 * Overdue Catch-Up Spread:
 * Distributes overdue reviews evenly across `[+1, +2, ..., +spreadDays]` days from `todayVnDate`.
 */
export function calculateCatchUpSpread(
  overdueReviews: Array<
    Pick<ReviewSchedule, "id"> &
      Partial<Pick<ReviewSchedule, "next_review_date" | "stage_index">>
  >,
  todayVnDate = getVnDateString(0),
  spreadDays = 3
): CatchUpSpreadUpdate[] {
  if (overdueReviews.length === 0) return [];

  const safeSpread =
    Number.isFinite(spreadDays) && spreadDays >= 1
      ? Math.trunc(spreadDays)
      : 3;

  const sorted = overdueReviews.slice().sort((a, b) => {
    const dateA = a.next_review_date ?? "";
    const dateB = b.next_review_date ?? "";
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    return (a.stage_index ?? 0) - (b.stage_index ?? 0);
  });

  return sorted.map((review, index) => {
    const dayOffset = (index % safeSpread) + 1;
    return {
      id: review.id,
      next_review_date: addDaysVn(todayVnDate, dayOffset),
    };
  });
}
