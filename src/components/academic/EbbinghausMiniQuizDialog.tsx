"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  Brain,
  CheckCircle2,
  FileText,
  GraduationCap,
  HelpCircle,
  Loader2,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { MarkdownKatexText } from "@/components/academic/MarkdownKatexText";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { resolveClientRepository } from "@/lib/data/repository";
import { EBBINGHAUS_INTERVALS } from "@/lib/ebbinghaus";
import { cn } from "@/lib/utils";
import type { Chapter, Course, Question, ReviewRating, ReviewSchedule } from "@/types/database";

export interface EbbinghausMiniQuizDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  review: ReviewSchedule | null;
  chapter: Chapter | null;
  course: Course | null;
  onSubmitRating: (reviewId: string, rating: ReviewRating) => Promise<void>;
  ratingBusy?: boolean;
}

const RATING_ACTIONS: Array<{
  rating: ReviewRating;
  label: string;
  hint: string;
  className: string;
}> = [
  {
    rating: "forgot",
    label: "Quên",
    hint: "Về +1 ngày",
    className:
      "border-red-200 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950/80",
  },
  {
    rating: "hard",
    label: "Khó",
    hint: "Giữ mốc",
    className:
      "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-950/80",
  },
  {
    rating: "good",
    label: "Tốt",
    hint: "Mốc kế +1",
    className:
      "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900/70 dark:bg-indigo-950/50 dark:text-indigo-200 dark:hover:bg-indigo-950/80",
  },
  {
    rating: "easy",
    label: "Thuộc làu",
    hint: "Nhảy +2 mốc",
    className:
      "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950/80",
  },
];

function isAnswerMatch(question: Question, selectedIds: string[]): boolean {
  const expected = new Set(question.correct_option_ids);
  if (expected.size === 0 || selectedIds.length !== expected.size) return false;
  return selectedIds.every((id) => expected.has(id));
}

export function EbbinghausMiniQuizDialog({
  open,
  onOpenChange,
  review,
  chapter,
  course,
  onSubmitRating,
  ratingBusy = false,
}: EbbinghausMiniQuizDialogProps) {
  const chapterId = chapter?.id ?? "";
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedMap, setSelectedMap] = useState<Record<string, string[]>>({});
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>({});
  const [finished, setFinished] = useState(false);

  const {
    data: questions = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["chapter-mini-quiz", chapterId],
    enabled: open && Boolean(chapterId),
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.listChapterQuestions(chapterId, 5);
    },
  });

  useEffect(() => {
    if (!open) return;
    setCurrentIndex(0);
    setSelectedMap({});
    setCheckedMap({});
    setFinished(false);
  }, [open, chapterId]);

  const currentQuestion = questions[currentIndex] ?? null;
  const currentSelected = currentQuestion ? selectedMap[currentQuestion.id] ?? [] : [];
  const currentChecked = currentQuestion ? Boolean(checkedMap[currentQuestion.id]) : false;

  const correctCount = useMemo(() => {
    return questions.reduce((acc, q) => {
      if (!checkedMap[q.id]) return acc;
      return isAnswerMatch(q, selectedMap[q.id] ?? []) ? acc + 1 : acc;
    }, 0);
  }, [questions, checkedMap, selectedMap]);

  const handleToggleOption = (question: Question, optionId: string) => {
    if (checkedMap[question.id]) return;

    setSelectedMap((prev) => {
      const existing = prev[question.id] ?? [];
      if (question.question_type === "multi_choice") {
        const exists = existing.includes(optionId);
        return {
          ...prev,
          [question.id]: exists
            ? existing.filter((id) => id !== optionId)
            : [...existing, optionId],
        };
      }
      return {
        ...prev,
        [question.id]: [optionId],
      };
    });
  };

  const handleCheckAnswer = () => {
    if (!currentQuestion || currentSelected.length === 0) return;
    setCheckedMap((prev) => ({ ...prev, [currentQuestion.id]: true }));
  };

  const handleNext = () => {
    if (currentIndex + 1 >= questions.length) {
      setFinished(true);
    } else {
      setCurrentIndex((prev) => prev + 1);
    }
  };

  const handleRestart = () => {
    setCurrentIndex(0);
    setSelectedMap({});
    setCheckedMap({});
    setFinished(false);
  };

  const handleRateAndClose = async (rating: ReviewRating) => {
    if (!review) return;
    await onSubmitRating(review.id, rating);
    onOpenChange(false);
  };

  const intervalDays = review ? EBBINGHAUS_INTERVALS[review.stage_index] ?? 30 : 1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default">
              <Brain className="h-3 w-3" />
              Ôn nhanh 5 câu
            </Badge>
            {review && (
              <Badge variant="secondary" className="font-mono tabular-nums">
                Mốc +{intervalDays} ngày
              </Badge>
            )}
          </div>
          <DialogTitle className="pt-1">
            {chapter?.title ?? "Ôn tập chương"}
          </DialogTitle>
          <DialogDescription>
            {course ? `${course.emoji} ${course.name}` : "Kiểm tra nhanh trí nhớ theo chu kỳ Ebbinghaus"}
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4 space-y-4">
          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-24 w-full rounded-xl" />
              <Skeleton className="h-12 w-full rounded-xl" />
              <Skeleton className="h-12 w-full rounded-xl" />
            </div>
          ) : isError ? (
            <div className="rounded-2xl border border-destructive/40 bg-destructive/5 p-5 text-center space-y-3">
              <p className="text-sm text-destructive">
                Không thể tải danh sách câu hỏi cho chương này.
              </p>
              <Button variant="outline" size="sm" onClick={() => refetch()}>
                Thử lại
              </Button>
            </div>
          ) : questions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-muted/30 p-6 text-center space-y-3">
              <HelpCircle className="mx-auto h-8 w-8 text-muted-foreground" />
              <div className="space-y-1">
                <p className="font-heading text-sm font-semibold text-foreground">
                  Chương này chưa có câu hỏi trắc nghiệm nào
                </p>
                <p className="text-xs text-muted-foreground">
                  Bạn có thể mở tài liệu chương để ôn lại, sau đó chấm mức độ nhớ ngay trên Dashboard.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {course && chapter && (
                  <Link
                    href={`/courses/${course.id}/workspace/${chapter.id}`}
                    className={cn(buttonVariants({ variant: "outline" }), "min-h-[44px]")}
                  >
                    <FileText className="h-4 w-4" />
                    Vào học
                    <ArrowUpRight className="h-4 w-4" />
                  </Link>
                )}
                <Link
                  href="/exams"
                  className={cn(buttonVariants({ variant: "secondary" }), "min-h-[44px]")}
                >
                  <GraduationCap className="h-4 w-4" />
                  Vào Phòng thi
                </Link>
              </div>
            </div>
          ) : finished ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-border bg-muted/30 p-5 text-center space-y-2">
                <p className="font-mono text-3xl font-bold text-primary tabular-nums">
                  {correctCount}/{questions.length}
                </p>
                <p className="font-heading text-base font-bold text-foreground">
                  Hoàn thành lượt ôn nhanh!
                </p>
                <p className="text-xs text-muted-foreground">
                  Hãy tự đánh giá mức độ nhớ của bạn cho chương này để cập nhật lịch ôn Ebbinghaus.
                </p>
              </div>

              {review && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-foreground">
                    Chấm mức độ nhớ ngay:
                  </p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {RATING_ACTIONS.map((action) => (
                      <button
                        key={action.rating}
                        type="button"
                        disabled={ratingBusy}
                        onClick={() => void handleRateAndClose(action.rating)}
                        className={cn(
                          "flex min-h-[48px] flex-col items-center justify-center rounded-xl border px-3 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                          action.className
                        )}
                      >
                        <span className="text-xs font-bold">{action.label}</span>
                        <span className="text-[12px] opacity-85">{action.hint}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-center">
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-[44px]"
                  onClick={handleRestart}
                >
                  <RotateCcw className="h-4 w-4" />
                  Làm lại {questions.length} câu
                </Button>
              </div>
            </div>
          ) : currentQuestion ? (
            <div className="space-y-4">
              {/* Progress header */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-mono font-semibold tabular-nums">
                    Câu {currentIndex + 1}/{questions.length}
                  </span>
                  <div className="flex items-center gap-2">
                    {currentQuestion.question_type === "multi_choice" && (
                      <Badge variant="outline">Chọn nhiều đáp án</Badge>
                    )}
                    {currentQuestion.source_page && (
                      <Badge variant="secondary" className="font-mono text-xs">
                        {currentQuestion.source_page}
                      </Badge>
                    )}
                  </div>
                </div>
                <Progress value={((currentIndex + 1) / questions.length) * 100} />
              </div>

              {/* Prompt */}
              <div className="rounded-2xl border border-border bg-background/70 p-4 text-sm font-medium leading-relaxed text-foreground">
                <MarkdownKatexText text={currentQuestion.prompt_md} />
              </div>

              {/* Options */}
              <div className="space-y-2" role="group" aria-label="Các phương án trả lời">
                {currentQuestion.options.map((opt) => {
                  const isSelected = currentSelected.includes(opt.id);
                  const isCorrectOption = currentQuestion.correct_option_ids.includes(opt.id);

                  let optionStateClass =
                    "border-border bg-card hover:bg-muted/60 text-foreground";
                  if (currentChecked) {
                    if (isCorrectOption) {
                      optionStateClass =
                        "border-emerald-300 bg-emerald-50/80 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100";
                    } else if (isSelected && !isCorrectOption) {
                      optionStateClass =
                        "border-red-300 bg-red-50/80 text-red-950 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100";
                    } else {
                      optionStateClass = "border-border/60 bg-muted/20 text-muted-foreground";
                    }
                  } else if (isSelected) {
                    optionStateClass =
                      "border-primary bg-primary/10 text-foreground ring-1 ring-primary/40";
                  }

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={currentChecked}
                      aria-pressed={isSelected}
                      onClick={() => handleToggleOption(currentQuestion, opt.id)}
                      className={cn(
                        "flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        optionStateClass
                      )}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-current/25 font-mono text-xs font-bold">
                          {opt.id}
                        </span>
                        <span className="min-w-0 flex-1">
                          <MarkdownKatexText text={opt.text_md} inline />
                        </span>
                      </div>

                      {currentChecked && isCorrectOption && (
                        <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      )}
                      {currentChecked && isSelected && !isCorrectOption && (
                        <XCircle className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Explanation after checking */}
              {currentChecked && (
                <div
                  role="status"
                  className={cn(
                    "rounded-2xl border p-3.5 text-xs leading-relaxed",
                    isAnswerMatch(currentQuestion, currentSelected)
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-950 dark:border-emerald-900/70 dark:bg-emerald-950/30 dark:text-emerald-100"
                      : "border-amber-200 bg-amber-50/70 text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-100"
                  )}
                >
                  <p className="font-heading font-bold">
                    {isAnswerMatch(currentQuestion, currentSelected)
                      ? "Chính xác!"
                      : `Chưa đúng — Đáp án đúng: ${currentQuestion.correct_option_ids.join(", ")}`}
                  </p>
                  {currentQuestion.explanation_md && (
                    <div className="mt-1.5">
                      <MarkdownKatexText text={currentQuestion.explanation_md} />
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            disabled={ratingBusy}
            onClick={() => onOpenChange(false)}
          >
            Đóng
          </Button>
          {questions.length > 0 && !finished && currentQuestion && (
            !currentChecked ? (
              <Button
                type="button"
                className="min-h-[44px]"
                disabled={currentSelected.length === 0}
                onClick={handleCheckAnswer}
              >
                Kiểm tra đáp án
              </Button>
            ) : (
              <Button type="button" className="min-h-[44px]" onClick={handleNext}>
                {currentIndex + 1 >= questions.length ? "Xem tổng kết" : "Câu tiếp theo"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            )
          )}
          {ratingBusy && (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Đang lưu...
            </span>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
