"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { Chapter, ChapterStatus } from "@/types/database";
import { CHAPTER_STATUS_LABELS } from "./academic-labels";

export interface ChapterFormValues {
  title: string;
  description: string | null;
  status: ChapterStatus;
}

export interface ChapterFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialChapter?: Chapter | null;
  onSubmit: (values: ChapterFormValues) => Promise<void>;
}

const CHAPTER_STATUSES: ChapterStatus[] = ["not_started", "in_progress", "completed"];

export function ChapterFormModal({
  open,
  onOpenChange,
  initialChapter,
  onSubmit,
}: ChapterFormModalProps) {
  const formId = useId();
  const titleRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<ChapterStatus>("not_started");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isEdit = Boolean(initialChapter);

  useEffect(() => {
    if (!open) return;
    if (initialChapter) {
      setTitle(initialChapter.title);
      setDescription(initialChapter.description ?? "");
      setStatus(initialChapter.status);
    } else {
      setTitle("");
      setDescription("");
      setStatus("not_started");
    }
    setErrorMsg(null);
    setSubmitting(false);
  }, [open, initialChapter]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg("Vui lòng nhập tiêu đề chương / chủ đề.");
      titleRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim() ? description.trim() : null,
        status,
      });
      onOpenChange(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể lưu chương.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Chỉnh sửa chương" : "Thêm chương / chủ đề mới"}</DialogTitle>
          <DialogDescription className="text-[15px]">
            Mỗi chương có góc học bài riêng gồm giáo trình PDF, sổ ghi chú và trang viết tay bằng bút.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor={`${formId}-title`} className="block text-[14px] font-semibold">
              Tiêu đề chương <span aria-hidden="true" className="text-destructive">*</span>
            </label>
            <Input
              ref={titleRef}
              id={`${formId}-title`}
              name="title"
              required
              autoFocus
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="VD: Chương 2: Dấu hiệu sinh tồn & Truyền dịch"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`${formId}-desc`} className="block text-[14px] font-semibold">
              Mô tả nội dung trọng tâm
            </label>
            <Textarea
              id={`${formId}-desc`}
              name="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="VD: Quy trình đo mạch, nhiệt độ, huyết áp, nhịp thở và công thức tính giọt/phút..."
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Trạng thái học</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {CHAPTER_STATUSES.map((st) => {
                const selected = status === st;
                return (
                  <label
                    key={st}
                    className={cn(
                      "flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border px-3 py-2 text-xs font-medium transition-colors focus-within:ring-2 focus-within:ring-ring",
                      selected
                        ? "border-primary bg-primary/10 text-primary dark:bg-primary/20"
                        : "border-border bg-card text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                    )}
                  >
                    <input
                      type="radio"
                      name="status"
                      value={st}
                      checked={selected}
                      onChange={() => setStatus(st)}
                      className="sr-only"
                    />
                    {CHAPTER_STATUS_LABELS[st]}
                  </label>
                );
              })}
            </div>
          </fieldset>

          {errorMsg && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {errorMsg}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Hủy
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Đang lưu..." : isEdit ? "Lưu thay đổi" : "Thêm chương"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
