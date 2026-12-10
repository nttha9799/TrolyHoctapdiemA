"use client";

import React, { useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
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

export async function deleteStudyDocuments(targets: StudyDocument[]): Promise<string[]> {
  if (targets.length === 0) return [];
  const repo = await resolveClientRepository();
  const deletedIds: string[] = [];

  for (const doc of targets) {
    if (
      repo.mode === "supabase" &&
      doc.drive_file_id &&
      !doc.drive_file_id.startsWith("/") &&
      !doc.drive_file_id.startsWith("demo-")
    ) {
      await fetch(`/api/drive/file/${encodeURIComponent(doc.drive_file_id)}`, {
        method: "DELETE",
      }).catch(() => undefined);
    }

    await repo.deleteDocument(doc.id);
    await deleteCachedPdf(doc.id);
    deletedIds.push(doc.id);
  }

  return deletedIds;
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
          ? `Đã xóa ${targets.length} tệp thuộc tài liệu "${group.primary.title}".`
          : `Đã xóa "${targets[0].title}".`
      );
      onOpenChange(false);
      onDeleted(deletedIds);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể xóa tài liệu lúc này.");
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
            Xác nhận xóa tài liệu
          </DialogTitle>
          <DialogDescription>
            {group
              ? `Tài liệu "${group.primary.title}" sẽ bị gỡ khỏi thư viện THA và bộ nhớ đệm Offline.`
              : "Chọn tệp muốn xóa."}
          </DialogDescription>
        </DialogHeader>

        {group && (
          <div className="mt-4 space-y-3">
            {isCloudMode && (
              <p className="rounded-xl border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                File trên Google Drive sẽ được chuyển vào <strong>Thùng rác Google Drive</strong>{" "}
                (có thể khôi phục trong 30 ngày).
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
            {deleting ? "Đang xóa..." : "Xác nhận xóa"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
