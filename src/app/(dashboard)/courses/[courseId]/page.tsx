"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Brain,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FilePlus2,
  FileText,
  Globe,
  GraduationCap,
  HelpCircle,
  Layers,
  Link2,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  CHAPTER_STATUS_LABELS,
  CLARIFY_PRIORITY_LABELS,
  CLARIFY_STATUS_LABELS,
  DAY_OF_WEEK_LABELS,
  DAY_OF_WEEK_SHORT,
  formatDateVnDayMonth,
  formatDateVnNumeric,
  formatTimeShort,
  SESSION_TYPE_BADGE_CLASS,
  SESSION_TYPE_LABELS,
} from "@/components/academic/academic-labels";
import {
  ChapterFormModal,
  type ChapterFormValues,
} from "@/components/academic/ChapterFormModal";
import {
  CourseFormModal,
  type CourseFormValues,
} from "@/components/academic/CourseFormModal";
import {
  MILESTONE_TYPE_BADGE_CLASS,
  MILESTONE_TYPE_LABELS,
} from "@/components/academic/academic-labels";
import { MilestoneModal } from "@/components/academic/MilestoneModal";
import { ExamBuilderModal } from "@/components/exam/ExamBuilderModal";
import { DeleteDocumentDialog } from "@/components/pdf/DeleteDocumentDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  resolveClientRepository,
  type CourseHubData,
} from "@/lib/data/repository";
import {
  getDocumentDownloadUrl,
  getDocumentTypeMeta,
  getGoogleDriveViewUrl,
  groupCourseDocuments,
  isPreviewableDocument,
  type GroupedCourseDocument,
} from "@/lib/documents";
import { DOCUMENT_FILE_INPUT_ACCEPT } from "@/lib/drive/client";
import { uploadStudyDocumentBatch } from "@/lib/drive/upload-client";
import { playSfx } from "@/lib/sfx";
import { isDemoCookieSetClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  COURSE_CATEGORY_LABELS,
  cn,
  formatBytes,
  getCourseColorToken,
} from "@/lib/utils";
import type {
  Chapter,
  ChapterStatus,
  CourseMilestone,
  ReviewSchedule,
  StudyDocument,
} from "@/types/database";

const CHAPTER_STATUS_OPTIONS: Array<{ value: ChapterStatus; label: string }> = [
  { value: "not_started", label: CHAPTER_STATUS_LABELS.not_started },
  { value: "in_progress", label: CHAPTER_STATUS_LABELS.in_progress },
  { value: "completed", label: CHAPTER_STATUS_LABELS.completed },
];

export default function CourseHubPage() {
  const params = useParams<{ courseId: string }>();
  const courseId = params?.courseId ?? "";
  const queryClient = useQueryClient();

  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [chapterModalOpen, setChapterModalOpen] = useState(false);
  const [examBuilderOpen, setExamBuilderOpen] = useState(false);
  const [milestoneModalOpen, setMilestoneModalOpen] = useState(false);
  const [editingMilestone, setEditingMilestone] = useState<CourseMilestone | null>(null);
  const [editingChapter, setEditingChapter] = useState<Chapter | null>(null);
  const [deleteChapterTarget, setDeleteChapterTarget] = useState<Chapter | null>(null);
  const [reviewPromptChapter, setReviewPromptChapter] = useState<Chapter | null>(null);
  const docFileInputRef = useRef<HTMLInputElement | null>(null);
  const pairTargetDocIdRef = useRef<string | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [uploadDocProgress, setUploadDocProgress] = useState(0);
  const [deleteDocGroup, setDeleteDocGroup] = useState<GroupedCourseDocument | null>(null);

  const {
    data: hub,
    isLoading,
    isError,
    refetch,
  } = useQuery<CourseHubData | null>({
    queryKey: ["course-hub", courseId],
    enabled: Boolean(courseId),
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.getCourseHubData(courseId);
    },
  });

  const { data: reviewSchedules = [] } = useQuery<ReviewSchedule[]>({
    queryKey: ["review-schedules", courseId],
    enabled: Boolean(courseId),
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.listReviewSchedules(courseId);
    },
  });

  const { data: milestones = [] } = useQuery<CourseMilestone[]>({
    queryKey: ["course-milestones", courseId],
    enabled: Boolean(courseId),
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.listMilestones(courseId);
    },
  });

  const reviewByChapterId = useMemo(() => {
    const map = new Map<string, ReviewSchedule>();
    for (const schedule of reviewSchedules) {
      map.set(schedule.chapter_id, schedule);
    }
    return map;
  }, [reviewSchedules]);

  const invalidateHub = () => {
    queryClient.invalidateQueries({ queryKey: ["course-hub", courseId] });
    queryClient.invalidateQueries({ queryKey: ["review-schedules", courseId] });
    queryClient.invalidateQueries({ queryKey: ["course-milestones", courseId] });
    queryClient.invalidateQueries({ queryKey: ["courses"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    queryClient.invalidateQueries({ queryKey: ["tomorrow-prep-checklists"] });
    queryClient.invalidateQueries({ queryKey: ["openClarifyCount"] });
  };

  const updateCourseMutation = useMutation({
    mutationFn: async (values: CourseFormValues) => {
      const repo = await resolveClientRepository();
      return repo.updateCourse(courseId, values);
    },
    onSuccess: () => {
      invalidateHub();
      toast.success("Đã cập nhật thông tin môn học.");
    },
  });

  const saveChapterMutation = useMutation({
    mutationFn: async (vars: { id?: string; values: ChapterFormValues }) => {
      const repo = await resolveClientRepository();
      if (vars.id) {
        return repo.updateChapter(vars.id, vars.values);
      }
      return repo.createChapter({
        course_id: courseId,
        ...vars.values,
      });
    },
    onSuccess: (_, vars) => {
      invalidateHub();
      toast.success(vars.id ? "Đã cập nhật chương." : "Đã thêm chương mới.");
    },
  });

  const updateChapterStatusMutation = useMutation({
    mutationFn: async (vars: { chapterId: string; status: ChapterStatus }) => {
      const repo = await resolveClientRepository();
      return repo.updateChapter(vars.chapterId, { status: vars.status });
    },
    onSuccess: (_, vars) => {
      invalidateHub();
      if (vars.status === "completed") {
        playSfx("success");
        toast.success("Đã đánh dấu hoàn thành chương.");
      } else {
        toast.success("Đã cập nhật trạng thái chương.");
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Không thể cập nhật trạng thái.");
    },
  });

  const activateReviewMutation = useMutation({
    mutationFn: async (chapterId: string) => {
      const repo = await resolveClientRepository();
      return repo.activateChapterEbbinghaus(courseId, chapterId);
    },
    onSuccess: (schedule) => {
      setReviewPromptChapter(null);
      queryClient.invalidateQueries({ queryKey: ["review-schedules", courseId] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      toast.success(
        `Đã bật lịch nhắc ôn định kỳ. Lần ôn đầu tiên: ${formatDateVnNumeric(schedule.next_review_date)}.`
      );
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Không thể kích hoạt lịch nhắc ôn định kỳ."
      );
    },
  });

  const toggleMilestoneDoneMutation = useMutation({
    mutationFn: async (vars: { id: string; isDone: boolean }) => {
      const repo = await resolveClientRepository();
      return repo.updateMilestone(vars.id, { is_done: vars.isDone });
    },
    onSuccess: () => {
      invalidateHub();
    },
    onError: () => {
      toast.error("Không thể cập nhật cột mốc.");
    },
  });

  const reorderChaptersMutation = useMutation({
    mutationFn: async (orderedIds: string[]) => {
      const repo = await resolveClientRepository();
      return repo.reorderChapters(courseId, orderedIds);
    },
    onSuccess: () => {
      invalidateHub();
    },
    onError: () => {
      toast.error("Không thể sắp xếp lại thứ tự chương.");
    },
  });

  const deleteChapterMutation = useMutation({
    mutationFn: async (chapterId: string) => {
      const repo = await resolveClientRepository();
      return repo.deleteChapter(chapterId);
    },
    onSuccess: () => {
      setDeleteChapterTarget(null);
      invalidateHub();
      toast.success("Đã xóa chương.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Không thể xóa chương.");
    },
  });

  const orderedChapters = useMemo(() => {
    if (!hub) return [];
    return hub.chapters.slice().sort((a, b) => a.order_index - b.order_index);
  }, [hub]);

  const handleMoveChapter = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= orderedChapters.length) return;
    const next = orderedChapters.slice();
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(targetIndex, 0, moved);
    reorderChaptersMutation.mutate(next.map((c) => c.id));
  };

  const handleUploadCourseDocument = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = "";
    const explicitLinkTargetId = pairTargetDocIdRef.current;
    pairTargetDocIdRef.current = null;
    if (fileList.length === 0) return;

    setUploadingDoc(true);
    setUploadDocProgress(10);

    try {
      const targetChapterId = orderedChapters[0]?.id ?? null;
      const { uploaded, pairedCount } = await uploadStudyDocumentBatch({
        files: fileList,
        courseId,
        chapterId: targetChapterId,
        explicitLinkTargetId,
        existingDocuments: hub?.documents ?? [],
        onProgress: setUploadDocProgress,
      });

      invalidateHub();
      if (uploaded.length === 1) {
        toast.success(
          pairedCount > 0
            ? `Đã tải "${uploaded[0].title}" và gộp chung với bản tương ứng!`
            : `Đã tải lên "${uploaded[0].title}" vào thư viện môn học!`
        );
      } else {
        toast.success(
          pairedCount > 0
            ? `Đã tải lên ${uploaded.length} tài liệu và tự động gộp ${pairedCount} cặp bản trùng tên!`
            : `Đã tải lên ${uploaded.length} tài liệu vào thư viện môn học!`
        );
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Tải lên tài liệu thất bại."
      );
    } finally {
      setUploadingDoc(false);
      setUploadDocProgress(0);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-44 w-full rounded-2xl" />
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <Skeleton className="h-[68px] w-full rounded-2xl" />
          <Skeleton className="h-[68px] w-full rounded-2xl" />
          <Skeleton className="h-[68px] w-full rounded-2xl" />
          <Skeleton className="h-[68px] w-full rounded-2xl" />
        </div>
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
    );
  }

  if (isError) {
    return (
      <Card className="border-destructive/40 bg-destructive/5">
        <CardContent className="flex flex-col gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-destructive">
            Không thể tải dữ liệu môn học. Vui lòng thử lại.
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Thử lại
            </Button>
            <Link href="/courses">
              <Button variant="ghost" size="sm">
                Về Học liệu
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!hub) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-3 p-10 text-center">
          <BookOpen className="h-10 w-10 text-muted-foreground" />
          <h1 className="font-heading text-xl font-bold">Không tìm thấy môn học</h1>
          <p className="text-sm text-muted-foreground">
            Môn học này có thể đã bị xóa hoặc không thuộc tài khoản hiện tại.
          </p>
          <Link href="/courses">
            <Button className="mt-2 min-h-[44px]">
              <ArrowLeft className="h-4 w-4" />
              Quay lại Danh sách môn học
            </Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  const { course, semester, documents, clarifyItems, latestExam, schedules, stats } = hub;
  const groupedDocuments = groupCourseDocuments(documents);
  const isCloudDocumentsMode = isSupabaseConfigured() && !isDemoCookieSetClient();
  const token = getCourseColorToken(course.color_token);
  const progressPct =
    stats.totalChapters > 0
      ? Math.round((stats.completedChapters / stats.totalChapters) * 100)
      : 0;
  const fallbackWorkspaceChapterId = orderedChapters[0]?.id ?? "general";

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb + Hero Header */}
      <div className="space-y-3">
        <Link
          href="/courses"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Danh sách Môn học
        </Link>

        <section
          className={cn(
            "rounded-2xl border p-5 shadow-sm sm:p-6",
            token.bg,
            token.border
          )}
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-card/90 text-3xl shadow-sm">
                {course.emoji || "📚"}
              </span>

              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[13px] font-medium",
                      token.badge
                    )}
                  >
                    {COURSE_CATEGORY_LABELS[course.category]}
                  </span>
                  {semester && (
                    <span className={cn("inline-flex items-center gap-1 text-[13px] font-medium", token.text)}>
                      <Layers className="h-3.5 w-3.5" />
                      {semester.name}
                    </span>
                  )}
                </div>

                <h1
                  className={cn(
                    "font-heading text-[26px] font-extrabold tracking-tight sm:text-[32px]",
                    token.text
                  )}
                >
                  {course.name}
                </h1>

                <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm", token.text)}>
                  <span className="font-mono font-semibold tabular-nums">
                    {course.credits} tín chỉ
                  </span>
                  <span>Giảng viên: {course.instructor_name || "Chưa cập nhật"}</span>
                  {course.target_grade && (
                    <span className="font-mono font-semibold">
                      Mục tiêu: {course.target_grade}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] bg-card/90 hover:bg-card"
                onClick={() => setExamBuilderOpen(true)}
              >
                <GraduationCap className="h-4 w-4 text-primary" />
                Thi thử môn này
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] bg-card/90 hover:bg-card"
                onClick={() => setCourseModalOpen(true)}
              >
                <Pencil className="h-4 w-4" />
                Sửa môn học
              </Button>
              <Button
                type="button"
                className="min-h-[44px]"
                onClick={() => {
                  setEditingChapter(null);
                  setChapterModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Thêm Chương
              </Button>
            </div>
          </div>
        </section>
      </div>

      {/* 4 Compact Quick KPI Tiles */}
      <section aria-label="Tổng quan môn học" className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Card>
          <CardContent className="flex h-full flex-col justify-center gap-1.5 px-3.5 py-3">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-xs font-medium text-muted-foreground">Tiến độ Chương</p>
              <span className="shrink-0 whitespace-nowrap font-mono text-xl font-bold tabular-nums text-foreground">
                {stats.completedChapters}/{stats.totalChapters}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Progress value={progressPct} className="h-1.5 flex-1" />
              <span className="shrink-0 whitespace-nowrap font-mono text-[11px] text-muted-foreground tabular-nums">
                {progressPct}%
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex h-full items-center justify-between gap-2.5 px-3.5 py-3">
            <div className="min-w-0 space-y-0.5">
              <p className="truncate text-xs font-medium text-muted-foreground">Cần hỏi lại</p>
              <p className="truncate text-xs text-muted-foreground">
                {stats.openClarifyCount > 0 ? "Đang mở / cần hỏi" : "Không tồn đọng"}
              </p>
            </div>
            <span className="shrink-0 whitespace-nowrap font-mono text-xl font-bold tabular-nums text-foreground">
              {stats.openClarifyCount}
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex h-full items-center justify-between gap-2.5 px-3.5 py-3">
            <div className="min-w-0 space-y-0.5">
              <p className="truncate text-xs font-medium text-muted-foreground">Thi thử gần nhất</p>
              <Link
                href="/exams"
                className="inline-flex items-center gap-0.5 text-xs font-medium text-primary hover:underline"
              >
                Vào Phòng thi
                <ArrowUpRight className="h-3 w-3" />
              </Link>
            </div>
            {latestExam?.score_10 !== null && latestExam?.score_10 !== undefined ? (
              <span className="shrink-0 whitespace-nowrap font-mono text-xl font-bold tabular-nums text-foreground">
                {latestExam.score_10.toFixed(1)}/10
              </span>
            ) : (
              <span className="shrink-0 whitespace-nowrap rounded-lg bg-muted px-2 py-1 text-xs font-semibold text-muted-foreground">
                Chưa thi
              </span>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex h-full items-center justify-between gap-2.5 px-3.5 py-3">
            <div className="min-w-0 space-y-0.5">
              <p className="truncate text-xs font-medium text-muted-foreground">Tài liệu PDF</p>
              <p className="truncate text-xs text-muted-foreground">
                {stats.noteCount} ghi chú đã lưu
              </p>
            </div>
            <span className="shrink-0 whitespace-nowrap font-mono text-xl font-bold tabular-nums text-foreground">
              {stats.documentCount}
            </span>
          </CardContent>
        </Card>
      </section>

      {/* Main Content: Chapters Tree + Side Panels */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Chapters Tree (8 cols) */}
        <section className="space-y-4 xl:col-span-8">
          <Card>
            <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-primary" />
                  Cây Chương &amp; Chủ đề
                </CardTitle>
                <CardDescription>
                  Sắp xếp thứ tự học, đánh dấu tiến độ và mở Góc học bài cho từng chương.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] shrink-0"
                onClick={() => {
                  setEditingChapter(null);
                  setChapterModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Thêm Chương
              </Button>
            </CardHeader>

            <CardContent className="space-y-3">
              {orderedChapters.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-muted/30 p-8 text-center space-y-3">
                  <p className="font-heading text-base font-semibold text-foreground">
                    Môn học này chưa có chương nào
                  </p>
                  <p className="text-[14px] text-muted-foreground">
                    Tạo các chương theo đề cương môn học để theo dõi tiến độ và mở Góc học bài (PDF + Ghi chú + Viết tay).
                  </p>
                  <Button
                    type="button"
                    className="min-h-[44px]"
                    onClick={() => {
                      setEditingChapter(null);
                      setChapterModalOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4" />
                    Tạo chương đầu tiên
                  </Button>
                </div>
              ) : (
                <ol className="space-y-3">
                  {orderedChapters.map((chapter, idx) => {
                    const isCompleted = chapter.status === "completed";
                    const isInProgress = chapter.status === "in_progress";
                    const reviewSchedule = reviewByChapterId.get(chapter.id);

                    return (
                      <li
                        key={chapter.id}
                        className="rounded-2xl border border-border bg-background/60 p-4 transition-colors hover:border-primary/40"
                      >
                        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                          {/* Chapter Info */}
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <span
                              className={cn(
                                "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-bold tabular-nums",
                                isCompleted
                                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200"
                                  : isInProgress
                                    ? "bg-primary/15 text-primary"
                                    : "bg-muted text-muted-foreground"
                              )}
                            >
                              #{idx + 1}
                            </span>

                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="font-heading text-base font-bold text-foreground">
                                  {chapter.title}
                                </h3>
                                {isCompleted && (
                                  <Badge variant="success">
                                    <CheckCircle2 className="h-3 w-3" />
                                    Đã xong
                                  </Badge>
                                )}
                                {reviewSchedule?.is_mastered ? (
                                  <Badge variant="success">
                                    <Sparkles className="h-3 w-3" />
                                    Đã nhớ vững
                                  </Badge>
                                ) : reviewSchedule ? (
                                  <Badge
                                    variant="default"
                                    className="font-mono tabular-nums"
                                  >
                                    <Brain className="h-3 w-3" />
                                    Lần ôn thứ {reviewSchedule.stage_index + 1} · Hạn{" "}
                                    {formatDateVnDayMonth(reviewSchedule.next_review_date)}
                                  </Badge>
                                ) : null}
                              </div>
                              {chapter.description && (
                                <p className="text-[15px] leading-relaxed text-muted-foreground">
                                  {chapter.description}
                                </p>
                              )}

                              <div className="pt-1">
                                <Link
                                  href={`/courses/${courseId}/workspace/${chapter.id}`}
                                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-primary px-4 py-2 text-[14px] font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
                                >
                                  <FileText className="h-4 w-4" />
                                  Mở Góc học bài
                                  <ArrowUpRight className="h-4 w-4" />
                                </Link>
                              </div>
                            </div>
                          </div>

                          {/* Controls: Status + Reorder + Edit/Delete */}
                          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                            <div className="w-40">
                              <Select
                                aria-label={`Trạng thái ${chapter.title}`}
                                value={chapter.status}
                                className="min-h-[44px]"
                                disabled={updateChapterStatusMutation.isPending}
                                onValueChange={(next) => {
                                  const nextStatus = next as ChapterStatus;
                                  const prevStatus = chapter.status;
                                  updateChapterStatusMutation.mutate(
                                    {
                                      chapterId: chapter.id,
                                      status: nextStatus,
                                    },
                                    {
                                      onSuccess: () => {
                                        if (
                                          nextStatus === "completed" &&
                                          (prevStatus === "not_started" ||
                                            prevStatus === "in_progress")
                                        ) {
                                          setReviewPromptChapter(chapter);
                                        }
                                      },
                                    }
                                  );
                                }}
                                options={CHAPTER_STATUS_OPTIONS}
                              />
                            </div>

                            <div className="flex items-center gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                aria-label={`Chuyển ${chapter.title} lên trên`}
                                disabled={idx === 0 || reorderChaptersMutation.isPending}
                                onClick={() => handleMoveChapter(idx, -1)}
                              >
                                <ArrowUp className="h-4 w-4" />
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                aria-label={`Chuyển ${chapter.title} xuống dưới`}
                                disabled={
                                  idx === orderedChapters.length - 1 ||
                                  reorderChaptersMutation.isPending
                                }
                                onClick={() => handleMoveChapter(idx, 1)}
                              >
                                <ArrowDown className="h-4 w-4" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Sửa ${chapter.title}`}
                                onClick={() => {
                                  setEditingChapter(chapter);
                                  setChapterModalOpen(true);
                                }}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Xóa ${chapter.title}`}
                                onClick={() => setDeleteChapterTarget(chapter)}
                              >
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardContent>
          </Card>
        </section>

        {/* Right: Milestones + PDF Documents + Clarify Items + Schedules (4 cols) */}
        <aside className="space-y-6 xl:col-span-4">
          {/* Cột mốc kỳ thi & đi lâm sàng */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2">
                  <CalendarClock className="h-5 w-5 text-primary" />
                  Kỳ thi &amp; Lịch đi viện
                </CardTitle>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setEditingMilestone(null);
                    setMilestoneModalOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  Thêm mốc
                </Button>
              </div>
              <CardDescription>Lưu ngày thi lý thuyết, thi chạy trạm hoặc trực viện</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {milestones.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border p-4 text-center text-[14px] text-muted-foreground">
                  Chưa có kỳ thi hay lịch đi viện nào cho môn này.
                </p>
              ) : (
                <ul className="space-y-2">
                  {milestones.map((m) => (
                    <li
                      key={m.id}
                      className="flex items-start justify-between gap-2 rounded-xl border border-border bg-background/60 p-3"
                    >
                      <label className="flex flex-1 cursor-pointer items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={m.is_done}
                          onChange={(e) =>
                            toggleMilestoneDoneMutation.mutate({
                              id: m.id,
                              isDone: e.target.checked,
                            })
                          }
                          className="mt-1 h-4 w-4 shrink-0 rounded border-input accent-primary"
                        />
                        <div className="min-w-0 space-y-1">
                          <span
                            className={cn(
                              "inline-block rounded-full border px-2 py-0.5 text-[12px] font-semibold",
                              MILESTONE_TYPE_BADGE_CLASS[m.milestone_type]
                            )}
                          >
                            {MILESTONE_TYPE_LABELS[m.milestone_type]}
                          </span>
                          <p
                            className={cn(
                              "text-[15px] font-bold text-foreground",
                              m.is_done && "line-through opacity-60"
                            )}
                          >
                            {m.title}
                          </p>
                          <p className="font-mono text-[13px] text-muted-foreground tabular-nums">
                            {new Intl.DateTimeFormat("vi-VN", {
                              timeZone: "Asia/Ho_Chi_Minh",
                              day: "2-digit",
                              month: "2-digit",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            }).format(new Date(m.due_at))}
                          </p>
                          {m.location && (
                            <p className="text-[13px] text-muted-foreground">{m.location}</p>
                          )}
                        </div>
                      </label>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditingMilestone(m);
                          setMilestoneModalOpen(true);
                        }}
                      >
                        Sửa
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Tài liệu học tập của môn */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <FileText className="h-4 w-4 text-primary" />
                  Tài liệu học tập của môn
                </CardTitle>
                <Badge variant="secondary" className="font-mono tabular-nums">
                  {groupedDocuments.length}
                </Badge>
              </div>
              <CardDescription>
                PDF, Ảnh, Word, PowerPoint, Excel (tự gộp cặp file trùng tên thành 1 mục)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <input
                ref={docFileInputRef}
                type="file"
                multiple
                accept={DOCUMENT_FILE_INPUT_ACCEPT}
                className="hidden"
                onChange={handleUploadCourseDocument}
              />

              <Button
                type="button"
                variant="secondary"
                className="min-h-[44px] w-full text-xs font-semibold"
                disabled={uploadingDoc}
                onClick={() => {
                  pairTargetDocIdRef.current = null;
                  docFileInputRef.current?.click();
                }}
              >
                {uploadingDoc ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FilePlus2 className="h-4 w-4" />
                )}
                {uploadingDoc
                  ? `Đang tải lên (${uploadDocProgress}%)`
                  : "Tải tài liệu (PDF, Word, PPT, Excel, Video, Ảnh...)"}
              </Button>

              {uploadingDoc && <Progress value={uploadDocProgress} />}

              {groupedDocuments.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                  Chưa có tài liệu nào. Bạn có thể chọn nhiều tệp cùng lúc (VD: cả PPTX &amp; PDF) để hệ thống tự gộp gọn.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {groupedDocuments.map((group) => {
                    const doc = group.primary;
                    const primaryMeta = getDocumentTypeMeta(doc.file_type);
                    const previewable = isPreviewableDocument(doc);
                    const targetChapterId = doc.chapter_id ?? fallbackWorkspaceChapterId;
                    const primaryDriveUrl = getGoogleDriveViewUrl(doc.drive_file_id);

                    return (
                      <li
                        key={group.key}
                        className="rounded-xl border border-border bg-background/60 p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="truncate text-sm font-semibold text-foreground">
                              {doc.title}
                            </p>
                            <div className="flex flex-wrap items-center gap-1">
                              <Badge
                                variant="outline"
                                className={cn("font-mono text-[10px]", primaryMeta.badgeClass)}
                              >
                                {primaryMeta.shortLabel}
                              </Badge>
                              {group.companions.map((comp) => {
                                const cMeta = getDocumentTypeMeta(comp.file_type);
                                return (
                                  <Badge
                                    key={comp.id}
                                    variant="outline"
                                    className={cn("font-mono text-[10px]", cMeta.badgeClass)}
                                  >
                                    + {cMeta.shortLabel}
                                  </Badge>
                                );
                              })}
                            </div>
                          </div>

                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Xóa tài liệu ${doc.title}`}
                            title="Xóa tài liệu"
                            onClick={() => setDeleteDocGroup(group)}
                            className="h-9 w-9 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                          <span>{formatBytes(doc.file_size_bytes)}</span>
                          {previewable ? (
                            <span>
                              Trang {doc.last_read_page}
                              {doc.page_count ? `/${doc.page_count}` : ""}
                            </span>
                          ) : (
                            <span>Chưa có bản PDF xem trước</span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {previewable ? (
                            <Link
                              href={`/courses/${courseId}/workspace/${targetChapterId}?doc=${doc.id}`}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary/15"
                            >
                              Mở đọc &amp; viết tay
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                          ) : (
                            <a
                              href={getDocumentDownloadUrl(doc)}
                              download
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary/15"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Tải về ({primaryMeta.shortLabel})
                            </a>
                          )}

                          {group.companions.map((comp) => {
                            const compMeta = getDocumentTypeMeta(comp.file_type);
                            const compDriveUrl = getGoogleDriveViewUrl(comp.drive_file_id);
                            return (
                              <React.Fragment key={comp.id}>
                                <a
                                  href={getDocumentDownloadUrl(comp)}
                                  download
                                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-semibold text-foreground hover:bg-muted"
                                >
                                  <Download className="h-3 w-3" />
                                  Bản gốc {compMeta.shortLabel}
                                </a>
                                {compDriveUrl && (
                                  <a
                                    href={compDriveUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                                  >
                                    <ExternalLink className="h-3 w-3" />
                                    Drive
                                  </a>
                                )}
                              </React.Fragment>
                            );
                          })}

                          {!previewable && primaryDriveUrl && (
                            <a
                              href={primaryDriveUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Mở trên Drive
                            </a>
                          )}

                          {(!previewable || group.companions.length === 0) && (
                            <button
                              type="button"
                              disabled={uploadingDoc}
                              onClick={() => {
                                pairTargetDocIdRef.current = doc.id;
                                docFileInputRef.current?.click();
                              }}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-dashed border-border px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:border-primary/40 hover:text-foreground"
                            >
                              <Link2 className="h-3 w-3" />
                              {previewable ? "Gắn bản gốc" : "Gắn bản PDF"}
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Kiến thức cần làm rõ */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2">
                  <HelpCircle className="h-5 w-5 text-primary" />
                  Cần hỏi lại
                </CardTitle>
                <Badge
                  variant={stats.openClarifyCount > 0 ? "warning" : "secondary"}
                  className="font-mono tabular-nums"
                >
                  {stats.openClarifyCount} mở
                </Badge>
              </div>
              <CardDescription>Tự động kéo vào Checklist chuẩn bị bài trước buổi học</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {clarifyItems.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                  Chưa có điểm nghẽn kiến thức nào được ghi nhận cho môn này.
                </p>
              ) : (
                <ul className="space-y-2">
                  {clarifyItems.slice(0, 6).map((item) => {
                    const targetChapterId = item.chapter_id ?? fallbackWorkspaceChapterId;
                    return (
                      <li
                        key={item.id}
                        className="rounded-xl border border-border bg-background/60 p-3 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge
                              variant={
                                item.status === "resolved"
                                  ? "success"
                                  : item.priority === "urgent"
                                    ? "destructive"
                                    : "warning"
                              }
                            >
                              {item.status === "resolved"
                                ? CLARIFY_STATUS_LABELS.resolved
                                : CLARIFY_PRIORITY_LABELS[item.priority]}
                            </Badge>
                          </div>
                          {item.page_number && (
                            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                              Trang {item.page_number}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-medium text-foreground">{item.title}</p>
                        <div className="flex items-center gap-3">
                          <Link
                            href="/clarify"
                            className="inline-flex items-center gap-1 text-[14px] font-semibold text-primary hover:underline"
                          >
                            Xem trong Cần hỏi lại
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </Link>
                          {item.chapter_id && (
                            <Link
                              href={`/courses/${courseId}/workspace/${targetChapterId}`}
                              className="inline-flex items-center gap-1 text-[14px] font-medium text-muted-foreground hover:text-foreground hover:underline"
                            >
                              Mở Góc học bài
                            </Link>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Lịch học định kỳ của môn */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <CalendarClock className="h-4 w-4 text-primary" />
                  Lịch học của môn
                </CardTitle>
                <Link
                  href="/timetable"
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  Chỉnh sửa trên TKB
                </Link>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {schedules.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                  Chưa gán lịch học tuần cho môn này.
                </p>
              ) : (
                schedules.map((sch) => {
                  const isOnline = sch.delivery_mode === "online";
                  const daysLabel =
                    sch.repeat_days && sch.repeat_days.length > 0
                      ? sch.repeat_days.map((d) => DAY_OF_WEEK_SHORT[d]).join(", ")
                      : DAY_OF_WEEK_LABELS[sch.day_of_week];
                  return (
                    <div
                      key={sch.id}
                      className="space-y-1 rounded-xl border border-border bg-background/60 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-heading text-xs font-bold text-foreground">
                          {sch.recurrence_type === "once" && sch.start_date
                            ? formatDateVnNumeric(sch.start_date)
                            : daysLabel}
                        </span>
                        <div className="flex items-center gap-1">
                          {isOnline && (
                            <span className="inline-flex items-center gap-0.5 rounded-full border border-sky-300 bg-sky-100/80 px-2 py-0.5 text-[10px] font-semibold text-sky-900 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
                              <Globe className="h-2.5 w-2.5" />
                              Online
                            </span>
                          )}
                          <span
                            className={cn(
                              "rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                              SESSION_TYPE_BADGE_CLASS[sch.session_type]
                            )}
                          >
                            {SESSION_TYPE_LABELS[sch.session_type]}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Clock className="h-3 w-3" />
                          {formatTimeShort(sch.start_time)}–{formatTimeShort(sch.end_time)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          {isOnline ? (
                            <>
                              <Globe className="h-3 w-3 text-sky-600" />
                              {sch.meeting_platform || "Trực tuyến"}
                            </>
                          ) : (
                            <>
                              <MapPin className="h-3 w-3" />
                              {sch.room || "Chưa gán"}
                            </>
                          )}
                        </span>
                      </div>
                      {(sch.start_date || sch.repeat_until) && (
                        <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                          {sch.recurrence_type === "once"
                            ? `Buổi học ngày ${formatDateVnNumeric(sch.start_date)}`
                            : `${sch.start_date ? `Từ ${formatDateVnNumeric(sch.start_date)}` : ""}${
                                sch.repeat_until
                                  ? ` đến ${formatDateVnNumeric(sch.repeat_until)}`
                                  : ""
                              }`}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </aside>
      </div>

      {/* Edit Course Modal */}
      <CourseFormModal
        open={courseModalOpen}
        onOpenChange={setCourseModalOpen}
        semesterId={course.semester_id}
        initialCourse={course}
        onSubmit={async (values) => {
          await updateCourseMutation.mutateAsync(values);
        }}
      />

      {/* Add/Edit Chapter Modal */}
      <ChapterFormModal
        open={chapterModalOpen}
        onOpenChange={setChapterModalOpen}
        initialChapter={editingChapter}
        onSubmit={async (values) => {
          await saveChapterMutation.mutateAsync({
            id: editingChapter?.id,
            values,
          });
        }}
      />

      {/* Delete Chapter Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteChapterTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteChapterTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Xóa chương?
            </DialogTitle>
            <DialogDescription>
              Bạn sắp xóa{" "}
              <strong className="text-foreground">{deleteChapterTarget?.title}</strong>. Hành động
              này không thể hoàn tác.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              autoFocus
              disabled={deleteChapterMutation.isPending}
              onClick={() => setDeleteChapterTarget(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-[44px]"
              disabled={deleteChapterMutation.isPending}
              onClick={() => {
                if (deleteChapterTarget) {
                  deleteChapterMutation.mutate(deleteChapterTarget.id);
                }
              }}
            >
              {deleteChapterMutation.isPending ? "Đang xóa..." : "Xác nhận xóa"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Periodic Review Activation Dialog */}
      <Dialog
        open={Boolean(reviewPromptChapter)}
        onOpenChange={(open) => {
          if (!open && !activateReviewMutation.isPending) {
            setReviewPromptChapter(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Brain className="h-5 w-5 text-primary" />
              Kích hoạt lịch nhắc ôn định kỳ cho chương này?
            </DialogTitle>
            <DialogDescription>
              Bạn vừa học xong{" "}
              <strong className="text-foreground">{reviewPromptChapter?.title}</strong>.
              Hệ thống sẽ tự động nhắc bạn ôn lại định kỳ để nhớ lâu mà không bị dồn bài trước ngày thi.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-3 rounded-xl border border-primary/20 bg-primary/5 p-3.5 text-[14px] leading-relaxed text-muted-foreground">
            Lượt nhắc ôn đầu tiên sẽ xuất hiện vào ngày mai ngay trong mục{" "}
            <strong className="text-foreground">Ôn lại hôm nay</strong>.
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              autoFocus
              className="min-h-[44px]"
              disabled={activateReviewMutation.isPending}
              onClick={() => setReviewPromptChapter(null)}
            >
              Để sau
            </Button>
            <Button
              type="button"
              className="min-h-[44px]"
              disabled={activateReviewMutation.isPending}
              onClick={() => {
                if (reviewPromptChapter) {
                  activateReviewMutation.mutate(reviewPromptChapter.id);
                }
              }}
            >
              {activateReviewMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang bật...
                </>
              ) : (
                "Bật nhắc ôn định kỳ"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Course Exam Builder Modal */}
      <ExamBuilderModal
        open={examBuilderOpen}
        onOpenChange={setExamBuilderOpen}
        defaultCourseId={courseId}
        courses={[course]}
        chaptersByCourse={{ [course.id]: orderedChapters }}
      />

      {/* Course Milestone Modal */}
      <MilestoneModal
        open={milestoneModalOpen}
        onOpenChange={setMilestoneModalOpen}
        courses={[course]}
        defaultCourseId={courseId}
        initialMilestone={editingMilestone}
        onSaved={invalidateHub}
      />

      {/* Delete Course Document Confirmation */}
      <DeleteDocumentDialog
        group={deleteDocGroup}
        open={Boolean(deleteDocGroup)}
        onOpenChange={(open) => {
          if (!open) setDeleteDocGroup(null);
        }}
        isCloudMode={isCloudDocumentsMode}
        onDeleted={() => invalidateHub()}
      />
    </div>
  );
}
