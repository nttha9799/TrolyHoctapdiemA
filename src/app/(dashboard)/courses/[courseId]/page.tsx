"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Brain,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  Globe,
  GraduationCap,
  HelpCircle,
  Layers,
  Loader2,
  MapPin,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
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
import { AddMaterialModal } from "@/components/academic/AddMaterialModal";
import {
  ChapterFormModal,
  type ChapterFormValues,
} from "@/components/academic/ChapterFormModal";
import {
  CourseFormModal,
  type CourseFormValues,
} from "@/components/academic/CourseFormModal";
import { CourseMaterialsExplorer } from "@/components/academic/CourseMaterialsExplorer";
import {
  MILESTONE_TYPE_BADGE_CLASS,
  MILESTONE_TYPE_LABELS,
} from "@/components/academic/academic-labels";
import { MilestoneModal } from "@/components/academic/MilestoneModal";
import { ExamBuilderModal } from "@/components/exam/ExamBuilderModal";
import {
  ConfirmAttachCompanionDialog,
  type PendingCompanionAttach,
} from "@/components/pdf/ConfirmAttachCompanionDialog";
import {
  DeleteDocumentDialog,
  deleteStudyDocuments,
  type DeleteDocumentScope,
} from "@/components/pdf/DeleteDocumentDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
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
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  resolveClientRepository,
  type CourseHubData,
} from "@/lib/data/repository";
import {
  groupCourseDocuments,
  isLinkDocument,
  type GroupedCourseDocument,
} from "@/lib/documents";
import { DOCUMENT_FILE_INPUT_ACCEPT } from "@/lib/drive/client";
import { uploadStudyDocumentBatch } from "@/lib/drive/upload-client";
import { playSfx } from "@/lib/sfx";
import { isDemoCookieSetClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  COURSE_CATEGORY_LABELS,
  cn,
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

function CourseHubPageInner() {
  const params = useParams<{ courseId: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const courseId = params?.courseId ?? "";
  const queryClient = useQueryClient();
  const tabParam = searchParams.get("tab");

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
  const pairReplaceCompanionsRef = useRef<StudyDocument[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [uploadDocProgress, setUploadDocProgress] = useState(0);
  const [pendingAttach, setPendingAttach] = useState<PendingCompanionAttach | null>(null);
  const [deleteDocGroup, setDeleteDocGroup] = useState<GroupedCourseDocument | null>(null);
  const [deleteDocDefaultScope, setDeleteDocDefaultScope] = useState<DeleteDocumentScope>("all");
  const [activeHubTab, setActiveHubTab] = useState<"overview" | "materials">(
    tabParam === "materials" ? "materials" : "overview"
  );
  const [openChapterMenuId, setOpenChapterMenuId] = useState<string | null>(null);

  const selectHubTab = (nextTab: "overview" | "materials") => {
    setActiveHubTab(nextTab);
    router.replace(`/courses/${courseId}?tab=${nextTab}`, { scroll: false });
  };

  useEffect(() => {
    if (tabParam === "materials") {
      setActiveHubTab("materials");
    } else if (tabParam === "overview") {
      setActiveHubTab("overview");
    }
  }, [tabParam]);
  const [addMaterialOpen, setAddMaterialOpen] = useState(false);
  const [addMaterialDefaultFolderId, setAddMaterialDefaultFolderId] = useState<string | null>(null);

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
    queryClient.invalidateQueries({ queryKey: ["timetable"] });
    queryClient.invalidateQueries({ queryKey: ["timer-courses"] });
    queryClient.invalidateQueries({ queryKey: ["clarify-items"] });
    queryClient.invalidateQueries({ queryKey: ["tomorrow-prep-checklists"] });
    queryClient.invalidateQueries({ queryKey: ["openClarifyCount"] });
  };

  const archiveCourseMutation = useMutation({
    mutationFn: async (archived: boolean) => {
      const repo = await resolveClientRepository();
      return repo.setCourseArchived(courseId, archived);
    },
    onSuccess: (result, archived) => {
      invalidateHub();
      if (archived) {
        const suffix =
          result.completedMilestonesCount > 0
            ? ` và tự động đánh dấu xong ${result.completedMilestonesCount} mốc thi.`
            : ".";
        toast.success(`Đã đánh dấu môn học đã kết thúc${suffix}`);
      } else {
        toast.success("Đã khôi phục môn học về đang học.");
      }
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Không thể cập nhật trạng thái môn học."
      );
    },
  });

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
    const replacingCompanions = pairReplaceCompanionsRef.current;
    pairTargetDocIdRef.current = null;
    pairReplaceCompanionsRef.current = [];
    if (fileList.length === 0) return;

    if (explicitLinkTargetId) {
      const targetDoc = hub?.documents.find((d) => d.id === explicitLinkTargetId);
      if (targetDoc) {
        setPendingAttach({
          targetDoc,
          replacingCompanions,
          file: fileList[0],
        });
        return;
      }
    }
  };

  const handleConfirmAttachCompanion = async () => {
    if (!pendingAttach || uploadingDoc) return;
    const { targetDoc, replacingCompanions, file } = pendingAttach;

    setUploadingDoc(true);
    setUploadDocProgress(10);

    try {
      const { uploaded } = await uploadStudyDocumentBatch({
        files: [file],
        courseId,
        chapterId: targetDoc.chapter_id ?? null,
        explicitLinkTargetId: targetDoc.id,
        existingDocuments: hub?.documents ?? [],
        onProgress: setUploadDocProgress,
      });

      if (replacingCompanions.length > 0) {
        await deleteStudyDocuments(replacingCompanions);
      }

      invalidateHub();
      setPendingAttach(null);
      toast.success(
        replacingCompanions.length > 0
          ? `Đã đổi bản gốc sang "${uploaded[0]?.title ?? file.name}".`
          : `Đã gắn "${uploaded[0]?.title ?? file.name}" vào "${targetDoc.title}".`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể gắn tài liệu.");
    } finally {
      setUploadingDoc(false);
      setUploadDocProgress(0);
    }
  };

  const handleChooseAnotherAttachFile = () => {
    if (!pendingAttach) return;
    pairTargetDocIdRef.current = pendingAttach.targetDoc.id;
    pairReplaceCompanionsRef.current = pendingAttach.replacingCompanions;
    setPendingAttach(null);
    docFileInputRef.current?.click();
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

  const {
    course,
    semester,
    documents,
    trashedDocuments,
    folders,
    notes,
    clarifyItems,
    schedules,
    stats,
  } = hub;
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
          className="hidden min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:inline-flex"
        >
          <ArrowLeft className="h-4 w-4" />
          Danh sách Môn học
        </Link>

        <section className="relative overflow-hidden rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
          <div aria-hidden className={cn("absolute inset-y-0 left-0 w-1.5", token.dot)} />
          <div className="flex flex-col gap-4 pl-2 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <span
                className={cn(
                  "flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border text-3xl shadow-xs",
                  token.bg,
                  token.border
                )}
              >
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
                    <span className="inline-flex items-center gap-1 text-[13px] font-medium text-muted-foreground">
                      <Layers className="h-3.5 w-3.5" />
                      {semester.name}
                    </span>
                  )}
                  {course.archived_at && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-[12px] font-semibold text-muted-foreground">
                      <Archive className="h-3 w-3" />
                      Đã kết thúc
                    </span>
                  )}
                </div>

                <h1 className="font-heading text-[26px] font-extrabold tracking-tight text-foreground sm:text-[32px]">
                  {course.name}
                </h1>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground sm:text-sm">
                  <span className="font-mono font-semibold tabular-nums text-foreground">
                    {course.credits} tín chỉ
                  </span>
                  <span>Giảng viên: {course.instructor_name || "Chưa cập nhật"}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/courses/${courseId}/workspace/${fallbackWorkspaceChapterId}`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90"
              >
                <FileText className="h-4 w-4" />
                Vào học
              </Link>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                onClick={() => setExamBuilderOpen(true)}
              >
                <GraduationCap className="h-4 w-4 text-primary" />
                Thi thử
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                onClick={() => setCourseModalOpen(true)}
              >
                <Pencil className="h-4 w-4" />
                Sửa
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                disabled={archiveCourseMutation.isPending}
                onClick={() => archiveCourseMutation.mutate(!course.archived_at)}
              >
                {course.archived_at ? (
                  <>
                    <RotateCcw className="h-4 w-4 text-primary" />
                    Khôi phục
                  </>
                ) : (
                  <>
                    <Archive className="h-4 w-4 text-primary" />
                    Đã thi xong
                  </>
                )}
              </Button>
            </div>
          </div>

          {course.archived_at && (
            <div className="mt-4 ml-2 flex flex-col gap-2 rounded-xl border border-border bg-muted/45 px-3.5 py-2.5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:text-sm">
              <span>
                Môn đã kết thúc — tài liệu, ghi chú, bảng vẽ và đề thi vẫn giữ nguyên để tra cứu. App đã dừng nhắc ôn và lịch học tương lai.
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={archiveCourseMutation.isPending}
                onClick={() => archiveCourseMutation.mutate(false)}
                className="shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Khôi phục về đang học
              </Button>
            </div>
          )}
        </section>
      </div>

      {/* Clean 2-Tab Switcher: Tổng quan & Tài liệu */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Khu vực học tập của môn"
          className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-border bg-card p-1 shadow-sm"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeHubTab === "overview"}
            onClick={() => selectHubTab("overview")}
            className={cn(
              "inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-sm font-semibold transition-colors",
              activeHubTab === "overview"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Sparkles className="h-4 w-4" />
            Tổng quan
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeHubTab === "materials"}
            onClick={() => selectHubTab("materials")}
            className={cn(
              "inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-sm font-semibold transition-colors",
              activeHubTab === "materials"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <FileText className="h-4 w-4" />
            Tài liệu ({groupedDocuments.length})
          </button>
        </div>
      </div>

      {/* Tab 1: Overview (Chapters + Embedded Progress on Left, Exam/Schedule/Clarify on Right) */}
      {activeHubTab === "overview" && (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-7 xl:col-span-8">
            <CardHeader className="space-y-3 pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                  <Sparkles className="h-5 w-5 text-primary" />
                  Chương học ({orderedChapters.length})
                </CardTitle>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-[38px]"
                  onClick={() => {
                    setEditingChapter(null);
                    setChapterModalOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  Chương
                </Button>
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-secondary/35 px-3 py-2">
                <span className="shrink-0 text-xs font-semibold text-muted-foreground">
                  Tiến độ chương
                </span>
                <Progress value={progressPct} className="h-2 flex-1" />
                <span className="shrink-0 whitespace-nowrap font-mono text-xs font-bold tabular-nums text-foreground">
                  {stats.completedChapters}/{stats.totalChapters} ({progressPct}%)
                </span>
              </div>
            </CardHeader>

            <CardContent className="space-y-3">
              {orderedChapters.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-secondary/25 p-6 text-center space-y-2.5">
                  <p className="font-heading text-sm font-semibold text-foreground">
                    Chưa có chương nào — dùng nút Vào học ở trên để học ngay
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditingChapter(null);
                      setChapterModalOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4" />
                    Tạo chương
                  </Button>
                </div>
              ) : (
                <ol className="space-y-3">
                  {orderedChapters.map((chapter, idx) => {
                    const isCompleted = chapter.status === "completed";
                    const isInProgress = chapter.status === "in_progress";
                    const reviewSchedule = reviewByChapterId.get(chapter.id);
                    const chDocCount = documents.filter(
                      (d) => d.chapter_id === chapter.id && !isLinkDocument(d)
                    ).length;
                    const chLinkCount = documents.filter(
                      (d) => d.chapter_id === chapter.id && isLinkDocument(d)
                    ).length;
                    const chNoteCount = notes.filter((n) => n.chapter_id === chapter.id).length;
                    const menuOpen = openChapterMenuId === chapter.id;

                    return (
                      <li
                        key={chapter.id}
                        className="rounded-2xl border border-border bg-background/60 p-4 transition-colors hover:border-primary/40"
                      >
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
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

                            <div className="min-w-0 flex-1 space-y-1">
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
                                  <Badge variant="success">Đã nhớ vững</Badge>
                                ) : reviewSchedule ? (
                                  <Badge variant="outline" className="font-mono text-xs tabular-nums">
                                    <Brain className="h-3 w-3 text-primary" />
                                    Ôn lần {reviewSchedule.stage_index + 1} · {formatDateVnDayMonth(reviewSchedule.next_review_date)}
                                  </Badge>
                                ) : null}
                              </div>

                              {chapter.description && (
                                <p className="text-sm text-muted-foreground">
                                  {chapter.description}
                                </p>
                              )}

                              <p className="font-mono text-xs text-muted-foreground">
                                {chDocCount} tài liệu · {chLinkCount} link · {chNoteCount} ghi chú
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                            <Link
                              href={`/courses/${courseId}/workspace/${chapter.id}`}
                              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
                            >
                              <FileText className="h-4 w-4" />
                              Vào học
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>

                            <div className="min-w-0 flex-1 sm:w-36 sm:flex-none">
                              <Select
                                aria-label={`Trạng thái ${chapter.title}`}
                                value={chapter.status}
                                className="min-h-[42px]"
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

                            <Button
                              type="button"
                              variant={menuOpen ? "secondary" : "outline"}
                              size="icon"
                              aria-label={`Tùy chọn cho ${chapter.title}`}
                              aria-expanded={menuOpen}
                              onClick={() =>
                                setOpenChapterMenuId((prev) =>
                                  prev === chapter.id ? null : chapter.id
                                )
                              }
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>

                        {menuOpen && (
                          <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t border-border/70 pt-2.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={idx === 0 || reorderChaptersMutation.isPending}
                              onClick={() => handleMoveChapter(idx, -1)}
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                              Lên
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={
                                idx === orderedChapters.length - 1 ||
                                reorderChaptersMutation.isPending
                              }
                              onClick={() => handleMoveChapter(idx, 1)}
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                              Xuống
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setEditingChapter(chapter);
                                setChapterModalOpen(true);
                                setOpenChapterMenuId(null);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Sửa
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="text-destructive hover:bg-destructive/10"
                              onClick={() => {
                                setDeleteChapterTarget(chapter);
                                setOpenChapterMenuId(null);
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Xóa
                            </Button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardContent>
          </Card>

          <div className="space-y-5 lg:col-span-5 xl:col-span-4">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CalendarClock className="h-5 w-5 text-primary" />
                    Lịch thi ({milestones.length})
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
              </CardHeader>
              <CardContent className="space-y-2.5">
                {milestones.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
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
                                "inline-block rounded-full border px-2 py-0.5 text-xs font-semibold",
                                MILESTONE_TYPE_BADGE_CLASS[m.milestone_type]
                              )}
                            >
                              {MILESTONE_TYPE_LABELS[m.milestone_type]}
                            </span>
                            <p
                              className={cn(
                                "text-sm font-bold text-foreground",
                                m.is_done && "line-through opacity-60"
                              )}
                            >
                              {m.title}
                            </p>
                            <p className="font-mono text-xs text-muted-foreground tabular-nums">
                              {new Intl.DateTimeFormat("vi-VN", {
                                timeZone: "Asia/Ho_Chi_Minh",
                                day: "2-digit",
                                month: "2-digit",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              }).format(new Date(m.due_at))}
                            </p>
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

            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CalendarClock className="h-4 w-4 text-primary" />
                    Lịch học của môn
                  </CardTitle>
                  <Link href="/timetable" className="text-xs font-semibold text-primary hover:underline">
                    Chỉnh trên TKB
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
                      <div key={sch.id} className="space-y-1 rounded-xl border border-border bg-background/60 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-heading text-xs font-bold text-foreground">
                            {sch.recurrence_type === "once" && sch.start_date
                              ? formatDateVnNumeric(sch.start_date)
                              : daysLabel}
                          </span>
                          <span
                            className={cn(
                              "rounded-full border px-2 py-0.5 text-[12px] font-semibold",
                              SESSION_TYPE_BADGE_CLASS[sch.session_type]
                            )}
                          >
                            {SESSION_TYPE_LABELS[sch.session_type]}
                          </span>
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
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <HelpCircle className="h-4 w-4 text-primary" />
                    Thắc mắc ({stats.openClarifyCount})
                  </CardTitle>
                  <Link
                    href={`/clarify?courseId=${encodeURIComponent(courseId)}`}
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    Mở trang Thắc mắc
                  </Link>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                {clarifyItems.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    Chưa có câu hỏi nào cho môn này.
                  </p>
                ) : (
                  clarifyItems.slice(0, 4).map((item) => (
                    <div key={item.id} className="rounded-xl border border-border bg-background/60 p-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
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
                        {item.page_number && (
                          <span className="font-mono text-xs text-muted-foreground">
                            Trang {item.page_number}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-medium text-foreground">{item.title}</p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Hidden single-file input used by "Gắn bản gốc / Gắn bản PDF / Đổi bản gốc" */}
      <input
        ref={docFileInputRef}
        type="file"
        accept={DOCUMENT_FILE_INPUT_ACCEPT}
        className="hidden"
        onChange={handleUploadCourseDocument}
      />

      {/* Tab 2: Materials Explorer (Unified Upload + Link, Folders, Tree/List View) */}
      {activeHubTab === "materials" && (
        <CourseMaterialsExplorer
          courseId={courseId}
          folders={folders}
          groupedDocuments={groupedDocuments}
          trashedDocuments={trashedDocuments}
          notes={notes}
          isCloudMode={isCloudDocumentsMode}
          chapters={orderedChapters}
          fallbackWorkspaceChapterId={fallbackWorkspaceChapterId}
          uploadingDoc={uploadingDoc}
          uploadDocProgress={uploadDocProgress}
          onOpenAddMaterial={(defaultFolderId = null) => {
            setAddMaterialDefaultFolderId(defaultFolderId);
            setAddMaterialOpen(true);
          }}
          onAttachCompanion={(docId, replaceCompanions) => {
            pairTargetDocIdRef.current = docId;
            pairReplaceCompanionsRef.current = replaceCompanions;
            docFileInputRef.current?.click();
          }}
          onDeleteGroup={(group, scope) => {
            setDeleteDocDefaultScope(scope);
            setDeleteDocGroup(group);
          }}
          onMutated={() => invalidateHub()}
        />
      )}

      {/* Unified Add Material Modal (File Upload + Web Link) */}
      <AddMaterialModal
        open={addMaterialOpen}
        onOpenChange={setAddMaterialOpen}
        courseId={courseId}
        chapters={orderedChapters}
        folders={folders}
        existingDocuments={documents}
        defaultFolderId={addMaterialDefaultFolderId}
        onCompleted={() => invalidateHub()}
      />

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
        defaultScope={deleteDocDefaultScope}
        onDeleted={() => invalidateHub()}
      />

      {/* Confirm Attach / Replace Companion Document */}
      <ConfirmAttachCompanionDialog
        open={Boolean(pendingAttach)}
        onOpenChange={(open) => {
          if (!open) setPendingAttach(null);
        }}
        pending={pendingAttach}
        busy={uploadingDoc}
        onChooseAnother={handleChooseAnotherAttachFile}
        onConfirm={handleConfirmAttachCompanion}
      />
    </div>
  );
}

export default function CourseHubPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-96 w-full rounded-2xl" />
        </div>
      }
    >
      <CourseHubPageInner />
    </Suspense>
  );
}
