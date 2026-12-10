"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PDFDocument } from "pdf-lib";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  FileText,
  GraduationCap,
  KeyRound,
  Loader2,
  NotebookPen,
  Settings,
  Sparkles,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { JsonDraftReviewer } from "@/components/ai/JsonDraftReviewer";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { resolveClientRepository } from "@/lib/data/repository";
import { getCachedPdf, putCachedPdf } from "@/lib/db/dexie";
import {
  buildSmartPrompt,
  sanitizeAndParseAiJson,
  type AiImportIssue,
  type QuestionFormatOption,
  type QuizImportPayload,
  type StudyGuideImportPayload,
} from "@/lib/schemas/ai-import";
import { cn, formatBytes } from "@/lib/utils";
import type { Chapter, Course, Difficulty, Note, StudyDocument } from "@/types/database";

const MAX_PDF_SLICE_PAGES = 40;
const MAX_PDF_SLICE_BYTES = 10 * 1024 * 1024; // 10 MB
const LOCAL_GEMINI_KEY_LS = "studyos_gemini_api_key";
const LOCAL_GEMINI_MODE_LS = "studyos_gemini_storage_mode";

type GeneratorMode = "mode2" | "mode1";
type Mode1SourceType = "pdf" | "note";

interface Mode1FallbackAlert {
  code: string;
  message: string;
  suggestMode2: boolean;
  suggestSettings?: boolean;
}

function resolveDocumentFetchUrl(doc: StudyDocument): string {
  if (doc.drive_file_id.startsWith("/")) {
    return doc.drive_file_id;
  }
  if (doc.drive_file_id.startsWith("demo-")) {
    return "/sample-textbook.pdf";
  }
  return `/api/drive/file/${encodeURIComponent(doc.drive_file_id)}`;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...chunk));
  }
  return btoa(parts.join(""));
}

async function copyTextSafe(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback for non-HTTPS LAN environments
  }

  if (typeof document === "undefined") return false;
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;inset-block-start:0;opacity:0;pointer-events:none;";
  document.body.appendChild(field);
  field.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    previousFocus?.focus?.({ preventScroll: true });
  }
}

function GenerateAiPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Shared context state
  const [loadingContext, setLoadingContext] = useState(true);
  const [courses, setCourses] = useState<Course[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [documents, setDocuments] = useState<StudyDocument[]>([]);
  const [chapterNotes, setChapterNotes] = useState<Note[]>([]);

  const [courseId, setCourseId] = useState<string>("");
  const [chapterId, setChapterId] = useState<string>("");
  const [outputType, setOutputType] = useState<"quiz_batch" | "study_guide">("quiz_batch");
  const [questionFormat, setQuestionFormat] = useState<QuestionFormatOption>("mixed");
  const [count, setCount] = useState<number>(10);
  const [difficulty, setDifficulty] = useState<Difficulty | "mixed">("mixed");
  const [extraNotes, setExtraNotes] = useState<string>("");

  const [activeMode, setActiveMode] = useState<GeneratorMode>("mode2");
  const [showPromptPreview, setShowPromptPreview] = useState(false);

  // Mode 2 state
  const [promptCopied, setPromptCopied] = useState(false);
  const [rawJsonInput, setRawJsonInput] = useState("");
  const [jsonErrorSummary, setJsonErrorSummary] = useState<string | null>(null);
  const [jsonIssues, setJsonIssues] = useState<AiImportIssue[]>([]);

  // Mode 1 state
  const [mode1Source, setMode1Source] = useState<Mode1SourceType>("pdf");
  const [selectedDocId, setSelectedDocId] = useState<string>("");
  const [fromPage, setFromPage] = useState<number>(1);
  const [toPage, setToPage] = useState<number>(5);
  const [selectedNoteId, setSelectedNoteId] = useState<string>("");
  const [savedAiModel, setSavedAiModel] = useState<string>("auto");
  const [customModelInput, setCustomModelInput] = useState<string>("");
  const [lastUsedModel, setLastUsedModel] = useState<string | null>(null);
  const [hasKeyConfigured, setHasKeyConfigured] = useState<boolean | null>(null);
  const [generatingMode1, setGeneratingMode1] = useState(false);
  const [mode1ProgressText, setMode1ProgressText] = useState<string>("");
  const [mode1Alert, setMode1Alert] = useState<Mode1FallbackAlert | null>(null);

  // Staging Review state
  const [draftPayload, setDraftPayload] = useState<
    QuizImportPayload | StudyGuideImportPayload | null
  >(null);
  const [draftSource, setDraftSource] = useState<"ai_api" | "ai_bridge">("ai_bridge");

  const loadInitialData = useCallback(async () => {
    setLoadingContext(true);
    try {
      const repo = await resolveClientRepository();
      const [courseItems, settings] = await Promise.all([
        repo.listCourses(),
        repo.getUserSettings(),
      ]);

      const courseList = courseItems.map((item) => item.course);
      setCourses(courseList);

      if (settings?.ai_model && settings.ai_model.trim()) {
        const trimmed = settings.ai_model.trim();
        if (
          trimmed === "gemini-2.5-flash" ||
          trimmed === "gemini-2.5-pro" ||
          trimmed === "gemini-2.0-flash" ||
          trimmed === "auto"
        ) {
          setSavedAiModel(trimmed);
        } else {
          setSavedAiModel("custom");
          setCustomModelInput(trimmed);
        }
      }

      // Check key presence (localStorage or cloud)
      const localKey =
        typeof window !== "undefined"
          ? window.localStorage.getItem(LOCAL_GEMINI_KEY_LS)?.trim() || ""
          : "";
      let cloudKey = Boolean(settings?.has_gemini_key);
      if (!cloudKey && repo.mode !== "demo") {
        try {
          const res = await fetch("/api/settings/gemini-key", { cache: "no-store" });
          if (res.ok) {
            const json = (await res.json()) as { hasKey?: boolean };
            cloudKey = Boolean(json.hasKey);
          }
        } catch {
          // ignore
        }
      }
      const hasAnyKey = localKey.length > 0 || cloudKey;
      setHasKeyConfigured(hasAnyKey);

      const paramCourseId = searchParams.get("courseId") ?? "";
      const paramChapterId = searchParams.get("chapterId") ?? "";
      const paramMode = searchParams.get("mode");
      const paramOutput = searchParams.get("outputType");

      if (paramMode === "mode1" || paramMode === "mode2") {
        setActiveMode(paramMode);
      } else {
        setActiveMode(hasAnyKey ? "mode1" : "mode2");
      }
      if (paramOutput === "quiz_batch" || paramOutput === "study_guide") {
        setOutputType(paramOutput);
      }

      const initialCourse =
        courseList.find((c) => c.id === paramCourseId)?.id ?? courseList[0]?.id ?? "";
      setCourseId(initialCourse);
      if (paramChapterId) {
        setChapterId(paramChapterId);
      }
    } catch {
      toast.error("Không thể tải danh sách môn học.");
    } finally {
      setLoadingContext(false);
    }
  }, [searchParams]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  // Load chapters & PDFs whenever courseId changes
  useEffect(() => {
    if (!courseId) {
      setChapters([]);
      setDocuments([]);
      return;
    }
    let active = true;
    (async () => {
      try {
        const repo = await resolveClientRepository();
        const [chapterList, docList] = await Promise.all([
          repo.listChapters(courseId),
          repo.listDocuments(courseId, false),
        ]);
        if (!active) return;
        setChapters(chapterList);
        const pdfDocs = docList.filter((d) => d.file_type === "pdf");
        setDocuments(pdfDocs);

        setChapterId((prev) =>
          chapterList.some((ch) => ch.id === prev) ? prev : ""
        );
        setSelectedDocId((prev) =>
          pdfDocs.some((d) => d.id === prev) ? prev : (pdfDocs[0]?.id ?? "")
        );
      } catch {
        if (!active) return;
        setChapters([]);
        setDocuments([]);
      }
    })();

    return () => {
      active = false;
    };
  }, [courseId]);

  // Load chapter notes when chapterId changes
  useEffect(() => {
    if (!courseId || !chapterId) {
      setChapterNotes([]);
      setSelectedNoteId("");
      return;
    }
    let active = true;
    (async () => {
      try {
        const repo = await resolveClientRepository();
        const workspace = await repo.getChapterWorkspaceData(courseId, chapterId);
        if (!active) return;
        const notes = workspace?.notes ?? [];
        setChapterNotes(notes);
        setSelectedNoteId((prev) =>
          notes.some((n) => n.id === prev) ? prev : (notes[0]?.id ?? "")
        );
      } catch {
        if (!active) return;
        setChapterNotes([]);
        setSelectedNoteId("");
      }
    })();

    return () => {
      active = false;
    };
  }, [courseId, chapterId]);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === courseId) ?? null,
    [courses, courseId]
  );

  const selectedChapter = useMemo(
    () => chapters.find((ch) => ch.id === chapterId) ?? null,
    [chapters, chapterId]
  );

  const selectedDoc = useMemo(
    () => documents.find((d) => d.id === selectedDocId) ?? null,
    [documents, selectedDocId]
  );

  const selectedNote = useMemo(
    () => chapterNotes.find((n) => n.id === selectedNoteId) ?? null,
    [chapterNotes, selectedNoteId]
  );

  // Sync page range defaults when switching PDF
  useEffect(() => {
    if (!selectedDoc) return;
    const total = selectedDoc.page_count ?? MAX_PDF_SLICE_PAGES;
    setFromPage(1);
    setToPage(Math.min(total, 15));
  }, [selectedDoc]);

  const masterPrompt = useMemo(() => {
    if (!selectedCourse) return "";
    return buildSmartPrompt({
      courseName: selectedCourse.name,
      chapterTitle: selectedChapter?.title,
      outputType,
      count,
      difficulty,
      questionFormat,
      extraNotes: extraNotes.trim() || undefined,
    });
  }, [selectedCourse, selectedChapter, outputType, count, difficulty, questionFormat, extraNotes]);

  const handleCopyPrompt = async () => {
    if (!masterPrompt) return;
    const ok = await copyTextSafe(masterPrompt);
    if (ok) {
      setPromptCopied(true);
      toast.success("Đã sao chép yêu cầu mẫu!");
      window.setTimeout(() => setPromptCopied(false), 2000);
    } else {
      toast.error("Trình duyệt không cho phép sao chép tự động. Hãy mở xem và sao chép thủ công.");
      setShowPromptPreview(true);
    }
  };

  const handleCopyAndOpenGemini = async () => {
    if (!masterPrompt) return;
    const ok = await copyTextSafe(masterPrompt);
    if (ok) {
      setPromptCopied(true);
      toast.success("Đã sao chép yêu cầu! Đang mở trang Gemini...");
      window.setTimeout(() => setPromptCopied(false), 2500);
    } else {
      setShowPromptPreview(true);
      toast.error("Hãy bấm 'Xem nội dung câu lệnh' để sao chép thủ công rồi dán vào Gemini.");
    }
    window.open("https://gemini.google.com/", "_blank", "noopener,noreferrer");
  };

  const handleValidateMode2Json = () => {
    setJsonErrorSummary(null);
    setJsonIssues([]);

    const parsed = sanitizeAndParseAiJson(rawJsonInput, outputType);
    if (!parsed.ok) {
      setJsonErrorSummary(
        "Nội dung Gemini trả về chưa đúng mẫu hoặc bị thiếu phần cuối. Hãy thử yêu cầu Gemini gửi lại đầy đủ câu trả lời."
      );
      setJsonIssues(parsed.issues);
      toast.error("Chưa đọc được câu trả lời của Gemini. Hãy kiểm tra gợi ý bên dưới.");
      return;
    }

    if (parsed.repairedLatex) {
      toast.info("Đã tự động làm đẹp các công thức trong bộ câu hỏi.");
    }
    setDraftSource("ai_bridge");
    setDraftPayload(parsed.data);
  };

  const switchToMode2KeepingContext = () => {
    setActiveMode("mode2");
    setMode1Alert(null);
    toast.info("Đã chuyển sang cách tạo qua web Gemini miễn phí (giữ nguyên môn & chương).");
  };

  const pageRangeCount = useMemo(() => {
    if (!Number.isFinite(fromPage) || !Number.isFinite(toPage)) return 0;
    return toPage - fromPage + 1;
  }, [fromPage, toPage]);

  const isPageRangeValid =
    fromPage >= 1 &&
    toPage >= fromPage &&
    pageRangeCount >= 1 &&
    pageRangeCount <= MAX_PDF_SLICE_PAGES;

  const handleGenerateMode1 = async () => {
    setMode1Alert(null);

    if (!selectedCourse) {
      toast.error("Vui lòng chọn môn học trước.");
      return;
    }

    if (mode1Source === "pdf") {
      if (!selectedDoc) {
        toast.error("Môn học này chưa có tệp PDF nào. Hãy chuyển sang nguồn Ghi chú hoặc Mode 2.");
        return;
      }
      if (fromPage < 1 || toPage < fromPage) {
        toast.error("Khoảng trang PDF không hợp lệ (Trang bắt đầu <= Trang kết thúc).");
        return;
      }
      if (pageRangeCount > MAX_PDF_SLICE_PAGES) {
        setMode1Alert({
          code: "PAGE_LIMIT_EXCEEDED",
          suggestMode2: true,
          message: `Bạn đang chọn ${pageRangeCount} trang (vượt giới hạn tối đa ${MAX_PDF_SLICE_PAGES} trang / lần gọi API để tránh quá tải token). Hãy thu hẹp khoảng trang hoặc chuyển sang Mode 2 để tải cả file PDF lên Gemini Web miễn phí!`,
        });
        return;
      }
    } else {
      const noteBody = selectedNote?.content_text?.trim() ?? "";
      if (!noteBody) {
        toast.error("Ghi chú được chọn chưa có nội dung văn bản.");
        return;
      }
    }

    setGeneratingMode1(true);
    try {
      let pdfBase64: string | undefined;
      let noteText: string | undefined = extraNotes.trim() || undefined;

      if (mode1Source === "pdf" && selectedDoc) {
        setMode1ProgressText("Đang mở tài liệu PDF...");
        let pdfBlob = await getCachedPdf(selectedDoc.id, selectedDoc.updated_at);
        if (!pdfBlob) {
          const url = resolveDocumentFetchUrl(selectedDoc);
          const fetchRes = await fetch(url);
          if (!fetchRes.ok) {
            throw new Error(
              "Không thể tải tài liệu từ Google Drive. Hãy mở xem bài học trước hoặc chuyển sang tạo qua web Gemini."
            );
          }
          pdfBlob = await fetchRes.blob();
          await putCachedPdf(
            selectedDoc.id,
            selectedDoc.updated_at,
            pdfBlob,
            selectedDoc.title
          ).catch(() => false);
        }

        setMode1ProgressText(`Đang trích xuất trang ${fromPage}–${toPage}...`);
        const arrayBuf = await pdfBlob.arrayBuffer();
        const srcPdf = await PDFDocument.load(arrayBuf, { ignoreEncryption: true });
        const totalPages = srcPdf.getPageCount();
        const clampedFrom = Math.max(1, Math.min(fromPage, totalPages));
        const clampedTo = Math.max(clampedFrom, Math.min(toPage, totalPages));
        const pageIndices: number[] = [];
        for (let p = clampedFrom; p <= clampedTo; p += 1) {
          pageIndices.push(p - 1);
        }

        const slicedPdf = await PDFDocument.create();
        const copiedPages = await slicedPdf.copyPages(srcPdf, pageIndices);
        copiedPages.forEach((page) => slicedPdf.addPage(page));
        const slicedBytes = await slicedPdf.save();

        if (slicedBytes.byteLength > MAX_PDF_SLICE_BYTES) {
          setMode1Alert({
            code: "PAYLOAD_TOO_LARGE",
            suggestMode2: true,
            message: `Các trang bạn chọn hơi nặng (${formatBytes(slicedBytes.byteLength)}). Hãy chọn ít trang hơn hoặc chuyển sang tạo miễn phí qua web Gemini!`,
          });
          return;
        }

        pdfBase64 = uint8ArrayToBase64(slicedBytes);
      } else if (mode1Source === "note" && selectedNote) {
        const body = selectedNote.content_text?.trim() ?? "";
        noteText = extraNotes.trim()
          ? `Ghi chú "${selectedNote.title}":\n${body}\n\nYêu cầu thêm: ${extraNotes.trim()}`
          : `Ghi chú "${selectedNote.title}":\n${body}`;
      }

      const effectiveModel =
        savedAiModel === "custom" ? customModelInput.trim() || "auto" : savedAiModel;

      setMode1ProgressText(
        effectiveModel === "auto"
          ? "Đang tự chọn model phù hợp và tạo nội dung..."
          : `Đang tạo nội dung bằng ${effectiveModel}...`
      );

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (typeof window !== "undefined") {
        const storageMode = window.localStorage.getItem(LOCAL_GEMINI_MODE_LS);
        const localKey = window.localStorage.getItem(LOCAL_GEMINI_KEY_LS)?.trim();
        if (localKey && (storageMode === "local" || !storageMode)) {
          headers["x-gemini-api-key"] = localKey;
        }
      }

      const res = await fetch("/api/ai/generate", {
        method: "POST",
        headers,
        body: JSON.stringify({
          outputType,
          courseName: selectedCourse.name,
          chapterTitle: selectedChapter?.title,
          count,
          difficulty,
          questionFormat,
          noteText,
          pdfBase64,
          model: effectiveModel,
        }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        data?: QuizImportPayload | StudyGuideImportPayload;
        code?: string;
        suggestMode2?: boolean;
        error?: string;
        repairedLatex?: boolean;
        usedModel?: string;
        model?: string;
      };

      if (!res.ok || !json.ok || !json.data) {
        const code = json.code ?? (res.status === 429 ? "RATE_LIMIT" : "ERROR");
        setMode1Alert({
          code,
          message:
            json.error ||
            "Không thể tạo nội dung bằng Gemini API lúc này. Bạn có thể chuyển sang Mode 2 miễn phí.",
          suggestMode2: Boolean(
            json.suggestMode2 ||
              res.status === 429 ||
              code === "RATE_LIMIT" ||
              code === "MISSING_API_KEY" ||
              code === "PAYLOAD_TOO_LARGE"
          ),
          suggestSettings: code === "MISSING_API_KEY" || code === "INVALID_API_KEY",
        });
        return;
      }

      if (json.repairedLatex) {
        toast.info("Đã tự động làm đẹp công thức trong câu trả lời.");
      }
      toast.success(
        `Gemini${json.usedModel ? ` (${json.usedModel})` : ""} đã tạo xong bản nháp!`
      );
      setLastUsedModel(json.usedModel ?? json.model ?? null);
      setDraftSource("ai_api");
      setDraftPayload(json.data);
    } catch (err) {
      setMode1Alert({
        code: "CLIENT_ERROR",
        suggestMode2: true,
        message:
          err instanceof Error
            ? err.message
            : "Đã xảy ra lỗi khi chuẩn bị dữ liệu cho Mode 1.",
      });
    } finally {
      setGeneratingMode1(false);
      setMode1ProgressText("");
    }
  };

  const handleDraftSaved = (result: {
    type: "quiz_batch" | "study_guide";
    count: number;
    courseId: string;
  }) => {
    setDraftPayload(null);
    const targetTab = result.type === "study_guide" ? "guides" : "questions";
    router.push(`/exams?courseId=${encodeURIComponent(result.courseId)}&tab=${targetTab}`);
  };

  if (loadingContext) {
    return (
      <div className="space-y-4">
        <div className="h-9 w-72 animate-pulse rounded-xl bg-muted" />
        <div className="h-44 animate-pulse rounded-2xl bg-muted" />
        <div className="h-72 animate-pulse rounded-2xl bg-muted" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/exams"
            className="hidden items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground lg:inline-flex"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại Phòng thi
          </Link>
          <h1 className="font-heading text-[26px] font-bold tracking-tight text-foreground sm:text-[32px]">
            Tạo đề AI
          </h1>
        </div>

        <Link
          href="/settings"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-h-[44px]")}
        >
          <Settings className="h-4 w-4" />
          Cài đặt Gemini API Key
        </Link>
      </div>

      {/* Empty courses guard */}
      {courses.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <GraduationCap className="h-10 w-10 text-muted-foreground" />
            <p className="font-medium text-foreground">Bạn chưa có môn học nào</p>
            <p className="max-w-md text-xs text-muted-foreground">
              Hãy tạo ít nhất 1 môn học ở mục Học liệu để gắn câu hỏi và đề cương ôn tập.
            </p>
            <Link href="/courses" className={buttonVariants()}>
              Đi tới Học liệu
            </Link>
          </CardContent>
        </Card>
      ) : draftPayload ? (
        /* Mandatory Staging Draft Reviewer */
        <JsonDraftReviewer
          payload={draftPayload}
          courseId={courseId}
          chapterId={chapterId || null}
          courses={courses}
          chapters={chapters}
          source={draftSource}
          onSaved={handleDraftSaved}
          onCancel={() => setDraftPayload(null)}
        />
      ) : (
        <>
          {/* Shared Context Selector */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Sparkles className="h-5 w-5 text-primary" />
                1. Chọn môn học
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5">
                  <label htmlFor="gen-course" className="text-[14px] font-semibold text-foreground">
                    Môn học <span className="text-destructive">*</span>
                  </label>
                  <Select
                    id="gen-course"
                    value={courseId}
                    onValueChange={setCourseId}
                    options={courses.map((c) => ({
                      value: c.id,
                      label: `${c.emoji} ${c.name}`,
                    }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="gen-chapter" className="text-[14px] font-semibold text-foreground">
                    Chương (tùy chọn)
                  </label>
                  <Select
                    id="gen-chapter"
                    value={chapterId}
                    onValueChange={setChapterId}
                    options={[
                      { value: "", label: "Toàn môn / Tự động theo PDF" },
                      ...chapters.map((ch) => ({
                        value: ch.id,
                        label: ch.title,
                      })),
                    ]}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="gen-output-type" className="text-xs font-medium text-foreground">
                    Loại đầu ra
                  </label>
                  <Select
                    id="gen-output-type"
                    value={outputType}
                    onValueChange={(val) =>
                      setOutputType(val as "quiz_batch" | "study_guide")
                    }
                    options={[
                      { value: "quiz_batch", label: "Bộ câu hỏi (Trắc nghiệm / Tự luận)" },
                      { value: "study_guide", label: "Đề cương ôn luyện" },
                    ]}
                  />
                </div>

                {outputType === "quiz_batch" && (
                  <div className="space-y-1.5">
                    <label htmlFor="gen-question-format" className="text-xs font-medium text-foreground">
                      Dạng câu hỏi
                    </label>
                    <Select
                      id="gen-question-format"
                      value={questionFormat}
                      onValueChange={(val) =>
                        setQuestionFormat(val as QuestionFormatOption)
                      }
                      options={[
                        { value: "mixed", label: "Trắc nghiệm + Tự luận" },
                        { value: "mcq_only", label: "Chỉ Trắc nghiệm" },
                        { value: "open_ended_only", label: "Chỉ Tự luận (barêm)" },
                      ]}
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <label htmlFor="gen-count" className="text-xs font-medium text-foreground">
                      {outputType === "quiz_batch" ? "Số câu (5–20)" : "Số chủ đề"}
                    </label>
                    <Input
                      id="gen-count"
                      type="number"
                      min={outputType === "quiz_batch" ? 5 : 3}
                      max={20}
                      value={count}
                      onChange={(e) => {
                        const num = Number.parseInt(e.target.value, 10);
                        if (Number.isFinite(num)) {
                          setCount(Math.max(1, Math.min(20, num)));
                        }
                      }}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="gen-difficulty"
                      className="text-xs font-medium text-foreground"
                    >
                      Độ khó
                    </label>
                    <Select
                      id="gen-difficulty"
                      value={difficulty}
                      disabled={outputType === "study_guide"}
                      onValueChange={(val) =>
                        setDifficulty(val as Difficulty | "mixed")
                      }
                      options={[
                        { value: "mixed", label: "Hỗn hợp" },
                        { value: "easy", label: "Dễ" },
                        { value: "medium", label: "Trung bình" },
                        { value: "hard", label: "Khó" },
                      ]}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="gen-extra-notes" className="text-[14px] font-semibold text-foreground">
                  Trọng tâm muốn hỏi thêm (tùy chọn)
                </label>
                <Input
                  id="gen-extra-notes"
                  value={extraNotes}
                  onChange={(e) => setExtraNotes(e.target.value)}
                  placeholder="VD: Tập trung vào quy trình tiêm bắp an toàn, dấu hiệu sinh tồn hoặc công thức truyền dịch..."
                />
              </div>
            </CardContent>
          </Card>

          {/* Dual-Mode Tabs */}
          <Tabs
            value={activeMode}
            onValueChange={(val) => setActiveMode(val as GeneratorMode)}
          >
            <TabsList className="grid h-auto grid-cols-1 gap-1 sm:grid-cols-2">
              <TabsTrigger value="mode2" className="min-h-[44px] gap-2 whitespace-normal py-2.5 text-center text-[15px] leading-snug">
                <Sparkles className="h-4 w-4 shrink-0 text-primary" />
                <span>Tạo đề qua web Gemini (Miễn phí, không cần Key)</span>
              </TabsTrigger>
              <TabsTrigger value="mode1" className="min-h-[44px] gap-2 whitespace-normal py-2.5 text-center text-[15px] leading-snug">
                <Bot className="h-4 w-4 shrink-0 text-primary" />
                <span>Tạo đề tự động 1 chạm (Dùng Gemini API Key)</span>
              </TabsTrigger>
            </TabsList>

            {/* MODE 2: ZERO-KEY WEB GEMINI */}
            <TabsContent value="mode2" className="space-y-4">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Step 1 & 2 */}
                <Card className="lg:col-span-6">
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="success">Miễn phí · Không cần API Key</Badge>
                    </div>
                    <CardTitle className="text-lg">
                      Bước 1: Gửi tài liệu lên Gemini
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-3">
                      <Button
                        type="button"
                        onClick={handleCopyAndOpenGemini}
                        className="min-h-[48px] w-full text-[15px]"
                      >
                        {promptCopied ? (
                          <>
                            <Check className="h-4 w-4" />
                            Đã sao chép
                          </>
                        ) : (
                          <>
                            <Copy className="h-4 w-4" />
                            Mở Gemini
                            <ExternalLink className="ml-1 h-4 w-4" />
                          </>
                        )}
                      </Button>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setShowPromptPreview((prev) => !prev)}
                          className="min-h-[36px] text-[14px] font-semibold text-primary hover:underline"
                        >
                          {showPromptPreview ? "Ẩn nội dung câu lệnh" : "Xem nội dung câu lệnh"}
                        </button>
                        <button
                          type="button"
                          onClick={handleCopyPrompt}
                          className="min-h-[36px] text-[14px] font-medium text-muted-foreground hover:text-foreground hover:underline"
                        >
                          Chỉ sao chép yêu cầu
                        </button>
                      </div>

                      {showPromptPreview && (
                        <Textarea
                          readOnly
                          aria-label="Nội dung yêu cầu mẫu"
                          value={masterPrompt}
                          rows={9}
                          className="bg-muted/40 font-mono text-[13px] leading-relaxed"
                        />
                      )}
                    </div>

                    {/* Visual Step 2 Guide */}
                    <div className="rounded-xl border border-border bg-muted/30 p-4 text-[14px] leading-relaxed">
                      <p className="mb-2 flex items-center gap-1.5 font-semibold text-foreground">
                        <Upload className="h-4 w-4 text-primary" />
                        3 thao tác trên trang Gemini:
                      </p>
                      <ol className="list-decimal space-y-1.5 pl-5 text-muted-foreground">
                        <li>Bấm dấu <strong>+</strong> để đính kèm tệp PDF bài giảng của bạn.</li>
                        <li>Dán yêu cầu vừa chép vào ô nhắn tin rồi bấm gửi.</li>
                        <li>Bấm nút <strong>Sao chép (Copy)</strong> toàn bộ câu trả lời của Gemini.</li>
                      </ol>
                    </div>
                  </CardContent>
                </Card>

                {/* Step 3: Paste Gemini Answer */}
                <Card className="lg:col-span-6">
                  <CardHeader>
                    <CardTitle className="text-lg">
                      Bước 2: Dán câu trả lời từ Gemini
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="mode2-json-input"
                        className="text-[14px] font-semibold text-foreground"
                      >
                        Câu trả lời từ Gemini
                      </label>
                      <Textarea
                        id="mode2-json-input"
                        value={rawJsonInput}
                        onChange={(e) => setRawJsonInput(e.target.value)}
                        rows={11}
                        placeholder="Dán nguyên văn câu trả lời mà Gemini vừa tạo vào ô này..."
                        className="text-[14px] leading-relaxed"
                      />
                    </div>

                    {jsonErrorSummary && (
                      <div
                        role="alert"
                        className="space-y-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3.5 text-[14px] text-destructive"
                      >
                        <p className="flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          {jsonErrorSummary}
                        </p>
                        {jsonIssues.length > 0 && (
                          <ul className="max-h-40 list-disc space-y-1 overflow-y-auto pl-5 text-[13px]">
                            {jsonIssues.slice(0, 6).map((issue, idx) => (
                              <li key={idx}>{issue.message}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={!rawJsonInput}
                        onClick={() => {
                          setRawJsonInput("");
                          setJsonErrorSummary(null);
                          setJsonIssues([]);
                        }}
                      >
                        Xóa ô dán
                      </Button>
                      <Button
                        type="button"
                        onClick={handleValidateMode2Json}
                        disabled={!rawJsonInput.trim()}
                        className="min-h-[44px]"
                      >
                        <ClipboardCheck className="h-4 w-4" />
                        Xem trước bộ câu hỏi
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            {/* MODE 1: DIRECT GEMINI API */}
            <TabsContent value="mode1" className="space-y-4">
              {hasKeyConfigured === false && (
                <div className="flex flex-col gap-3 rounded-2xl border border-amber-300/70 bg-amber-50/80 p-4 text-[15px] text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-100 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2.5">
                    <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" />
                    <div>
                      <p className="font-semibold">Bạn chưa nhập Gemini API Key</p>
                      <p className="text-[14px] opacity-90">
                        Bạn có thể nhập Key ở mục Cài đặt hoặc chuyển sang cách tạo miễn phí qua web Gemini.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href="/settings"
                      className={buttonVariants({ size: "sm", variant: "outline" })}
                    >
                      Nhập Key ở Cài đặt
                    </Link>
                    <Button size="sm" onClick={switchToMode2KeepingContext}>
                      Dùng web Gemini miễn phí
                    </Button>
                  </div>
                </div>
              )}

              {mode1Alert && (
                <div
                  role="alert"
                  className="space-y-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-[15px] text-destructive"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                    <div className="space-y-1">
                      <p className="font-semibold">
                        {mode1Alert.code === "RATE_LIMIT"
                          ? "Gemini đang tạm bận hoặc hết lượt miễn phí lúc này"
                          : mode1Alert.code === "PAYLOAD_TOO_LARGE" ||
                              mode1Alert.code === "PAGE_LIMIT_EXCEEDED"
                            ? "Khoảng trang PDF hơi dài cho lượt tạo tự động"
                            : "Chưa tạo được tự động lúc này"}
                      </p>
                      <p className="text-[14px] leading-relaxed">{mode1Alert.message}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {mode1Alert.suggestMode2 && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={switchToMode2KeepingContext}
                        className="min-h-[44px]"
                      >
                        <ArrowRight className="h-4 w-4" />
                        Chuyển sang web Gemini
                      </Button>
                    )}
                    {mode1Alert.suggestSettings && (
                      <Link
                        href="/settings"
                        className={cn(buttonVariants({ size: "sm", variant: "outline" }), "min-h-[44px]")}
                      >
                        <Settings className="h-4 w-4" />
                        Kiểm tra Gemini API Key
                      </Link>
                    )}
                  </div>
                </div>
              )}

              <Card>
                <CardHeader>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle className="text-lg">Chọn tài liệu đầu vào</CardTitle>
                      <CardDescription className="text-sm">
                        Tối đa {MAX_PDF_SLICE_PAGES} trang / 10 MB hoặc dùng ghi chú chương.
                        {lastUsedModel ? ` · Vừa chạy: ${lastUsedModel}` : ""}
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Select
                        aria-label="Chọn Model Gemini"
                        value={savedAiModel}
                        onValueChange={setSavedAiModel}
                        className="min-h-[40px] w-48 text-xs"
                        options={[
                          { value: "auto", label: "Tự động theo API Key" },
                          { value: "gemini-2.5-flash", label: "gemini-2.5-flash" },
                          { value: "gemini-2.5-pro", label: "gemini-2.5-pro" },
                          { value: "gemini-2.0-flash", label: "gemini-2.0-flash" },
                          { value: "custom", label: "Tự nhập model..." },
                        ]}
                      />
                      {savedAiModel === "custom" && (
                        <Input
                          value={customModelInput}
                          onChange={(e) => setCustomModelInput(e.target.value)}
                          placeholder="VD: gemini-2.5-flash"
                          className="h-10 w-44 text-xs"
                        />
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-5">
                  {/* Source type radio cards */}
                  <div
                    role="radiogroup"
                    aria-label="Chọn nguồn dữ liệu đầu vào"
                    className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={mode1Source === "pdf"}
                      onClick={() => setMode1Source("pdf")}
                      className={cn(
                        "flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all",
                        mode1Source === "pdf"
                          ? "border-primary bg-primary/10 shadow-sm"
                          : "border-border bg-background/60 hover:bg-muted/60"
                      )}
                    >
                      <FileText className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          Khoảng trang PDF giáo trình
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Tối đa {MAX_PDF_SLICE_PAGES} trang / 10 MB từ thư viện môn học.
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={mode1Source === "note"}
                      onClick={() => setMode1Source("note")}
                      className={cn(
                        "flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all",
                        mode1Source === "note"
                          ? "border-primary bg-primary/10 shadow-sm"
                          : "border-border bg-background/60 hover:bg-muted/60"
                      )}
                    >
                      <NotebookPen className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                      <div>
                        <p className="text-[15px] font-semibold text-foreground">
                          Ghi chú của Chương
                        </p>
                        <p className="text-[13px] text-muted-foreground">
                          Tạo đề trực tiếp từ bài ghi chú bạn đã soạn trong Góc học bài.
                        </p>
                      </div>
                    </button>
                  </div>

                  {/* PDF Source Details */}
                  {mode1Source === "pdf" ? (
                    documents.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-border p-6 text-center text-[15px] text-muted-foreground">
                        Môn học này chưa có tài liệu PDF nào. Bạn có thể tải PDF lên ở mục Học liệu
                        hoặc dùng{" "}
                        <button
                          type="button"
                          onClick={switchToMode2KeepingContext}
                          className="font-semibold text-primary underline"
                        >
                          web Gemini miễn phí
                        </button>
                        .
                      </div>
                    ) : (
                      <div className="space-y-4 rounded-xl border border-border bg-background/60 p-4">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div className="space-y-1.5 sm:col-span-2">
                            <label
                              htmlFor="mode1-pdf-select"
                              className="text-xs font-medium text-foreground"
                            >
                              Chọn tệp PDF trong môn
                            </label>
                            <Select
                              id="mode1-pdf-select"
                              value={selectedDocId}
                              onValueChange={setSelectedDocId}
                              options={documents.map((d) => ({
                                value: d.id,
                                label: `${d.title}${d.page_count ? ` (${d.page_count} trang)` : ""}`,
                              }))}
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-1.5">
                              <label
                                htmlFor="mode1-from-page"
                                className="text-xs font-medium text-foreground"
                              >
                                Từ trang
                              </label>
                              <Input
                                id="mode1-from-page"
                                type="number"
                                min={1}
                                value={fromPage}
                                onChange={(e) =>
                                  setFromPage(Math.max(1, Number.parseInt(e.target.value, 10) || 1))
                                }
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label
                                htmlFor="mode1-to-page"
                                className="text-xs font-medium text-foreground"
                              >
                                Đến trang
                              </label>
                              <Input
                                id="mode1-to-page"
                                type="number"
                                min={1}
                                value={toPage}
                                onChange={(e) =>
                                  setToPage(Math.max(1, Number.parseInt(e.target.value, 10) || 1))
                                }
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span
                            className={cn(
                              "font-medium",
                              isPageRangeValid ? "text-muted-foreground" : "text-destructive"
                            )}
                          >
                            {pageRangeCount > 0
                              ? `Đã chọn ${pageRangeCount} trang (giới hạn ${MAX_PDF_SLICE_PAGES} trang / lần)`
                              : "Khoảng trang không hợp lệ"}
                          </span>

                          {pageRangeCount > MAX_PDF_SLICE_PAGES && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={switchToMode2KeepingContext}
                            >
                              Chuyển sang Mode 2 cho PDF dài
                            </Button>
                          )}
                        </div>
                      </div>
                    )
                  ) : (
                    /* Note Source Details */
                    <div className="space-y-3 rounded-xl border border-border bg-background/60 p-4">
                      {!chapterId ? (
                        <p className="text-xs text-muted-foreground">
                          Vui lòng chọn một <strong>Chương</strong> ở mục 1 phía trên để nạp danh
                          sách ghi chú của chương đó.
                        </p>
                      ) : chapterNotes.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Chương này chưa có ghi chú nào. Hãy tạo ghi chú trong Workspace hoặc chọn
                          nguồn PDF.
                        </p>
                      ) : (
                        <>
                          <div className="space-y-1.5">
                            <label
                              htmlFor="mode1-note-select"
                              className="text-xs font-medium text-foreground"
                            >
                              Chọn ghi chú của chương
                            </label>
                            <Select
                              id="mode1-note-select"
                              value={selectedNoteId}
                              onValueChange={setSelectedNoteId}
                              options={chapterNotes.map((n) => ({
                                value: n.id,
                                label: n.title,
                              }))}
                            />
                          </div>
                          {selectedNote && (
                            <div className="max-h-36 overflow-y-auto rounded-lg border border-border bg-card p-3 text-xs text-muted-foreground whitespace-pre-wrap">
                              {selectedNote.content_text?.trim() || "(Ghi chú chưa có nội dung)"}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="text-xs text-muted-foreground">
                      {mode1ProgressText ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-primary">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          {mode1ProgressText}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                          Kết quả luôn qua bước Duyệt bản nháp trước khi lưu.
                        </span>
                      )}
                    </div>

                    <Button
                      type="button"
                      onClick={handleGenerateMode1}
                      disabled={generatingMode1}
                      className="min-h-[44px]"
                    >
                      {generatingMode1 ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Đang tạo bằng Gemini...
                        </>
                      ) : (
                        <>
                          <Bot className="h-4 w-4" />
                          Tạo bản nháp bằng Gemini API
                        </>
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}

export default function GenerateAiPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-9 w-72 animate-pulse rounded-xl bg-muted" />
          <div className="h-44 animate-pulse rounded-2xl bg-muted" />
        </div>
      }
    >
      <GenerateAiPageInner />
    </Suspense>
  );
}
