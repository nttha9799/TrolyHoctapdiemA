"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Clock,
  ExternalLink,
  HelpCircle,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ClarifySnapshotPreview } from "@/components/academic/ClarifySnapshotPreview";
import { useMascot } from "@/components/mascot/MascotContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  StudyDocument,
} from "@/types/database";

export interface WorkspaceClarifyPanelProps {
  courseId: string;
  scopedChapterId: string | null;
  isGeneralWorkspace: boolean;
  chapters: Chapter[];
  documents: StudyDocument[];
  activeDocumentId: string | null;
  currentPdfPage: number;
  entries: ClarifyItemListEntry[];
  onMutated: () => Promise<void> | void;
  onJumpToDocumentPage: (docId: string, page: number) => void;
  className?: string;
}

type StatusFilter = "all" | "unresolved" | "resolved";

const STATUS_META: Record<
  ClarifyStatus,
  {
    label: string;
    variant: "destructive" | "warning" | "success";
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  open: {
    label: "Chưa hiểu",
    variant: "destructive",
    icon: HelpCircle,
  },
  in_progress: {
    label: "Đang tra cứu",
    variant: "warning",
    icon: Clock,
  },
  resolved: {
    label: "Đã thông",
    variant: "success",
    icon: CheckCircle2,
  },
};

export function WorkspaceClarifyPanel({
  courseId,
  scopedChapterId,
  isGeneralWorkspace,
  chapters,
  documents,
  activeDocumentId,
  currentPdfPage,
  entries,
  onMutated,
  onJumpToDocumentPage,
  className,
}: WorkspaceClarifyPanelProps) {
  const { awardAction } = useMascot();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [showAllInCourse, setShowAllInCourse] = useState(false);

  // Quick-add form state
  const [addingOpen, setAddingOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftDetail, setDraftDetail] = useState("");
  const [draftPriority, setDraftPriority] = useState<ClarifyPriority>("normal");
  const [savingNew, setSavingNew] = useState(false);

  // Row interaction state
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [resolutionDraft, setResolutionDraft] = useState("");

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === activeDocumentId) ?? null,
    [documents, activeDocumentId]
  );

  const chapterTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    chapters.forEach((ch, idx) => {
      map.set(ch.id, `Chương ${idx + 1}: ${ch.title}`);
    });
    return map;
  }, [chapters]);

  const scopedEntries = useMemo(() => {
    const base =
      isGeneralWorkspace || showAllInCourse
        ? entries
        : entries.filter((e) => e.item.chapter_id === scopedChapterId);

    const filtered = base.filter((e) => {
      if (statusFilter === "unresolved") return e.item.status !== "resolved";
      if (statusFilter === "resolved") return e.item.status === "resolved";
      return true;
    });

    return filtered.slice().sort((a, b) => {
      if (a.item.status === "resolved" && b.item.status !== "resolved") return 1;
      if (a.item.status !== "resolved" && b.item.status === "resolved") return -1;
      if (a.item.priority !== b.item.priority) {
        return a.item.priority === "urgent" ? -1 : 1;
      }
      return b.item.created_at.localeCompare(a.item.created_at);
    });
  }, [entries, isGeneralWorkspace, showAllInCourse, scopedChapterId, statusFilter]);

  const openCountInScope = useMemo(() => {
    const base =
      isGeneralWorkspace || showAllInCourse
        ? entries
        : entries.filter((e) => e.item.chapter_id === scopedChapterId);
    return base.filter((e) => e.item.status !== "resolved").length;
  }, [entries, isGeneralWorkspace, showAllInCourse, scopedChapterId]);

  const handleCreateQuickClarify = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanTitle = draftTitle.trim();
    if (!cleanTitle || savingNew) return;

    setSavingNew(true);
    try {
      const repo = await resolveClientRepository();
      await repo.createClarifyItem({
        course_id: courseId,
        chapter_id: scopedChapterId,
        document_id: activeDocumentId || null,
        page_number:
          activeDoc?.file_type === "pdf" && currentPdfPage >= 1
            ? currentPdfPage
            : null,
        title: cleanTitle,
        detail_markdown: draftDetail.trim() || null,
        priority: draftPriority,
      });
      setDraftTitle("");
      setDraftDetail("");
      setDraftPriority("normal");
      setAddingOpen(false);
      toast.success("Đã thêm thắc mắc mới!");
      await onMutated();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể thêm thắc mắc."
      );
    } finally {
      setSavingNew(false);
    }
  };

  const handleStatusChange = async (
    item: ClarifyItem,
    nextStatus: ClarifyStatus
  ) => {
    if (item.status === nextStatus || busyItemId) return;
    setBusyItemId(item.id);
    try {
      const repo = await resolveClientRepository();
      const updated = await repo.updateClarifyItem(item.id, { status: nextStatus });
      if (nextStatus === "resolved") {
        toast.success("Đã đánh dấu Đã thông!");
        void awardAction(
          { actionType: "clarify_resolved", entityId: updated.id },
          {
            createdAt: updated.created_at,
            resolutionNote: updated.resolution_note,
          }
        );
      } else {
        toast.success(
          nextStatus === "in_progress"
            ? "Đã chuyển sang Đang tra cứu."
            : "Đã chuyển sang Chưa hiểu."
        );
      }
      await onMutated();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể cập nhật trạng thái."
      );
    } finally {
      setBusyItemId(null);
    }
  };

  const handleSaveResolution = async (item: ClarifyItem) => {
    if (busyItemId) return;
    setBusyItemId(item.id);
    try {
      const repo = await resolveClientRepository();
      await repo.updateClarifyItem(item.id, {
        resolution_note: resolutionDraft.trim() || null,
      });
      setEditingNoteId(null);
      toast.success("Đã lưu lời giải đáp.");
      await onMutated();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể lưu lời giải đáp."
      );
    } finally {
      setBusyItemId(null);
    }
  };

  const handleDelete = async (item: ClarifyItem) => {
    if (busyItemId) return;
    setBusyItemId(item.id);
    try {
      const repo = await resolveClientRepository();
      await repo.deleteClarifyItem(item.id);
      toast.success("Đã xóa thắc mắc.");
      await onMutated();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể xóa thắc mắc."
      );
    } finally {
      setBusyItemId(null);
    }
  };

  return (
    <div className={cn("flex h-full min-h-0 flex-col gap-2.5", className)}>
      {/* Compact Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card p-2.5 shadow-xs">
        <div
          role="group"
          aria-label="Lọc trạng thái thắc mắc"
          className="inline-flex flex-wrap items-center gap-1 rounded-[10px] border border-border bg-muted/45 p-0.5"
        >
          {(
            [
              { value: "all", label: "Tất cả" },
              { value: "unresolved", label: `Chưa xong (${openCountInScope})` },
              { value: "resolved", label: "Đã thông" },
            ] as Array<{ value: StatusFilter; label: string }>
          ).map((pill) => {
            const active = statusFilter === pill.value;
            return (
              <button
                key={pill.value}
                type="button"
                onClick={() => setStatusFilter(pill.value)}
                aria-pressed={active}
                className={cn(
                  "inline-flex h-7 items-center rounded-[7px] px-2 text-xs font-semibold transition-colors",
                  active
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          {!isGeneralWorkspace && entries.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant={showAllInCourse ? "secondary" : "outline"}
              onClick={() => setShowAllInCourse((prev) => !prev)}
              className="h-8 px-2.5 text-xs"
              title="Hiện cả thắc mắc từ các chương khác hoặc dùng chung"
            >
              {showAllInCourse ? "Chỉ chương này" : `Cả môn (${entries.length})`}
            </Button>
          )}

          <Button
            type="button"
            size="sm"
            variant={addingOpen ? "secondary" : "default"}
            onClick={() => setAddingOpen((prev) => !prev)}
            className="h-8 px-2.5 text-xs"
          >
            {addingOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {addingOpen ? "Đóng" : "Thêm"}
          </Button>

          <Link
            href={`/courses/${encodeURIComponent(courseId)}?tab=clarify`}
            title="Xem tất cả thắc mắc của môn"
            aria-label="Xem tất cả thắc mắc của môn"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:border-primary/45 hover:text-foreground"
          >
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* Inline Quick-Add Form */}
      {addingOpen && (
        <form
          onSubmit={handleCreateQuickClarify}
          className="space-y-2.5 rounded-2xl border border-primary/35 bg-card p-3 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-foreground">
            <span>Thêm thắc mắc mới</span>
            {activeDoc && (
              <span className="truncate text-xs font-normal text-muted-foreground">
                Gắn với {activeDoc.title}
                {activeDoc.file_type === "pdf" ? ` · Tr. ${currentPdfPage}` : ""}
              </span>
            )}
          </div>

          <Input
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            placeholder="Nội dung thắc mắc hoặc câu muốn hỏi lại..."
            required
            className="h-9 text-xs"
          />

          <Textarea
            value={draftDetail}
            onChange={(e) => setDraftDetail(e.target.value)}
            placeholder="Ghi chú thêm (không bắt buộc)..."
            rows={2}
            className="min-h-[60px] text-xs"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => setDraftPriority("normal")}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors",
                  draftPriority === "normal"
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:text-foreground"
                )}
              >
                Bình thường
              </button>
              <button
                type="button"
                onClick={() => setDraftPriority("urgent")}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors",
                  draftPriority === "urgent"
                    ? "border-destructive bg-destructive/10 text-destructive"
                    : "border-border text-muted-foreground hover:text-foreground"
                )}
              >
                Khẩn cấp
              </button>
            </div>

            <Button type="submit" size="sm" disabled={savingNew || !draftTitle.trim()} className="h-8 text-xs">
              {savingNew && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Lưu thắc mắc
            </Button>
          </div>
        </form>
      )}

      {/* List */}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
        {scopedEntries.length === 0 ? (
          <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-card/60 p-6 text-center">
            <HelpCircle className="h-8 w-8 text-muted-foreground/70" />
            <p className="text-sm font-semibold text-foreground">
              {statusFilter === "all"
                ? isGeneralWorkspace || showAllInCourse
                  ? "Chưa có thắc mắc nào trong môn này"
                  : "Chương này chưa có thắc mắc nào"
                : "Không có thắc mắc phù hợp bộ lọc"}
            </p>
            <p className="max-w-xs text-xs text-muted-foreground">
              Bấm <strong>+ Thêm</strong> ở trên hoặc Highlight / Cắt ảnh trên PDF rồi chọn{" "}
              <strong>Đẩy vào Thắc mắc</strong>.
            </p>
          </div>
        ) : (
          scopedEntries.map(({ item, document }) => {
            const statusCfg = STATUS_META[item.status];
            const StatusIcon = statusCfg.icon;
            const isBusy = busyItemId === item.id;
            const isEditingNote = editingNoteId === item.id;
            const chapterLabel = item.chapter_id
              ? chapterTitleMap.get(item.chapter_id) ?? "Chương học"
              : "Dùng chung";

            return (
              <article
                key={item.id}
                className="space-y-2 rounded-2xl border border-border bg-card p-3 shadow-xs transition-colors hover:border-primary/35"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={statusCfg.variant} className="gap-1 text-xs">
                      <StatusIcon className="h-3 w-3" />
                      {statusCfg.label}
                    </Badge>
                    {item.priority === "urgent" && (
                      <Badge variant="destructive" className="text-xs">
                        Khẩn cấp
                      </Badge>
                    )}
                    {(isGeneralWorkspace || showAllInCourse) && (
                      <Badge variant="secondary" className="max-w-[160px] truncate text-xs">
                        {chapterLabel}
                      </Badge>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDelete(item)}
                    aria-label="Xóa thắc mắc"
                    title="Xóa thắc mắc"
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <h3 className="text-sm font-bold leading-snug text-foreground">
                  {item.title}
                </h3>

                {item.detail_markdown && (
                  <p className="whitespace-pre-line rounded-xl bg-muted/45 px-2.5 py-2 text-xs text-muted-foreground">
                    {item.detail_markdown}
                  </p>
                )}

                {item.snapshot_drive_file_id && (
                  <div className="max-w-[220px]">
                    <ClarifySnapshotPreview
                      snapshotId={item.snapshot_drive_file_id}
                      alt={item.title}
                    />
                  </div>
                )}

                {item.document_id && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onJumpToDocumentPage(
                          item.document_id!,
                          item.page_number && item.page_number > 0
                            ? item.page_number
                            : 1
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/8 px-2 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/15"
                    >
                      <BookOpen className="h-3 w-3" />
                      {document?.title ? document.title : "Tài liệu gốc"}
                      {item.page_number ? ` · Tr. ${item.page_number}` : ""}
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                )}

                {item.resolution_note && !isEditingNote && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/8 px-2.5 py-2 text-xs text-foreground">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                      Lời giải đáp:{" "}
                    </span>
                    <span className="whitespace-pre-line">{item.resolution_note}</span>
                  </div>
                )}

                {isEditingNote && (
                  <div className="space-y-1.5 rounded-xl border border-border bg-muted/30 p-2">
                    <Textarea
                      value={resolutionDraft}
                      onChange={(e) => setResolutionDraft(e.target.value)}
                      placeholder="Nhập lời giải đáp hoặc kiến thức đã thông..."
                      rows={2}
                      className="min-h-[60px] text-xs"
                    />
                    <div className="flex justify-end gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => setEditingNoteId(null)}
                      >
                        Hủy
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        className="h-7 px-2.5 text-xs"
                        onClick={() => void handleSaveResolution(item)}
                      >
                        {isBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                        Lưu
                      </Button>
                    </div>
                  </div>
                )}

                {/* Quick Status Switcher + Note Button */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/60 pt-2">
                  <div className="inline-flex flex-wrap items-center gap-1">
                    {(["open", "in_progress", "resolved"] as ClarifyStatus[]).map((st) => {
                      const active = item.status === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          disabled={isBusy || active}
                          onClick={() => void handleStatusChange(item, st)}
                          className={cn(
                            "rounded-lg border px-2 py-1 text-xs font-semibold transition-colors disabled:cursor-default",
                            active
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-background text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {STATUS_META[st].label}
                        </button>
                      );
                    })}
                  </div>

                  {!isEditingNote && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNoteId(item.id);
                        setResolutionDraft(item.resolution_note ?? "");
                      }}
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      {item.resolution_note ? "Sửa giải đáp" : "+ Giải đáp"}
                    </button>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
