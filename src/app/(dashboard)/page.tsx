"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  Brain,
  CalendarClock,
  CalendarDays,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileText,
  Globe,
  GraduationCap,
  HelpCircle,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Timer,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  EXCEPTION_TYPE_LABELS,
  formatDateVnNumeric,
  formatTimeShort,
  MILESTONE_TYPE_BADGE_CLASS,
  MILESTONE_TYPE_LABELS,
  SESSION_TYPE_BADGE_CLASS,
  SESSION_TYPE_LABELS,
} from "@/components/academic/academic-labels";
import { EbbinghausMiniQuizDialog } from "@/components/academic/EbbinghausMiniQuizDialog";
import { MarkdownKatexText } from "@/components/academic/MarkdownKatexText";
import { MilestoneModal } from "@/components/academic/MilestoneModal";
import { QuickCaptureModal } from "@/components/academic/QuickCaptureModal";
import { MascotBentoCard } from "@/components/mascot/MascotBentoCard";
import { useMascot } from "@/components/mascot/MascotContext";
import {
  NoelMiniTree,
  NoelSnowCap,
  NoelStocking,
  NoelWreath,
} from "@/components/shared/NoelDecorations";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  resolveClientRepository,
  type DashboardReviewItem,
  type DashboardScheduleItem,
  type DashboardSummary,
} from "@/lib/data/repository";
import {
  buildLastWorkspaceHref,
  readLastWorkspace,
  type LastWorkspaceEntry,
} from "@/lib/last-workspace";
import { playSfx } from "@/lib/sfx";
import { getVnDateString } from "@/lib/timetable";
import {
  cn,
  getCourseColorToken,
  getVietnamHour,
} from "@/lib/utils";
import type {
  Course,
  CourseMilestone,
  PrepChecklist,
  PrepChecklistItem,
  ReviewRating,
} from "@/types/database";

function getGreetingByHour(hour: number): string {
  if (hour >= 5 && hour < 11) return "Chào buổi sáng";
  if (hour >= 11 && hour < 14) return "Chào buổi trưa";
  if (hour >= 14 && hour < 18) return "Chào buổi chiều";
  return "Chúc buổi tối học tập nhẹ nhàng";
}

function isPulledClarifyItem(item: PrepChecklistItem): boolean {
  return item.text.startsWith("Câu hỏi cần hỏi GV");
}

function formatMilestoneCountdown(daysUntil: number): string {
  if (daysUntil < 0) return `Đã qua ${Math.abs(daysUntil)} ngày`;
  if (daysUntil === 0) return "Hôm nay";
  if (daysUntil === 1) return "Ngày mai";
  return `Còn ${daysUntil} ngày`;
}

function isValidHttpUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function ScheduleTimelineCard({ item }: { item: DashboardScheduleItem }) {
  const token = getCourseColorToken(item.course.color_token);
  const exceptionType = item.exception?.exception_type ?? null;
  const isOnline = item.effectiveDeliveryMode === "online";
  const onlineUrl = isValidHttpUrl(item.effectiveMeetingUrl) ? item.effectiveMeetingUrl : null;

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-2xl border p-4 transition-colors sm:flex-row sm:items-center sm:justify-between",
        item.isCancelled
          ? "border-border/70 bg-muted/40 opacity-75"
          : cn(token.bg, token.border)
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-card/90 text-xl shadow-sm">
          {item.course.emoji}
        </span>

        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-[13px] font-semibold",
                SESSION_TYPE_BADGE_CLASS[item.schedule.session_type]
              )}
            >
              {SESSION_TYPE_LABELS[item.schedule.session_type]}
            </span>
            {isOnline && (
              <Badge
                variant="secondary"
                className="border-sky-300 bg-sky-100/90 text-sky-900 dark:border-sky-800 dark:bg-sky-950/70 dark:text-sky-200"
              >
                <Globe className="h-3.5 w-3.5" />
                Online
              </Badge>
            )}
            {exceptionType && (
              <Badge variant={item.isCancelled ? "destructive" : "warning"}>
                {EXCEPTION_TYPE_LABELS[exceptionType]}
              </Badge>
            )}
          </div>

          <p
            className={cn(
              "font-heading text-[16px] font-bold text-foreground sm:text-[17px]",
              item.isCancelled && "line-through"
            )}
          >
            {item.course.name}
          </p>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-muted-foreground">
            <span className="inline-flex items-center gap-1 font-mono font-medium tabular-nums text-foreground/85">
              <Clock className="h-4 w-4" />
              {formatTimeShort(item.effectiveStartTime)} –{" "}
              {formatTimeShort(item.effectiveEndTime)}
            </span>
            {isOnline ? (
              <span className="inline-flex items-center gap-1 text-sky-800 dark:text-sky-300">
                <Globe className="h-4 w-4" />
                {item.effectiveMeetingPlatform || "Học trực tuyến"}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-4 w-4" />
                {item.effectiveRoom ? `Phòng / Khoa: ${item.effectiveRoom}` : "Chưa ghi phòng"}
              </span>
            )}
          </div>

          {item.exception?.note && (
            <p className="text-[14px] italic text-amber-800 dark:text-amber-300">
              {item.exception.note}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {isOnline && onlineUrl && !item.isCancelled && (
          <a
            href={onlineUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-[14px] font-semibold text-white shadow-sm transition-colors hover:bg-sky-700"
          >
            <ExternalLink className="h-4 w-4" />
            Vào lớp Online
          </a>
        )}
        <Link
          href={`/courses/${item.course.id}`}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-xl border border-border/80 bg-card/90 px-4 py-2 text-[14px] font-semibold text-foreground shadow-sm transition-colors hover:bg-card"
        >
          Vào môn học
          <ArrowUpRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}

interface PrepChecklistCardProps {
  checklist: PrepChecklist;
  course: Course;
  tomorrowSessions: DashboardScheduleItem[];
  onToggleItem: (checklistId: string, itemId: string, done: boolean) => void;
  onAddItem: (checklistId: string, text: string) => Promise<void>;
  onDeleteItem: (checklistId: string, itemId: string) => void;
  busy: boolean;
}

function PrepChecklistCard({
  checklist,
  course,
  tomorrowSessions,
  onToggleItem,
  onAddItem,
  onDeleteItem,
  busy,
}: PrepChecklistCardProps) {
  const [newText, setNewText] = useState("");
  const [adding, setAdding] = useState(false);

  const token = getCourseColorToken(course.color_token);
  const doneCount = checklist.items.filter((i) => i.done).length;
  const totalCount = checklist.items.length;
  const firstSession = tomorrowSessions[0];

  const handleAdd = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = newText.trim();
    if (!trimmed) return;
    setAdding(true);
    try {
      await onAddItem(checklist.id, trimmed);
      setNewText("");
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border bg-background/60 p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-lg",
              token.bg,
              token.border
            )}
          >
            {course.emoji}
          </span>
          <div className="min-w-0">
            <p className="truncate font-heading text-[16px] font-bold text-foreground">
              {course.name}
            </p>
            {firstSession && (
              <p className="font-mono text-[13px] text-muted-foreground tabular-nums">
                {formatTimeShort(firstSession.effectiveStartTime)} ·{" "}
                {firstSession.effectiveRoom || "Chưa ghi phòng"}
              </p>
            )}
          </div>
        </div>

        <Badge variant={doneCount === totalCount && totalCount > 0 ? "success" : "secondary"}>
          <span className="font-mono tabular-nums">
            {doneCount}/{totalCount}
          </span>
          xong
        </Badge>
      </div>

      {/* Checklist items */}
      {checklist.items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-3 text-[14px] text-muted-foreground">
          Chưa có đầu việc chuẩn bị. Bạn có thể tự thêm ghi chú nhắc việc bên dưới.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {checklist.items.map((item) => {
            const isClarify = isPulledClarifyItem(item);
            const workspaceHref = item.linked_chapter_id
              ? `/courses/${course.id}/workspace/${item.linked_chapter_id}${
                  item.linked_doc_id ? `?doc=${item.linked_doc_id}` : ""
                }`
              : item.linked_doc_id
                ? `/courses/${course.id}`
                : null;

            return (
              <li
                key={item.id}
                className={cn(
                  "flex items-start justify-between gap-2 rounded-xl border px-2.5 py-1.5 transition-colors",
                  isClarify
                    ? "border-amber-300/80 bg-amber-50/70 dark:border-amber-800/70 dark:bg-amber-950/30"
                    : "border-border/70 bg-card"
                )}
              >
                <label className="flex min-h-[44px] flex-1 cursor-pointer items-center gap-2.5 py-1">
                  <input
                    type="checkbox"
                    checked={item.done}
                    disabled={busy}
                    onChange={(e) => onToggleItem(checklist.id, item.id, e.target.checked)}
                    className="h-5 w-5 shrink-0 rounded border-input accent-primary"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    {isClarify && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-200/80 px-2 py-0.5 text-[12px] font-semibold text-amber-900 dark:bg-amber-900/70 dark:text-amber-100">
                        <HelpCircle className="h-3.5 w-3.5" />
                        Câu hỏi cần hỏi thầy cô
                      </span>
                    )}
                    <p
                      className={cn(
                        "text-[15px] leading-snug text-foreground",
                        item.done && "text-muted-foreground line-through"
                      )}
                    >
                      {isClarify
                        ? item.text.replace(/^Câu hỏi cần hỏi GV:\s*/i, "")
                        : item.text}
                    </p>
                  </div>
                </label>

                <div className="flex shrink-0 items-center gap-1 pt-0.5">
                  {workspaceHref && (
                    <Link
                      href={workspaceHref}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2.5 text-[14px] font-semibold text-primary hover:bg-primary/10"
                    >
                      <FileText className="h-4 w-4" />
                      <span className="hidden sm:inline">Mở bài</span>
                    </Link>
                  )}
                  <button
                    type="button"
                    aria-label={`Xóa đầu việc: ${item.text}`}
                    disabled={busy}
                    onClick={() => onDeleteItem(checklist.id, item.id)}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Inline add custom item */}
      <form onSubmit={handleAdd} className="flex items-center gap-2 pt-1">
        <Input
          aria-label={`Thêm việc cần chuẩn bị cho ${course.name}`}
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
          }}
          placeholder="VD: Mang áo blouse, đọc lại bảng kiểm..."
          className="h-11 flex-1"
        />
        <Button
          type="submit"
          variant="secondary"
          disabled={adding || !newText.trim()}
          className="min-h-[44px] shrink-0"
        >
          <Plus className="h-4 w-4" />
          Thêm
        </Button>
      </form>
    </div>
  );
}

export default function TodayDashboardPage() {
  const queryClient = useQueryClient();
  const { awardAction } = useMascot();
  const [greeting, setGreeting] = useState("Xin chào");
  const [miniQuizTarget, setMiniQuizTarget] = useState<DashboardReviewItem | null>(null);
  const [submittingReviewId, setSubmittingReviewId] = useState<string | null>(null);
  const [milestoneModalOpen, setMilestoneModalOpen] = useState(false);
  const [editingMilestone, setEditingMilestone] = useState<CourseMilestone | null>(null);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [secondaryTab, setSecondaryTab] = useState<"prep" | "milestones" | "clarify">("prep");

  const [lastWorkspace, setLastWorkspace] = useState<LastWorkspaceEntry | null>(null);

  useEffect(() => {
    const now = new Date();
    setGreeting(getGreetingByHour(getVietnamHour(now)));
    setLastWorkspace(readLastWorkspace());
  }, []);

  const { data: sessionUser } = useQuery({
    queryKey: ["session-user"],
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.getCurrentSessionUser();
    },
  });

  const { data: userSettings } = useQuery({
    queryKey: ["user-settings-profile"],
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.getUserSettings();
    },
  });

  const greetingDisplayName =
    userSettings?.display_name?.trim() || sessionUser?.displayName?.trim() || null;

  const todayDateStr = useMemo(() => getVnDateString(0), []);
  const { data: todayStudySessions = [], refetch: refetchTodayTimer } = useQuery({
    queryKey: ["home-today-study-sessions", todayDateStr],
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.listStudySessions(todayDateStr, todayDateStr);
    },
  });

  useEffect(() => {
    const onStatsUpdated = () => {
      void refetchTodayTimer();
    };
    window.addEventListener("tha:study-stats-updated", onStatsUpdated);
    return () => window.removeEventListener("tha:study-stats-updated", onStatsUpdated);
  }, [refetchTodayTimer]);

  const todayStudyMinutes = useMemo(() => {
    const totalSec = todayStudySessions
      .filter((s) => s.phase === "focus")
      .reduce((sum, s) => sum + s.actual_seconds, 0);
    return Math.round(totalSec / 60);
  }, [todayStudySessions]);

  const {
    data: ensuredChecklists,
    isLoading: prepLoading,
  } = useQuery({
    queryKey: ["tomorrow-prep-checklists"],
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.ensureTomorrowPrepChecklists();
    },
  });

  const {
    data: summary,
    isLoading: summaryLoading,
    isError: summaryError,
    error: summaryErrObj,
    refetch: refetchSummary,
  } = useQuery<DashboardSummary>({
    queryKey: ["dashboard-summary"],
    queryFn: async () => {
      const repo = await resolveClientRepository();
      await repo.ensureTomorrowPrepChecklists();
      return repo.getDashboardSummary();
    },
  });

  const invalidateDashboard = () => {
    queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    queryClient.invalidateQueries({ queryKey: ["timetable"] });
    queryClient.invalidateQueries({ queryKey: ["tomorrow-prep-checklists"] });
    queryClient.invalidateQueries({ queryKey: ["review-schedules"] });
    queryClient.invalidateQueries({ queryKey: ["openClarifyCount"] });
    queryClient.invalidateQueries({ queryKey: ["course-milestones"] });
  };

  const submitReviewRatingMutation = useMutation({
    mutationFn: async (vars: { reviewId: string; rating: ReviewRating }) => {
      setSubmittingReviewId(vars.reviewId);
      const dueDate =
        summary?.dueReviews.find((entry) => entry.review.id === vars.reviewId)?.review
          .next_review_date ?? null;
      const repo = await resolveClientRepository();
      const updated = await repo.submitReviewRating(vars.reviewId, vars.rating);
      return { updated, dueDate };
    },
    onSuccess: ({ updated, dueDate }, vars) => {
      invalidateDashboard();
      if (updated.is_mastered) {
        toast.success("Tuyệt vời! Bạn đã nắm vững chương này.");
      } else {
        toast.success(
          `Đã hẹn ôn lại vào ngày ${formatDateVnNumeric(updated.next_review_date)}.`
        );
      }
      void awardAction(
        {
          actionType: "spaced_review_done",
          entityId: vars.reviewId,
          dueDate,
        },
        { dueDate }
      );
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Không thể chấm mức độ nhớ."
      );
    },
    onSettled: () => {
      setSubmittingReviewId(null);
    },
  });

  const spreadOverdueMutation = useMutation({
    mutationFn: async () => {
      const repo = await resolveClientRepository();
      return repo.spreadOverdueReviews(3);
    },
    onSuccess: (updatedCount) => {
      invalidateDashboard();
      toast.success(`Đã giãn ${updatedCount} bài ôn quá hạn sang 3 ngày tới cho nhẹ nhàng!`);
    },
    onError: () => {
      toast.error("Không thể giãn lịch ôn lúc này.");
    },
  });

  const toggleMilestoneDoneMutation = useMutation({
    mutationFn: async (vars: { id: string; isDone: boolean }) => {
      const repo = await resolveClientRepository();
      return repo.updateMilestone(vars.id, { is_done: vars.isDone });
    },
    onSuccess: () => {
      invalidateDashboard();
    },
    onError: () => {
      toast.error("Không thể cập nhật trạng thái cột mốc.");
    },
  });

  const toggleItemMutation = useMutation({
    mutationFn: async (vars: { checklistId: string; itemId: string; done: boolean }) => {
      const repo = await resolveClientRepository();
      return repo.togglePrepChecklistItem(vars.checklistId, vars.itemId, vars.done);
    },
    onSuccess: (updated, vars) => {
      invalidateDashboard();
      if (vars.done) {
        playSfx("success");
        const allDone =
          updated.items.length > 0 && updated.items.every((entry) => entry.done);
        if (allDone) {
          void awardAction(
            {
              actionType: "lesson_prep_done",
              entityId: updated.id,
            },
            {
              targetDate: updated.target_date,
              allItemsDone: true,
              itemCount: updated.items.length,
            }
          );
        }
      }
    },
    onError: () => {
      toast.error("Không thể cập nhật danh sách chuẩn bị.");
    },
  });

  const addItemMutation = useMutation({
    mutationFn: async (vars: { checklistId: string; text: string }) => {
      const repo = await resolveClientRepository();
      return repo.addPrepChecklistItem(vars.checklistId, vars.text);
    },
    onSuccess: () => {
      invalidateDashboard();
      toast.success("Đã thêm đầu việc chuẩn bị.");
    },
    onError: () => {
      toast.error("Không thể thêm đầu việc.");
    },
  });

  const deleteItemMutation = useMutation({
    mutationFn: async (vars: { checklistId: string; itemId: string }) => {
      const repo = await resolveClientRepository();
      return repo.deletePrepChecklistItem(vars.checklistId, vars.itemId);
    },
    onSuccess: () => {
      invalidateDashboard();
    },
    onError: () => {
      toast.error("Không thể xóa đầu việc.");
    },
  });

  const sortedDueReviews = useMemo(() => {
    const items = summary?.dueReviews ?? [];
    return items.slice().sort((a, b) => {
      if (Boolean(a.isExamCompressed) !== Boolean(b.isExamCompressed)) {
        return a.isExamCompressed ? -1 : 1;
      }
      if (a.isOverdue !== b.isOverdue) {
        return a.isOverdue ? -1 : 1;
      }
      return a.review.next_review_date.localeCompare(b.review.next_review_date);
    });
  }, [summary?.dueReviews]);

  const prepChecklists = useMemo(() => {
    if (summary?.tomorrowPrepChecklists && summary.tomorrowPrepChecklists.length > 0) {
      return summary.tomorrowPrepChecklists;
    }
    return ensuredChecklists ?? [];
  }, [summary?.tomorrowPrepChecklists, ensuredChecklists]);

  const upcomingMilestones = summary?.upcomingMilestones ?? [];

  const isNewUserEmpty = !summaryLoading && Boolean(summary) && summary?.courses.length === 0;
  const visibleLastWorkspace = useMemo(() => {
    if (!lastWorkspace) return null;
    if (summary && summary.courses.length > 0) {
      const exists = summary.courses.some((c) => c.id === lastWorkspace.courseId);
      if (!exists) return null;
    }
    return lastWorkspace;
  }, [lastWorkspace, summary]);

  return (
    <div className="space-y-5">
      {/* Layer 1: Minimal Calm Greeting Header */}
      <section className="relative flex flex-col gap-4 overflow-hidden rounded-2xl border border-border bg-card p-5 shadow-sm">
        <NoelSnowCap className="absolute inset-x-0 top-0" />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              THA ·{" "}
              {summary?.todayDate ? formatDateVnNumeric(summary.todayDate) : "Hôm nay"}
            </p>
            <h1 className="font-heading text-2xl font-extrabold leading-tight tracking-tight text-foreground sm:text-[28px]">
              {greeting}
              {greetingDisplayName ? `, ${greetingDisplayName}` : ""}!
            </h1>
            <p className="text-sm text-muted-foreground">
              {summary && summary.todayClasses.length > 0
                ? `Hôm nay có ${summary.todayClasses.length} buổi học và ${sortedDueReviews.length} bài cần ôn.`
                : sortedDueReviews.length > 0
                  ? `Bạn có ${sortedDueReviews.length} bài đến hạn ôn lại hôm nay.`
                  : "Hôm nay lịch trống — rất hợp để học sâu 1 phiên tập trung."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link href="/timer" className={cn(buttonVariants(), "min-h-[44px]")}>
              <Timer className="h-4 w-4" />
              Bắt đầu học
            </Link>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setQuickCaptureOpen(true)}
              className="min-h-[44px] bg-accent text-accent-foreground hover:bg-accent/80"
            >
              <Camera className="h-4 w-4" />
              Chụp nhanh
            </Button>
          </div>
        </div>

        {visibleLastWorkspace && (
          <Link
            href={buildLastWorkspaceHref(visibleLastWorkspace)}
            className="group flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 px-3.5 py-2.5 transition-colors hover:border-primary/50 hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-card text-base shadow-xs">
                {visibleLastWorkspace.courseEmoji || "📚"}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wide text-primary">
                  Tiếp tục học
                </p>
                <p className="truncate text-sm font-semibold text-foreground">
                  {visibleLastWorkspace.docTitle || visibleLastWorkspace.chapterTitle}
                  {visibleLastWorkspace.page ? ` · Tr. ${visibleLastWorkspace.page}` : ""}
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    · {visibleLastWorkspace.courseName}
                  </span>
                </p>
              </div>
            </div>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
        )}
      </section>

      {/* Layer 2: Mascot + Compact 3-Stat Row */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <MascotBentoCard variant="full" hasDueReviews={sortedDueReviews.length > 0} />
        </div>

        <section
          aria-label="Tóm tắt nhanh"
          className="grid grid-cols-3 gap-2.5 lg:col-span-4"
        >
          <Link
            href="/courses"
            className="flex flex-col justify-between rounded-2xl border border-border bg-card p-3 shadow-sm transition-colors hover:border-primary/40 sm:p-3.5"
          >
            <span className="text-xs font-medium text-muted-foreground">Môn học</span>
            <span className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
              {summaryLoading ? <Skeleton className="h-6 w-8" /> : summary?.stats.totalCourses ?? 0}
            </span>
          </Link>

          <a
            href="#ebbinghaus-section"
            className="flex flex-col justify-between rounded-2xl border border-border bg-card p-3 shadow-sm transition-colors hover:border-primary/40 sm:p-3.5"
          >
            <span className="text-xs font-medium text-muted-foreground">Cần ôn</span>
            <span className="mt-1 font-mono text-xl font-bold tabular-nums text-primary">
              {summaryLoading ? <Skeleton className="h-6 w-8" /> : sortedDueReviews.length}
            </span>
          </a>

          <Link
            href="/timer"
            className="flex flex-col justify-between rounded-2xl border border-border bg-card p-3 shadow-sm transition-colors hover:border-primary/40 sm:p-3.5"
          >
            <span className="text-xs font-medium text-muted-foreground">Hôm nay</span>
            <span className="mt-1 font-mono text-xl font-bold tabular-nums text-primary">
              {todayStudyMinutes >= 60
                ? `${Math.floor(todayStudyMinutes / 60)}h${todayStudyMinutes % 60 > 0 ? `${todayStudyMinutes % 60}p` : ""}`
                : `${todayStudyMinutes}p`}
            </span>
          </Link>
        </section>
      </div>

      {summaryError && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5 text-[15px] text-destructive">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>
                Không thể tải dữ liệu trang chủ:{" "}
                {summaryErrObj instanceof Error ? summaryErrObj.message : "Lỗi không xác định"}
              </span>
            </div>
            <Button variant="outline" size="sm" onClick={() => refetchSummary()}>
              <RefreshCw className="h-4 w-4" />
              Thử lại
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Friendly Onboarding Checklist for brand-new users */}
      {isNewUserEmpty ? (
        <Card className="border-primary/30 bg-card shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Bắt đầu nhanh trong 3 bước đơn giản</CardTitle>
            <CardDescription>
              Bạn chưa có môn học nào — hãy thiết lập nhanh để THA đồng hành cùng bạn nhé.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Link
              href="/courses"
              className="flex flex-col justify-between gap-2 rounded-2xl border border-border bg-secondary/40 p-4 transition-colors hover:border-primary/50"
            >
              <div className="space-y-1">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                  1
                </span>
                <p className="font-heading text-sm font-bold text-foreground">
                  Tạo môn học đầu tiên
                </p>
                <p className="text-xs text-muted-foreground">
                  Thêm tên môn để gom tài liệu, ghi chú và theo dõi giờ học.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                Vào Phòng học <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            </Link>

            <div className="flex flex-col justify-between gap-2 rounded-2xl border border-border bg-secondary/40 p-4">
              <div className="space-y-1">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                  2
                </span>
                <p className="font-heading text-sm font-bold text-foreground">
                  Thêm tài liệu hoặc link web
                </p>
                <p className="text-xs text-muted-foreground">
                  Tải PDF/Slide/Video hoặc dán link YouTube, web tài liệu để học song song.
                </p>
              </div>
              <span className="text-xs font-medium text-muted-foreground">
                Trong từng trang Môn học
              </span>
            </div>

            <Link
              href="/timer"
              className="flex flex-col justify-between gap-2 rounded-2xl border border-border bg-secondary/40 p-4 transition-colors hover:border-primary/50"
            >
              <div className="space-y-1">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                  3
                </span>
                <p className="font-heading text-sm font-bold text-foreground">
                  Học thử 1 phiên Pomodoro 25p
                </p>
                <p className="text-xs text-muted-foreground">
                  Đặt mục tiêu ngày, có chuông nhắc giải lao và thống kê giờ học.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                Mở Hẹn giờ <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            </Link>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Layer 3A: Primary Today Focus (2 clean columns from 1024px) */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Lịch học hôm nay */}
            <Card className="lg:col-span-6">
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                    <CalendarDays className="h-5 w-5 text-primary" />
                    Lịch học hôm nay
                  </CardTitle>
                </div>
                <Link
                  href="/timetable"
                  className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "min-h-[40px]")}
                >
                  Cả tuần
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
              </CardHeader>
              <CardContent className="space-y-3">
                {summaryLoading ? (
                  <div className="space-y-3">
                    <Skeleton className="h-20 w-full rounded-2xl" />
                  </div>
                ) : !summary || summary.todayClasses.length === 0 ? (
                  <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-secondary/25 p-5 text-center space-y-2">
                    <NoelMiniTree className="h-9 w-8" />
                    <p className="font-heading text-sm font-bold text-foreground">
                      Hôm nay chưa có lịch cố định nào
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Dành thời gian ôn bài đến hạn hoặc bật hẹn giờ Pomodoro nhé.
                    </p>
                  </div>
                ) : (
                  summary.todayClasses.map((item) => (
                    <ScheduleTimelineCard
                      key={`${item.schedule.id}-${item.effectiveStartTime}`}
                      item={item}
                    />
                  ))
                )}
              </CardContent>
            </Card>

            {/* Ôn lại hôm nay */}
            <Card id="ebbinghaus-section" className="relative overflow-hidden lg:col-span-6">
              <NoelStocking className="absolute right-2 top-2 hidden h-9 w-8 opacity-90 sm:block" />
              <CardHeader className="pb-3 sm:pr-12">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                    <GraduationCap className="h-5 w-5 text-primary" />
                    Ôn lại hôm nay
                  </CardTitle>
                  <Badge
                    variant={sortedDueReviews.length > 0 ? "warning" : "success"}
                    className="font-mono tabular-nums"
                  >
                    {sortedDueReviews.length} bài
                  </Badge>
                </div>

                {(summary?.overdueReviewCount ?? 0) >= 5 && (
                  <div className="mt-3 flex flex-col gap-2 rounded-2xl border border-primary/30 bg-accent/60 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs font-medium text-accent-foreground">
                      Có <strong>{summary?.overdueReviewCount}</strong> bài quá hạn ôn. Muốn chia nhẹ ra 3 ngày tới?
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      disabled={spreadOverdueMutation.isPending}
                      onClick={() => spreadOverdueMutation.mutate()}
                      className="shrink-0"
                    >
                      {spreadOverdueMutation.isPending && (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      )}
                      Giãn lịch ôn
                    </Button>
                  </div>
                )}
              </CardHeader>
              <CardContent className="space-y-3">
                {summaryLoading ? (
                  <div className="space-y-2">
                    <Skeleton className="h-24 w-full rounded-xl" />
                  </div>
                ) : sortedDueReviews.length === 0 ? (
                  <div className="flex items-center gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-4 text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/30 dark:text-emerald-200">
                    <CheckCircle2 className="h-5 w-5 shrink-0" />
                    <p className="text-sm leading-relaxed">
                      Bạn đã hoàn thành hết các bài cần ôn hôm nay. Giỏi quá!
                    </p>
                  </div>
                ) : (
                  <ul className="space-y-3">
                    {sortedDueReviews.map((entry) => {
                      const { review, chapter, course, isOverdue, isExamCompressed, daysUntilExam } =
                        entry;
                      const token = getCourseColorToken(course.color_token);
                      const isBusy =
                        submitReviewRatingMutation.isPending &&
                        submittingReviewId === review.id;

                      const ratingOptions: Array<{
                        rating: ReviewRating;
                        label: string;
                        className: string;
                      }> = [
                        {
                          rating: "forgot",
                          label: "Quên",
                          className:
                            "border-red-300 bg-red-100/90 text-red-900 hover:bg-red-200/80 dark:border-red-700 dark:bg-red-950/80 dark:text-red-100 dark:hover:bg-red-900/80",
                        },
                        {
                          rating: "hard",
                          label: "Khó",
                          className:
                            "border-amber-300 bg-amber-100/90 text-amber-950 hover:bg-amber-200/80 dark:border-amber-700 dark:bg-amber-950/80 dark:text-amber-100 dark:hover:bg-amber-900/80",
                        },
                        {
                          rating: "good",
                          label: "Tốt",
                          className:
                            "border-sky-300 bg-sky-100/90 text-sky-900 hover:bg-sky-200/80 dark:border-sky-700 dark:bg-sky-950/80 dark:text-sky-100 dark:hover:bg-sky-900/80",
                        },
                        {
                          rating: "easy",
                          label: "Thuộc làu",
                          className:
                            "border-emerald-300 bg-emerald-100/90 text-emerald-950 hover:bg-emerald-200/80 dark:border-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-100 dark:hover:bg-emerald-900/80",
                        },
                      ];

                      return (
                        <li
                          key={review.id}
                          className={cn(
                            "flex flex-col gap-3 rounded-2xl border bg-card p-3.5 shadow-sm",
                            isExamCompressed
                              ? "border-primary/60"
                              : isOverdue
                                ? "border-red-300 dark:border-red-800"
                                : "border-border"
                          )}
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={cn(
                                  "rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                                  token.badge
                                )}
                              >
                                {course.emoji} {course.name}
                              </span>
                              <Badge variant={isOverdue ? "destructive" : "warning"}>
                                {isOverdue ? "Quá hạn" : "Hôm nay"}
                              </Badge>
                              {isExamCompressed && typeof daysUntilExam === "number" && (
                                <Badge variant="destructive">
                                  Sắp thi ({daysUntilExam}d)
                                </Badge>
                              )}
                            </div>

                            <p className="font-heading text-base font-bold text-foreground">
                              {chapter.title}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/courses/${course.id}/workspace/${chapter.id}`}
                              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary/70 px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-secondary"
                            >
                              <FileText className="h-3.5 w-3.5 text-primary" />
                              Vào học
                            </Link>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              className="min-h-[40px] flex-1 text-xs font-semibold"
                              onClick={() => setMiniQuizTarget(entry)}
                            >
                              <Brain className="h-3.5 w-3.5 text-primary" />
                              Ôn nhanh 5 câu
                            </Button>
                          </div>

                          <div
                            role="group"
                            aria-label={`Đánh giá mức độ nhớ cho ${chapter.title}`}
                            className="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
                          >
                            {ratingOptions.map((opt) => (
                              <button
                                key={opt.rating}
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  submitReviewRatingMutation.mutate({
                                    reviewId: review.id,
                                    rating: opt.rating,
                                  })
                                }
                                className={cn(
                                  "inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                                  opt.className
                                )}
                              >
                                {isBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Layer 3B: Secondary Tabbed Card (Ngày mai | Kỳ thi | Cần hỏi lại) */}
          <Card className="relative overflow-hidden">
            <NoelWreath className="absolute right-2.5 top-2.5 hidden h-9 w-9 opacity-90 sm:block" />
            <CardHeader className="pb-3 sm:pr-14">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Mục theo dõi thêm"
                  className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl bg-secondary/70 p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={secondaryTab === "prep"}
                    onClick={() => setSecondaryTab("prep")}
                    className={cn(
                      "inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm",
                      secondaryTab === "prep"
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <ClipboardCheck
                      className={cn(
                        "h-4 w-4",
                        secondaryTab === "prep"
                          ? "text-primary-foreground"
                          : "text-primary"
                      )}
                    />
                    Ngày mai ({prepChecklists.length})
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={secondaryTab === "milestones"}
                    onClick={() => setSecondaryTab("milestones")}
                    className={cn(
                      "inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm",
                      secondaryTab === "milestones"
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <CalendarClock
                      className={cn(
                        "h-4 w-4",
                        secondaryTab === "milestones"
                          ? "text-primary-foreground"
                          : "text-primary"
                      )}
                    />
                    Kỳ thi ({upcomingMilestones.length})
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={secondaryTab === "clarify"}
                    onClick={() => setSecondaryTab("clarify")}
                    className={cn(
                      "inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm",
                      secondaryTab === "clarify"
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <HelpCircle
                      className={cn(
                        "h-4 w-4",
                        secondaryTab === "clarify"
                          ? "text-primary-foreground"
                          : "text-primary"
                      )}
                    />
                    Thắc mắc ({summary?.openClarifyCount ?? 0})
                  </button>
                </div>

                {secondaryTab === "milestones" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={(summary?.courses.length ?? 0) === 0}
                    onClick={() => {
                      setEditingMilestone(null);
                      setMilestoneModalOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4" />
                    Thêm mốc
                  </Button>
                )}

                {secondaryTab === "clarify" && null}
              </div>
            </CardHeader>

            <CardContent className="space-y-3">
              {secondaryTab === "prep" && (
                <>
                  {summaryLoading && prepLoading ? (
                    <Skeleton className="h-28 w-full rounded-2xl" />
                  ) : prepChecklists.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-border bg-secondary/25 p-5 text-center text-sm text-muted-foreground">
                      Ngày mai chưa có lịch học nào cần chuẩn bị.
                    </p>
                  ) : (
                    prepChecklists.map(({ checklist, course }) => (
                      <PrepChecklistCard
                        key={checklist.id}
                        checklist={checklist}
                        course={course}
                        tomorrowSessions={(summary?.tomorrowClasses ?? []).filter(
                          (c) => c.course.id === course.id && !c.isCancelled
                        )}
                        onToggleItem={(checklistId, itemId, done) =>
                          toggleItemMutation.mutate({ checklistId, itemId, done })
                        }
                        onAddItem={async (checklistId, text) => {
                          await addItemMutation.mutateAsync({ checklistId, text });
                        }}
                        onDeleteItem={(checklistId, itemId) =>
                          deleteItemMutation.mutate({ checklistId, itemId })
                        }
                        busy={toggleItemMutation.isPending || deleteItemMutation.isPending}
                      />
                    ))
                  )}
                </>
              )}

              {secondaryTab === "milestones" && (
                <>
                  {summaryLoading ? (
                    <Skeleton className="h-24 w-full rounded-2xl" />
                  ) : upcomingMilestones.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-border bg-secondary/25 p-5 text-center text-sm text-muted-foreground">
                      Chưa có kỳ thi hoặc lịch đi viện nào. Nhấn &ldquo;+ Thêm mốc&rdquo; để lưu.
                    </p>
                  ) : (
                    <ul className="space-y-2.5">
                      {upcomingMilestones.map(({ milestone, course, daysUntil }) => {
                        const token = getCourseColorToken(course.color_token);
                        const dueLabel = new Intl.DateTimeFormat("vi-VN", {
                          timeZone: "Asia/Ho_Chi_Minh",
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        }).format(new Date(milestone.due_at));
                        const isUrgent = daysUntil >= 0 && daysUntil <= 5;

                        return (
                          <li
                            key={milestone.id}
                            className={cn(
                              "flex flex-col gap-3 rounded-2xl border p-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between",
                              isUrgent
                                ? "border-primary/40 bg-accent/40"
                                : "border-border bg-background/60"
                            )}
                          >
                            <div className="flex min-w-0 items-start gap-3">
                              <input
                                type="checkbox"
                                checked={milestone.is_done}
                                aria-label={`Đánh dấu hoàn thành ${milestone.title}`}
                                onChange={(e) =>
                                  toggleMilestoneDoneMutation.mutate({
                                    id: milestone.id,
                                    isDone: e.target.checked,
                                  })
                                }
                                className="mt-1 h-5 w-5 shrink-0 rounded border-input accent-primary"
                              />
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={cn(
                                      "rounded-full border px-2 py-0.5 text-xs font-semibold",
                                      MILESTONE_TYPE_BADGE_CLASS[milestone.milestone_type]
                                    )}
                                  >
                                    {MILESTONE_TYPE_LABELS[milestone.milestone_type]}
                                  </span>
                                  <span
                                    className={cn(
                                      "rounded-full border px-2 py-0.5 text-xs font-semibold",
                                      token.badge
                                    )}
                                  >
                                    {course.emoji} {course.name}
                                  </span>
                                  <Badge variant={isUrgent ? "destructive" : "secondary"}>
                                    {formatMilestoneCountdown(daysUntil)}
                                  </Badge>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMilestone(milestone);
                                    setMilestoneModalOpen(true);
                                  }}
                                  className="text-left font-heading text-sm font-bold text-foreground hover:text-primary hover:underline sm:text-base"
                                >
                                  {milestone.title}
                                </button>
                                <p className="font-mono text-xs text-muted-foreground tabular-nums">
                                  {dueLabel}
                                  {milestone.location ? ` · ${milestone.location}` : ""}
                                </p>
                              </div>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setEditingMilestone(milestone);
                                setMilestoneModalOpen(true);
                              }}
                              className="shrink-0"
                            >
                              Sửa
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}

              {secondaryTab === "clarify" && (
                <>
                  {summaryLoading ? (
                    <Skeleton className="h-20 w-full rounded-xl" />
                  ) : !summary || summary.recentClarifyItems.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-border bg-secondary/25 p-5 text-center text-sm text-muted-foreground">
                      Hiện chưa có câu hỏi nào đang chờ giải đáp.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {summary.recentClarifyItems.map(({ item, course }) => {
                        const token = getCourseColorToken(course?.color_token);
                        return (
                          <li
                            key={item.id}
                            className="rounded-xl border border-border bg-background/60 p-3 space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {course && (
                                  <span
                                    className={cn(
                                      "rounded-full border px-2 py-0.5 text-xs font-semibold",
                                      token.badge
                                    )}
                                  >
                                    {course.emoji} {course.name}
                                  </span>
                                )}
                                {item.priority === "urgent" && (
                                  <Badge variant="destructive">Gấp</Badge>
                                )}
                              </div>
                              {item.page_number && (
                                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                                  Trang {item.page_number}
                                </span>
                              )}
                            </div>
                            <Link
                              href={`/courses/${item.course_id}?tab=clarify`}
                              className="inline-flex items-center gap-1 text-sm font-medium text-foreground transition-colors hover:text-primary hover:underline"
                            >
                              <MarkdownKatexText text={item.title} inline />
                              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* Mini-Quiz 5 câu Dialog */}
      <EbbinghausMiniQuizDialog
        open={Boolean(miniQuizTarget)}
        onOpenChange={(open) => {
          if (!open) setMiniQuizTarget(null);
        }}
        review={miniQuizTarget?.review ?? null}
        chapter={miniQuizTarget?.chapter ?? null}
        course={miniQuizTarget?.course ?? null}
        ratingBusy={submitReviewRatingMutation.isPending}
        onSubmitRating={async (reviewId, rating) => {
          await submitReviewRatingMutation.mutateAsync({ reviewId, rating });
        }}
      />

      {/* Milestone CRUD Modal */}
      <MilestoneModal
        open={milestoneModalOpen}
        onOpenChange={setMilestoneModalOpen}
        courses={summary?.courses ?? []}
        initialMilestone={editingMilestone}
        onSaved={invalidateDashboard}
      />

      {/* Quick Camera Capture Modal */}
      <QuickCaptureModal open={quickCaptureOpen} onOpenChange={setQuickCaptureOpen} />
    </div>
  );
}
