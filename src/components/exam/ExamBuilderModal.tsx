"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  Clock,
  GraduationCap,
  Layers,
  Loader2,
  Play,
  Shuffle,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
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
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { suppressNextOverlayHistoryBack } from "@/hooks/useMobileBackDismiss";
import { resolveClientRepository } from "@/lib/data/repository";
import { cn } from "@/lib/utils";
import type { Chapter, Course, Difficulty, ExamMode, Question } from "@/types/database";

type ExamScope = "all" | "chapters" | "mistakes";

export interface ExamBuilderModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultCourseId?: string;
  defaultMistakesOnly?: boolean;
  courses?: Course[];
  chaptersByCourse?: Record<string, Chapter[]>;
}

const QUESTION_COUNT_PRESETS = [5, 10, 15, 20, 30, 50] as const;
const DURATION_PRESETS = [15, 30, 45, 60, 90] as const;

export function ExamBuilderModal({
  open,
  onOpenChange,
  defaultCourseId,
  defaultMistakesOnly = false,
  courses: propCourses,
  chaptersByCourse: propChaptersByCourse,
}: ExamBuilderModalProps) {
  const router = useRouter();

  const [fetchedCourses, setFetchedCourses] = useState<Course[]>([]);
  const [fetchedChaptersByCourse, setFetchedChaptersByCourse] = useState<
    Record<string, Chapter[]>
  >({});
  const [loadingCourses, setLoadingCourses] = useState(false);

  const courses = useMemo(
    () => (propCourses && propCourses.length > 0 ? propCourses : fetchedCourses),
    [propCourses, fetchedCourses]
  );
  const chaptersByCourse = useMemo(
    () =>
      propChaptersByCourse && Object.keys(propChaptersByCourse).length > 0
        ? propChaptersByCourse
        : fetchedChaptersByCourse,
    [propChaptersByCourse, fetchedChaptersByCourse]
  );

  const [courseId, setCourseId] = useState<string>("");
  const [scope, setScope] = useState<ExamScope>("all");
  const [selectedChapterIds, setSelectedChapterIds] = useState<string[]>([]);
  const [mode, setMode] = useState<ExamMode>("exam");
  const [difficulty, setDifficulty] = useState<Difficulty | "all">("all");
  const [questionCount, setQuestionCount] = useState<number>(15);
  const [durationMinutes, setDurationMinutes] = useState<number>(30);
  const [shuffleQuestions, setShuffleQuestions] = useState<boolean>(true);
  const [shuffleOptions, setShuffleOptions] = useState<boolean>(true);
  const [customTitle, setCustomTitle] = useState<string>("");

  const [courseQuestions, setCourseQuestions] = useState<Question[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const wasOpenRef = useRef(false);

  // Load courses when opened if parent didn't supply them
  useEffect(() => {
    if (!open) return;
    if (propCourses && propCourses.length > 0) return;

    let active = true;
    setLoadingCourses(true);
    resolveClientRepository()
      .then((repo) => repo.listCourses())
      .then((items) => {
        if (!active) return;
        const nextCourses = items
          .map((item) => item.course)
          .filter((course) => !course.archived_at || course.id === defaultCourseId);
        const nextMap: Record<string, Chapter[]> = {};
        for (const item of items) {
          nextMap[item.course.id] = item.chapters;
        }
        setFetchedCourses(nextCourses);
        setFetchedChaptersByCourse(nextMap);
      })
      .catch(() => {
        // Ignore transient errors
      })
      .finally(() => {
        if (active) setLoadingCourses(false);
      });

    return () => {
      active = false;
    };
  }, [open, propCourses]);

  // Reset form defaults only when modal transitions from closed -> open
  // (avoids wiping user selections when parent passes a fresh array identity)
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;
    const initialCourseId = defaultCourseId || courses[0]?.id || "";
    setCourseId(initialCourseId);
    setScope(defaultMistakesOnly ? "mistakes" : "all");
    setMode(defaultMistakesOnly ? "practice" : "exam");
    setSelectedChapterIds([]);
    setDifficulty("all");
    setQuestionCount(15);
    setDurationMinutes(30);
    setShuffleQuestions(true);
    setShuffleOptions(true);
    setCustomTitle("");
  }, [open, defaultCourseId, defaultMistakesOnly, courses]);

  // Ensure a valid courseId once courses load
  useEffect(() => {
    if (!open) return;
    if (!courseId && courses.length > 0) {
      setCourseId(defaultCourseId || courses[0].id);
    }
  }, [open, courseId, courses, defaultCourseId]);

  // Load available questions for the selected course to show accurate counts
  useEffect(() => {
    if (!open || !courseId) {
      setCourseQuestions([]);
      return;
    }
    let active = true;
    setLoadingQuestions(true);
    resolveClientRepository()
      .then((repo) => repo.listQuestions({ courseId }))
      .then((list) => {
        if (active) setCourseQuestions(list);
      })
      .catch(() => {
        if (active) setCourseQuestions([]);
      })
      .finally(() => {
        if (active) setLoadingQuestions(false);
      });

    return () => {
      active = false;
    };
  }, [open, courseId]);

  const availableChapters = useMemo(() => {
    if (!courseId) return [];
    return (chaptersByCourse[courseId] ?? [])
      .slice()
      .sort((a, b) => a.order_index - b.order_index);
  }, [chaptersByCourse, courseId]);

  const filteredAvailableQuestions = useMemo(() => {
    return courseQuestions.filter((q) => {
      if (difficulty !== "all" && q.difficulty !== difficulty) return false;
      if (scope === "mistakes" && !(q.wrong_count > 0 && q.consecutive_correct < 2)) {
        return false;
      }
      if (scope === "chapters") {
        if (selectedChapterIds.length === 0) return false;
        if (!q.chapter_id || !selectedChapterIds.includes(q.chapter_id)) return false;
      }
      return true;
    });
  }, [courseQuestions, difficulty, scope, selectedChapterIds]);

  const availableCount = filteredAvailableQuestions.length;

  useEffect(() => {
    if (!open || availableCount <= 0) return;
    setQuestionCount((prev) =>
      prev > availableCount || prev < 1 ? Math.min(15, availableCount) : prev
    );
  }, [open, availableCount]);
  const mistakeTotalInCourse = useMemo(
    () =>
      courseQuestions.filter(
        (q) => q.wrong_count > 0 && q.consecutive_correct < 2
      ).length,
    [courseQuestions]
  );

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === courseId) ?? null,
    [courses, courseId]
  );

  const toggleChapter = (chapterId: string) => {
    setSelectedChapterIds((prev) =>
      prev.includes(chapterId)
        ? prev.filter((id) => id !== chapterId)
        : [...prev, chapterId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseId) {
      toast.error("Vui lòng chọn môn học.");
      return;
    }
    if (scope === "chapters" && selectedChapterIds.length === 0) {
      toast.error("Vui lòng chọn ít nhất 1 chương hoặc chuyển sang Toàn môn.");
      return;
    }
    if (availableCount === 0) {
      toast.error("Không có câu hỏi nào khớp bộ lọc hiện tại.");
      return;
    }

    const safeCount = Math.max(1, Math.min(questionCount || 1, availableCount));
    const safeDuration =
      mode === "exam" ? Math.max(1, Math.min(240, durationMinutes || 30)) : null;

    setSubmitting(true);
    try {
      const repo = await resolveClientRepository();
      const session = await repo.createExamSession({
        course_id: courseId,
        title: customTitle.trim() || undefined,
        mode,
        chapter_ids: scope === "chapters" ? selectedChapterIds : undefined,
        mistakes_only: scope === "mistakes",
        count: safeCount,
        difficulty,
        shuffle_questions: shuffleQuestions,
        shuffle_options: shuffleOptions,
        duration_minutes: safeDuration,
      });

      toast.success(
        mode === "exam"
          ? "Đã khởi tạo bài thi! Chúc bạn làm bài tốt."
          : "Đã mở phiên ôn luyện!"
      );
      suppressNextOverlayHistoryBack();
      onOpenChange(false);
      router.push(`/exams/session/${session.id}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể khởi tạo bài thi."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GraduationCap className="h-5 w-5 text-primary" />
            Thiết lập đề thi
          </DialogTitle>
          <DialogDescription>
            Chọn môn học, phạm vi chương, chế độ Thi thật (Chế độ tập trung thi) hoặc Ôn luyện tức thì.
          </DialogDescription>
        </DialogHeader>

        {loadingCourses && courses.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            Đang tải danh sách môn học...
          </div>
        ) : courses.length === 0 ? (
          <div className="my-4 rounded-2xl border border-dashed border-border p-6 text-center space-y-3">
            <BookOpen className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-medium text-foreground">
              Bạn chưa có môn học nào
            </p>
            <Link
              href="/courses"
              className={cn(buttonVariants({ size: "sm" }))}
            >
              Đi tới Phòng học để tạo môn
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-5">
            {/* 1. Course Select */}
            <div className="space-y-1.5">
              <label
                htmlFor="exam-builder-course"
                className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
              >
                1. Chọn Môn học
              </label>
              <Select
                id="exam-builder-course"
                value={courseId}
                onValueChange={(val) => {
                  setCourseId(val);
                  setSelectedChapterIds([]);
                }}
                options={courses.map((c) => ({
                  value: c.id,
                  label: `${c.emoji} ${c.name}`,
                }))}
              />
            </div>

            {/* 2. Mode Selector */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                2. Chế độ làm bài
              </span>
              <div
                role="radiogroup"
                aria-label="Chọn chế độ làm bài"
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={mode === "exam"}
                  onClick={() => setMode("exam")}
                  className={cn(
                    "flex min-h-[72px] flex-col items-start justify-between rounded-xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    mode === "exam"
                      ? "border-primary bg-primary/10 text-foreground shadow-sm"
                      : "border-border bg-background/60 text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                  )}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="text-[15px] font-bold text-foreground">
                      Thi thật
                    </span>
                    <Badge variant={mode === "exam" ? "default" : "outline"}>
                      Đếm ngược
                    </Badge>
                  </div>
                  <span className="mt-1 text-[13px] text-muted-foreground">
                    Chế độ tập trung thi, tự nộp khi hết giờ, khóa đáp án đến lúc nộp.
                  </span>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={mode === "practice"}
                  onClick={() => setMode("practice")}
                  className={cn(
                    "flex min-h-[72px] flex-col items-start justify-between rounded-xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    mode === "practice"
                      ? "border-primary bg-primary/10 text-foreground shadow-sm"
                      : "border-border bg-background/60 text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                  )}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="text-[15px] font-bold text-foreground">
                      Ôn luyện tức thì
                    </span>
                    <Badge variant={mode === "practice" ? "success" : "outline"}>
                      Xem đáp án ngay
                    </Badge>
                  </div>
                  <span className="mt-1 text-[13px] text-muted-foreground">
                    Bấm &ldquo;Kiểm tra đáp án&rdquo; sau từng câu, xem giải thích &amp; ghim vào Thắc mắc.
                  </span>
                </button>
              </div>
            </div>

            {/* 3. Scope Selector */}
            <div className="space-y-2.5">
              <span className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                3. Phạm vi câu hỏi
              </span>
              <div
                role="radiogroup"
                aria-label="Chọn phạm vi câu hỏi"
                className="grid grid-cols-1 gap-2 sm:grid-cols-3"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={scope === "all"}
                  onClick={() => setScope("all")}
                  className={cn(
                    "flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors",
                    scope === "all"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background/60 text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Layers className="h-4 w-4 shrink-0" />
                  Toàn môn ({courseQuestions.length})
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={scope === "chapters"}
                  onClick={() => setScope("chapters")}
                  className={cn(
                    "flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors",
                    scope === "chapters"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background/60 text-muted-foreground hover:text-foreground"
                  )}
                >
                  <BookOpen className="h-4 w-4 shrink-0" />
                  Chọn nhiều Chương
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={scope === "mistakes"}
                  onClick={() => setScope("mistakes")}
                  className={cn(
                    "flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors",
                    scope === "mistakes"
                      ? "border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                      : "border-border bg-background/60 text-muted-foreground hover:text-foreground"
                  )}
                >
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Sổ tay Câu sai ({mistakeTotalInCourse})
                </button>
              </div>

              {scope === "chapters" && (
                <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground">
                      Chọn các chương đưa vào đề ({selectedChapterIds.length}/
                      {availableChapters.length})
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedChapterIds(availableChapters.map((ch) => ch.id))
                        }
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Chọn tất cả
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedChapterIds([])}
                        className="text-xs text-muted-foreground hover:text-foreground hover:underline"
                      >
                        Bỏ chọn
                      </button>
                    </div>
                  </div>

                  {availableChapters.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Môn học này chưa có chương nào.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {availableChapters.map((ch) => {
                        const checked = selectedChapterIds.includes(ch.id);
                        const chCount = courseQuestions.filter(
                          (q) => q.chapter_id === ch.id
                        ).length;
                        return (
                          <label
                            key={ch.id}
                            className={cn(
                              "flex min-h-[42px] cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors",
                              checked
                                ? "border-primary/60 bg-primary/10 text-foreground"
                                : "border-border bg-card text-muted-foreground hover:text-foreground"
                            )}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleChapter(ch.id)}
                                className="h-4 w-4 shrink-0 rounded accent-primary"
                              />
                              <span className="truncate font-medium">{ch.title}</span>
                            </span>
                            <span className="shrink-0 font-mono text-xs tabular-nums opacity-80">
                              {chCount}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 4. Count, Difficulty & Duration */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="exam-builder-count"
                  className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  <span>Số lượng câu hỏi</span>
                  <span className="font-mono normal-case text-foreground tabular-nums">
                    {loadingQuestions ? "..." : `Khả dụng: ${availableCount}`}
                  </span>
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {QUESTION_COUNT_PRESETS.map((preset) => {
                    const exceedsAvailable = availableCount > 0 && preset > availableCount;
                    return (
                      <button
                        key={preset}
                        type="button"
                        disabled={exceedsAvailable}
                        onClick={() =>
                          setQuestionCount(
                            availableCount > 0 ? Math.min(preset, availableCount) : preset
                          )
                        }
                        className={cn(
                          "min-h-[34px] rounded-lg border px-2.5 font-mono text-xs font-semibold tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                          questionCount === preset
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {preset}
                      </button>
                    );
                  })}
                  <Input
                    id="exam-builder-count"
                    type="number"
                    min={1}
                    max={Math.max(1, availableCount || 1000)}
                    value={questionCount}
                    onChange={(e) =>
                      setQuestionCount(
                        Math.max(
                          1,
                          Math.min(availableCount || 1000, Number(e.target.value) || 1)
                        )
                      )
                    }
                    className="h-9 w-20 font-mono text-xs tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="exam-builder-difficulty"
                  className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  Lọc Độ khó
                </label>
                <Select
                  id="exam-builder-difficulty"
                  value={difficulty}
                  onValueChange={(val) => setDifficulty(val as Difficulty | "all")}
                  options={[
                    { value: "all", label: "Tất cả độ khó" },
                    { value: "easy", label: "Dễ" },
                    { value: "medium", label: "Trung bình" },
                    { value: "hard", label: "Khó" },
                  ]}
                />
              </div>
            </div>

            {mode === "exam" && (
              <div className="space-y-1.5">
                <label
                  htmlFor="exam-builder-duration"
                  className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  <Clock className="h-3.5 w-3.5 text-primary" />
                  Thời gian làm bài (phút)
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {DURATION_PRESETS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setDurationMinutes(mins)}
                      className={cn(
                        "min-h-[36px] rounded-lg border px-3 font-mono text-xs font-semibold tabular-nums transition-colors",
                        durationMinutes === mins
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {mins}p
                    </button>
                  ))}
                  <Input
                    id="exam-builder-duration"
                    type="number"
                    min={1}
                    max={240}
                    value={durationMinutes}
                    onChange={(e) =>
                      setDurationMinutes(Math.max(1, Math.min(240, Number(e.target.value) || 1)))
                    }
                    className="h-9 w-24 font-mono text-xs tabular-nums"
                  />
                </div>
              </div>
            )}

            {/* 5. Shuffle Toggles */}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-muted/20 p-3.5 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Shuffle className="h-3.5 w-3.5 text-primary" />
                    Đảo thứ tự câu hỏi
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Trộn ngẫu nhiên thứ tự câu trong đề
                  </p>
                </div>
                <Switch
                  checked={shuffleQuestions}
                  onCheckedChange={setShuffleQuestions}
                  aria-label="Đảo thứ tự câu hỏi"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    Đảo thứ tự đáp án
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Xáo trộn các lựa chọn A/B/C/D
                  </p>
                </div>
                <Switch
                  checked={shuffleOptions}
                  onCheckedChange={setShuffleOptions}
                  aria-label="Đảo thứ tự đáp án"
                />
              </div>
            </div>

            {/* 6. Optional Title */}
            <div className="space-y-1.5">
              <label
                htmlFor="exam-builder-title"
                className="block text-xs font-medium text-muted-foreground"
              >
                Tên bài thi (tùy chọn)
              </label>
              <Input
                id="exam-builder-title"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder={
                  selectedCourse
                    ? scope === "mistakes"
                      ? `Luyện câu sai: ${selectedCourse.name}`
                      : `${mode === "exam" ? "Thi thử" : "Ôn luyện"}: ${selectedCourse.name}`
                    : "VD: Đề ôn tập giữa kỳ"
                }
              />
            </div>

            {/* Availability warning if 0 */}
            {!loadingQuestions && availableCount === 0 && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">
                    Chưa có câu hỏi nào phù hợp với phạm vi &amp; bộ lọc đã chọn.
                  </p>
                  <p className="mt-0.5 opacity-90">
                    Hãy nới lỏng bộ lọc, chọn thêm chương khác, hoặc{" "}
                    <Link
                      href={`/exams/generate?courseId=${encodeURIComponent(courseId)}`}
                      className="font-semibold underline"
                      onClick={() => onOpenChange(false)}
                    >
                      tạo đề bằng AI
                    </Link>
                    .
                  </p>
                </div>
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
                className="min-h-[44px]"
              >
                Hủy
              </Button>
              <Button
                type="submit"
                disabled={submitting || loadingQuestions || availableCount === 0}
                className="min-h-[44px]"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Đang tạo đề...
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    Bắt đầu ngay ({Math.min(questionCount, availableCount)} câu)
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
