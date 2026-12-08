"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Eye, EyeOff, Loader2, Sigma } from "lucide-react";
import { ClarifySnapshotPreview } from "@/components/academic/ClarifySnapshotPreview";
import { MarkdownKatexText } from "@/components/academic/MarkdownKatexText";
import { VisualMathModal } from "@/components/shared/VisualMathModal";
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
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { resolveClientRepository } from "@/lib/data/repository";
import { cn } from "@/lib/utils";
import type {
  ClarifyItem,
  ClarifyPriority,
  ClarifyStatus,
  Course,
} from "@/types/database";

export interface ClarifyFormValues {
  course_id: string;
  chapter_id: string | null;
  document_id: string | null;
  page_number: number | null;
  priority: ClarifyPriority;
  status: ClarifyStatus;
  title: string;
  detail_markdown: string | null;
  resolution_note: string | null;
}

export interface ClarifyFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courses: Course[];
  initialItem?: ClarifyItem | null;
  defaultCourseId?: string;
  onSubmit: (values: ClarifyFormValues) => Promise<void>;
}

const PRIORITY_CHOICES: Array<{ value: ClarifyPriority; label: string; desc: string }> = [
  { value: "normal", label: "Bình thường", desc: "Cần tìm hiểu thêm" },
  { value: "urgent", label: "Khẩn cấp", desc: "Ưu tiên hỏi GV / xử lý ngay" },
];

const STATUS_CHOICES: Array<{ value: ClarifyStatus; label: string }> = [
  { value: "open", label: "Chưa hiểu" },
  { value: "in_progress", label: "Đang tra cứu" },
  { value: "resolved", label: "Đã thông" },
];

export function ClarifyFormModal({
  open,
  onOpenChange,
  courses,
  initialItem,
  defaultCourseId,
  onSubmit,
}: ClarifyFormModalProps) {
  const isEditing = Boolean(initialItem);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const courseSelectRef = useRef<HTMLSelectElement | null>(null);

  const courseFieldId = useId();
  const chapterFieldId = useId();
  const docFieldId = useId();
  const pageFieldId = useId();
  const titleFieldId = useId();
  const detailFieldId = useId();
  const detailHintId = useId();
  const resolutionFieldId = useId();
  const statusFieldId = useId();

  const [courseId, setCourseId] = useState("");
  const [chapterId, setChapterId] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [pageNumber, setPageNumber] = useState("");
  const [priority, setPriority] = useState<ClarifyPriority>("normal");
  const [status, setStatus] = useState<ClarifyStatus>("open");
  const [title, setTitle] = useState("");
  const [detailMarkdown, setDetailMarkdown] = useState("");
  const [resolutionNote, setResolutionNote] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [mathModalOpen, setMathModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setShowPreview(false);

    if (initialItem) {
      setCourseId(initialItem.course_id);
      setChapterId(initialItem.chapter_id ?? "");
      setDocumentId(initialItem.document_id ?? "");
      setPageNumber(
        initialItem.page_number !== null && initialItem.page_number !== undefined
          ? String(initialItem.page_number)
          : ""
      );
      setPriority(initialItem.priority);
      setStatus(initialItem.status);
      setTitle(initialItem.title);
      setDetailMarkdown(initialItem.detail_markdown ?? "");
      setResolutionNote(initialItem.resolution_note ?? "");
    } else {
      const initialCourse =
        (defaultCourseId && defaultCourseId !== "all" ? defaultCourseId : "") ||
        courses[0]?.id ||
        "";
      setCourseId(initialCourse);
      setChapterId("");
      setDocumentId("");
      setPageNumber("");
      setPriority("normal");
      setStatus("open");
      setTitle("");
      setDetailMarkdown("");
      setResolutionNote("");
    }
  }, [open, initialItem, defaultCourseId, courses]);

  const { data: chapters = [], isLoading: loadingChapters } = useQuery({
    queryKey: ["chapters", courseId],
    enabled: open && Boolean(courseId),
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.listChapters(courseId);
    },
  });

  const { data: documents = [], isLoading: loadingDocs } = useQuery({
    queryKey: ["documents", courseId],
    enabled: open && Boolean(courseId),
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.listDocuments(courseId, false);
    },
  });

  const handleCourseChange = (nextCourseId: string) => {
    setCourseId(nextCourseId);
    setChapterId("");
    setDocumentId("");
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!courseId) {
      setErrorMsg("Vui lòng chọn môn học.");
      courseSelectRef.current?.focus();
      return;
    }

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMsg("Vui lòng nhập câu hỏi hoặc khái niệm cần làm rõ.");
      titleInputRef.current?.focus();
      return;
    }

    let parsedPage: number | null = null;
    if (pageNumber.trim()) {
      const n = Number.parseInt(pageNumber.trim(), 10);
      if (!Number.isFinite(n) || n < 1) {
        setErrorMsg("Số trang phải là số nguyên dương (>= 1).");
        return;
      }
      parsedPage = n;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        course_id: courseId,
        chapter_id: chapterId || null,
        document_id: documentId || null,
        page_number: parsedPage,
        priority,
        status,
        title: trimmedTitle,
        detail_markdown: detailMarkdown.trim() || null,
        resolution_note: resolutionNote.trim() || null,
      });
      onOpenChange(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Không thể lưu mục cần làm rõ."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const sortedChapters = chapters.slice().sort((a, b) => a.order_index - b.order_index);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? "Chỉnh sửa mục cần làm rõ" : "Thêm kiến thức cần làm rõ"}
          </DialogTitle>
          <DialogDescription>
            Ghi lại câu hỏi khúc mắc kèm vị trí chương/trang PDF để tra cứu hoặc hỏi giảng viên.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-xs font-medium text-destructive"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Title */}
          <div className="space-y-1.5">
            <label htmlFor={titleFieldId} className="text-sm font-medium text-foreground">
              Câu hỏi / Khái niệm khúc mắc <span className="text-destructive">*</span>
            </label>
            <Input
              ref={titleInputRef}
              id={titleFieldId}
              name="title"
              autoFocus
              required
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="VD: Tại sao hàm $f(x)=|x|$ liên tục tại $x=0$ nhưng không khả vi?"
              className="min-h-[44px]"
            />
          </div>

          {/* Cascading Course -> Chapter */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor={courseFieldId} className="text-sm font-medium text-foreground">
                Môn học <span className="text-destructive">*</span>
              </label>
              <Select
                ref={courseSelectRef}
                id={courseFieldId}
                name="course_id"
                value={courseId}
                disabled={isEditing}
                onValueChange={handleCourseChange}
                className="min-h-[44px]"
                options={[
                  ...(courses.length === 0
                    ? [{ value: "", label: "Chưa có môn học" }]
                    : []),
                  ...courses.map((c) => ({
                    value: c.id,
                    label: `${c.emoji} ${c.code ? `${c.code} - ` : ""}${c.name}`,
                  })),
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor={chapterFieldId} className="text-sm font-medium text-foreground">
                Chương (tùy chọn)
              </label>
              <Select
                id={chapterFieldId}
                name="chapter_id"
                value={chapterId}
                disabled={!courseId || loadingChapters}
                onValueChange={setChapterId}
                className="min-h-[44px]"
                options={[
                  {
                    value: "",
                    label: loadingChapters
                      ? "Đang tải chương..."
                      : "Không gắn chương cụ thể",
                  },
                  ...sortedChapters.map((ch) => ({
                    value: ch.id,
                    label: ch.title,
                  })),
                ]}
              />
            </div>
          </div>

          {/* Document (optional) -> Page number */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor={docFieldId} className="text-sm font-medium text-foreground">
                Tài liệu PDF (tùy chọn)
              </label>
              <Select
                id={docFieldId}
                name="document_id"
                value={documentId}
                disabled={!courseId || loadingDocs}
                onValueChange={setDocumentId}
                className="min-h-[44px]"
                options={[
                  {
                    value: "",
                    label: loadingDocs ? "Đang tải tài liệu..." : "Không gắn tài liệu",
                  },
                  ...documents.map((doc) => ({
                    value: doc.id,
                    label: doc.title,
                  })),
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor={pageFieldId} className="text-sm font-medium text-foreground">
                Trang số
              </label>
              <Input
                id={pageFieldId}
                name="page_number"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={pageNumber}
                onChange={(e) => setPageNumber(e.target.value.replace(/[^\d]/g, ""))}
                placeholder="VD: 12"
                className="min-h-[44px] font-mono tabular-nums"
              />
            </div>
          </div>

          {/* Priority + Status (edit mode) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium text-foreground">Mức độ ưu tiên</legend>
              <div className="grid grid-cols-2 gap-2">
                {PRIORITY_CHOICES.map((opt) => {
                  const selected = priority === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setPriority(opt.value)}
                      className={cn(
                        "flex min-h-[44px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selected
                          ? opt.value === "urgent"
                            ? "border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
                            : "border-primary bg-primary/10 text-primary"
                          : "border-border bg-card text-muted-foreground hover:bg-muted/60"
                      )}
                    >
                      <span className="text-xs font-semibold">{opt.label}</span>
                      <span className="text-[10px] opacity-80">{opt.desc}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {isEditing && (
              <div className="space-y-1.5">
                <label htmlFor={statusFieldId} className="text-sm font-medium text-foreground">
                  Trạng thái
                </label>
                <Select
                  id={statusFieldId}
                  name="status"
                  value={status}
                  onValueChange={(val) => setStatus(val as ClarifyStatus)}
                  className="min-h-[44px]"
                  options={STATUS_CHOICES}
                />
              </div>
            )}
          </div>

          {/* Detail + Visual Formula */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={detailFieldId} className="text-[14px] font-semibold text-foreground">
                Mô tả chi tiết
              </label>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-[36px] text-[13px]"
                  onClick={() => setMathModalOpen(true)}
                >
                  <Sigma className="h-3.5 w-3.5 text-primary" />
                  fx Công thức
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-[36px] text-[13px]"
                  onClick={() => setShowPreview((prev) => !prev)}
                >
                  {showPreview ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      Ẩn xem trước
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      Xem trước
                    </>
                  )}
                </Button>
              </div>
            </div>

            <Textarea
              id={detailFieldId}
              name="detail_markdown"
              aria-describedby={detailHintId}
              rows={4}
              value={detailMarkdown}
              onChange={(e) => setDetailMarkdown(e.target.value)}
              placeholder="Ghi chú đoạn bạn đang vướng mắc hoặc câu hỏi muốn hỏi giảng viên..."
            />
            <p id={detailHintId} className="text-[13px] text-muted-foreground">
              Cần viết công thức hoặc ký hiệu y khoa? Bấm nút <strong>fx Công thức</strong> ở trên để chọn trực quan.
            </p>

            {showPreview && (
              <div className="rounded-xl border border-border bg-muted/40 p-3 text-[15px]">
                {detailMarkdown.trim() ? (
                  <MarkdownKatexText text={detailMarkdown} />
                ) : (
                  <span className="text-[13px] italic text-muted-foreground">
                    Chưa có nội dung để xem trước.
                  </span>
                )}
              </div>
            )}
          </div>

          <VisualMathModal
            open={mathModalOpen}
            onOpenChange={setMathModalOpen}
            initialLatex=""
            onConfirm={(latex) => {
              const snippet = `$${latex}$`;
              setDetailMarkdown((prev) => (prev.trim() ? `${prev.trim()} ${snippet}` : snippet));
            }}
          />

          {/* Snapshot preview if present */}
          {initialItem?.snapshot_drive_file_id && (
            <div className="space-y-1.5">
              <span className="block text-sm font-medium text-foreground">
                Ảnh cắt từ PDF đính kèm
              </span>
              <ClarifySnapshotPreview
                snapshotId={initialItem.snapshot_drive_file_id}
                alt={`Snapshot của "${initialItem.title}"`}
              />
            </div>
          )}

          {/* Resolution note (when editing or resolved) */}
          {(isEditing || status === "resolved") && (
            <div className="space-y-1.5">
              <label
                htmlFor={resolutionFieldId}
                className="text-sm font-medium text-foreground"
              >
                Lời giải đáp (sau khi hiểu)
              </label>
              <Textarea
                id={resolutionFieldId}
                name="resolution_note"
                rows={3}
                value={resolutionNote}
                onChange={(e) => setResolutionNote(e.target.value)}
                placeholder="Tóm tắt câu trả lời của giảng viên hoặc cách ghi nhớ dễ hiểu..."
              />
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
              disabled={submitting}
              onClick={() => onOpenChange(false)}
            >
              Hủy
            </Button>
            <Button type="submit" className="min-h-[44px]" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEditing ? "Lưu thay đổi" : "Tạo mục làm rõ"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
