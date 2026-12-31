"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PDFDocument } from "pdf-lib";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  ImagePlus,
  KeyRound,
  Loader2,
  NotebookPen,
  RotateCcw,
  ScanText,
  Settings,
  Sparkles,
  Square,
  Trash2,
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
import { parseFlexibleQuestionsInput } from "@/lib/csv-questions";
import { resolveClientRepository } from "@/lib/data/repository";
import { getCachedPdf, putCachedPdf } from "@/lib/db/dexie";
import {
  compressImageFileForOcr,
  extractTextFromUploadedFile,
} from "@/lib/document-text-extract";
import {
  buildSmartPrompt,
  deduplicateQuizQuestions,
  type AiWorkflowMode,
  type HandoutAnswerMode,
  type PromptExportFormat,
  type QuestionFormatOption,
  type QuizImportPayload,
  type QuizImportQuestion,
} from "@/lib/schemas/ai-import";
import { cn, formatBytes } from "@/lib/utils";
import type { Chapter, Course, Difficulty, Note, StudyDocument } from "@/types/database";

const MAX_PDF_SLICE_BYTES = 10 * 1024 * 1024; // 10 MB per API call
const MAX_PDF_PAGES_PER_BATCH = 12;
const MAX_IMAGES_PER_BATCH = 4;
const MAX_QUESTIONS_PER_BATCH = 30;
const LOCAL_GEMINI_KEY_LS = "studyos_gemini_api_key";
const LOCAL_GEMINI_MODE_LS = "studyos_gemini_storage_mode";

type GeneratorMode = "mode2" | "mode1";
type Mode1SourceType = "images" | "upload" | "course_material" | "paste";

interface OcrImageItem {
  id: string;
  name: string;
  mimeType: "image/jpeg";
  data: string;
  previewUrl: string;
}

interface Mode1FallbackAlert {
  code: string;
  message: string;
  suggestMode2: boolean;
  suggestSettings?: boolean;
}

interface ParseIssueItem {
  path: string;
  message: string;
}

function resolveDocumentFetchUrl(doc: StudyDocument): string {
  if (doc.drive_file_id.startsWith("/")) return doc.drive_file_id;
  if (doc.drive_file_id.startsWith("demo-")) return "/sample-textbook.pdf";
  return `/api/drive/file/${encodeURIComponent(doc.drive_file_id)}`;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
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

function splitLongText(text: string, maxChars = 15000): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];
  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(clean.length, start + maxChars);
    if (end < clean.length) {
      const nl = clean.lastIndexOf("\n", end);
      if (nl > start + maxChars * 0.6) end = nl;
    }
    chunks.push(clean.slice(start, end).trim());
    start = end;
  }
  return chunks.filter(Boolean);
}

function GenerateAiPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const stopRequestedRef = useRef(false);
  const ocrInputRef = useRef<HTMLInputElement | null>(null);
  const fileUploadInputRef = useRef<HTMLInputElement | null>(null);
  const mode2FileInputRef = useRef<HTMLInputElement | null>(null);

  // Shared academic context
  const [loadingContext, setLoadingContext] = useState(true);
  const [courses, setCourses] = useState<Course[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [documents, setDocuments] = useState<StudyDocument[]>([]);
  const [chapterNotes, setChapterNotes] = useState<Note[]>([]);

  const [courseId, setCourseId] = useState("");
  const [chapterId, setChapterId] = useState(""); // "" = auto-classify by chapter_title

  // Workflow & generation configuration
  const [workflow, setWorkflow] = useState<AiWorkflowMode>("digitize_handout");
  const [answerMode, setAnswerMode] = useState<HandoutAnswerMode>("solve_missing");
  const [extractAll, setExtractAll] = useState(true);
  const [count, setCount] = useState<number>(50);
  const [questionFormat, setQuestionFormat] = useState<QuestionFormatOption>("mixed");
  const [difficulty, setDifficulty] = useState<Difficulty | "mixed">("mixed");
  const [extraNotes, setExtraNotes] = useState("");

  // Prompt format & custom editable prompt
  const [activeMode, setActiveMode] = useState<GeneratorMode>("mode2");
  const [promptExportFormat, setPromptExportFormat] = useState<PromptExportFormat>("csv");
  const [customPromptDraft, setCustomPromptDraft] = useState<string | null>(null);
  const [showPromptEditor, setShowPromptEditor] = useState(false);

  // Mode 2 state
  const [promptCopied, setPromptCopied] = useState(false);
  const [rawPasteInput, setRawPasteInput] = useState("");
  const [parseErrorSummary, setParseErrorSummary] = useState<string | null>(null);
  const [parseIssues, setParseIssues] = useState<ParseIssueItem[]>([]);

  // Mode 1 state
  const [mode1Source, setMode1Source] = useState<Mode1SourceType>("images");
  const [ocrImages, setOcrImages] = useState<OcrImageItem[]>([]);
  const [compressingImages, setCompressingImages] = useState(false);

  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedFileText, setUploadedFileText] = useState("");
  const [uploadedPdfPageCount, setUploadedPdfPageCount] = useState<number | null>(null);
  const [readingUploadedFile, setReadingUploadedFile] = useState(false);

  const [courseSubSource, setCourseSubSource] = useState<"pdf" | "note">("pdf");
  const [selectedDocId, setSelectedDocId] = useState("");
  const [fromPage, setFromPage] = useState(1);
  const [toPage, setToPage] = useState(10);
  const [selectedNoteId, setSelectedNoteId] = useState("");
  const [pastedSourceText, setPastedSourceText] = useState("");

  const [savedAiModel, setSavedAiModel] = useState("auto");
  const [customModelInput, setCustomModelInput] = useState("");
  const [lastUsedModel, setLastUsedModel] = useState<string | null>(null);
  const [hasKeyConfigured, setHasKeyConfigured] = useState<boolean | null>(null);
  const [generatingMode1, setGeneratingMode1] = useState(false);
  const [mode1ProgressText, setMode1ProgressText] = useState("");
  const [mode1Alert, setMode1Alert] = useState<Mode1FallbackAlert | null>(null);

  // Staging Reviewer state (accumulates multiple batches with dedup)
  const [stagedQuestions, setStagedQuestions] = useState<QuizImportQuestion[]>([]);
  const [draftRevision, setDraftRevision] = useState(0);
  const [draftSource, setDraftSource] = useState<"ai_bridge" | "ai_api">("ai_bridge");

  // Load initial courses & API key state
  useEffect(() => {
    let active = true;
    async function init() {
      setLoadingContext(true);
      try {
        const repo = await resolveClientRepository();
        const [courseItems, settings] = await Promise.all([
          repo.listCourses(),
          repo.getUserSettings(),
        ]);
        if (!active) return;

        const paramCourseId = searchParams.get("courseId");
        const activeCourses = courseItems
          .map((item) => item.course)
          .filter((c) => !c.archived_at || c.id === paramCourseId);
        setCourses(activeCourses);

        const defaultCourse =
          (paramCourseId && activeCourses.some((c) => c.id === paramCourseId)
            ? paramCourseId
            : activeCourses[0]?.id) ?? "";
        setCourseId(defaultCourse);

        let localKey = "";
        try {
          localKey = window.localStorage.getItem(LOCAL_GEMINI_KEY_LS)?.trim() ?? "";
        } catch {
          // ignore
        }

        const keyPresent = Boolean(settings?.has_gemini_key || localKey);
        setHasKeyConfigured(keyPresent);
        setSavedAiModel(settings?.ai_model || "auto");
        setActiveMode(keyPresent ? "mode1" : "mode2");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Không thể tải danh sách môn học.");
      } finally {
        if (active) setLoadingContext(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [searchParams]);

  // Load chapters & course PDFs whenever courseId changes
  useEffect(() => {
    if (!courseId) {
      setChapters([]);
      setDocuments([]);
      setSelectedDocId("");
      return;
    }
    let active = true;
    async function loadCourseContext() {
      try {
        const repo = await resolveClientRepository();
        const hub = await repo.getCourseHubData(courseId);
        if (!active || !hub) return;

        setChapters(hub.chapters);
        const paramChapterId = searchParams.get("chapterId");
        if (paramChapterId && hub.chapters.some((ch) => ch.id === paramChapterId)) {
          setChapterId(paramChapterId);
        } else {
          setChapterId(""); // Default to auto-classify
        }

        const pdfDocs = hub.documents.filter(
          (doc) => doc.file_type === "pdf" && !doc.is_snapshot && !doc.deleted_at
        );
        setDocuments(pdfDocs);
        setSelectedDocId(pdfDocs[0]?.id ?? "");
        setChapterNotes(hub.notes ?? []);
        setSelectedNoteId(hub.notes?.[0]?.id ?? "");
      } catch {
        // ignore transient error
      }
    }
    void loadCourseContext();
    return () => {
      active = false;
    };
  }, [courseId, searchParams]);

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

  const chapterOrderById = useMemo(() => {
    const map = new Map<string, number>();
    chapters.forEach((ch, idx) => map.set(ch.id, idx));
    return map;
  }, [chapters]);

  const chapterLabelById = useMemo(() => {
    const map = new Map<string, string>();
    chapters.forEach((ch, idx) => {
      const clean = ch.title.trim();
      map.set(ch.id, /^chương\s+\d+/i.test(clean) ? clean : `Chương ${idx + 1}: ${clean}`);
    });
    return map;
  }, [chapters]);

  const visibleCourseNotes = useMemo(() => {
    const scoped = chapterId
      ? chapterNotes.filter((n) => n.chapter_id === chapterId)
      : chapterNotes;
    return scoped.slice().sort((a, b) => {
      const orderA = a.chapter_id ? (chapterOrderById.get(a.chapter_id) ?? 9999) : 10000;
      const orderB = b.chapter_id ? (chapterOrderById.get(b.chapter_id) ?? 9999) : 10000;
      if (orderA !== orderB) return orderA - orderB;
      return b.updated_at.localeCompare(a.updated_at);
    });
  }, [chapterNotes, chapterId, chapterOrderById]);

  useEffect(() => {
    setSelectedNoteId((prev) => {
      if (prev && visibleCourseNotes.some((n) => n.id === prev)) return prev;
      return visibleCourseNotes[0]?.id ?? "";
    });
  }, [visibleCourseNotes]);

  const generatedPrompt = useMemo(() => {
    return buildSmartPrompt({
      courseName: selectedCourse?.name ?? "Môn học",
      chapterTitle: selectedChapter?.title,
      outputType: "quiz_batch",
      count: Math.max(1, Number(count) || 30),
      difficulty,
      questionFormat,
      workflow,
      answerMode,
      exportFormat: activeMode === "mode2" ? promptExportFormat : "json",
      extractAll: workflow === "digitize_handout" && extractAll,
      autoSplitChapters: !chapterId,
      extraNotes,
    });
  }, [
    selectedCourse?.name,
    selectedChapter?.title,
    count,
    difficulty,
    questionFormat,
    workflow,
    answerMode,
    activeMode,
    promptExportFormat,
    extractAll,
    chapterId,
    extraNotes,
  ]);

  const effectivePrompt = customPromptDraft ?? generatedPrompt;

  const mergeIntoStaging = useCallback(
    (incoming: QuizImportQuestion[], source: "ai_bridge" | "ai_api", silent = false) => {
      setDraftSource(source);
      setStagedQuestions((prev) => {
        const res = deduplicateQuizQuestions(prev, incoming);
        if (!silent) {
          if (res.skippedCount > 0) {
            toast.success(
              `Đã thêm ${res.addedCount} câu mới (lọc bỏ ${res.skippedCount} câu trùng). Tổng bản nháp: ${res.merged.length} câu.`
            );
          } else {
            toast.success(
              prev.length > 0
                ? `Đã cộng dồn ${res.addedCount} câu mới. Tổng bản nháp: ${res.merged.length} câu.`
                : `Đã đọc ${res.addedCount} câu hỏi! Hãy rà soát trước khi lưu.`
            );
          }
        }
        return res.merged;
      });
      setDraftRevision((r) => r + 1);
    },
    []
  );

  const handleCopyPrompt = async () => {
    const ok = await copyTextSafe(effectivePrompt);
    if (ok) {
      setPromptCopied(true);
      toast.success(
        promptExportFormat === "csv"
          ? "Đã copy Prompt (xuất CSV)! Dán kèm ảnh/file vào ChatGPT, Claude hoặc Gemini."
          : "Đã copy Prompt (xuất JSON)! Dán kèm ảnh/file vào ChatGPT, Claude hoặc Gemini."
      );
      window.setTimeout(() => setPromptCopied(false), 2500);
    } else {
      toast.error("Không thể copy tự động. Hãy bấm 'Chỉnh sửa Prompt' để bôi đen & copy.");
    }
  };

  const handleParseMode2 = (raw: string, clearPasteOnSuccess = true) => {
    setParseErrorSummary(null);
    setParseIssues([]);
    const parsed = parseFlexibleQuestionsInput(raw);
    if (!parsed.ok) {
      setParseErrorSummary(parsed.errorSummary);
      setParseIssues(parsed.issues);
      toast.error("Chưa đọc được dữ liệu — xem hướng dẫn lỗi bên dưới.");
      return;
    }
    mergeIntoStaging(parsed.questions, "ai_bridge");
    if (clearPasteOnSuccess) {
      setRawPasteInput("");
    }
  };

  const handleMode2FileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith(".json") || lower.endsWith(".csv") || lower.endsWith(".txt")) {
        const text = await file.text();
        handleParseMode2(text, false);
      } else if (lower.endsWith(".xlsx")) {
        const extracted = await extractTextFromUploadedFile(file);
        handleParseMode2(extracted.text, false);
      } else {
        toast.error("Hãy chọn file .csv, .xlsx hoặc .json để nhập trực tiếp.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể đọc tệp.");
    }
  };

  const handlePickOcrImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    setCompressingImages(true);
    try {
      const added: OcrImageItem[] = [];
      for (const file of files) {
        const compressed = await compressImageFileForOcr(file);
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          ...compressed,
        });
      }
      setOcrImages((prev) => [...prev, ...added]);
      toast.success(`Đã thêm ${added.length} ảnh sẵn sàng OCR.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể xử lý ảnh.");
    } finally {
      setCompressingImages(false);
    }
  };

  const handlePickUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadedFile(file);
    setUploadedFileText("");
    setUploadedPdfPageCount(null);
    setReadingUploadedFile(true);

    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith(".pdf")) {
        const buf = await file.arrayBuffer();
        const pdf = await PDFDocument.load(buf, { ignoreEncryption: true });
        setUploadedPdfPageCount(pdf.getPageCount());
        toast.success(`Đã nạp PDF "${file.name}" (${pdf.getPageCount()} trang).`);
      } else {
        const extracted = await extractTextFromUploadedFile(file);
        setUploadedFileText(extracted.text);
        toast.success(`Đã trích nội dung "${file.name}" (${extracted.text.length.toLocaleString("vi-VN")} ký tự).`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể đọc tệp đã chọn.");
      setUploadedFile(null);
    } finally {
      setReadingUploadedFile(false);
    }
  };

  const resolveApiHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    try {
      const mode = window.localStorage.getItem(LOCAL_GEMINI_MODE_LS);
      const localKey = window.localStorage.getItem(LOCAL_GEMINI_KEY_LS)?.trim();
      if (localKey && mode !== "supabase") {
        headers["x-gemini-api-key"] = localKey;
      }
    } catch {
      // ignore
    }
    return headers;
  };

  const callGenerateBatchApi = async (payload: Record<string, unknown>) => {
    const headers = resolveApiHeaders();
    const effectiveModel = customModelInput.trim() || savedAiModel || "auto";
    const response = await fetch("/api/ai/generate", {
      method: "POST",
      headers,
      body: JSON.stringify({
        outputType: "quiz_batch",
        courseName: selectedCourse?.name ?? "Môn học",
        chapterTitle: selectedChapter?.title,
        difficulty,
        questionFormat,
        workflow,
        answerMode,
        autoSplitChapters: !chapterId,
        ...(effectiveModel !== "auto" ? { model: effectiveModel } : {}),
        ...(customPromptDraft ? { customPrompt: customPromptDraft } : {}),
        ...payload,
      }),
    });

    const json = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      code?: string;
      error?: string;
      suggestMode2?: boolean;
      usedModel?: string;
      data?: QuizImportPayload;
    };

    if (!response.ok || !json.ok || !json.data) {
      const err = new Error(json.error ?? "Không thể sinh câu hỏi từ Gemini AI.") as Error & {
        code?: string;
        suggestMode2?: boolean;
      };
      err.code = json.code ?? "AI_ERROR";
      err.suggestMode2 = json.suggestMode2 ?? true;
      throw err;
    }
    if (json.usedModel) setLastUsedModel(json.usedModel);
    return json.data.questions;
  };

  const slicePdfRangeToBase64 = async (
    pdfBytes: ArrayBuffer,
    startPage: number,
    endPage: number
  ): Promise<string> => {
    const srcPdf = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    const totalPages = srcPdf.getPageCount();
    const safeStart = Math.max(1, Math.min(totalPages, startPage));
    const safeEnd = Math.max(safeStart, Math.min(totalPages, endPage));

    const outPdf = await PDFDocument.create();
    const pageIndices: number[] = [];
    for (let p = safeStart; p <= safeEnd; p += 1) pageIndices.push(p - 1);
    const copied = await outPdf.copyPages(srcPdf, pageIndices);
    copied.forEach((page) => outPdf.addPage(page));
    const slicedBytes = await outPdf.save();

    if (slicedBytes.byteLength > MAX_PDF_SLICE_BYTES) {
      throw new Error(
        `Đoạn PDF trang ${safeStart}–${safeEnd} nặng ${formatBytes(slicedBytes.byteLength)} (>10 MB). Hãy chia nhỏ ít trang hơn.`
      );
    }
    return uint8ArrayToBase64(slicedBytes);
  };

  const handleRunMode1 = async () => {
    if (!courseId || !selectedCourse) {
      toast.error("Vui lòng chọn môn học trước.");
      return;
    }
    stopRequestedRef.current = false;
    setMode1Alert(null);
    setGeneratingMode1(true);
    setMode1ProgressText("Đang chuẩn bị dữ liệu...");

    const collectedPrompts: string[] = stagedQuestions.map((q) => q.prompt_md);
    let totalAddedThisRun = 0;

    try {
      const targetTotal = Math.max(1, Math.min(1000, Number(count) || 30));
      const useExtractAll = workflow === "digitize_handout" && extractAll;

      // Branch A: OCR Images (<= 4 images per call)
      if (mode1Source === "images") {
        if (ocrImages.length === 0) {
          throw new Error("Hãy chọn ít nhất 1 ảnh chụp/scan đề cương.");
        }
        const totalBatches = Math.ceil(ocrImages.length / MAX_IMAGES_PER_BATCH);
        for (let b = 0; b < totalBatches; b += 1) {
          if (stopRequestedRef.current) break;
          const batchImgs = ocrImages.slice(
            b * MAX_IMAGES_PER_BATCH,
            (b + 1) * MAX_IMAGES_PER_BATCH
          );
          setMode1ProgressText(
            `Đang OCR mẻ ảnh ${b + 1}/${totalBatches} (${batchImgs.length} ảnh)... Đã gom ${totalAddedThisRun} câu`
          );
          const batchCount = useExtractAll
            ? undefined
            : Math.max(1, Math.ceil(targetTotal / totalBatches));
          const qs = await callGenerateBatchApi({
            images: batchImgs.map((img) => ({ mimeType: img.mimeType, data: img.data })),
            extractAll: useExtractAll,
            ...(batchCount ? { count: Math.min(100, batchCount) } : {}),
            noteText: extraNotes || undefined,
            avoidPrompts: collectedPrompts.slice(-80),
          });
          mergeIntoStaging(qs, "ai_api", true);
          qs.forEach((q) => collectedPrompts.push(q.prompt_md));
          totalAddedThisRun += qs.length;
        }
      }
      // Branch B: Uploaded PDF or existing Course PDF
      else if (
        (mode1Source === "upload" && uploadedFile?.name.toLowerCase().endsWith(".pdf")) ||
        (mode1Source === "course_material" && courseSubSource === "pdf")
      ) {
        let pdfBytes: ArrayBuffer;
        let rangeStart = 1;
        let rangeEnd = 1;

        if (mode1Source === "upload" && uploadedFile) {
          pdfBytes = await uploadedFile.arrayBuffer();
          rangeStart = 1;
          rangeEnd = uploadedPdfPageCount ?? 1;
        } else {
          if (!selectedDoc) throw new Error("Hãy chọn tài liệu PDF trong môn học.");
          setMode1ProgressText("Đang nạp file PDF...");
          const cachedBlob = await getCachedPdf(selectedDoc.id, selectedDoc.updated_at);
          if (cachedBlob) {
            pdfBytes = await cachedBlob.arrayBuffer();
          } else {
            const resp = await fetch(resolveDocumentFetchUrl(selectedDoc));
            if (!resp.ok) throw new Error("Không thể tải PDF từ bộ nhớ / Google Drive.");
            const blob = await resp.blob();
            await putCachedPdf(selectedDoc.id, selectedDoc.updated_at, blob).catch(() => undefined);
            pdfBytes = await blob.arrayBuffer();
          }
          const srcPdf = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
          rangeStart = Math.max(1, Math.min(srcPdf.getPageCount(), Number(fromPage) || 1));
          rangeEnd = Math.max(rangeStart, Math.min(srcPdf.getPageCount(), Number(toPage) || rangeStart));
        }

        const totalPagesInRange = rangeEnd - rangeStart + 1;
        const pageChunks: Array<{ start: number; end: number }> = [];
        const step = totalPagesInRange > MAX_PDF_PAGES_PER_BATCH ? MAX_PDF_PAGES_PER_BATCH : totalPagesInRange;
        for (let p = rangeStart; p <= rangeEnd; p += step) {
          pageChunks.push({ start: p, end: Math.min(rangeEnd, p + step - 1) });
        }

        // If asking for many questions from a short PDF range, split by count per chunk
        const runs: Array<{ start: number; end: number; reqCount?: number }> = [];
        if (useExtractAll) {
          for (const ch of pageChunks) runs.push({ ...ch });
        } else if (targetTotal > MAX_QUESTIONS_PER_BATCH) {
          let remaining = targetTotal;
          let chunkIdx = 0;
          while (remaining > 0) {
            const ch = pageChunks[chunkIdx % pageChunks.length];
            const take = Math.min(MAX_QUESTIONS_PER_BATCH, remaining);
            runs.push({ ...ch, reqCount: take });
            remaining -= take;
            chunkIdx += 1;
          }
        } else {
          for (let i = 0; i < pageChunks.length; i += 1) {
            runs.push({
              ...pageChunks[i],
              reqCount: Math.max(1, Math.ceil(targetTotal / pageChunks.length)),
            });
          }
        }

        for (let r = 0; r < runs.length; r += 1) {
          if (stopRequestedRef.current) break;
          const run = runs[r];
          setMode1ProgressText(
            `Đang xử lý mẻ ${r + 1}/${runs.length} (trang ${run.start}–${run.end})... Đã gom ${totalAddedThisRun} câu`
          );
          const pdfBase64 = await slicePdfRangeToBase64(pdfBytes, run.start, run.end);
          const qs = await callGenerateBatchApi({
            pdfBase64,
            extractAll: useExtractAll,
            ...(run.reqCount ? { count: Math.min(100, run.reqCount) } : {}),
            noteText: extraNotes || undefined,
            avoidPrompts: collectedPrompts.slice(-80),
          });
          mergeIntoStaging(qs, "ai_api", true);
          qs.forEach((q) => collectedPrompts.push(q.prompt_md));
          totalAddedThisRun += qs.length;
        }
      }
      // Branch C: Text sources (DOCX, XLSX, CSV, TXT, Course Note, Paste)
      else {
        let sourceText = "";
        if (mode1Source === "upload") {
          sourceText = uploadedFileText;
        } else if (mode1Source === "course_material" && courseSubSource === "note") {
          const foundNote = chapterNotes.find((n) => n.id === selectedNoteId);
          sourceText = foundNote?.content_text ?? "";
        } else {
          sourceText = pastedSourceText;
        }

        if (!sourceText.trim()) {
          throw new Error("Nội dung tài liệu đang trống. Hãy upload file hoặc dán văn bản.");
        }

        // Fast path: if uploaded Excel/CSV already matches THA column headers, offer direct parse!
        if (
          mode1Source === "upload" &&
          uploadedFile &&
          /\.(csv|xlsx)$/i.test(uploadedFile.name)
        ) {
          const direct = parseFlexibleQuestionsInput(sourceText);
          if (direct.ok && direct.questions.length > 0) {
            mergeIntoStaging(direct.questions, "ai_bridge");
            setMode1ProgressText("");
            return;
          }
        }

        const textChunks = splitLongText(sourceText, 15000);
        const runs: Array<{ text: string; reqCount?: number }> = [];

        if (useExtractAll) {
          for (const chunk of textChunks) runs.push({ text: chunk });
        } else {
          let remaining = targetTotal;
          let chunkIdx = 0;
          while (remaining > 0) {
            const take = Math.min(MAX_QUESTIONS_PER_BATCH, remaining);
            runs.push({ text: textChunks[chunkIdx % textChunks.length], reqCount: take });
            remaining -= take;
            chunkIdx += 1;
          }
        }

        for (let r = 0; r < runs.length; r += 1) {
          if (stopRequestedRef.current) break;
          const run = runs[r];
          setMode1ProgressText(
            `Đang xử lý mẻ ${r + 1}/${runs.length}... Đã gom ${totalAddedThisRun} câu`
          );
          const combinedNote = extraNotes
            ? `${extraNotes}\n\n---\n${run.text}`
            : run.text;
          const qs = await callGenerateBatchApi({
            noteText: combinedNote,
            extractAll: useExtractAll,
            ...(run.reqCount ? { count: Math.min(100, run.reqCount) } : {}),
            avoidPrompts: collectedPrompts.slice(-80),
          });
          mergeIntoStaging(qs, "ai_api", true);
          qs.forEach((q) => collectedPrompts.push(q.prompt_md));
          totalAddedThisRun += qs.length;
        }
      }

      if (stopRequestedRef.current) {
        toast.info(`Đã dừng sớm. Giữ lại ${totalAddedThisRun} câu đã tạo để bạn rà soát.`);
      } else {
        toast.success(`Hoàn tất! Đã gom ${totalAddedThisRun} câu hỏi vào bản nháp bên dưới.`);
      }
    } catch (err) {
      const e = err as Error & { code?: string; suggestMode2?: boolean };
      const code = e.code ?? "AI_ERROR";
      setMode1Alert({
        code,
        message:
          totalAddedThisRun > 0
            ? `${e.message} (Đã giữ lại ${totalAddedThisRun} câu tạo được trước đó — bạn có thể chuyển sang Copy Prompt CSV để làm nốt phần còn lại.)`
            : e.message,
        suggestMode2: e.suggestMode2 !== false,
        suggestSettings: code === "MISSING_API_KEY" || code === "INVALID_API_KEY",
      });
      toast.error(e.message);
    } finally {
      setGeneratingMode1(false);
      setMode1ProgressText("");
      stopRequestedRef.current = false;
    }
  };

  const stagedPayload: QuizImportPayload | null = useMemo(() => {
    if (stagedQuestions.length === 0) return null;
    return {
      version: "1.0",
      type: "quiz_batch",
      questions: stagedQuestions,
    };
  }, [stagedQuestions]);

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Link
            href={courseId ? `/exams?courseId=${encodeURIComponent(courseId)}` : "/exams"}
            className="hidden items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground lg:inline-flex"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại Phòng thi
          </Link>
          <h1 className="font-heading text-[24px] font-extrabold tracking-tight text-foreground sm:text-[30px]">
            Tạo Ngân hàng Câu hỏi AI
          </h1>
          <p className="text-sm text-muted-foreground">
            Số hóa đề cương có sẵn (OCR ảnh / Word / PDF / Excel) hoặc tự tạo bộ câu hỏi không giới hạn số lượng.
          </p>
        </div>

        <Link
          href="/settings"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-h-[40px] self-start sm:self-center")}
        >
          <KeyRound className="h-4 w-4 text-primary" />
          Cài đặt khóa AI
        </Link>
      </div>

      {/* Step 1: Course, Workflow & Flexible Parameters */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg">
            <GraduationCap className="h-5 w-5 text-primary" />
            1. Chọn mục tiêu & cấu hình
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {loadingContext ? (
            <div className="h-24 animate-pulse rounded-xl bg-muted" />
          ) : (
            <>
              {/* 2 Real-World Workflow Cards */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Chọn quy trình tạo ngân hàng câu hỏi">
                <button
                  type="button"
                  role="radio"
                  aria-checked={workflow === "digitize_handout"}
                  onClick={() => {
                    setWorkflow("digitize_handout");
                    setCustomPromptDraft(null);
                  }}
                  className={cn(
                    "flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    workflow === "digitize_handout"
                      ? "border-primary bg-primary/10 shadow-xs"
                      : "border-border bg-background/60 hover:bg-muted/60"
                  )}
                >
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                    <ScanText className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-heading text-sm font-bold text-foreground">
                      Số hóa đề cương / OCR có sẵn
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Ảnh chụp/scan, file Word, PDF, Excel giảng viên phát. Tự giải & điền đáp án nếu thiếu.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={workflow === "from_material"}
                  onClick={() => {
                    setWorkflow("from_material");
                    setCustomPromptDraft(null);
                  }}
                  className={cn(
                    "flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    workflow === "from_material"
                      ? "border-primary bg-primary/10 shadow-xs"
                      : "border-border bg-background/60 hover:bg-muted/60"
                  )}
                >
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                    <Sparkles className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-heading text-sm font-bold text-foreground">
                      Tự tạo từ tài liệu môn học
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Tạo bộ câu hỏi ôn thi mới từ giáo trình, slide, ghi chú (hỗ trợ chia mẻ tới 1.000 câu).
                    </p>
                  </div>
                </button>
              </div>

              {/* Course + Chapter */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="gen-course" className="text-sm font-medium text-foreground">
                    Môn học
                  </label>
                  <Select
                    id="gen-course"
                    value={courseId}
                    onValueChange={(val) => {
                      setCourseId(val);
                      setCustomPromptDraft(null);
                    }}
                    options={courses.map((c) => ({
                      value: c.id,
                      label: `${c.emoji} ${c.name}`,
                    }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="gen-chapter" className="text-sm font-medium text-foreground">
                    Gắn vào chương / chủ đề
                  </label>
                  <Select
                    id="gen-chapter"
                    value={chapterId}
                    onValueChange={(val) => {
                      setChapterId(val);
                      setCustomPromptDraft(null);
                    }}
                    options={[
                      { value: "", label: "✨ Tự phân loại theo chương/chủ đề trong tài liệu" },
                      ...chapters.map((ch) => ({ value: ch.id, label: ch.title })),
                    ]}
                  />
                </div>
              </div>

              {/* Handout answer mode OR From-material count & format */}
              {workflow === "digitize_handout" ? (
                <div className="grid grid-cols-1 gap-3 rounded-2xl border border-border bg-secondary/30 p-3.5 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Tình trạng đáp án trong đề cương
                    </p>
                    <div className="flex flex-col gap-1.5">
                      <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
                        <input
                          type="radio"
                          name="answer-mode"
                          checked={answerMode === "solve_missing"}
                          onChange={() => {
                            setAnswerMode("solve_missing");
                            setCustomPromptDraft(null);
                          }}
                          className="accent-primary"
                        />
                        <span>Chưa có / thiếu đáp án — <strong>AI tự giải & giải thích</strong></span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
                        <input
                          type="radio"
                          name="answer-mode"
                          checked={answerMode === "has_answers"}
                          onChange={() => {
                            setAnswerMode("has_answers");
                            setCustomPromptDraft(null);
                          }}
                          className="accent-primary"
                        />
                        <span>Đã có đáp án sẵn — <strong>OCR giữ nguyên đáp án gốc</strong></span>
                      </label>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
                      <input
                        type="checkbox"
                        checked={extractAll}
                        onChange={(e) => {
                          setExtractAll(e.target.checked);
                          setCustomPromptDraft(null);
                        }}
                        className="h-4 w-4 rounded border-input accent-primary"
                      />
                      <span>Trích xuất TOÀN BỘ câu hỏi trong tài liệu</span>
                    </label>
                    {!extractAll && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">Giới hạn số câu:</span>
                        <Input
                          type="number"
                          min={1}
                          max={2000}
                          value={count}
                          onChange={(e) => {
                            setCount(Math.max(1, Number(e.target.value) || 1));
                            setCustomPromptDraft(null);
                          }}
                          className="h-9 w-28"
                        />
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5 sm:col-span-1">
                    <label htmlFor="gen-count" className="text-sm font-medium text-foreground">
                      Số lượng câu hỏi (tự chia mẻ)
                    </label>
                    <Input
                      id="gen-count"
                      type="number"
                      min={1}
                      max={1000}
                      value={count}
                      onChange={(e) => {
                        setCount(Math.max(1, Math.min(1000, Number(e.target.value) || 1)));
                        setCustomPromptDraft(null);
                      }}
                    />
                    <div className="flex flex-wrap gap-1">
                      {[15, 30, 50, 100, 200, 500].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setCount(preset);
                            setCustomPromptDraft(null);
                          }}
                          className={cn(
                            "rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors",
                            count === preset
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-card text-muted-foreground hover:bg-muted"
                          )}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="gen-format" className="text-sm font-medium text-foreground">
                      Dạng câu hỏi
                    </label>
                    <Select
                      id="gen-format"
                      value={questionFormat}
                      onValueChange={(val) => {
                        setQuestionFormat(val as QuestionFormatOption);
                        setCustomPromptDraft(null);
                      }}
                      options={[
                        { value: "mixed", label: "Hỗn hợp (Trắc nghiệm + Tự luận)" },
                        { value: "mcq_only", label: "Chỉ Trắc nghiệm" },
                        { value: "open_ended_only", label: "Chỉ Tự luận / Ca lâm sàng" },
                      ]}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="gen-diff" className="text-sm font-medium text-foreground">
                      Độ khó
                    </label>
                    <Select
                      id="gen-diff"
                      value={difficulty}
                      onValueChange={(val) => {
                        setDifficulty(val as Difficulty | "mixed");
                        setCustomPromptDraft(null);
                      }}
                      options={[
                        { value: "mixed", label: "Hỗn hợp (Dễ → Khó)" },
                        { value: "easy", label: "Dễ (Nhớ / Hiểu)" },
                        { value: "medium", label: "Trung bình (Vận dụng)" },
                        { value: "hard", label: "Khó (Ca lâm sàng)" },
                      ]}
                    />
                  </div>
                </div>
              )}

              {/* Extra flexible instructions */}
              <div className="space-y-1.5">
                <label htmlFor="gen-extra" className="text-sm font-medium text-foreground">
                  Yêu cầu bổ sung cho AI (tùy chọn)
                </label>
                <Textarea
                  id="gen-extra"
                  value={extraNotes}
                  onChange={(e) => {
                    setExtraNotes(e.target.value);
                    setCustomPromptDraft(null);
                  }}
                  rows={2}
                  placeholder="VD: Tập trung vào liều thuốc cấp cứu, giữ nguyên số thứ tự câu, hoặc bỏ qua phần đáp án khoanh tay mờ..."
                />
              </div>

              {/* Editable Prompt Accordion */}
              <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPromptEditor((prev) => !prev)}
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    {showPromptEditor ? "Ẩn trình sửa Prompt" : "Xem / Tự chỉnh sửa Prompt trước khi chạy"}
                  </button>
                  {customPromptDraft !== null && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setCustomPromptDraft(null)}
                      className="h-7 px-2 text-xs"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Khôi phục prompt mặc định
                    </Button>
                  )}
                </div>
                {showPromptEditor && (
                  <Textarea
                    aria-label="Chỉnh sửa nội dung Prompt gửi cho AI"
                    value={effectivePrompt}
                    onChange={(e) => setCustomPromptDraft(e.target.value)}
                    rows={10}
                    className="font-mono text-xs leading-relaxed"
                  />
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Step 2: Choose Mode 2 (Copy Prompt CSV/JSON + External AI) or Mode 1 (Gemini API Direct) */}
      <Tabs value={activeMode} onValueChange={(v) => setActiveMode(v as GeneratorMode)}>
        <TabsList className="grid h-auto grid-cols-1 gap-1 sm:grid-cols-2">
          <TabsTrigger value="mode2" className="gap-2 py-2.5">
            <Copy className="h-4 w-4" />
            <span>Prompt linh hoạt (ChatGPT / Gemini / Claude ngoài)</span>
          </TabsTrigger>
          <TabsTrigger value="mode1" className="gap-2 py-2.5">
            <Bot className="h-4 w-4" />
            <span>Tạo trực tiếp qua Gemini API (OCR ảnh / File)</span>
          </TabsTrigger>
        </TabsList>

        {/* MODE 2: FLEXIBLE EXTERNAL AI BRIDGE (CSV / JSON) */}
        <TabsContent value="mode2" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-base">Bước A: Copy Prompt kèm định dạng xuất</CardTitle>
                  <CardDescription>
                    Dùng CSV sẽ ngắn gọn hơn ~60% so với JSON — rất hợp khi nhờ AI xuất hàng trăm câu hỏi.
                  </CardDescription>
                </div>

                <div className="inline-flex rounded-xl border border-border bg-muted/40 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPromptExportFormat("csv");
                      setCustomPromptDraft(null);
                    }}
                    className={cn(
                      "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                      promptExportFormat === "csv"
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    CSV gọn nhẹ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPromptExportFormat("json");
                      setCustomPromptDraft(null);
                    }}
                    className={cn(
                      "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                      promptExportFormat === "json"
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    JSON chuẩn
                  </button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-2.5">
              <Button type="button" onClick={handleCopyPrompt} className="min-h-[44px]">
                {promptCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {promptCopied
                  ? "Đã copy Prompt!"
                  : `Copy Prompt (xuất ${promptExportFormat.toUpperCase()})`}
              </Button>
              <span className="text-xs text-muted-foreground">
                Sau đó dán Prompt kèm ảnh/PDF/Word vào ChatGPT, Claude hoặc Gemini để AI trả kết quả.
              </span>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-base">Bước B: Dán kết quả (CSV hoặc JSON) hoặc tải file</CardTitle>
                  <CardDescription>
                    Tự nhận diện cả khối <code>```csv</code> lẫn <code>```json</code>. Có thể dán nhiều lần để <strong>cộng dồn</strong> (tự lọc trùng).
                  </CardDescription>
                </div>
                <div>
                  <input
                    ref={mode2FileInputRef}
                    type="file"
                    accept=".csv,.xlsx,.json,.txt"
                    className="sr-only"
                    onChange={handleMode2FileUpload}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => mode2FileInputRef.current?.click()}
                    className="min-h-[40px]"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-primary" />
                    Tải file CSV / Excel / JSON
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                aria-label="Dán kết quả CSV hoặc JSON từ AI"
                value={rawPasteInput}
                onChange={(e) => setRawPasteInput(e.target.value)}
                rows={7}
                placeholder={`Dán kết quả CSV hoặc JSON vào đây...\nVí dụ:\nchapter_title,question_type,difficulty,prompt_md,option_a,option_b,option_c,option_d,correct_option_ids,explanation_md,source_page`}
                className="font-mono text-xs"
              />

              {parseErrorSummary && (
                <div
                  role="alert"
                  className="space-y-1.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
                >
                  <p className="font-semibold">{parseErrorSummary}</p>
                  <ul className="list-disc space-y-0.5 pl-4">
                    {parseIssues.slice(0, 8).map((iss, idx) => (
                      <li key={idx}>
                        <strong>{iss.path}:</strong> {iss.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  disabled={!rawPasteInput.trim()}
                  onClick={() => handleParseMode2(rawPasteInput)}
                  className="min-h-[44px]"
                >
                  <ClipboardCheck className="h-4 w-4" />
                  {stagedQuestions.length > 0
                    ? `Kiểm tra & Cộng dồn (đang có ${stagedQuestions.length} câu)`
                    : "Kiểm tra & Xem trước"}
                </Button>
                {stagedQuestions.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setStagedQuestions([]);
                      setDraftRevision((r) => r + 1);
                    }}
                  >
                    Xóa bản nháp hiện tại
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* MODE 1: DIRECT GEMINI API (OCR IMAGES, UPLOAD PDF/DOCX/XLSX, COURSE MATERIAL, PASTE) */}
        <TabsContent value="mode1" className="space-y-4">
          {hasKeyConfigured === false && (
            <div className="flex flex-col gap-2 rounded-2xl border border-amber-300/70 bg-amber-50/90 p-3.5 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between">
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Chưa gắn khóa Gemini API. Bạn có thể thêm khóa trong Cài đặt hoặc dùng tab Prompt linh hoạt.
              </span>
              <Link href="/settings" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "shrink-0")}>
                <Settings className="h-4 w-4" />
                Mở Cài đặt
              </Link>
            </div>
          )}

          {mode1Alert && (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-2xl border border-destructive/40 bg-destructive/10 p-3.5 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between"
            >
              <span>{mode1Alert.message}</span>
              {mode1Alert.suggestMode2 && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setPromptExportFormat("csv");
                    setActiveMode("mode2");
                  }}
                  className="shrink-0"
                >
                  Chuyển sang Copy Prompt CSV
                  <ArrowRight className="h-4 w-4" />
                </Button>
              )}
            </div>
          )}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Chọn nguồn dữ liệu đưa vào AI</CardTitle>
              <CardDescription>
                Tự động chia nhỏ theo mẻ (≤4 ảnh / ≤12 trang PDF / ≤30 câu mỗi lượt) và tự lọc trùng câu hỏi.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    { id: "images", label: "Ảnh chụp / Scan", icon: Camera },
                    { id: "upload", label: "File PDF/Word/Excel", icon: Upload },
                    { id: "course_material", label: "Tài liệu trong môn", icon: FileText },
                    { id: "paste", label: "Dán văn bản", icon: NotebookPen },
                  ] as Array<{
                    id: Mode1SourceType;
                    label: string;
                    icon: React.ComponentType<{ className?: string }>;
                  }>
                ).map((item) => {
                  const Icon = item.icon;
                  const active = mode1Source === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setMode1Source(item.id)}
                      className={cn(
                        "flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors",
                        active
                          ? "border-primary bg-primary text-primary-foreground shadow-xs"
                          : "border-border bg-card text-muted-foreground hover:bg-muted"
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {mode1Source === "images" && (
                <div className="space-y-3">
                  <input
                    ref={ocrInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    onChange={handlePickOcrImages}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={compressingImages}
                      onClick={() => ocrInputRef.current?.click()}
                      className="min-h-[44px]"
                    >
                      {compressingImages ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ImagePlus className="h-4 w-4 text-primary" />
                      )}
                      Chọn ảnh / Chụp đề cương ({ocrImages.length})
                    </Button>
                    {ocrImages.length > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setOcrImages([])}
                      >
                        Xóa hết ảnh
                      </Button>
                    )}
                  </div>

                  {ocrImages.length > 0 && (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                      {ocrImages.map((img) => (
                        <div
                          key={img.id}
                          className="group relative overflow-hidden rounded-xl border border-border bg-muted"
                        >
                          <img
                            src={img.previewUrl}
                            alt={img.name}
                            className="h-24 w-full object-cover"
                          />
                          <button
                            type="button"
                            aria-label={`Xóa ảnh ${img.name}`}
                            onClick={() =>
                              setOcrImages((prev) => prev.filter((x) => x.id !== img.id))
                            }
                            className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white hover:bg-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {mode1Source === "upload" && (
                <div className="space-y-2.5">
                  <input
                    ref={fileUploadInputRef}
                    type="file"
                    accept=".pdf,.docx,.xlsx,.csv,.txt,.md"
                    className="sr-only"
                    onChange={handlePickUploadFile}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={readingUploadedFile}
                    onClick={() => fileUploadInputRef.current?.click()}
                    className="min-h-[44px]"
                  >
                    {readingUploadedFile ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4 text-primary" />
                    )}
                    Chọn file đề cương (.pdf, .docx, .xlsx, .csv, .txt)
                  </Button>
                  {uploadedFile && (
                    <p className="text-xs font-medium text-muted-foreground">
                      <CheckCircle2 className="mr-1 inline h-3.5 w-3.5 text-emerald-600" />
                      {uploadedFile.name} · {formatBytes(uploadedFile.size)}
                      {uploadedPdfPageCount ? ` · ${uploadedPdfPageCount} trang` : ""}
                      {uploadedFileText
                        ? ` · Đã trích ${uploadedFileText.length.toLocaleString("vi-VN")} ký tự`
                        : ""}
                    </p>
                  )}
                </div>
              )}

              {mode1Source === "course_material" && (
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={courseSubSource === "pdf" ? "default" : "outline"}
                      onClick={() => setCourseSubSource("pdf")}
                    >
                      PDF trong môn ({documents.length})
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={courseSubSource === "note" ? "default" : "outline"}
                      onClick={() => setCourseSubSource("note")}
                    >
                      Ghi chú ({visibleCourseNotes.length})
                    </Button>
                  </div>

                  {courseSubSource === "pdf" ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <Select
                          value={selectedDocId}
                          onValueChange={setSelectedDocId}
                          options={
                            documents.length > 0
                              ? documents.map((d) => ({ value: d.id, label: d.title }))
                              : [{ value: "", label: "Chưa có PDF trong môn này" }]
                          }
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Input
                          type="number"
                          min={1}
                          value={fromPage}
                          onChange={(e) => setFromPage(Math.max(1, Number(e.target.value) || 1))}
                          aria-label="Từ trang"
                          placeholder="Từ trang"
                        />
                        <Input
                          type="number"
                          min={fromPage}
                          value={toPage}
                          onChange={(e) => setToPage(Math.max(fromPage, Number(e.target.value) || fromPage))}
                          aria-label="Đến trang"
                          placeholder="Đến trang"
                        />
                      </div>
                    </div>
                  ) : (
                    <Select
                      value={selectedNoteId}
                      onValueChange={setSelectedNoteId}
                      options={
                        visibleCourseNotes.length > 0
                          ? visibleCourseNotes.map((n) => {
                              const prefix = n.chapter_id
                                ? `[${chapterLabelById.get(n.chapter_id) ?? "Chương"}] `
                                : "[Góc học chung] ";
                              return {
                                value: n.id,
                                label: chapterId ? n.title : `${prefix}${n.title}`,
                              };
                            })
                          : [
                              {
                                value: "",
                                label: chapterId
                                  ? "Chương này chưa có ghi chú nào"
                                  : "Chưa có ghi chú nào",
                              },
                            ]
                      }
                    />
                  )}
                </div>
              )}

              {mode1Source === "paste" && (
                <Textarea
                  value={pastedSourceText}
                  onChange={(e) => setPastedSourceText(e.target.value)}
                  rows={6}
                  placeholder="Dán nội dung đề cương, câu hỏi thô hoặc phần kiến thức cần tạo câu hỏi vào đây..."
                />
              )}

              {/* Optional model override */}
              <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>Model: <strong>{customModelInput.trim() || savedAiModel || "auto"}</strong></span>
                  {lastUsedModel && <Badge variant="outline">Đã dùng: {lastUsedModel}</Badge>}
                </div>
                <Input
                  value={customModelInput}
                  onChange={(e) => setCustomModelInput(e.target.value)}
                  placeholder="Ghi đè model (tùy chọn, VD: gemini-2.5-flash)"
                  className="h-9 sm:w-72 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  disabled={generatingMode1 || !courseId}
                  onClick={handleRunMode1}
                  className="min-h-[46px]"
                >
                  {generatingMode1 ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  {generatingMode1
                    ? mode1ProgressText || "Đang xử lý..."
                    : workflow === "digitize_handout"
                      ? "Bắt đầu OCR & Số hóa đề cương"
                      : `Bắt đầu tạo ${count} câu hỏi`}
                </Button>

                {generatingMode1 && (
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => {
                      stopRequestedRef.current = true;
                    }}
                    className="min-h-[46px]"
                  >
                    <Square className="h-4 w-4" />
                    Dừng & Xem câu đã tạo
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Staging Reviewer */}
      {stagedPayload && (
        <JsonDraftReviewer
          key={draftRevision}
          payload={stagedPayload}
          courseId={courseId}
          chapterId={chapterId || null}
          courses={courses}
          chapters={chapters}
          source={draftSource}
          onSaved={(result) => {
            setStagedQuestions([]);
            setDraftRevision((r) => r + 1);
            router.push(
              `/exams?tab=questions&courseId=${encodeURIComponent(result.courseId)}`
            );
          }}
          onCancel={() => {
            setStagedQuestions([]);
            setDraftRevision((r) => r + 1);
          }}
        />
      )}
    </div>
  );
}

export default function GenerateAiPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-10 w-72 animate-pulse rounded-xl bg-muted" />
          <div className="h-64 animate-pulse rounded-2xl bg-muted" />
        </div>
      }
    >
      <GenerateAiPageInner />
    </Suspense>
  );
}
