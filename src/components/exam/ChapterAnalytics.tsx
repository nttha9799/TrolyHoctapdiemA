"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Eye,
  GraduationCap,
  HelpCircle,
  Loader2,
  MinusCircle,
  Play,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { ExamBuilderModal } from "@/components/exam/ExamBuilderModal";
import { MarkdownLatex } from "@/components/shared/MarkdownLatex";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { resolveClientRepository } from "@/lib/data/repository";
import { cn, getCourseColorToken } from "@/lib/utils";
import type {
  Chapter,
  Course,
  ExamAnswerRecord,
  ExamSession,
  Question,
  QuestionOption,
} from "@/types/database";

type ExamAnswerWithOrder = ExamAnswerRecord & {
  option_order?: string[];
};

export interface ChapterAnalyticsProps {
  session: ExamSession;
  course: Course;
  chapters: Chapter[];
  questions: Question[];
}

type ReviewFilter = "all" | "wrong" | "correct";

function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs} giây`;
  return `${mins} phút ${secs.toString().padStart(2, "0")} giây`;
}

function getOrderedQuestionOptions(
  question: Question,
  answer?: ExamAnswerWithOrder
): QuestionOption[] {
  const order = answer?.option_order;
  if (!order || order.length === 0) return question.options;
  const map = new Map(question.options.map((o) => [o.id, o]));
  const ordered = order
    .map((id) => map.get(id))
    .filter((o): o is QuestionOption => Boolean(o));
  const seen = new Set(ordered.map((o) => o.id));
  for (const opt of question.options) {
    if (!seen.has(opt.id)) ordered.push(opt);
  }
  return ordered;
}

export function ChapterAnalytics({
  session,
  course,
  chapters,
  questions,
}: ChapterAnalyticsProps) {
  const [schedulingWeak, setSchedulingWeak] = useState(false);
  const [weakScheduled, setWeakScheduled] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("all");
  const [newExamModalOpen, setNewExamModalOpen] = useState(false);
  const [pinnedQuestionIds, setPinnedQuestionIds] = useState<Record<string, boolean>>({});

  const colorToken = getCourseColorToken(course.color_token);

  const chapterMap = useMemo(() => {
    const map = new Map<string, Chapter>();
    for (const ch of chapters) {
      map.set(ch.id, ch);
    }
    return map;
  }, [chapters]);

  const questionMap = useMemo(() => {
    const map = new Map<string, Question>();
    for (const q of questions) {
      map.set(q.id, q);
    }
    return map;
  }, [questions]);

  const answerMap = useMemo(() => {
    const map = new Map<string, ExamAnswerWithOrder>();
    for (const ans of session.answers_json ?? []) {
      map.set(ans.question_id, ans as ExamAnswerWithOrder);
    }
    return map;
  }, [session.answers_json]);

  const orderedQuestions = useMemo(() => {
    const ordered: Question[] = [];
    const seen = new Set<string>();
    for (const qId of session.question_order ?? []) {
      const q = questionMap.get(qId);
      if (q) {
        ordered.push(q);
        seen.add(q.id);
      }
    }
    for (const q of questions) {
      if (!seen.has(q.id)) {
        ordered.push(q);
      }
    }
    return ordered;
  }, [session.question_order, questionMap, questions]);

  const stats = useMemo(() => {
    const total = session.total_questions || orderedQuestions.length;
    const correct = session.correct_count;
    let unanswered = 0;
    let wrong = 0;

    for (const q of orderedQuestions) {
      const ans = answerMap.get(q.id);
      if (q.question_type === "open_ended") {
        if (!ans || (!ans.self_grade && !ans.open_answer_text?.trim())) {
          unanswered += 1;
        } else if (!ans.is_correct && ans.self_grade !== "partial") {
          wrong += 1;
        }
      } else if (!ans || ans.selected_ids.length === 0) {
        unanswered += 1;
      } else if (!ans.is_correct) {
        wrong += 1;
      }
    }

    const accuracyPct = total > 0 ? Math.round((correct / total) * 100) : 0;
    const score10 =
      session.score_10 !== null && session.score_10 !== undefined
        ? session.score_10
        : total > 0
          ? Number(((correct / total) * 10).toFixed(2))
          : 0;

    const startMs = new Date(session.started_at).getTime();
    const endMs = session.submitted_at
      ? new Date(session.submitted_at).getTime()
      : Date.now();
    const durationSec =
      Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
        ? Math.max(1, Math.round((endMs - startMs) / 1000))
        : 0;
    const avgSecPerQuestion = total > 0 ? Math.round(durationSec / total) : 0;

    return {
      total,
      correct,
      wrong,
      unanswered,
      accuracyPct,
      score10,
      durationSec,
      avgSecPerQuestion,
    };
  }, [session, orderedQuestions, answerMap]);

  const chapterRows = useMemo(() => {
    const entries = Object.entries(session.chapter_breakdown ?? {});
    return entries
      .map(([chapterKey, entry]) => {
        const chapter = chapterMap.get(chapterKey) ?? null;
        return {
          key: chapterKey,
          isRealChapter: Boolean(chapter),
          title: chapter?.title ?? "Kiến thức chung (chưa gán chương)",
          orderIndex: chapter?.order_index ?? Number.MAX_SAFE_INTEGER,
          total: entry.total,
          correct: entry.correct,
          accuracyPct: Math.round(entry.accuracy_pct),
          isWeak: entry.accuracy_pct < 60,
        };
      })
      .sort((a, b) => a.orderIndex - b.orderIndex);
  }, [session.chapter_breakdown, chapterMap]);

  const weakRealChapterIds = useMemo(
    () =>
      chapterRows
        .filter((row) => row.isWeak && row.isRealChapter)
        .map((row) => row.key),
    [chapterRows]
  );

  const hasAnyWeakChapter = useMemo(
    () => chapterRows.some((row) => row.isWeak),
    [chapterRows]
  );

  const filteredQuestions = useMemo(() => {
    if (reviewFilter === "all") return orderedQuestions;
    return orderedQuestions.filter((q) => {
      const ans = answerMap.get(q.id);
      const isCorrect = Boolean(ans?.is_correct);
      return reviewFilter === "correct" ? isCorrect : !isCorrect;
    });
  }, [orderedQuestions, answerMap, reviewFilter]);

  const handleScheduleWeakChapters = async () => {
    if (weakRealChapterIds.length === 0) {
      toast.info(
        "Các câu sai hiện không gắn vào chương cụ thể nào để lên lịch ôn."
      );
      return;
    }

    setSchedulingWeak(true);
    try {
      const repo = await resolveClientRepository();
      await repo.scheduleWeakChaptersForTomorrow(course.id, weakRealChapterIds);
      setWeakScheduled(true);
      toast.success(
        `Đã đưa ${weakRealChapterIds.length} chương yếu vào lịch ôn ngày mai trên Dashboard!`
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Không thể đưa chương yếu vào lịch ôn ngày mai."
      );
    } finally {
      setSchedulingWeak(false);
    }
  };

  const handlePinToClarify = async (question: Question) => {
    if (pinnedQuestionIds[question.id]) return;
    try {
      const repo = await resolveClientRepository();
      const plainTitle =
        question.prompt_md.replace(/[#*`$]/g, "").trim().slice(0, 90) ||
        "Câu hỏi thắc mắc sau bài thi";
      await repo.createClarifyItem({
        course_id: course.id,
        chapter_id: question.chapter_id,
        title: `Thắc mắc: ${plainTitle}`,
        detail_markdown: `${question.prompt_md}\n\n${
          question.explanation_md
            ? `**Giải thích gốc:**\n${question.explanation_md}`
            : ""
        }${question.source_page ? `\n\n_Nguồn: ${question.source_page}_` : ""}`,
        priority: "normal",
      });
      setPinnedQuestionIds((prev) => ({ ...prev, [question.id]: true }));
      toast.success("Đã ghim câu hỏi vào Thắc mắc!");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể ghim vào Thắc mắc."
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/exams"
          className={cn(
            buttonVariants({ variant: "outline" }),
            "hidden min-h-[44px] lg:inline-flex"
          )}
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại Phòng thi
        </Link>

        <Button
          type="button"
          onClick={() => setNewExamModalOpen(true)}
          className="min-h-[44px]"
        >
          <Play className="h-4 w-4" />
          Làm đề mới
        </Button>
      </div>

      {/* Hero Score & Metrics Banner */}
      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border/70 bg-muted/20 pb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className={cn("border", colorToken.badge)}>
                  {course.emoji} {course.name}
                </Badge>
                <Badge variant={session.mode === "exam" ? "default" : "secondary"}>
                  {session.mode === "exam" ? "Thi thật" : "Ôn luyện"}
                </Badge>
                {session.mode === "exam" && (
                  <Badge
                    variant={session.tab_switch_count > 0 ? "warning" : "success"}
                    className="gap-1 font-mono tabular-nums"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Rời tab: {session.tab_switch_count} lần
                  </Badge>
                )}
              </div>
              <h1 className="font-heading text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                Kết quả: {session.title}
              </h1>
            </div>

            <div className="rounded-2xl border border-primary/25 bg-primary/10 px-5 py-3 text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                Tổng điểm (Thang 10)
              </p>
              <p className="font-mono text-3xl font-extrabold text-primary tabular-nums">
                {stats.score10.toFixed(1)}
                <span className="text-base font-semibold text-muted-foreground">/10</span>
              </p>
              <p className="font-mono text-xs font-semibold text-foreground tabular-nums">
                {stats.accuracyPct}% chính xác
              </p>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Số câu đúng
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-200 tabular-nums">
                {stats.correct}
                <span className="text-sm font-normal opacity-80">/{stats.total}</span>
              </p>
            </div>

            <div className="rounded-xl border border-red-200 bg-red-50/60 p-3.5 dark:border-red-900/60 dark:bg-red-950/30">
              <p className="flex items-center gap-1.5 text-xs font-medium text-red-800 dark:text-red-300">
                <XCircle className="h-4 w-4 shrink-0" />
                Trả lời sai
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-red-700 dark:text-red-200 tabular-nums">
                {stats.wrong}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-muted/30 p-3.5">
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <MinusCircle className="h-4 w-4 shrink-0" />
                Bỏ trống
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-foreground tabular-nums">
                {stats.unanswered}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-muted/30 p-3.5">
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Clock className="h-4 w-4 shrink-0 text-primary" />
                Thời gian làm bài
              </p>
              <p className="mt-1 font-mono text-base font-bold text-foreground tabular-nums">
                {formatDurationSeconds(stats.durationSec)}
              </p>
              <p className="font-mono text-xs text-muted-foreground tabular-nums">
                TB ~{stats.avgSecPerQuestion} giây/câu
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Chapter Weakness Breakdown */}
      <Card>
        <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <BarChart3 className="h-5 w-5 text-primary" />
              Phân tích điểm yếu theo từng Chương
            </CardTitle>
            <CardDescription>
              Các chương có tỷ lệ đúng dưới 60% được gắn nhãn đỏ{" "}
              <strong className="text-destructive">Cần ôn gấp</strong> để ưu tiên củng cố.
            </CardDescription>
          </div>

          {hasAnyWeakChapter && weakRealChapterIds.length > 0 && (
            <Button
              type="button"
              variant={weakScheduled ? "secondary" : "destructive"}
              disabled={schedulingWeak || weakScheduled}
              onClick={handleScheduleWeakChapters}
              className="min-h-[44px] shrink-0"
            >
              {schedulingWeak ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang lên lịch...
                </>
              ) : weakScheduled ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Đã đưa {weakRealChapterIds.length} chương vào lịch ngày mai
                </>
              ) : (
                <>
                  <CalendarPlus className="h-4 w-4" />
                  Đưa các chương yếu vào lịch ôn ngày mai
                </>
              )}
            </Button>
          )}
        </CardHeader>

        <CardContent className="space-y-3">
          {chapterRows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Chưa có dữ liệu phân tích theo chương cho bài thi này.
            </p>
          ) : (
            <div className="space-y-3">
              {chapterRows.map((row) => (
                <div
                  key={row.key}
                  className={cn(
                    "space-y-2 rounded-xl border p-3.5 transition-colors",
                    row.isWeak
                      ? "border-red-300/80 bg-red-50/40 dark:border-red-900/60 dark:bg-red-950/20"
                      : "border-border bg-background/60"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="text-sm font-semibold text-foreground">
                        {row.title}
                      </span>
                      {row.isWeak ? (
                        <Badge variant="destructive" className="gap-1">
                          <AlertTriangle className="h-3 w-3" />
                          Cần ôn gấp
                        </Badge>
                      ) : (
                        <Badge variant="success">Đạt yêu cầu</Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
                      <span className="text-muted-foreground">
                        {row.correct}/{row.total} câu đúng
                      </span>
                      <span
                        className={cn(
                          "font-bold",
                          row.isWeak
                            ? "text-red-600 dark:text-red-400"
                            : "text-emerald-600 dark:text-emerald-400"
                        )}
                      >
                        {row.accuracyPct}%
                      </span>
                    </div>
                  </div>

                  {/* Horizontal Bar */}
                  <div
                    role="progressbar"
                    aria-valuenow={row.accuracyPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`Tỷ lệ đúng ${row.title}: ${row.accuracyPct}%`}
                    className="h-3 w-full overflow-hidden rounded-full bg-secondary"
                  >
                    <div
                      className={cn(
                        "h-full rounded-full transition-all duration-500",
                        row.isWeak
                          ? "bg-red-500 dark:bg-red-500"
                          : row.accuracyPct >= 80
                            ? "bg-emerald-500"
                            : "bg-indigo-500"
                      )}
                      style={{ width: `${Math.max(4, row.accuracyPct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Question-by-Question Review */}
      <Card>
        <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Eye className="h-5 w-5 text-primary" />
              Xem lại chi tiết từng câu ({filteredQuestions.length}/{orderedQuestions.length})
            </CardTitle>
            <CardDescription>
              Kiểm tra đáp án bạn đã chọn, đáp án đúng và giải thích chi tiết từ giáo trình.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "all", label: `Tất cả (${orderedQuestions.length})` },
                {
                  key: "wrong",
                  label: `Sai / Bỏ trống (${stats.wrong + stats.unanswered})`,
                },
                { key: "correct", label: `Đúng (${stats.correct})` },
              ] as const
            ).map((tab) => (
              <Button
                key={tab.key}
                type="button"
                size="sm"
                variant={reviewFilter === tab.key ? "default" : "outline"}
                onClick={() => setReviewFilter(tab.key)}
                className="min-h-[38px] text-xs"
              >
                {tab.label}
              </Button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {filteredQuestions.map((question) => {
            const qIndex = orderedQuestions.findIndex((q) => q.id === question.id);
            const answer = answerMap.get(question.id);
            const selectedIds = answer?.selected_ids ?? [];
            const isOpenEnded = question.question_type === "open_ended";
            const isCorrect = Boolean(answer?.is_correct);
            const isPartial = isOpenEnded && answer?.self_grade === "partial";
            const isUnanswered = isOpenEnded
              ? !answer?.self_grade && !answer?.open_answer_text?.trim()
              : selectedIds.length === 0;
            const orderedOptions = getOrderedQuestionOptions(question, answer);
            const chapter = question.chapter_id
              ? chapterMap.get(question.chapter_id) ?? null
              : null;
            const isPinned = Boolean(pinnedQuestionIds[question.id]);

            return (
              <article
                key={question.id}
                className={cn(
                  "space-y-3 rounded-2xl border p-4 sm:p-5",
                  isCorrect
                    ? "border-emerald-200/80 bg-emerald-50/20 dark:border-emerald-900/50 dark:bg-emerald-950/10"
                    : isPartial
                      ? "border-amber-200/80 bg-amber-50/20 dark:border-amber-900/50 dark:bg-amber-950/10"
                      : "border-red-200/80 bg-red-50/20 dark:border-red-900/50 dark:bg-red-950/10"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="font-mono tabular-nums">
                      Câu {qIndex + 1}
                    </Badge>
                    {isCorrect ? (
                      <Badge variant="success" className="gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isOpenEnded ? "Đúng hết" : "Đúng"}
                      </Badge>
                    ) : isPartial ? (
                      <Badge variant="warning" className="gap-1">
                        Thiếu ý (0.5đ)
                      </Badge>
                    ) : isUnanswered ? (
                      <Badge variant="warning" className="gap-1">
                        <MinusCircle className="h-3.5 w-3.5" />
                        Bỏ trống
                      </Badge>
                    ) : (
                      <Badge variant="destructive" className="gap-1">
                        <XCircle className="h-3.5 w-3.5" />
                        {isOpenEnded ? "Chưa nhớ" : "Sai"}
                      </Badge>
                    )}
                    {isOpenEnded && <Badge variant="secondary">Tình huống / Tự luận</Badge>}
                    {chapter && <Badge variant="secondary">{chapter.title}</Badge>}
                    {question.source_page && (
                      <Badge variant="outline" className="font-mono text-[12px]">
                        {question.source_page}
                      </Badge>
                    )}
                  </div>

                  {!isCorrect && (
                    <Button
                      type="button"
                      size="sm"
                      variant={isPinned ? "secondary" : "outline"}
                      disabled={isPinned}
                      onClick={() => handlePinToClarify(question)}
                      className="min-h-[38px]"
                    >
                      <HelpCircle className="h-4 w-4" />
                      {isPinned ? "Đã ghim vào Thắc mắc" : "Ghim vào Thắc mắc"}
                    </Button>
                  )}
                </div>

                <div className="text-[15px] font-medium text-foreground">
                  <MarkdownLatex content={question.prompt_md} />
                </div>

                {isOpenEnded ? (
                  answer?.open_answer_text ? (
                    <div className="rounded-xl border border-border bg-card p-3.5 text-[14px]">
                      <p className="mb-1 text-[13px] font-semibold text-muted-foreground">
                        Bài làm của bạn:
                      </p>
                      <p className="whitespace-pre-wrap text-foreground">
                        {answer.open_answer_text}
                      </p>
                    </div>
                  ) : null
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {orderedOptions.map((opt, optIdx) => {
                      const displayLetter = String.fromCharCode(65 + optIdx);
                      const isCorrectOpt = question.correct_option_ids.includes(opt.id);
                      const isSelectedOpt = selectedIds.includes(opt.id);

                      return (
                        <div
                          key={opt.id}
                          className={cn(
                            "flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-[14px]",
                            isCorrectOpt
                              ? "border-emerald-500/80 bg-emerald-50/70 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100"
                              : isSelectedOpt
                                ? "border-red-400/80 bg-red-50/70 text-red-950 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100"
                                : "border-border bg-card text-foreground"
                          )}
                        >
                          <span
                            className={cn(
                              "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-bold",
                              isCorrectOpt
                                ? "border-emerald-500 bg-emerald-500 text-white"
                                : isSelectedOpt
                                  ? "border-red-500 bg-red-500 text-white"
                                  : "border-border bg-muted text-muted-foreground"
                            )}
                          >
                            {displayLetter}
                          </span>
                          <div className="min-w-0 flex-1 space-y-1">
                            <MarkdownLatex content={opt.text_md} inline />
                            <div className="flex flex-wrap gap-1">
                              {isSelectedOpt && (
                                <span className="text-[12px] font-semibold opacity-85">
                                  (Bạn chọn)
                                </span>
                              )}
                              {isCorrectOpt && (
                                <span className="text-[12px] font-semibold text-emerald-700 dark:text-emerald-300">
                                  (Đáp án đúng)
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {question.explanation_md && (
                  <div className="rounded-xl border border-border bg-card/80 p-3.5 text-[14px]">
                    <p className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold text-primary">
                      <Sparkles className="h-4 w-4" />
                      {isOpenEnded ? "Đáp án & Barêm điểm" : "Giải thích chi tiết"}
                    </p>
                    <MarkdownLatex content={question.explanation_md} />
                  </div>
                )}
              </article>
            );
          })}
        </CardContent>
      </Card>

      {/* Bottom Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <Link
          href="/exams"
          className={cn(buttonVariants({ variant: "outline" }), "min-h-[44px]")}
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại Phòng thi
        </Link>

        <Button
          type="button"
          onClick={() => setNewExamModalOpen(true)}
          className="min-h-[44px]"
        >
          <GraduationCap className="h-4 w-4" />
          Làm đề mới
        </Button>
      </div>

      <ExamBuilderModal
        open={newExamModalOpen}
        onOpenChange={setNewExamModalOpen}
        defaultCourseId={course.id}
        courses={[course]}
        chaptersByCourse={{ [course.id]: chapters }}
      />
    </div>
  );
}
