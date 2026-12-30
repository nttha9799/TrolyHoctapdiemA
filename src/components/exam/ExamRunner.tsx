"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Flag,
  HelpCircle,
  Keyboard,
  Loader2,
  PenTool,
  Send,
  Sparkles,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { ChapterAnalytics } from "@/components/exam/ChapterAnalytics";
import { FocusLockGuard } from "@/components/exam/FocusLockGuard";
import { ScratchpadDrawer } from "@/components/exam/ScratchpadDrawer";
import { useMascot } from "@/components/mascot/MascotContext";
import { useExamGuard } from "@/components/providers";
import { MarkdownLatex } from "@/components/shared/MarkdownLatex";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Textarea } from "@/components/ui/textarea";
import { resolveClientRepository } from "@/lib/data/repository";
import { isAnswerCorrect } from "@/lib/exam-engine";
import { playSfx } from "@/lib/sfx";
import { cn, getCourseColorToken } from "@/lib/utils";
import type {
  Chapter,
  Course,
  ExamAnswerRecord,
  ExamSession,
  Question,
  QuestionOption,
  SelfGradeStatus,
} from "@/types/database";

type ExamAnswerWithOrder = ExamAnswerRecord & {
  option_order?: string[];
};

interface LoadedSessionData {
  session: ExamSession;
  course: Course;
  chapters: Chapter[];
  questions: Question[];
}

export interface ExamRunnerProps {
  sessionId: string;
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours.toString().padStart(2, "0")}:${mins
      .toString()
      .padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  }
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

function computeRemainingSeconds(expiresAt: string | null): number | null {
  if (!expiresAt) return null;
  const targetMs = new Date(expiresAt).getTime();
  if (!Number.isFinite(targetMs)) return null;
  return Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
}

function getOrderedOptions(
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

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest("[contenteditable='true']"));
}

export function ExamRunner({ sessionId }: ExamRunnerProps) {
  const { setActiveExam, setPausedExam } = useExamGuard();
  const { awardAction } = useMascot();

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sessionData, setSessionData] = useState<LoadedSessionData | null>(null);

  const [answers, setAnswers] = useState<ExamAnswerWithOrder[]>([]);
  const [tabSwitchCount, setTabSwitchCount] = useState<number>(0);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>({});
  const [rubricOpenMap, setRubricOpenMap] = useState<Record<string, boolean>>({});
  const [pinnedMap, setPinnedMap] = useState<Record<string, boolean>>({});

  const [scratchpadOpen, setScratchpadOpen] = useState(false);
  const [submitDialogOpen, setSubmitDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [saveIndicator, setSaveIndicator] = useState<"idle" | "saving" | "saved">("idle");
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);

  const answersRef = useRef<ExamAnswerWithOrder[]>([]);
  const tabSwitchRef = useRef<number>(0);
  const saveTimerRef = useRef<number | null>(null);
  const autoSubmittedRef = useRef<boolean>(false);

  const loadSession = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const repo = await resolveClientRepository();
      const loaded = await repo.getExamSession(sessionId);
      if (!loaded) {
        setSessionData(null);
        return;
      }

      setSessionData(loaded);
      const questionOrder =
        loaded.session.question_order.length > 0
          ? loaded.session.question_order
          : loaded.questions.map((q) => q.id);

      const existingByQ = new Map<string, ExamAnswerWithOrder>();
      for (const item of loaded.session.answers_json ?? []) {
        existingByQ.set(item.question_id, item as ExamAnswerWithOrder);
      }

      const initialChecked: Record<string, boolean> = {};
      const normalizedAnswers: ExamAnswerWithOrder[] = questionOrder.map((qId) => {
        const existing = existingByQ.get(qId);
        if (existing) {
          if (existing.checked) {
            initialChecked[qId] = true;
          }
          return {
            question_id: qId,
            selected_ids: Array.isArray(existing.selected_ids)
              ? existing.selected_ids
              : [],
            is_correct: Boolean(existing.is_correct),
            flagged: Boolean(existing.flagged),
            ...(existing.option_order ? { option_order: existing.option_order } : {}),
            ...(existing.checked !== undefined ? { checked: existing.checked } : {}),
            ...(existing.self_grade !== undefined ? { self_grade: existing.self_grade } : {}),
            ...(existing.open_answer_text !== undefined
              ? { open_answer_text: existing.open_answer_text }
              : {}),
          };
        }
        return {
          question_id: qId,
          selected_ids: [],
          is_correct: false,
          flagged: false,
        };
      });

      setAnswers(normalizedAnswers);
      answersRef.current = normalizedAnswers;
      setCheckedMap(initialChecked);
      setTabSwitchCount(loaded.session.tab_switch_count ?? 0);
      tabSwitchRef.current = loaded.session.tab_switch_count ?? 0;
      setRemainingSeconds(computeRemainingSeconds(loaded.session.expires_at));
      autoSubmittedRef.current = Boolean(loaded.session.submitted_at);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Không thể tải phòng thi."
      );
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const orderedQuestions = useMemo(() => {
    if (!sessionData) return [];
    const qMap = new Map(sessionData.questions.map((q) => [q.id, q]));
    const list: Question[] = [];
    const seen = new Set<string>();
    for (const qId of sessionData.session.question_order ?? []) {
      const q = qMap.get(qId);
      if (q) {
        list.push(q);
        seen.add(q.id);
      }
    }
    for (const q of sessionData.questions) {
      if (!seen.has(q.id)) {
        list.push(q);
      }
    }
    return list;
  }, [sessionData]);

  const chapterMap = useMemo(() => {
    const map = new Map<string, Chapter>();
    for (const ch of sessionData?.chapters ?? []) {
      map.set(ch.id, ch);
    }
    return map;
  }, [sessionData?.chapters]);

  const answerMap = useMemo(() => {
    const map = new Map<string, ExamAnswerWithOrder>();
    for (const ans of answers) {
      map.set(ans.question_id, ans);
    }
    return map;
  }, [answers]);

  const answeredCount = useMemo(() => {
    const qMap = new Map(orderedQuestions.map((q) => [q.id, q]));
    return answers.filter((a) => {
      const q = qMap.get(a.question_id);
      if (q?.question_type === "open_ended") {
        return Boolean(a.self_grade || a.open_answer_text?.trim());
      }
      return a.selected_ids.length > 0;
    }).length;
  }, [answers, orderedQuestions]);
  const unansweredCount = Math.max(0, orderedQuestions.length - answeredCount);

  const persistProgress = useCallback(
    async (
      nextAnswers: ExamAnswerWithOrder[],
      nextTabCount: number,
      immediate = false
    ) => {
      if (!sessionData || sessionData.session.submitted_at) return;

      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      const runSave = async () => {
        setSaveIndicator("saving");
        try {
          const repo = await resolveClientRepository();
          await repo.saveExamProgress(sessionData.session.id, {
            answers_json: nextAnswers,
            tab_switch_count: nextTabCount,
          });
          setSaveIndicator("saved");
        } catch {
          setSaveIndicator("idle");
        }
      };

      if (immediate) {
        await runSave();
      } else {
        saveTimerRef.current = window.setTimeout(() => {
          void runSave();
        }, 450);
      }
    },
    [sessionData]
  );

  const handleSubmitExam = useCallback(
    async (isAutoTimeout = false) => {
      if (!sessionData || submitting || sessionData.session.submitted_at) return;
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      setSubmitting(true);
      setSubmitDialogOpen(false);
      setScratchpadOpen(false);

      try {
        const qMap = new Map(orderedQuestions.map((q) => [q.id, q]));
        const finalAnswers: ExamAnswerWithOrder[] = answersRef.current.map((ans) => {
          const question = qMap.get(ans.question_id);
          return {
            ...ans,
            is_correct: question
              ? isAnswerCorrect(question, ans.selected_ids, ans.self_grade)
              : false,
          };
        });

        const repo = await resolveClientRepository();
        const submitted = await repo.submitExamSession(
          sessionData.session.id,
          finalAnswers,
          tabSwitchRef.current
        );

        // Exit fullscreen gracefully if active
        if (typeof document !== "undefined" && document.fullscreenElement) {
          document.exitFullscreen().catch(() => undefined);
        }

        setSessionData(submitted);
        setActiveExam(null);
        setPausedExam((prev) =>
          prev?.sessionId === sessionData.session.id ? null : prev
        );
        playSfx(isAutoTimeout ? "timeup" : "submit");
        toast.success(
          isAutoTimeout
            ? "Đã hết giờ! Hệ thống đã tự động nộp bài của bạn."
            : "Đã nộp bài thành công!"
        );

        const submittedSession = submitted.session;
        const answeredCount = finalAnswers.filter(
          (a) =>
            a.selected_ids.length > 0 ||
            Boolean(a.self_grade) ||
            Boolean(a.open_answer_text?.trim())
        ).length;
        const mistakeQuestionCount = orderedQuestions.filter(
          (q) => (q.wrong_count ?? 0) > 0
        ).length;
        const totalQ = Number(submittedSession.total_questions ?? 0);
        const correctCnt = Number(submittedSession.correct_count ?? 0);
        const elapsedSeconds = submittedSession.started_at
          ? Math.max(
              0,
              Math.round((Date.now() - Date.parse(submittedSession.started_at)) / 1000)
            )
          : 0;

        const actionType =
          submittedSession.mode === "exam"
            ? "exam_mode_submit"
            : totalQ >= 5 &&
                mistakeQuestionCount >= 5 &&
                correctCnt / Math.max(1, totalQ) >= 0.8
              ? "wrong_book_retry"
              : "practice_mode_complete";

        void awardAction(
          {
            actionType,
            entityId: submittedSession.id,
          },
          {
            mode: submittedSession.mode,
            totalQuestions: totalQ,
            answeredCount,
            correctCount: correctCnt,
            score10: submittedSession.score_10,
            elapsedSeconds,
            mistakeQuestionCount,
          }
        );
      } catch (err) {
        autoSubmittedRef.current = false;
        toast.error(
          err instanceof Error ? err.message : "Không thể nộp bài. Vui lòng thử lại."
        );
      } finally {
        setSubmitting(false);
      }
    },
    [sessionData, submitting, orderedQuestions]
  );

  // Persistent Countdown Timer from session.expires_at
  useEffect(() => {
    if (!sessionData || sessionData.session.submitted_at) return;
    if (!sessionData.session.expires_at) {
      setRemainingSeconds(null);
      return;
    }

    const updateTick = () => {
      const secs = computeRemainingSeconds(sessionData.session.expires_at);
      setRemainingSeconds(secs);
      if (secs !== null && secs <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        void handleSubmitExam(true);
      }
    };

    updateTick();
    const timer = window.setInterval(updateTick, 500);
    return () => window.clearInterval(timer);
  }, [sessionData, handleSubmitExam]);

  const saveNowRef = useRef<() => Promise<void>>(async () => {});
  saveNowRef.current = async () => {
    await persistProgress(answersRef.current, tabSwitchRef.current, true);
  };

  const submitNowRef = useRef<() => Promise<void>>(async () => {});
  submitNowRef.current = async () => {
    await handleSubmitExam(false);
  };

  // Register active unsubmitted exam with ExamGuardProvider
  useEffect(() => {
    if (!sessionData || sessionData.session.submitted_at) {
      setActiveExam(null);
      return;
    }

    setPausedExam((prev) =>
      prev?.sessionId === sessionData.session.id ? null : prev
    );

    setActiveExam({
      sessionId: sessionData.session.id,
      title: sessionData.session.title,
      mode: sessionData.session.mode,
      unansweredCount,
      onSaveProgress: () => saveNowRef.current(),
      onSubmitExam: () => submitNowRef.current(),
    });
  }, [sessionData, unansweredCount, setActiveExam, setPausedExam]);

  // Clear active exam lock on unmount
  useEffect(() => {
    return () => {
      setActiveExam(null);
    };
  }, [setActiveExam]);

  // Warn before closing or refreshing tab while an active exam is unsubmitted
  useEffect(() => {
    if (!sessionData || sessionData.session.submitted_at) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [sessionData]);

  const currentQuestion = orderedQuestions[currentIndex] ?? null;
  const currentAnswer = currentQuestion
    ? answerMap.get(currentQuestion.id)
    : undefined;
  const currentOptions = useMemo(
    () =>
      currentQuestion
        ? getOrderedOptions(currentQuestion, currentAnswer)
        : [],
    [currentQuestion, currentAnswer]
  );

  const handleSelectOption = useCallback(
    (question: Question, optionId: string) => {
      if (sessionData?.session.mode === "practice" && checkedMap[question.id]) {
        return;
      }

      const nextAnswers = answersRef.current.map((ans) => {
        if (ans.question_id !== question.id) return ans;
        let nextSelected: string[];
        if (question.question_type === "multi_choice") {
          nextSelected = ans.selected_ids.includes(optionId)
            ? ans.selected_ids.filter((id) => id !== optionId)
            : [...ans.selected_ids, optionId];
        } else {
          nextSelected = [optionId];
        }
        return {
          ...ans,
          selected_ids: nextSelected,
          is_correct: isAnswerCorrect(question, nextSelected),
        };
      });

      answersRef.current = nextAnswers;
      setAnswers(nextAnswers);
      void persistProgress(nextAnswers, tabSwitchRef.current, false);
    },
    [sessionData?.session.mode, checkedMap, persistProgress]
  );

  const handleOpenAnswerTextChange = useCallback(
    (questionId: string, text: string) => {
      const nextAnswers = answersRef.current.map((ans) =>
        ans.question_id === questionId ? { ...ans, open_answer_text: text } : ans
      );
      answersRef.current = nextAnswers;
      setAnswers(nextAnswers);
      void persistProgress(nextAnswers, tabSwitchRef.current, false);
    },
    [persistProgress]
  );

  const handleOpenSelfGrade = useCallback(
    (question: Question, grade: SelfGradeStatus) => {
      const nextAnswers = answersRef.current.map((ans) =>
        ans.question_id === question.id
          ? {
              ...ans,
              self_grade: grade,
              is_correct: isAnswerCorrect(question, [], grade),
            }
          : ans
      );
      answersRef.current = nextAnswers;
      setAnswers(nextAnswers);
      void persistProgress(nextAnswers, tabSwitchRef.current, false);
    },
    [persistProgress]
  );

  const handleToggleFlag = useCallback(
    (questionId: string) => {
      const nextAnswers = answersRef.current.map((ans) =>
        ans.question_id === questionId ? { ...ans, flagged: !ans.flagged } : ans
      );
      answersRef.current = nextAnswers;
      setAnswers(nextAnswers);
      void persistProgress(nextAnswers, tabSwitchRef.current, false);
    },
    [persistProgress]
  );

  const handleTabSwitchDetected = useCallback(
    (nextCount: number) => {
      tabSwitchRef.current = nextCount;
      setTabSwitchCount(nextCount);
      void persistProgress(answersRef.current, nextCount, true);
    },
    [persistProgress]
  );

  // Laptop Keyboard Shortcuts: 1-4 select option, ArrowLeft/ArrowRight navigate, F toggle flag
  useEffect(() => {
    if (!sessionData || sessionData.session.submitted_at) return;
    if (scratchpadOpen || submitDialogOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableElement(e.target)) return;

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setCurrentIndex((prev) => Math.max(0, prev - 1));
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        setCurrentIndex((prev) =>
          Math.min(orderedQuestions.length - 1, prev + 1)
        );
        return;
      }
      if (e.key === "f" || e.key === "F") {
        if (!currentQuestion) return;
        e.preventDefault();
        handleToggleFlag(currentQuestion.id);
        return;
      }

      if (e.key === "1" || e.key === "2" || e.key === "3" || e.key === "4") {
        if (!currentQuestion) return;
        const optIdx = Number(e.key) - 1;
        const opt = currentOptions[optIdx];
        if (!opt) return;
        e.preventDefault();
        handleSelectOption(currentQuestion, opt.id);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    sessionData,
    scratchpadOpen,
    submitDialogOpen,
    orderedQuestions.length,
    currentQuestion,
    currentOptions,
    handleToggleFlag,
    handleSelectOption,
  ]);

  const handleCheckPracticeAnswer = () => {
    if (!currentQuestion) return;
    const selected = currentAnswer?.selected_ids ?? [];
    if (selected.length === 0) {
      toast.info("Hãy chọn ít nhất 1 đáp án trước khi kiểm tra.");
      return;
    }
    const correct = isAnswerCorrect(currentQuestion, selected, currentAnswer?.self_grade);
    playSfx(correct ? "correct" : "wrong");
    setCheckedMap((prev) => ({ ...prev, [currentQuestion.id]: true }));
    const nextAnswers = answersRef.current.map((ans) =>
      ans.question_id === currentQuestion.id ? { ...ans, checked: true } : ans
    );
    answersRef.current = nextAnswers;
    setAnswers(nextAnswers);
    void persistProgress(nextAnswers, tabSwitchRef.current, false);
  };

  const handlePinToClarify = async (question: Question) => {
    if (!sessionData || pinnedMap[question.id]) return;
    try {
      const repo = await resolveClientRepository();
      const plainTitle =
        question.prompt_md.replace(/[#*`$]/g, "").trim().slice(0, 90) ||
        "Câu hỏi thắc mắc trong lúc ôn luyện";
      await repo.createClarifyItem({
        course_id: sessionData.course.id,
        chapter_id: question.chapter_id,
        title: `Thắc mắc: ${plainTitle}`,
        detail_markdown: `${question.prompt_md}\n\n${
          question.explanation_md
            ? `**Giải thích:**\n${question.explanation_md}`
            : ""
        }${question.source_page ? `\n\n_Nguồn: ${question.source_page}_` : ""}`,
        priority: "normal",
      });
      setPinnedMap((prev) => ({ ...prev, [question.id]: true }));
      toast.success("Đã ghim vào Thắc mắc!");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể ghim vào Thắc mắc."
      );
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full rounded-2xl" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Skeleton className="h-96 rounded-2xl lg:col-span-8" />
          <Skeleton className="h-72 rounded-2xl lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <Card className="border-destructive/40 bg-destructive/5">
        <CardContent className="flex flex-col gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-destructive">{errorMsg}</p>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => void loadSession()}>
              Thử lại
            </Button>
            <Link
              href="/exams"
              className={cn(buttonVariants({ variant: "ghost" }))}
            >
              Về Phòng thi
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!sessionData) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-3 p-10 text-center">
          <AlertTriangle className="h-10 w-10 text-muted-foreground" />
          <h1 className="font-heading text-xl font-bold text-foreground">
            Không tìm thấy bài thi
          </h1>
          <p className="text-sm text-muted-foreground">
            Phiên làm bài này không tồn tại hoặc đã bị xóa.
          </p>
          <Link
            href="/exams"
            className={cn(buttonVariants(), "mt-2 min-h-[44px]")}
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại Phòng thi
          </Link>
        </CardContent>
      </Card>
    );
  }

  // Submitted -> Render Analytics Report
  if (sessionData.session.submitted_at) {
    return (
      <ChapterAnalytics
        session={sessionData.session}
        course={sessionData.course}
        chapters={sessionData.chapters}
        questions={sessionData.questions}
      />
    );
  }

  const { session, course } = sessionData;
  const colorToken = getCourseColorToken(course.color_token);
  const flaggedCount = answers.filter((a) => a.flagged).length;
  const progressPct =
    orderedQuestions.length > 0
      ? Math.round((answeredCount / orderedQuestions.length) * 100)
      : 0;

  const isExamMode = session.mode === "exam";
  const isPracticeChecked = currentQuestion
    ? Boolean(checkedMap[currentQuestion.id])
    : false;
  const isCurrentCorrect =
    currentQuestion && isPracticeChecked
      ? isAnswerCorrect(currentQuestion, currentAnswer?.selected_ids ?? [])
      : false;
  const isLowTime = remainingSeconds !== null && remainingSeconds <= 60;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Sticky Exam Header */}
      <header className="sticky top-2 z-20 space-y-2.5 rounded-2xl border border-border bg-card/95 p-3.5 shadow-md backdrop-blur sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge className={cn("border", colorToken.badge)}>
                {course.emoji} {course.name}
              </Badge>
              <Badge variant={isExamMode ? "default" : "secondary"}>
                {isExamMode ? "Thi thật" : "Ôn luyện"}
              </Badge>
              {saveIndicator === "saving" && (
                <span className="text-[13px] text-muted-foreground">
                  Đang lưu...
                </span>
              )}
              {saveIndicator === "saved" && (
                <span className="text-[13px] text-emerald-600 dark:text-emerald-400">
                  Đã lưu tiến độ
                </span>
              )}
            </div>
            <h1 className="truncate font-heading text-base font-bold text-foreground sm:text-lg">
              {session.title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Countdown Timer */}
            {remainingSeconds !== null && (
              <div
                aria-live="off"
                className={cn(
                  "flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 py-2 font-mono text-base font-bold tabular-nums transition-colors",
                  isLowTime
                    ? "animate-pulse border-red-500 bg-red-500/15 text-red-600 dark:text-red-400"
                    : "border-border bg-background text-foreground"
                )}
              >
                <Clock className="h-4 w-4 shrink-0 text-primary" />
                <span>{formatCountdown(remainingSeconds)}</span>
              </div>
            )}

            {/* Scratchpad Drawer Trigger */}
            <Button
              type="button"
              variant="outline"
              onClick={() => setScratchpadOpen(true)}
              className="min-h-[44px]"
            >
              <PenTool className="h-4 w-4 text-primary" />
              <span>Giấy nháp</span>
            </Button>

            {/* Submit Button */}
            <Button
              type="button"
              onClick={() => setSubmitDialogOpen(true)}
              disabled={submitting}
              className="min-h-[44px]"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Nộp bài
            </Button>
          </div>
        </div>

        {/* FocusLockGuard bar in Exam Mode */}
        {isExamMode && (
          <FocusLockGuard
            enabled={!session.submitted_at}
            tabSwitchCount={tabSwitchCount}
            onTabSwitchDetected={handleTabSwitchDetected}
          />
        )}
      </header>

      {/* Main Content Grid */}
      {orderedQuestions.length === 0 || !currentQuestion ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            Đề thi này chưa có câu hỏi nào.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Question Card (Left / Main 8 cols) */}
          <section className="space-y-4 lg:col-span-8">
            <Card>
              <CardHeader className="border-b border-border/70 pb-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="font-mono text-xs tabular-nums">
                      Câu {currentIndex + 1} / {orderedQuestions.length}
                    </Badge>
                    <Badge variant="secondary">
                      {currentQuestion.question_type === "open_ended"
                        ? "Tình huống / Tự luận"
                        : currentQuestion.question_type === "multi_choice"
                          ? "Chọn nhiều đáp án"
                          : currentQuestion.question_type === "true_false"
                            ? "Đúng / Sai"
                            : "1 đáp án"}
                    </Badge>
                    {currentQuestion.chapter_id &&
                      chapterMap.get(currentQuestion.chapter_id) && (
                        <Badge variant="outline">
                          {chapterMap.get(currentQuestion.chapter_id)?.title}
                        </Badge>
                      )}
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant={currentAnswer?.flagged ? "secondary" : "outline"}
                    aria-pressed={Boolean(currentAnswer?.flagged)}
                    onClick={() => handleToggleFlag(currentQuestion.id)}
                    className={cn(
                      "min-h-[40px] gap-1.5 text-xs",
                      currentAnswer?.flagged &&
                        "border-amber-500/70 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                    )}
                  >
                    <Flag className="h-3.5 w-3.5" />
                    {currentAnswer?.flagged ? "Đã gắn cờ (F)" : "Phân vân (F)"}
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-5 p-4 sm:p-6">
                {/* Prompt */}
                <div className="text-[16px] font-medium leading-relaxed text-foreground">
                  <MarkdownLatex content={currentQuestion.prompt_md} />
                </div>

                {/* Open-Ended Clinical Case vs Multiple-Choice Options */}
                {currentQuestion.question_type === "open_ended" ? (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor={`open-answer-${currentQuestion.id}`}
                          className="text-[14px] font-semibold text-foreground"
                        >
                          Bài làm của bạn (gõ ngắn gọn hoặc viết nháp bằng bút):
                        </label>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => setScratchpadOpen(true)}
                          className="bg-accent text-accent-foreground hover:bg-accent/80"
                        >
                          <PenTool className="h-4 w-4" />
                          Mở giấy nháp viết tay
                        </Button>
                      </div>
                      <Textarea
                        id={`open-answer-${currentQuestion.id}`}
                        rows={4}
                        value={currentAnswer?.open_answer_text ?? ""}
                        onChange={(e) =>
                          handleOpenAnswerTextChange(currentQuestion.id, e.target.value)
                        }
                        placeholder="Ghi hướng xử trí, chẩn đoán điều dưỡng, các bước thực hiện..."
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant={rubricOpenMap[currentQuestion.id] ? "secondary" : "default"}
                        onClick={() =>
                          setRubricOpenMap((prev) => ({
                            ...prev,
                            [currentQuestion.id]: !prev[currentQuestion.id],
                          }))
                        }
                      >
                        <Sparkles className="h-4 w-4" />
                        {rubricOpenMap[currentQuestion.id]
                          ? "Ẩn đáp án & Barêm điểm"
                          : "Xem đáp án & Barêm điểm"}
                      </Button>
                    </div>

                    {rubricOpenMap[currentQuestion.id] && (
                      <div className="space-y-4 rounded-2xl border border-primary/25 bg-accent/35 p-4">
                        <div className="space-y-1.5">
                          <p className="text-[14px] font-bold text-primary">
                            Đáp án gợi ý &amp; Barêm chấm điểm:
                          </p>
                          {currentQuestion.explanation_md ? (
                            <div className="text-[15px] leading-relaxed text-foreground">
                              <MarkdownLatex content={currentQuestion.explanation_md} />
                            </div>
                          ) : (
                            <p className="text-[14px] text-muted-foreground">
                              Chưa có barêm điểm cho tình huống này.
                            </p>
                          )}
                        </div>

                        <div className="space-y-2 border-t border-border/70 pt-3">
                          <p className="text-[14px] font-semibold text-foreground">
                            Tự chấm bài của bạn:
                          </p>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            {(
                              [
                                {
                                  grade: "correct" as SelfGradeStatus,
                                  label: "Đúng hết",
                                  cls: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200",
                                  activeCls: "ring-2 ring-emerald-500 border-emerald-600",
                                },
                                {
                                  grade: "partial" as SelfGradeStatus,
                                  label: "Thiếu ý (0.5đ)",
                                  cls: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
                                  activeCls: "ring-2 ring-amber-500 border-amber-600",
                                },
                                {
                                  grade: "wrong" as SelfGradeStatus,
                                  label: "Chưa nhớ",
                                  cls: "border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200",
                                  activeCls: "ring-2 ring-red-500 border-red-600",
                                },
                              ] as const
                            ).map((opt) => {
                              const selected = currentAnswer?.self_grade === opt.grade;
                              return (
                                <button
                                  key={opt.grade}
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() => handleOpenSelfGrade(currentQuestion, opt.grade)}
                                  className={cn(
                                    "min-h-[44px] rounded-xl border px-3 py-2 text-[14px] font-bold transition-all",
                                    opt.cls,
                                    selected && opt.activeCls
                                  )}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <Button
                            type="button"
                            size="sm"
                            variant={pinnedMap[currentQuestion.id] ? "secondary" : "outline"}
                            disabled={Boolean(pinnedMap[currentQuestion.id])}
                            onClick={() => handlePinToClarify(currentQuestion)}
                          >
                            <HelpCircle className="h-4 w-4" />
                            {pinnedMap[currentQuestion.id]
                              ? "Đã ghim vào Thắc mắc"
                              : "Ghim vào Thắc mắc"}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div
                    role={
                      currentQuestion.question_type === "multi_choice"
                        ? "group"
                        : "radiogroup"
                    }
                    aria-label={`Phương án trả lời câu ${currentIndex + 1}`}
                    className="space-y-2.5"
                  >
                    {currentOptions.map((opt, idx) => {
                      const displayLetter = String.fromCharCode(65 + idx);
                      const isSelected = Boolean(
                        currentAnswer?.selected_ids.includes(opt.id)
                      );
                      const isCorrectOpt = currentQuestion.correct_option_ids.includes(
                        opt.id
                      );

                      let optionStyle =
                        "border-border bg-background/70 hover:border-primary/50 hover:bg-muted/50 text-foreground";
                      let badgeStyle =
                        "border-border bg-card text-muted-foreground";

                      if (!isExamMode && isPracticeChecked) {
                        if (isCorrectOpt) {
                          optionStyle =
                            "border-emerald-500 bg-emerald-50/70 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100";
                          badgeStyle =
                            "border-emerald-500 bg-emerald-500 text-white";
                        } else if (isSelected && !isCorrectOpt) {
                          optionStyle =
                            "border-red-500 bg-red-50/70 text-red-950 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100";
                          badgeStyle = "border-red-500 bg-red-500 text-white";
                        }
                      } else if (isSelected) {
                        optionStyle =
                          "border-primary bg-primary/10 text-foreground shadow-sm";
                        badgeStyle = "border-primary bg-primary text-primary-foreground";
                      }

                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role={
                            currentQuestion.question_type === "multi_choice"
                              ? "checkbox"
                              : "radio"
                          }
                          aria-checked={isSelected}
                          disabled={!isExamMode && isPracticeChecked}
                          onClick={() => handleSelectOption(currentQuestion, opt.id)}
                          className={cn(
                            "flex min-h-[48px] w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left text-[15px] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
                            optionStyle
                          )}
                        >
                          <span
                            className={cn(
                              "mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-bold",
                              badgeStyle
                            )}
                          >
                            {displayLetter}
                          </span>
                          <div className="min-w-0 flex-1 pt-0.5">
                            <MarkdownLatex content={opt.text_md} inline />
                          </div>
                          {idx < 4 && (
                            <span className="mt-1 hidden shrink-0 rounded border border-border/70 px-1.5 py-0.5 font-mono text-[12px] text-muted-foreground sm:inline">
                              {idx + 1}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Practice Mode Immediate Check & Explanation (MCQs only) */}
                {!isExamMode && currentQuestion.question_type !== "open_ended" && (
                  <div className="space-y-3 pt-1">
                    {!isPracticeChecked ? (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={handleCheckPracticeAnswer}
                        disabled={(currentAnswer?.selected_ids.length ?? 0) === 0}
                        className="min-h-[44px]"
                      >
                        <CheckCircle2 className="h-4 w-4 text-primary" />
                        Kiểm tra đáp án
                      </Button>
                    ) : (
                      <div
                        className={cn(
                          "space-y-3 rounded-2xl border p-4 text-sm",
                          isCurrentCorrect
                            ? "border-emerald-300 bg-emerald-50/70 dark:border-emerald-900/70 dark:bg-emerald-950/30"
                            : "border-red-300 bg-red-50/70 dark:border-red-900/70 dark:bg-red-950/30"
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p
                            className={cn(
                              "flex items-center gap-1.5 font-semibold",
                              isCurrentCorrect
                                ? "text-emerald-800 dark:text-emerald-300"
                                : "text-red-800 dark:text-red-300"
                            )}
                          >
                            {isCurrentCorrect ? (
                              <>
                                <CheckCircle2 className="h-4 w-4 shrink-0" />
                                Chính xác!
                              </>
                            ) : (
                              <>
                                <XCircle className="h-4 w-4 shrink-0" />
                                Chưa chính xác
                              </>
                            )}
                          </p>

                          {currentQuestion.source_page && (
                            <Badge variant="outline" className="font-mono text-xs">
                              {currentQuestion.source_page}
                            </Badge>
                          )}
                        </div>

                        {currentQuestion.explanation_md ? (
                          <div className="text-foreground">
                            <p className="mb-1 flex items-center gap-1 text-xs font-semibold text-primary">
                              <Sparkles className="h-3.5 w-3.5" />
                              Giải thích chi tiết
                            </p>
                            <MarkdownLatex content={currentQuestion.explanation_md} />
                          </div>
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            Chưa có giải thích chi tiết cho câu hỏi này.
                          </p>
                        )}

                        <div className="flex justify-end">
                          <Button
                            type="button"
                            size="sm"
                            variant={pinnedMap[currentQuestion.id] ? "secondary" : "outline"}
                            disabled={Boolean(pinnedMap[currentQuestion.id])}
                            onClick={() => handlePinToClarify(currentQuestion)}
                            className="min-h-[40px] text-xs"
                          >
                            <HelpCircle className="h-3.5 w-3.5" />
                            {pinnedMap[currentQuestion.id]
                              ? "Đã ghim vào Thắc mắc"
                              : "Ghim vào Thắc mắc"}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Prev / Next Footer */}
                <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={currentIndex === 0}
                    onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                    className="min-h-[44px]"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Câu trước
                  </Button>

                  {currentIndex < orderedQuestions.length - 1 ? (
                    <Button
                      type="button"
                      onClick={() =>
                        setCurrentIndex((prev) =>
                          Math.min(orderedQuestions.length - 1, prev + 1)
                        )
                      }
                      className="min-h-[44px]"
                    >
                      Câu tiếp theo
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      onClick={() => setSubmitDialogOpen(true)}
                      className="min-h-[44px]"
                    >
                      <Send className="h-4 w-4" />
                      Nộp bài
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </section>

          {/* Question Navigator Sidebar (Right 4 cols) */}
          <aside className="space-y-4 lg:col-span-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Bảng điều hướng câu hỏi</CardTitle>
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Đã chọn:{" "}
                      <strong className="font-mono text-foreground tabular-nums">
                        {answeredCount}/{orderedQuestions.length}
                      </strong>
                    </span>
                    <span className="font-mono tabular-nums">
                      Cờ phân vân: {flaggedCount}
                    </span>
                  </div>
                  <Progress value={progressPct} />
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid grid-cols-5 gap-2 sm:grid-cols-6 lg:grid-cols-5">
                  {orderedQuestions.map((q, idx) => {
                    const ans = answerMap.get(q.id);
                    const hasSelected =
                      q.question_type === "open_ended"
                        ? Boolean(ans?.self_grade || ans?.open_answer_text?.trim())
                        : Boolean(ans && ans.selected_ids.length > 0);
                    const isFlagged = Boolean(ans?.flagged);
                    const isCurrent = idx === currentIndex;

                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setCurrentIndex(idx)}
                        aria-label={`Đi tới câu ${idx + 1}${
                          isFlagged
                            ? " (đang gắn cờ)"
                            : hasSelected
                              ? " (đã chọn)"
                              : " (chưa làm)"
                        }`}
                        aria-current={isCurrent ? "step" : undefined}
                        className={cn(
                          "relative flex min-h-[44px] items-center justify-center rounded-xl border font-mono text-xs font-bold tabular-nums transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          isFlagged
                            ? "border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                            : hasSelected
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
                          isCurrent && "ring-2 ring-primary ring-offset-2 ring-offset-background"
                        )}
                      >
                        {idx + 1}
                        {isFlagged && (
                          <Flag
                            aria-hidden="true"
                            className="absolute right-1 top-1 h-2.5 w-2.5 fill-current"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Color Legend */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border/70 pt-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3.5 w-3.5 rounded border border-border bg-card" />
                    Chưa làm
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3.5 w-3.5 rounded bg-primary" />
                    Đã chọn
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3.5 w-3.5 rounded border border-amber-500 bg-amber-500/20" />
                    Phân vân
                  </span>
                </div>

                {/* Keyboard Shortcuts Hint (Desktop) */}
                <div className="hidden rounded-xl border border-border bg-muted/30 p-3 text-xs text-muted-foreground lg:block">
                  <p className="mb-1 flex items-center gap-1.5 font-semibold text-foreground">
                    <Keyboard className="h-3.5 w-3.5 text-primary" />
                    Phím tắt Laptop
                  </p>
                  <p>
                    <kbd className="rounded border px-1 font-mono">1</kbd>–
                    <kbd className="rounded border px-1 font-mono">4</kbd> chọn đáp án ·{" "}
                    <kbd className="rounded border px-1 font-mono">←</kbd>/
                    <kbd className="rounded border px-1 font-mono">→</kbd> chuyển câu ·{" "}
                    <kbd className="rounded border px-1 font-mono">F</kbd> gắn cờ
                  </p>
                </div>
              </CardContent>
            </Card>
          </aside>
        </div>
      )}

      {/* Scratchpad Slide-Over Drawer */}
      <ScratchpadDrawer
        open={scratchpadOpen}
        onOpenChange={setScratchpadOpen}
        sessionId={session.id}
        courseId={course.id}
      />

      {/* Submit Confirmation Dialog */}
      <Dialog open={submitDialogOpen} onOpenChange={setSubmitDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="h-5 w-5 text-primary" />
              Xác nhận nộp bài?
            </DialogTitle>
            <DialogDescription>
              Sau khi nộp, hệ thống sẽ chấm điểm thang 10, phân tích điểm yếu theo từng
              chương và cập nhật Sổ tay Câu sai.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-3 space-y-2 rounded-xl border border-border bg-muted/30 p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Đã trả lời:</span>
              <strong className="font-mono text-foreground tabular-nums">
                {answeredCount} / {orderedQuestions.length} câu
              </strong>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Chưa trả lời:</span>
              <strong
                className={cn(
                  "font-mono tabular-nums",
                  unansweredCount > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600"
                )}
              >
                {unansweredCount} câu
              </strong>
            </div>
            {flaggedCount > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Đang gắn cờ phân vân:</span>
                <strong className="font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                  {flaggedCount} câu
                </strong>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              autoFocus
              disabled={submitting}
              onClick={() => setSubmitDialogOpen(false)}
              className="min-h-[44px]"
            >
              Làm tiếp
            </Button>
            <Button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmitExam(false)}
              className="min-h-[44px]"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang chấm bài...
                </>
              ) : (
                "Xác nhận nộp bài"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
