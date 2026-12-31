"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Flame,
  HelpCircle,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { formatDateVnNumeric } from "@/components/academic/academic-labels";
import {
  ClarifyFormModal,
  type ClarifyFormValues,
} from "@/components/academic/ClarifyFormModal";
import { ClarifySnapshotPreview } from "@/components/academic/ClarifySnapshotPreview";
import { NoelWreath } from "@/components/shared/NoelDecorations";
import { MarkdownKatexText } from "@/components/academic/MarkdownKatexText";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  resolveClientRepository,
  type ClarifyItemListEntry,
} from "@/lib/data/repository";
import { cn, getCourseColorToken } from "@/lib/utils";
import type {
  Chapter,
  ClarifyItem,
  ClarifyPriority,
  ClarifyStatus,
  StudyDocument,
} from "@/types/database";

type StatusFilter = "all" | ClarifyStatus;
type PriorityFilter = "all" | ClarifyPriority;

const STATUS_PILLS: Array<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "Tất cả" },
  { value: "open", label: "Chưa hiểu" },
  { value: "in_progress", label: "Đang tra cứu" },
  { value: "resolved", label: "Đã thông" },
];

const PRIORITY_PILLS: Array<{ value: PriorityFilter; label: string }> = [
  { value: "all", label: "Tất cả" },
  { value: "urgent", label: "Khẩn cấp" },
  { value: "normal", label: "Bình thường" },
];

const STATUS_DISPLAY: Record<
  ClarifyStatus,
  {
    label: string;
    badgeVariant: "destructive" | "warning" | "success";
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  open: {
    label: "Chưa hiểu",
    badgeVariant: "destructive",
    icon: HelpCircle,
  },
  in_progress: {
    label: "Đang tra cứu",
    badgeVariant: "warning",
    icon: Clock,
  },
  resolved: {
    label: "Đã thông",
    badgeVariant: "success",
    icon: CheckCircle2,
  },
};

function buildPdfDeepLink(
  item: ClarifyItem,
  document: StudyDocument | null
): { href: string; label: string } {
  const targetChapterId = item.chapter_id ?? document?.chapter_id ?? null;

  if (targetChapterId && item.document_id) {
    const pageQuery =
      item.page_number && item.page_number > 0 ? `&page=${item.page_number}` : "";
    return {
      href: `/courses/${item.course_id}/workspace/${targetChapterId}?doc=${item.document_id}${pageQuery}`,
      label: "Mở trang PDF gốc",
    };
  }

  if (targetChapterId) {
    return {
      href: `/courses/${item.course_id}/workspace/${targetChapterId}`,
      label: item.page_number ? "Mở trang PDF gốc" : "Mở Workspace Chương",
    };
  }

  if (item.document_id) {
    const pageQuery =
      item.page_number && item.page_number > 0 ? `&page=${item.page_number}` : "";
    return {
      href: `/courses/${item.course_id}/workspace/general?doc=${item.document_id}${pageQuery}`,
      label: "Mở trang PDF gốc",
    };
  }

  return {
    href: `/courses/${item.course_id}`,
    label: "Vào môn học",
  };
}

function formatChapterTargetLabel(chapter: Chapter | null): string {
  if (!chapter) return "Chương";
  const trimmed = chapter.title.trim();
  if (/^chương\b/i.test(trimmed)) {
    return trimmed;
  }
  return `Chương ${chapter.order_index + 1}`;
}

function ClarifyTrackerInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialCourseId = searchParams.get("courseId");
  const queryClient = useQueryClient();
  const { awardAction } = useMascot();

  const [courseFilter, setCourseFilter] = useState<string>(initialCourseId || "all");

  useEffect(() => {
    if (initialCourseId) {
      setCourseFilter(initialCourseId);
    }
  }, [initialCourseId]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ClarifyItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ClarifyItem | null>(null);

  // Inline resolution editor state per item ID
  const [editingResolutionId, setEditingResolutionId] = useState<string | null>(null);
  const [resolutionDraft, setResolutionDraft] = useState<string>("");
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [convertingNoteId, setConvertingNoteId] = useState<string | null>(null);

  const { data: courseList = [] } = useQuery({
    queryKey: ["courses"],
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.listCourses();
    },
  });

  const courses = useMemo(
    () => courseList.map((entry) => entry.course),
    [courseList]
  );

  const {
    data: clarifyEntries = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<ClarifyItemListEntry[]>({
    queryKey: ["clarify-items", courseFilter, statusFilter, priorityFilter],
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.listClarifyItems({
        courseId: courseFilter === "all" ? undefined : courseFilter,
        status: statusFilter,
        priority: priorityFilter,
      });
    },
  });

  const invalidateAll = (courseId?: string) => {
    queryClient.invalidateQueries({ queryKey: ["clarify-items"] });
    queryClient.invalidateQueries({ queryKey: ["openClarifyCount"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    queryClient.invalidateQueries({ queryKey: ["tomorrow-prep-checklists"] });
    if (courseId) {
      queryClient.invalidateQueries({ queryKey: ["course-hub", courseId] });
    }
  };

  const saveClarifyMutation = useMutation({
    mutationFn: async (vars: { id?: string; values: ClarifyFormValues }) => {
      const repo = await resolveClientRepository();
      if (vars.id) {
        return repo.updateClarifyItem(vars.id, {
          title: vars.values.title,
          detail_markdown: vars.values.detail_markdown,
          priority: vars.values.priority,
          status: vars.values.status,
          resolution_note: vars.values.resolution_note,
          chapter_id: vars.values.chapter_id,
          document_id: vars.values.document_id,
          page_number: vars.values.page_number,
        });
      }
      return repo.createClarifyItem({
        course_id: vars.values.course_id,
        chapter_id: vars.values.chapter_id,
        document_id: vars.values.document_id,
        page_number: vars.values.page_number,
        title: vars.values.title,
        detail_markdown: vars.values.detail_markdown,
        priority: vars.values.priority,
      });
    },
    onSuccess: (saved, vars) => {
      invalidateAll(saved.course_id);
      toast.success(
        vars.id
          ? "Đã cập nhật thắc mắc."
          : "Đã thêm thắc mắc mới."
      );
      if (saved.status === "resolved") {
        void awardAction(
          {
            actionType: "clarify_resolved",
            entityId: saved.id,
          },
          {
            createdAt: saved.created_at,
            resolutionNote: saved.resolution_note,
          }
        );
      }
    },
  });

  const quickUpdateMutation = useMutation({
    mutationFn: async (vars: {
      id: string;
      status?: ClarifyStatus;
      resolution_note?: string | null;
    }) => {
      setBusyItemId(vars.id);
      const repo = await resolveClientRepository();
      return repo.updateClarifyItem(vars.id, {
        status: vars.status,
        resolution_note: vars.resolution_note,
      });
    },
    onSuccess: (updated, vars) => {
      invalidateAll(updated.course_id);
      if (vars.status === "resolved") {
        toast.success("Đã đánh dấu Đã thông!");
      } else if (vars.status === "in_progress") {
        toast.success("Đã chuyển sang Đang tra cứu.");
      } else if (vars.status === "open") {
        toast.success("Đã mở lại trạng thái Chưa hiểu.");
      } else {
        toast.success("Đã lưu lời giải đáp.");
      }
      if (vars.status === "resolved" || updated.status === "resolved") {
        void awardAction(
          {
            actionType: "clarify_resolved",
            entityId: updated.id,
          },
          {
            createdAt: updated.created_at,
            resolutionNote: updated.resolution_note,
          }
        );
      }
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Không thể cập nhật trạng thái."
      );
    },
    onSettled: () => {
      setBusyItemId(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (item: ClarifyItem) => {
      const repo = await resolveClientRepository();
      await repo.deleteClarifyItem(item.id);
      return item;
    },
    onSuccess: (deleted) => {
      setDeleteTarget(null);
      invalidateAll(deleted.course_id);
      toast.success("Đã xóa thắc mắc.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Không thể xóa mục này.");
    },
  });

  const convertToNoteMutation = useMutation({
    mutationFn: async (entry: ClarifyItemListEntry) => {
      setConvertingNoteId(entry.item.id);
      const repo = await resolveClientRepository();
      const result = await repo.appendClarifyResolutionToChapterNote(entry.item.id);
      return { result, entry };
    },
    onSuccess: ({ entry }) => {
      invalidateAll(entry.item.course_id);
      if (entry.item.chapter_id) {
        queryClient.invalidateQueries({
          queryKey: ["chapter-workspace", entry.item.course_id, entry.item.chapter_id],
        });
      }
      const workspaceHref = `/courses/${entry.item.course_id}/workspace/${entry.item.chapter_id}`;
      toast.success(
        `Đã chuyển lời giải đáp thành Ghi chú trong ${formatChapterTargetLabel(entry.chapter)}!`,
        {
          action: {
            label: "Mở Workspace",
            onClick: () => router.push(workspaceHref),
          },
        }
      );
    },
    onError: (err) => {
      toast.error(
        err instanceof Error
          ? err.message
          : "Không thể chuyển lời giải đáp thành Ghi chú."
      );
    },
    onSettled: () => {
      setConvertingNoteId(null);
    },
  });

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return clarifyEntries;
    return clarifyEntries.filter(({ item, course, chapter, document }) => {
      const haystack = [
        item.title,
        item.detail_markdown ?? "",
        item.resolution_note ?? "",
        course?.name ?? "",
        course?.code ?? "",
        chapter?.title ?? "",
        document?.title ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [clarifyEntries, searchQuery]);

  const counts = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let resolved = 0;
    let urgent = 0;
    for (const { item } of filteredEntries) {
      if (item.status === "open") open += 1;
      else if (item.status === "in_progress") inProgress += 1;
      else if (item.status === "resolved") resolved += 1;
      if (item.priority === "urgent" && item.status !== "resolved") urgent += 1;
    }
    return { open, inProgress, resolved, urgent, total: filteredEntries.length };
  }, [filteredEntries]);

  const hasActiveFilters =
    courseFilter !== "all" ||
    statusFilter !== "all" ||
    priorityFilter !== "all" ||
    searchQuery.trim().length > 0;

  const handleQuickStatusChange = (
    item: ClarifyItem,
    nextStatus: ClarifyStatus
  ) => {
    if (item.status === nextStatus) return;

    if (nextStatus === "resolved" && !item.resolution_note?.trim()) {
      setEditingResolutionId(item.id);
      setResolutionDraft(item.resolution_note ?? "");
    }

    quickUpdateMutation.mutate({
      id: item.id,
      status: nextStatus,
    });
  };

  const handleOpenResolutionEditor = (item: ClarifyItem) => {
    setEditingResolutionId(item.id);
    setResolutionDraft(item.resolution_note ?? "");
  };

  const handleSaveResolution = (item: ClarifyItem) => {
    quickUpdateMutation.mutate(
      {
        id: item.id,
        status: "resolved",
        resolution_note: resolutionDraft.trim() || null,
      },
      {
        onSuccess: () => {
          setEditingResolutionId(null);
        },
      }
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <NoelWreath className="absolute right-3 top-3 hidden h-9 w-9 opacity-90 sm:block" />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:pr-12">
          <div className="space-y-1.5">
            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Thắc mắc
            </h1>
          </div>

          <Button
            type="button"
            className="min-h-[44px] shrink-0"
            onClick={() => {
              setEditingItem(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Thêm thắc mắc
          </Button>
        </div>
      </section>

      {/* Filter Bar */}
      <Card>
        <CardContent className="p-4 sm:p-5">
          <search aria-label="Lọc và tìm kiếm thắc mắc" className="space-y-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              {/* Search input */}
              <div className="relative md:col-span-7">
                <label htmlFor="clarify-search-input" className="sr-only">
                  Tìm kiếm thắc mắc
                </label>
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  id="clarify-search-input"
                  name="q"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                  }}
                  placeholder="Tìm theo câu hỏi, công thức, chương hoặc lời giải đáp..."
                  className="min-h-[44px] pl-10 pr-11"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Xóa từ khóa tìm kiếm"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-1 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Course Filter Dropdown */}
              <div className="md:col-span-5">
                <label htmlFor="clarify-course-filter" className="sr-only">
                  Lọc theo môn học
                </label>
                <Select
                  id="clarify-course-filter"
                  value={courseFilter}
                  onValueChange={setCourseFilter}
                  className="min-h-[44px]"
                  options={[
                    { value: "all", label: "Tất cả môn học" },
                    ...courses.map((c) => ({
                      value: c.id,
                      label: `${c.emoji} ${c.code ? `${c.code} - ` : ""}${c.name}`,
                    })),
                  ]}
                />
              </div>
            </div>

            {/* Status Pills + Priority Pills */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Trạng thái:
                </span>
                <div
                  role="group"
                  aria-label="Lọc theo trạng thái"
                  className="inline-flex flex-wrap items-center gap-0.5 rounded-[10px] border border-border bg-muted/45 p-1"
                >
                  {STATUS_PILLS.map((pill) => {
                    const active = statusFilter === pill.value;
                    return (
                      <button
                        key={pill.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setStatusFilter(pill.value)}
                        className={cn(
                          "inline-flex h-9 items-center rounded-[7px] px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-8",
                          active
                            ? "bg-primary text-primary-foreground shadow-xs"
                            : "text-muted-foreground hover:bg-background/80 hover:text-foreground"
                        )}
                      >
                        {pill.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Ưu tiên:
                </span>
                <div
                  role="group"
                  aria-label="Lọc theo mức độ ưu tiên"
                  className="inline-flex flex-wrap items-center gap-0.5 rounded-[10px] border border-border bg-muted/45 p-1"
                >
                  {PRIORITY_PILLS.map((pill) => {
                    const active = priorityFilter === pill.value;
                    return (
                      <button
                        key={pill.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setPriorityFilter(pill.value)}
                        className={cn(
                          "inline-flex h-9 items-center rounded-[7px] px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-8",
                          active
                            ? pill.value === "urgent"
                              ? "bg-red-600 text-white shadow-xs"
                              : "bg-primary text-primary-foreground shadow-xs"
                            : "text-muted-foreground hover:bg-background/80 hover:text-foreground"
                        )}
                      >
                        {pill.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </search>
        </CardContent>
      </Card>

      {/* Error State */}
      {isError && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5 text-sm text-destructive">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>
                Không thể tải danh sách Thắc mắc:{" "}
                {error instanceof Error ? error.message : "Lỗi không xác định"}
              </span>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="min-h-[44px]"
              onClick={() => refetch()}
            >
              <RefreshCw className="h-4 w-4" />
              Thử lại
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Loading State */}
      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-48 w-full rounded-2xl" />
          <Skeleton className="h-48 w-full rounded-2xl" />
        </div>
      ) : filteredEntries.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 p-10 text-center">
            <Sparkles className="h-10 w-10 text-primary/70" />
            <div className="space-y-1">
              <h2 className="font-heading text-lg font-bold text-foreground">
                {hasActiveFilters
                  ? "Không tìm thấy mục nào khớp bộ lọc"
                  : "Chưa có điểm nghẽn kiến thức nào"}
              </h2>
              <p className="max-w-md text-xs text-muted-foreground">
                {hasActiveFilters
                  ? "Thử đặt lại bộ lọc môn học, trạng thái hoặc từ khóa tìm kiếm."
                  : "Khi đọc giáo trình PDF hoặc học bài, bạn có thể nhấn \"Đẩy vào Làm rõ\" hoặc tạo mới tại đây để theo dõi."}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
                  onClick={() => {
                    setCourseFilter("all");
                    setStatusFilter("all");
                    setPriorityFilter("all");
                    setSearchQuery("");
                  }}
                >
                  Đặt lại bộ lọc
                </Button>
              )}
              <Button
                type="button"
                className="min-h-[44px]"
                onClick={() => {
                  setEditingItem(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Thêm thắc mắc mới
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-4">
          {filteredEntries.map((entry) => {
            const { item, course, chapter, document } = entry;
            const token = getCourseColorToken(course?.color_token);
            const statusInfo = STATUS_DISPLAY[item.status];
            const StatusIcon = statusInfo.icon;
            const deepLink = buildPdfDeepLink(item, document);
            const isItemBusy = quickUpdateMutation.isPending && busyItemId === item.id;
            const isConverting =
              convertToNoteMutation.isPending && convertingNoteId === item.id;
            const isEditingResolution = editingResolutionId === item.id;

            return (
              <li key={item.id}>
                <Card
                  className={cn(
                    "transition-colors",
                    item.priority === "urgent" &&
                      item.status !== "resolved" &&
                      "border-red-200/90 dark:border-red-900/70"
                  )}
                >
                  <CardHeader className="pb-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-2">
                        {/* Badges & Chips Row */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={
                              item.priority === "urgent" ? "destructive" : "secondary"
                            }
                          >
                            {item.priority === "urgent" ? (
                              <>
                                <Flame className="h-3 w-3" />
                                Khẩn cấp
                              </>
                            ) : (
                              "Bình thường"
                            )}
                          </Badge>

                          <Badge variant={statusInfo.badgeVariant}>
                            <StatusIcon className="h-3 w-3" />
                            {statusInfo.label}
                          </Badge>

                          {course && (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                                token.badge
                              )}
                            >
                              {course.emoji} {course.name}
                            </span>
                          )}

                          {chapter && (
                            <Badge variant="outline" className="max-w-full truncate">
                              <BookOpen className="h-3 w-3 shrink-0" />
                              <span className="truncate">{chapter.title}</span>
                            </Badge>
                          )}

                          {document && (
                            <Badge variant="outline" className="max-w-full truncate">
                              <FileText className="h-3 w-3 shrink-0" />
                              <span className="truncate">{document.title}</span>
                            </Badge>
                          )}

                          {item.page_number && (
                            <Badge
                              variant="secondary"
                              className="font-mono tabular-nums"
                            >
                              Trang {item.page_number}
                            </Badge>
                          )}
                        </div>

                        <CardTitle className="text-base leading-snug sm:text-lg">
                          <MarkdownKatexText text={item.title} inline />
                        </CardTitle>

                        <CardDescription className="text-[13px]">
                          Tạo ngày {formatDateVnNumeric(item.created_at.slice(0, 10))}
                          {item.resolved_at &&
                            ` · Đã hiểu ngày ${formatDateVnNumeric(item.resolved_at.slice(0, 10))}`}
                        </CardDescription>
                      </div>

                      {/* Edit & Delete Actions */}
                      <div className="flex shrink-0 items-center gap-1 self-end sm:self-start">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Chỉnh sửa: ${item.title}`}
                          onClick={() => {
                            setEditingItem(item);
                            setFormOpen(true);
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Xóa: ${item.title}`}
                          onClick={() => setDeleteTarget(item)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    {/* Detail Markdown / KaTeX */}
                    {item.detail_markdown && (
                      <div className="rounded-xl border border-border/80 bg-background/60 p-3.5 text-sm leading-relaxed text-foreground">
                        <MarkdownKatexText text={item.detail_markdown} />
                      </div>
                    )}

                    {/* Snapshot Preview */}
                    {item.snapshot_drive_file_id && (
                      <div>
                        <ClarifySnapshotPreview
                          snapshotId={item.snapshot_drive_file_id}
                          alt={`Ảnh cắt từ ${document?.title ?? "tài liệu"}`}
                        />
                      </div>
                    )}

                    {/* Quick Status Switcher + Deep-Link Row */}
                    <div className="flex flex-col gap-2.5 border-t border-border/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
                      <div
                        role="group"
                        aria-label={`Đổi nhanh trạng thái cho ${item.title}`}
                        className="flex flex-wrap items-center gap-1.5"
                      >
                        {(["open", "in_progress", "resolved"] as ClarifyStatus[]).map(
                          (st) => {
                            const active = item.status === st;
                            const label = STATUS_DISPLAY[st].label;
                            return (
                              <button
                                key={st}
                                type="button"
                                disabled={isItemBusy}
                                aria-pressed={active}
                                onClick={() => handleQuickStatusChange(item, st)}
                                className={cn(
                                  "inline-flex min-h-[44px] items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                                  active
                                    ? st === "resolved"
                                      ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                                      : st === "in_progress"
                                        ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                                        : "border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
                                    : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                                )}
                              >
                                {active && <Check className="h-3.5 w-3.5" />}
                                {label}
                              </button>
                            );
                          }
                        )}
                      </div>

                      <Link
                        href={deepLink.href}
                        className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-primary shadow-sm transition-colors hover:bg-muted"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        {deepLink.label}
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>

                    {/* Resolution Note Section (when resolved or currently editing) */}
                    {(item.status === "resolved" || isEditingResolution) && (
                      <div className="space-y-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-heading text-xs font-bold text-emerald-800 dark:text-emerald-200">
                            <CheckCircle2 className="h-4 w-4" />
                            Lời giải đáp sau khi đã thông
                          </span>
                          {!isEditingResolution && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="min-h-[44px] text-xs"
                              onClick={() => handleOpenResolutionEditor(item)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              {item.resolution_note ? "Sửa lời giải đáp" : "Viết lời giải đáp"}
                            </Button>
                          )}
                        </div>

                        {isEditingResolution ? (
                          <div className="space-y-2.5">
                            <Textarea
                              aria-label="Nội dung lời giải đáp"
                              rows={3}
                              value={resolutionDraft}
                              onChange={(e) => setResolutionDraft(e.target.value)}
                              placeholder="Tóm tắt giải đáp của giảng viên hoặc cách ghi nhớ nhanh..."
                            />
                            <div className="flex flex-wrap justify-end gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                className="min-h-[44px]"
                                disabled={isItemBusy}
                                onClick={() => setEditingResolutionId(null)}
                              >
                                Hủy
                              </Button>
                              <Button
                                type="button"
                                className="min-h-[44px]"
                                disabled={isItemBusy}
                                onClick={() => handleSaveResolution(item)}
                              >
                                {isItemBusy && (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                )}
                                Lưu lời giải đáp
                              </Button>
                            </div>
                          </div>
                        ) : item.resolution_note ? (
                          <div className="text-sm leading-relaxed text-foreground">
                            <MarkdownKatexText text={item.resolution_note} />
                          </div>
                        ) : (
                          <p className="text-xs italic text-muted-foreground">
                            Chưa có lời giải đáp. Nhấn &ldquo;Viết lời giải đáp&rdquo; để lưu lại kiến thức trước khi chuyển thành Ghi chú chương.
                          </p>
                        )}

                        {/* 1-tap Convert Resolution to Chapter Note */}
                        {item.status === "resolved" && item.chapter_id && (
                          <div className="pt-1">
                            <Button
                              type="button"
                              className="h-auto min-h-[44px] w-full whitespace-normal py-2.5 text-left sm:w-auto sm:text-center"
                              disabled={isConverting}
                              onClick={() => convertToNoteMutation.mutate(entry)}
                            >
                              {isConverting ? (
                                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                              ) : (
                                <StickyNote className="h-4 w-4 shrink-0" />
                              )}
                              Lưu vào Ghi chú {formatChapterTargetLabel(chapter)}
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {/* Create / Edit Clarify Modal */}
      <ClarifyFormModal
        open={formOpen}
        onOpenChange={setFormOpen}
        courses={courses}
        initialItem={editingItem}
        defaultCourseId={courseFilter}
        onSubmit={async (values) => {
          await saveClarifyMutation.mutateAsync({
            id: editingItem?.id,
            values,
          });
        }}
      />

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) {
            setDeleteTarget(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Xóa thắc mắc?
            </DialogTitle>
            <DialogDescription>
              Bạn sắp xóa{" "}
              <strong className="text-foreground">{deleteTarget?.title}</strong>. Hành
              động này không thể hoàn tác.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              autoFocus
              className="min-h-[44px]"
              disabled={deleteMutation.isPending}
              onClick={() => setDeleteTarget(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-[44px]"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (deleteTarget) {
                  deleteMutation.mutate(deleteTarget);
                }
              }}
            >
              {deleteMutation.isPending ? "Đang xóa..." : "Xác nhận xóa"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function ClarifyTrackerPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-24 w-full animate-pulse rounded-2xl bg-muted" />
          <div className="h-64 w-full animate-pulse rounded-2xl bg-muted" />
        </div>
      }
    >
      <ClarifyTrackerInner />
    </Suspense>
  );
}
