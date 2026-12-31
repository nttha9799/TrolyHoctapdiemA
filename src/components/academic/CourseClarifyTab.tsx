"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  HelpCircle,
  Loader2,
  Pencil,
  Plus,
  Search,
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
import { MarkdownKatexText } from "@/components/academic/MarkdownKatexText";
import { useMascot } from "@/components/mascot/MascotContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { cn } from "@/lib/utils";
import type {
  Chapter,
  ClarifyItem,
  ClarifyPriority,
  ClarifyStatus,
  Course,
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

const STATUS_DISPLAY: Record<
  ClarifyStatus,
  {
    label: string;
    badgeVariant: "destructive" | "warning" | "success";
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  open: { label: "Chưa hiểu", badgeVariant: "destructive", icon: HelpCircle },
  in_progress: { label: "Đang tra cứu", badgeVariant: "warning", icon: Clock },
  resolved: { label: "Đã thông", badgeVariant: "success", icon: CheckCircle2 },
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
      label: "Mở Workspace Chương",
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
    href: `/courses/${item.course_id}/workspace/general`,
    label: "Mở Workspace",
  };
}

function formatChapterLabel(chapter: Chapter | null): string {
  if (!chapter) return "Chung cả môn";
  const trimmed = chapter.title.trim();
  if (/^chương\b/i.test(trimmed)) return trimmed;
  return `Chương ${chapter.order_index + 1}: ${trimmed}`;
}

export interface CourseClarifyTabProps {
  course: Course;
  chapters: Chapter[];
  documents: StudyDocument[];
  onMutated: () => void;
}

export function CourseClarifyTab({
  course,
  chapters,
  onMutated,
}: CourseClarifyTabProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { awardAction } = useMascot();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [priorityFilter] = useState<PriorityFilter>("all");
  const [chapterFilter, setChapterFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ClarifyItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ClarifyItem | null>(null);
  const [editingResolutionId, setEditingResolutionId] = useState<string | null>(null);
  const [resolutionDraft, setResolutionDraft] = useState<string>("");
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [convertingNoteId, setConvertingNoteId] = useState<string | null>(null);

  const {
    data: clarifyEntries = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<ClarifyItemListEntry[]>({
    queryKey: ["course-clarify-items", course.id, statusFilter, priorityFilter],
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.listClarifyItems({
        courseId: course.id,
        status: statusFilter,
        priority: priorityFilter,
      });
    },
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["course-clarify-items", course.id] });
    queryClient.invalidateQueries({ queryKey: ["course-hub", course.id] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    queryClient.invalidateQueries({ queryKey: ["tomorrow-prep-checklists"] });
    onMutated();
  };

  const saveMutation = useMutation({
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
        course_id: course.id,
        chapter_id: vars.values.chapter_id,
        document_id: vars.values.document_id,
        page_number: vars.values.page_number,
        title: vars.values.title,
        detail_markdown: vars.values.detail_markdown,
        priority: vars.values.priority,
      });
    },
    onSuccess: (saved, vars) => {
      invalidateAll();
      toast.success(vars.id ? "Đã cập nhật thắc mắc." : "Đã thêm thắc mắc mới.");
      if (saved.status === "resolved") {
        void awardAction(
          { actionType: "clarify_resolved", entityId: saved.id },
          { createdAt: saved.created_at, resolutionNote: saved.resolution_note }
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
      invalidateAll();
      if (vars.status === "resolved") toast.success("Đã đánh dấu Đã thông!");
      else if (vars.status === "in_progress") toast.success("Đã chuyển sang Đang tra cứu.");
      else if (vars.status === "open") toast.success("Đã mở lại trạng thái Chưa hiểu.");
      else toast.success("Đã lưu lời giải đáp.");

      if (vars.status === "resolved" || updated.status === "resolved") {
        void awardAction(
          { actionType: "clarify_resolved", entityId: updated.id },
          { createdAt: updated.created_at, resolutionNote: updated.resolution_note }
        );
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Không thể cập nhật trạng thái.");
    },
    onSettled: () => setBusyItemId(null),
  });

  const deleteMutation = useMutation({
    mutationFn: async (item: ClarifyItem) => {
      const repo = await resolveClientRepository();
      await repo.deleteClarifyItem(item.id);
      return item;
    },
    onSuccess: () => {
      setDeleteTarget(null);
      invalidateAll();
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
      invalidateAll();
      const workspaceHref = `/courses/${entry.item.course_id}/workspace/${entry.item.chapter_id}?tab=note`;
      toast.success(
        `Đã chuyển lời giải đáp vào ghi chú ${formatChapterLabel(entry.chapter)}!`,
        {
          action: {
            label: "Mở Ghi chú",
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
    onSettled: () => setConvertingNoteId(null),
  });

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clarifyEntries.filter(({ item, chapter, document }) => {
      if (chapterFilter === "none" && item.chapter_id !== null) return false;
      if (chapterFilter !== "all" && chapterFilter !== "none" && item.chapter_id !== chapterFilter) {
        return false;
      }
      if (!q) return true;
      return [
        item.title,
        item.detail_markdown ?? "",
        item.resolution_note ?? "",
        chapter?.title ?? "",
        document?.title ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [clarifyEntries, chapterFilter, searchQuery]);

  const handleQuickStatusChange = (item: ClarifyItem, nextStatus: ClarifyStatus) => {
    if (item.status === nextStatus) return;
    if (nextStatus === "resolved" && !item.resolution_note?.trim()) {
      setEditingResolutionId(item.id);
      setResolutionDraft(item.resolution_note ?? "");
    }
    quickUpdateMutation.mutate({ id: item.id, status: nextStatus });
  };

  return (
    <div className="space-y-4">
      {/* Compact 1-row toolbar */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-3 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label="Lọc theo trạng thái thắc mắc"
            className="inline-flex flex-wrap items-center gap-0.5 rounded-xl border border-border bg-muted/45 p-1"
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
                    "inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-semibold transition-colors",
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

          {chapters.length > 0 && (
            <div className="w-full sm:w-52">
              <Select
                aria-label="Lọc thắc mắc theo chương"
                value={chapterFilter}
                onValueChange={setChapterFilter}
                className="h-9 min-h-[36px] text-xs"
                options={[
                  { value: "all", label: "Tất cả chương" },
                  { value: "none", label: "Chung cả môn" },
                  ...chapters.map((ch, idx) => ({
                    value: ch.id,
                    label: /^chương\s+\d+/i.test(ch.title.trim())
                      ? ch.title.trim()
                      : `Chương ${idx + 1}: ${ch.title}`,
                  })),
                ]}
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm thắc mắc..."
              aria-label="Tìm kiếm thắc mắc"
              className="h-9 rounded-xl pl-9 pr-8 text-xs"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Xóa từ khóa"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <Button
            type="button"
            size="sm"
            onClick={() => {
              setEditingItem(null);
              setFormOpen(true);
            }}
            className="h-9 min-h-[36px] shrink-0"
          >
            <Plus className="h-4 w-4" />
            Thêm thắc mắc
          </Button>
        </div>
      </div>

      {/* Items List */}
      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
      ) : isError ? (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
            <p className="text-sm font-medium text-destructive">
              Không thể tải danh sách thắc mắc.
            </p>
            <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
              Thử lại
            </Button>
          </CardContent>
        </Card>
      ) : filteredEntries.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <HelpCircle className="h-10 w-10 text-muted-foreground" />
            <p className="text-sm font-semibold text-foreground">
              {statusFilter === "all" && chapterFilter === "all" && !searchQuery.trim()
                ? "Chưa có thắc mắc nào trong môn học này"
                : "Không có thắc mắc nào khớp bộ lọc"}
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditingItem(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Thêm thắc mắc đầu tiên
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredEntries.map((entry) => {
            const { item, chapter, document } = entry;
            const statusMeta = STATUS_DISPLAY[item.status];
            const StatusIcon = statusMeta.icon;
            const pdfLink = buildPdfDeepLink(item, document);
            const isBusy = busyItemId === item.id;
            const isEditingRes = editingResolutionId === item.id;
            const isConverting = convertingNoteId === item.id;

            return (
              <Card key={item.id} className="overflow-hidden">
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={statusMeta.badgeVariant} className="gap-1">
                        <StatusIcon className="h-3.5 w-3.5" />
                        {statusMeta.label}
                      </Badge>
                      {item.priority === "urgent" && item.status !== "resolved" && (
                        <Badge variant="destructive">Khẩn cấp</Badge>
                      )}
                      <Badge variant="outline">{formatChapterLabel(chapter)}</Badge>
                      {item.page_number && (
                        <Badge variant="secondary" className="font-mono text-xs tabular-nums">
                          Trang {item.page_number}
                        </Badge>
                      )}
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {formatDateVnNumeric(item.created_at.slice(0, 10))}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Sửa thắc mắc ${item.title}`}
                        onClick={() => {
                          setEditingItem(item);
                          setFormOpen(true);
                        }}
                        className="h-8 w-8"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Xóa thắc mắc ${item.title}`}
                        onClick={() => setDeleteTarget(item)}
                        className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="font-heading text-base font-bold text-foreground">
                      <MarkdownKatexText text={item.title} inline />
                    </h3>
                    {item.detail_markdown && (
                      <div className="text-sm text-muted-foreground">
                        <MarkdownKatexText text={item.detail_markdown} />
                      </div>
                    )}
                    {item.snapshot_drive_file_id && (
                      <ClarifySnapshotPreview
                        snapshotId={item.snapshot_drive_file_id}
                        alt={item.title}
                      />
                    )}
                  </div>

                  {/* Resolution Note Box / Inline Editor */}
                  {isEditingRes ? (
                    <div className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
                      <Textarea
                        value={resolutionDraft}
                        onChange={(e) => setResolutionDraft(e.target.value)}
                        rows={3}
                        placeholder="Ghi lại lời giải đáp từ giảng viên hoặc tài liệu..."
                      />
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingResolutionId(null)}
                        >
                          Hủy
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={isBusy}
                          onClick={() =>
                            quickUpdateMutation.mutate(
                              {
                                id: item.id,
                                status: "resolved",
                                resolution_note: resolutionDraft.trim() || null,
                              },
                              { onSuccess: () => setEditingResolutionId(null) }
                            )
                          }
                        >
                          {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          Lưu lời giải &amp; Đã thông
                        </Button>
                      </div>
                    </div>
                  ) : item.resolution_note ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                      <p className="mb-1 text-xs font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                        Lời giải đáp
                      </p>
                      <div className="text-sm text-emerald-950 dark:text-emerald-100">
                        <MarkdownKatexText text={item.resolution_note} />
                      </div>
                    </div>
                  ) : null}

                  {/* Action Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(["open", "in_progress", "resolved"] as ClarifyStatus[]).map((st) => {
                        const active = item.status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleQuickStatusChange(item, st)}
                            className={cn(
                              "inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors",
                              active
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-border bg-background text-muted-foreground hover:text-foreground"
                            )}
                          >
                            {active && <Check className="h-3 w-3" />}
                            {STATUS_DISPLAY[st].label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {!isEditingRes && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingResolutionId(item.id);
                            setResolutionDraft(item.resolution_note ?? "");
                          }}
                          className="h-8 text-xs"
                        >
                          {item.resolution_note ? "Sửa lời giải" : "Ghi lời giải"}
                        </Button>
                      )}
                      {item.status === "resolved" && item.chapter_id && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={isConverting}
                          onClick={() => convertToNoteMutation.mutate(entry)}
                          className="h-8 text-xs"
                        >
                          {isConverting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <StickyNote className="h-3.5 w-3.5" />
                          )}
                          Chuyển vào Ghi chú
                        </Button>
                      )}
                      <Link
                        href={pdfLink.href}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-foreground hover:border-primary/40 hover:bg-muted"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        {pdfLink.label}
                      </Link>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <ClarifyFormModal
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditingItem(null);
        }}
        courses={[course]}
        defaultCourseId={course.id}
        initialItem={editingItem}
        onSubmit={async (values) => {
          await saveMutation.mutateAsync({ id: editingItem?.id, values });
        }}
      />

      {/* Delete Confirm Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setDeleteTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-5 w-5" />
              Xóa thắc mắc?
            </DialogTitle>
            <DialogDescription>
              Bạn sắp xóa{" "}
              <strong className="text-foreground">{deleteTarget?.title}</strong>. Hành động này không thể hoàn tác.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deleteMutation.isPending}
              onClick={() => setDeleteTarget(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
            >
              {deleteMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Xác nhận xóa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
