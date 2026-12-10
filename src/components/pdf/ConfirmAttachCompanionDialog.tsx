"use client";

import React from "react";
import { FileCheck2, Link2, Loader2, RefreshCw } from "lucide-react";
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
import { getDocumentTypeMeta } from "@/lib/documents";
import { validateUploadFile } from "@/lib/drive/client";
import { cn, formatBytes } from "@/lib/utils";
import type { StudyDocument } from "@/types/database";

export interface PendingCompanionAttach {
  targetDoc: StudyDocument;
  replacingCompanions: StudyDocument[];
  file: File;
}

export interface ConfirmAttachCompanionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pending: PendingCompanionAttach | null;
  busy?: boolean;
  onChooseAnother: () => void;
  onConfirm: () => Promise<void> | void;
}

export function ConfirmAttachCompanionDialog({
  open,
  onOpenChange,
  pending,
  busy = false,
  onChooseAnother,
  onConfirm,
}: ConfirmAttachCompanionDialogProps) {
  const isReplace = Boolean(pending && pending.replacingCompanions.length > 0);
  const targetMeta = pending ? getDocumentTypeMeta(pending.targetDoc.file_type) : null;
  const validation = pending
    ? validateUploadFile(pending.file.name, pending.file.type)
    : null;
  const selectedMeta = validation?.ok
    ? getDocumentTypeMeta(validation.fileType)
    : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!busy) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isReplace ? (
              <RefreshCw className="h-5 w-5 text-primary" />
            ) : (
              <Link2 className="h-5 w-5 text-primary" />
            )}
            {isReplace ? "Xác nhận đổi bản gốc" : "Xác nhận gắn tài liệu"}
          </DialogTitle>
          <DialogDescription>
            Kiểm tra lại đúng tệp trước khi tải lên để tránh gắn nhầm.
          </DialogDescription>
        </DialogHeader>

        {pending && targetMeta && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-border bg-muted/40 p-3 space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Gắn vào tài liệu
              </p>
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 truncate text-sm font-semibold text-foreground">
                  {pending.targetDoc.title}
                </p>
                <Badge
                  variant="outline"
                  className={cn("shrink-0 font-mono text-[12px]", targetMeta.badgeClass)}
                >
                  {targetMeta.shortLabel}
                </Badge>
              </div>
            </div>

            <div
              className={cn(
                "rounded-xl border p-3 space-y-1.5",
                validation?.ok
                  ? "border-primary/35 bg-primary/5"
                  : "border-destructive/50 bg-destructive/5"
              )}
            >
              <p
                className={cn(
                  "flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide",
                  validation?.ok ? "text-primary" : "text-destructive"
                )}
              >
                <FileCheck2 className="h-3.5 w-3.5" />
                Tệp vừa chọn
              </p>
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 truncate text-sm font-semibold text-foreground">
                  {pending.file.name}
                </p>
                {selectedMeta && (
                  <Badge
                    variant="outline"
                    className={cn("shrink-0 font-mono text-[12px]", selectedMeta.badgeClass)}
                  >
                    {selectedMeta.shortLabel}
                  </Badge>
                )}
              </div>
              <p className="font-mono text-xs text-muted-foreground">
                {formatBytes(pending.file.size)}
                {selectedMeta ? ` · ${selectedMeta.label}` : ""}
              </p>
              {validation && !validation.ok && (
                <p className="text-xs font-medium text-destructive">{validation.error}</p>
              )}
            </div>

            {isReplace && (
              <div className="rounded-xl border border-amber-300/70 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                <p className="font-semibold">
                  Bản gốc cũ sẽ được gỡ sau khi tải bản mới thành công:
                </p>
                <p className="mt-0.5 truncate opacity-90">
                  {pending.replacingCompanions
                    .map(
                      (c) => `${c.title} (${getDocumentTypeMeta(c.file_type).shortLabel})`
                    )
                    .join(", ")}
                </p>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onChooseAnother}
          >
            Chọn lại file
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Hủy
          </Button>
          <Button
            type="button"
            disabled={busy || !pending || !validation?.ok}
            onClick={() => void onConfirm()}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {busy ? "Đang tải..." : isReplace ? "Xác nhận đổi" : "Xác nhận gắn"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
