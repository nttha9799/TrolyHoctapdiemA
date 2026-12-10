"use client";

import React, { useEffect, useState } from "react";
import { Loader2, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { resolveClientRepository } from "@/lib/data/repository";
import { deleteCachedPdf } from "@/lib/db/dexie";
import {
  getDocumentTypeMeta,
  type GroupedCourseDocument,
} from "@/lib/documents";
import type { StudyDocument } from "@/types/database";

export type DeleteDocumentScope = "all" | "primary" | "companions";

function isCloudDriveDocument(doc: StudyDocument): boolean {
  return Boolean(
    doc.drive_file_id &&
      !doc.drive_file_id.startsWith("/") &&
      !doc.drive_file_id.startsWith("demo-")
  );
}

/**
 * Soft-deletes study documents: moves Google Drive file to Trash (recoverable 30 days)
 * and marks `deleted_at` in the repository while keeping Dexie cache for instant restore.
 */
export async function deleteStudyDocuments(targets: StudyDocument[]): Promise<string[]> {
  if (targets.length === 0) return [];
  const repo = await resolveClientRepository();
  const trashedIds: string[] = [];

  for (const doc of targets) {
    if (repo.mode === "supabase" && isCloudDriveDocument(doc)) {
      await fetch(`/api/drive/file/${encodeURIComponent(doc.drive_file_id)}`, {
        method: "DELETE",
      }).catch(() => undefined);
    }

    await repo.softDeleteDocument(doc.id);
    trashedIds.push(doc.id);
  }

  return trashedIds;
}

/**
 * Restores soft-deleted study documents back into the course library and
 * un-trashes their backing file from Google Drive Trash when applicable.
 */
export async function restoreStudyDocuments(targets: StudyDocument[]): Promise<string[]> {
  if (targets.length === 0) return [];
  const repo = await resolveClientRepository();
  const restoredIds: string[] = [];

  for (const doc of targets) {
    if (repo.mode === "supabase" && isCloudDriveDocument(doc)) {
      await fetch(`/api/drive/file/${encodeURIComponent(doc.drive_file_id)}`, {
        method: "PATCH",
      }).catch(() => undefined);
    }

    await repo.restoreDocument(doc.id);
    restoredIds.push(doc.id);
  }

  return restoredIds;
}

/**
 * Permanently removes soft-deleted documents from THA and local Dexie cache
 * (Option 2A: keeps the Google Drive file in Drive Trash for 30-day safety).
 */
export async function permanentlyDeleteStudyDocuments(
  targets: StudyDocument[]
): Promise<string[]> {
  if (targets.length === 0) return [];
  const repo = await resolveClientRepository();
  const removedIds: string[] = [];

  for (const doc of targets) {
    await repo.deleteDocument(doc.id);
    await deleteCachedPdf(doc.id);
    removedIds.push(doc.id);
  }

  return removedIds;
}

export interface DeleteDocumentDialogProps {
  group: GroupedCourseDocument | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isCloudMode?: boolean;
  defaultScope?: DeleteDocumentScope;
  onDeleted: (deletedIds: string[]) => void;
}

export function DeleteDocumentDialog({
  group,
  open,
  onOpenChange,
  isCloudMode = false,
  defaultScope = "all",
  onDeleted,
}: DeleteDocumentDialogProps) {
  const [scope, setScope] = useState<DeleteDocumentScope>(defaultScope);
  const [deleting, setDeleting] = useState(false);

  const hasCompanions = Boolean(group && group.companions.length > 0);
  const primaryMeta = group ? getDocumentTypeMeta(group.primary.file_type) : null;

  useEffect(() => {
    if (open) {
      setScope(hasCompanions ? defaultScope : "all");
    }
  }, [open, group?.key, defaultScope, hasCompanions]);

  const resolveTargetDocs = (): StudyDocument[] => {
    if (!group) return [];
    if (!hasCompanions || scope === "all") {
      return [group.primary, ...group.companions];
    }
    if (scope === "primary") {
      return [group.primary];
    }
    return group.companions;
  };

  const handleConfirmDelete = async () => {
    if (!group || deleting) return;
    const targets = resolveTargetDocs();
    if (targets.length === 0) return;

    setDeleting(true);
    try {
      const deletedIds = await deleteStudyDocuments(targets);

      toast.success(
        targets.length > 1
          ? `Đã chuyển ${targets.length} tệp thuộc "${group.primary.title}" vào Thùng rác.`
          : `Đã chuyển "${targets[0].title}" vào Thùng rác.`
      );
      onOpenChange(false);
      onDeleted(deletedIds);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể chuyển tài liệu vào thùng rác."
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="h-5 w-5" />
            Chuyển vào Thùng rác
          </DialogTitle>
          <DialogDescription>
            {group
              ? `Tài liệu "${group.primary.title}" sẽ được chuyển vào Thùng rác. Bạn có thể khôi phục lại bất cứ lúc nào.`
              : "Chọn tệp muốn chuyển vào thùng rác."}
          </DialogDescription>
        </DialogHeader>

        {group && (
          <div className="mt-4 space-y-3">
            {isCloudMode && (
              <p className="flex items-start gap-2 rounded-xl border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                <RotateCcw className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                <span>
                  File trên Google Drive sẽ chuyển vào <strong>Thùng rác Google Drive</strong> (giữ 30
                  ngày) và tự động khôi phục về thư mục cũ nếu bạn lấy lại từ THA.
                </span>
              </p>
            )}

            {hasCompanions && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-foreground">
                  Tài liệu này đang gộp {1 + group.companions.length} phiên bản:
                </p>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-card p-3 text-xs hover:bg-muted/40">
                  <input
                    type="radio"
                    name="delete-scope"
                    checked={scope === "all"}
                    onChange={() => setScope("all")}
                    className="mt-0.5 accent-primary"
                  />
                  <div className="space-y-1">
                    <span className="font-semibold text-foreground">
                      Xóa cả cặp ({1 + group.companions.length} tệp)
                    </span>
                    <div className="flex flex-wrap gap-1">
                      <Badge variant="outline" className="text-[12px]">
                        {primaryMeta?.shortLabel}
                      </Badge>
                      {group.companions.map((c) => (
                        <Badge key={c.id} variant="outline" className="text-[12px]">
                          {getDocumentTypeMeta(c.file_type).shortLabel}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-card p-3 text-xs hover:bg-muted/40">
                  <input
                    type="radio"
                    name="delete-scope"
                    checked={scope === "primary"}
                    onChange={() => setScope("primary")}
                    className="mt-0.5 accent-primary"
                  />
                  <div>
                    <span className="font-semibold text-foreground">
                      Chỉ xóa bản xem trước ({primaryMeta?.shortLabel})
                    </span>
                    <p className="text-xs text-muted-foreground">
                      Giữ lại bản gốc ({group.companions.map((c) => getDocumentTypeMeta(c.file_type).shortLabel).join(", ")})
                    </p>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-card p-3 text-xs hover:bg-muted/40">
                  <input
                    type="radio"
                    name="delete-scope"
                    checked={scope === "companions"}
                    onChange={() => setScope("companions")}
                    className="mt-0.5 accent-primary"
                  />
                  <div>
                    <span className="font-semibold text-foreground">
                      Chỉ xóa bản gốc ({group.companions.map((c) => getDocumentTypeMeta(c.file_type).shortLabel).join(", ")})
                    </span>
                    <p className="text-xs text-muted-foreground">
                      Giữ lại bản {primaryMeta?.shortLabel}
                    </p>
                  </div>
                </label>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={deleting}
            onClick={() => onOpenChange(false)}
          >
            Hủy
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={deleting || !group}
            onClick={handleConfirmDelete}
          >
            {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
            {deleting ? "Đang chuyển..." : "Chuyển vào Thùng rác"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
