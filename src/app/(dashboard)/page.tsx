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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { playSfx } from "@/lib/sfx";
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

  useEffect(() => {
    const now = new Date();
    setGreeting(getGreetingByHour(getVietnamHour(now)));
  }, []);

  const { data: sessionUser } = useQuery({
    queryKey: ["session-user"],
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.getCurrentSessionUser();
    },
  });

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
  const nearestMilestone = upcomingMilestones[0] ?? null;

  const chapterProgressPct =
    summary && summary.stats.totalChapters > 0
      ? Math.round((summary.stats.completedChapters / summary.stats.totalChapters) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Top Greeting Bento Banner */}
      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border/70 pb-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-lg bg-primary/10 px-2.5 py-1 font-heading text-sm font-extrabold tracking-tight text-primary">
              THA
            </span>
            <span className="text-sm font-semibold text-foreground">
              Thietbi Hotro diemA
            </span>
          </div>
          <div
            aria-label="Ý nghĩa tên viết tắt THA"
            className="flex flex-wrap items-center gap-1.5 text-xs"
          >
            <span className="inline-flex items-center gap-1 rounded-lg border border-border bg-background/70 px-2.5 py-1 font-medium text-muted-foreground">
              <strong className="font-extrabold text-primary">T</strong> – Terminal
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg border border-border bg-background/70 px-2.5 py-1 font-medium text-muted-foreground">
              <strong className="font-extrabold text-primary">H</strong> – Helping
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg border border-border bg-background/70 px-2.5 py-1 font-medium text-muted-foreground">
              <strong className="font-extrabold text-primary">A</strong> – Apparatus
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <h1 className="font-heading text-[26px] font-extrabold leading-tight tracking-tight text-foreground sm:text-[32px]">
              {greeting}
              {sessionUser?.displayName ? `, ${sessionUser.displayName}` : ""}!
            </h1>
            <p className="max-w-2xl text-[15px] text-muted-foreground sm:text-[16px]">
              {summary?.activeSemester
                ? `Hôm nay (${formatDateVnNumeric(summary.todayDate)}), cùng xem lịch học, lịch đi viện và các bài cần ôn nhé.`
                : "Góc học tập nhẹ nhàng đã sẵn sàng cho việc ghi chú, lịch đi lâm sàng và ôn thi."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setQuickCaptureOpen(true)}
              className="bg-accent text-accent-foreground hover:bg-accent/80"
            >
              <Camera className="h-4 w-4" />
              Chụp nhanh bài giảng
            </Button>
            <Link href="/timetable">
              <Button variant="outline">
                <CalendarDays className="h-4 w-4" />
                Lịch học
              </Button>
            </Link>
            <Link href="/courses">
              <Button>
                <BookOpen className="h-4 w-4" />
                Mở Học liệu
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <MascotBentoCard hasDueReviews={sortedDueReviews.length > 0} />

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

      {/* Compact Semester KPI Row (4 Stats Cards) */}
      <section aria-label="Thống kê tiến độ học kỳ" className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Card>
          <CardContent className="flex h-full items-center justify-between gap-2.5 px-3.5 py-3">
            <div className="min-w-0 space-y-0.5">
              <p className="truncate text-xs font-medium text-muted-foreground">Môn học</p>
              <Link
                href="/courses"
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-primary hover:underline"
              >
                Danh sách
                <ArrowUpRight className="h-3 w-3" />
              </Link>
            </div>
            <span className="shrink-0 whitespace-nowrap font-mono text-xl font-bold tabular-nums text-foreground">
              {summaryLoading ? <Skeleton className="h-7 w-10" /> : summary?.stats.totalCourses ?? 0}
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex h-full flex-col justify-center gap-1.5 px-3.5 py-3">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-xs font-medium text-muted-foreground">Chương xong</p>
              <span className="shrink-0 whitespace-nowrap font-mono text-xl font-bold tabular-nums text-foreground">
                {summaryLoading ? (
                  <Skeleton className="h-7 w-14" />
                ) : (
                  `${summary?.stats.completedChapters ?? 0}/${summary?.stats.totalChapters ?? 0}`
                )}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Progress value={chapterProgressPct} className="h-1.5 flex-1" />
              <span className="shrink-0 whitespace-nowrap font-mono text-[11px] text-muted-foreground tabular-nums">
                {chapterProgressPct}%
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex h-full items-center justify-between gap-2.5 px-3.5 py-3">
            <div className="min-w-0 space-y-0.5">
              <p className="truncate text-xs font-medium text-muted-foreground">Thi / Đi viện</p>
              <p className="truncate text-xs text-muted-foreground">
                {nearestMilestone
                  ? `${nearestMilestone.milestone.title} (${formatMilestoneCountdown(nearestMilestone.daysUntil)})`
                  : "Chưa có cột mốc"}
              </p>
            </div>
            <span className="shrink-0 whitespace-nowrap font-mono text-xl font-bold tabular-nums text-primary">
              {summaryLoading ? <Skeleton className="h-7 w-10" /> : upcomingMilestones.length}
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex h-full items-center justify-between gap-2.5 px-3.5 py-3">
            <div className="min-w-0 space-y-0.5">
              <p className="truncate text-xs font-medium text-muted-foreground">Câu sai cần ôn</p>
              <p className="truncate text-xs text-muted-foreground">Đúng 2 lần để xóa</p>
            </div>
            <span className="shrink-0 whitespace-nowrap font-mono text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
              {summaryLoading ? <Skeleton className="h-7 w-10" /> : summary?.stats.mistakeCount ?? 0}
            </span>
          </CardContent>
        </Card>
      </section>

      {/* Main 2-Column Bento Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left Column (7/12): Today Classes + Upcoming Milestones + Tomorrow Prep Checklists */}
        <div className="space-y-6 xl:col-span-7">
          {/* Lịch học hôm nay */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <CalendarDays className="h-5 w-5 text-primary" />
                  Lịch học hôm nay
                </CardTitle>
                <CardDescription>
                  {summary
                    ? `${summary.todayClasses.length} buổi học trong ngày ${formatDateVnNumeric(summary.todayDate)}`
                    : "Đang tải lịch học..."}
                </CardDescription>
              </div>
              <Link href="/timetable">
                <Button variant="ghost" size="sm" className="min-h-[44px]">
                  Xem cả tuần
                  <ArrowUpRight className="h-4 w-4" />
                </Button>
              </Link>
            </CardHeader>
            <CardContent className="space-y-3">
              {summaryLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-24 w-full rounded-2xl" />
                  <Skeleton className="h-24 w-full rounded-2xl" />
                </div>
              ) : !summary || summary.todayClasses.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-muted/30 p-6 text-center space-y-2">
                  <p className="font-heading text-[16px] font-bold text-foreground">
                    Hôm nay bạn không có ca học cố định nào
                  </p>
                  <p className="text-[14px] text-muted-foreground">
                    Bạn có thể dành thời gian ôn tập bài đến hạn hoặc chuẩn bị đồ cho buổi đi viện ngày mai.
                  </p>
                  <div className="pt-1">
                    <Link href="/timetable">
                      <Button variant="outline" size="sm" className="min-h-[44px]">
                        Mở Lịch học
                      </Button>
                    </Link>
                  </div>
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

          {/* Kỳ thi & Lịch đi viện sắp tới */}
          <Card>
            <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2 pb-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <CalendarClock className="h-5 w-5 text-primary" />
                  Kỳ thi &amp; Lịch đi viện sắp tới
                </CardTitle>
                <CardDescription>
                  Khi gần đến ngày thi, hệ thống sẽ tự ưu tiên nhắc bạn ôn bài sớm hơn.
                </CardDescription>
              </div>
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
            </CardHeader>
            <CardContent className="space-y-3">
              {summaryLoading ? (
                <Skeleton className="h-24 w-full rounded-2xl" />
              ) : upcomingMilestones.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-muted/30 p-5 text-center space-y-2">
                  <p className="font-heading text-[15px] font-bold text-foreground">
                    Chưa có kỳ thi hoặc lịch đi viện nào được ghi lại
                  </p>
                  <p className="text-[14px] text-muted-foreground">
                    Nhấn &ldquo;+ Thêm mốc&rdquo; để lưu ngày thi lý thuyết, thi thực hành hoặc lịch trực khoa.
                  </p>
                </div>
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
                                  "rounded-full border px-2.5 py-0.5 text-[13px] font-semibold",
                                  MILESTONE_TYPE_BADGE_CLASS[milestone.milestone_type]
                                )}
                              >
                                {MILESTONE_TYPE_LABELS[milestone.milestone_type]}
                              </span>
                              <span
                                className={cn(
                                  "rounded-full border px-2.5 py-0.5 text-[13px] font-semibold",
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
                              className="text-left font-heading text-[16px] font-bold text-foreground hover:text-primary hover:underline"
                            >
                              {milestone.title}
                            </button>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-muted-foreground">
                              <span className="font-mono tabular-nums">{dueLabel}</span>
                              {milestone.location && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="h-3.5 w-3.5" />
                                  {milestone.location}
                                </span>
                              )}
                            </div>

                            {milestone.note && (
                              <p className="text-[14px] text-muted-foreground">
                                {milestone.note}
                              </p>
                            )}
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
            </CardContent>
          </Card>

          {/* Chuẩn bị bài cho ngày mai */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <ClipboardCheck className="h-5 w-5 text-primary" />
                    Chuẩn bị bài cho ngày mai
                  </CardTitle>
                  <CardDescription>
                    Tự động tổng hợp bài học tiếp theo, tài liệu và câu hỏi cần hỏi thầy cô
                    {summary?.tomorrowDate
                      ? ` (${formatDateVnNumeric(summary.tomorrowDate)})`
                      : ""}
                    .
                  </CardDescription>
                </div>
                <Badge variant="secondary" className="font-mono tabular-nums">
                  {prepChecklists.length} môn
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {summaryLoading && prepLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-36 w-full rounded-2xl" />
                </div>
              ) : prepChecklists.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-muted/30 p-6 text-center space-y-1.5">
                  <p className="font-heading text-[16px] font-bold text-foreground">
                    Ngày mai chưa có lịch học nào cần chuẩn bị
                  </p>
                  <p className="text-[14px] text-muted-foreground">
                    Khi ngày mai có buổi học trong Lịch học, hệ thống sẽ tự tạo danh sách chuẩn bị tại đây.
                  </p>
                </div>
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
            </CardContent>
          </Card>
        </div>

        {/* Right Column (5/12): Due Reviews + Clarify Items */}
        <div className="space-y-6 xl:col-span-5">
          {/* Ôn lại hôm nay */}
          <Card id="ebbinghaus-section">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <GraduationCap className="h-5 w-5 text-primary" />
                    Ôn lại hôm nay
                  </CardTitle>
                  <CardDescription>
                    Các chương đến lượt nhắc ôn lại để nhớ lâu trước kỳ thi
                  </CardDescription>
                </div>
                <Badge
                  variant={sortedDueReviews.length > 0 ? "warning" : "success"}
                  className="font-mono tabular-nums"
                >
                  {sortedDueReviews.length} bài
                </Badge>
              </div>

              {(summary?.overdueReviewCount ?? 0) >= 5 && (
                <div className="mt-3 flex flex-col gap-2 rounded-2xl border border-primary/30 bg-accent/60 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-[14px] font-medium text-accent-foreground">
                    Có <strong>{summary?.overdueReviewCount}</strong> bài đang quá hạn ôn. Muốn chia nhẹ ra cho đỡ ngợp?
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
                    Giãn lịch ôn sang 3 ngày tới
                  </Button>
                </div>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              {summaryLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-24 w-full rounded-xl" />
                  <Skeleton className="h-24 w-full rounded-xl" />
                </div>
              ) : sortedDueReviews.length === 0 ? (
                <div className="flex items-center gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-4 text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/30 dark:text-emerald-200">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <p className="text-[14px] leading-relaxed">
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
                          "border-red-200 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950/80",
                      },
                      {
                        rating: "hard",
                        label: "Khó",
                        className:
                          "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-950/80",
                      },
                      {
                        rating: "good",
                        label: "Tốt",
                        className:
                          "border-pink-200 bg-pink-50 text-pink-800 hover:bg-pink-100 dark:border-pink-900/70 dark:bg-pink-950/50 dark:text-pink-200 dark:hover:bg-pink-950/80",
                      },
                      {
                        rating: "easy",
                        label: "Thuộc làu",
                        className:
                          "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950/80",
                      },
                    ];

                    return (
                      <li
                        key={review.id}
                        className={cn(
                          "flex flex-col gap-3 rounded-2xl border bg-background/60 p-3.5",
                          isExamCompressed
                            ? "border-primary/50 bg-accent/25"
                            : isOverdue
                              ? "border-red-200/90 dark:border-red-900/70"
                              : "border-border"
                        )}
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                "rounded-full border px-2.5 py-0.5 text-[13px] font-semibold",
                                token.badge
                              )}
                            >
                              {course.emoji} {course.name}
                            </span>
                            <Badge variant={isOverdue ? "destructive" : "warning"}>
                              {isOverdue ? "Quá hạn" : "Đến hạn hôm nay"}
                            </Badge>
                            <Badge variant="outline" className="font-mono text-[13px] tabular-nums">
                              Lần ôn thứ {review.stage_index + 1}
                            </Badge>
                            {isExamCompressed && typeof daysUntilExam === "number" && (
                              <Badge variant="destructive">
                                Ưu tiên trước kỳ thi (còn {daysUntilExam} ngày)
                              </Badge>
                            )}
                          </div>

                          <p className="font-heading text-[16px] font-bold text-foreground">
                            {chapter.title}
                          </p>
                          <p className="font-mono text-[13px] text-muted-foreground tabular-nums">
                            Ngày hẹn ôn: {formatDateVnNumeric(review.next_review_date)}
                          </p>
                        </div>

                        {/* Quick Actions: Ghi chú & PDF + Ôn nhanh 5 câu */}
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/courses/${course.id}/workspace/${chapter.id}`}
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-[14px] font-semibold text-foreground transition-colors hover:bg-muted"
                          >
                            <FileText className="h-4 w-4 text-primary" />
                            Ghi chú &amp; PDF
                          </Link>
                          <Button
                            type="button"
                            variant="secondary"
                            className="min-h-[44px] flex-1 text-[14px] font-semibold"
                            onClick={() => setMiniQuizTarget(entry)}
                          >
                            <Brain className="h-4 w-4 text-primary" />
                            Ôn nhanh 5 câu
                          </Button>
                        </div>

                        {/* 4 Memory Rating Buttons */}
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
                                "inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border px-2.5 py-2 text-[14px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                                opt.className
                              )}
                            >
                              {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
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

          {/* Cần hỏi lại */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <HelpCircle className="h-5 w-5 text-primary" />
                    Cần hỏi lại
                  </CardTitle>
                  <CardDescription>Các chỗ chưa hiểu để hỏi giảng viên hoặc xem lại</CardDescription>
                </div>
                <Badge
                  variant={
                    summary && summary.openClarifyCount > 0 ? "destructive" : "secondary"
                  }
                  className="font-mono tabular-nums"
                >
                  {summary?.openClarifyCount ?? 0} đang mở
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {summaryLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-16 w-full rounded-xl" />
                  <Skeleton className="h-16 w-full rounded-xl" />
                </div>
              ) : !summary || summary.recentClarifyItems.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-border p-4 text-center text-[14px] text-muted-foreground">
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
                                  "rounded-full border px-2.5 py-0.5 text-[13px] font-semibold",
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
                            <span className="font-mono text-[13px] text-muted-foreground tabular-nums">
                              Trang {item.page_number}
                            </span>
                          )}
                        </div>
                        <div className="text-[15px] font-medium text-foreground">
                          <MarkdownKatexText text={item.title} inline />
                        </div>
                        {course && (
                          <Link
                            href={`/courses/${course.id}`}
                            className="inline-flex items-center gap-1 text-[14px] font-semibold text-primary hover:underline"
                          >
                            Vào môn học
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="pt-1">
                <Link href="/clarify" className="block">
                  <Button variant="outline" className="w-full min-h-[44px]">
                    Mở trang Cần hỏi lại
                    <ArrowUpRight className="h-4 w-4" />
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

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
