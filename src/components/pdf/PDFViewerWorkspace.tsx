"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Columns2,
  Crop,
  Eraser,
  Eye,
  EyeOff,
  HardDrive,
  HelpCircle,
  Highlighter,
  Loader2,
  MapPin,
  Maximize2,
  MousePointer,
  PenTool,
  Plus,
  Redo2,
  RefreshCw,
  StickyNote,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import {
  PdfInkOverlay,
  type PdfInkOverlayTool,
  type PdfInkSizePreset,
} from "@/components/pdf/PdfInkOverlay";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { resolveClientRepository } from "@/lib/data/repository";
import {
  deleteCachedPdf,
  getCachedPdf,
  putCachedPdf,
  putSnapshotBlob,
} from "@/lib/db/dexie";
import { cn } from "@/lib/utils";
import type {
  ClarifyItem,
  PdfAnnotation,
  PdfHighlightPosition,
  PdfHighlightRect,
  PdfInkLayerPosition,
  PdfInkStroke,
  PdfPinPosition,
  StudyDocument,
} from "@/types/database";

if (typeof window !== "undefined") {
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
}

export type PdfInteractionMode = "read" | "ink" | "highlight" | "pin" | "crop";

export type HighlightColorHex = "#FEF08A" | "#BAE6FD" | "#FECDD3";

export interface SnapshotInsertPayload {
  blob: Blob;
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
  sourceLabel: string;
  documentId: string;
  pageNumber: number;
  driveFileId?: string;
  localBlobKey: string;
}

export interface PDFViewerWorkspaceProps {
  doc: StudyDocument;
  initialPage?: number;
  isCloudDriveConnected?: boolean;
  isDemoMode?: boolean;
  onPageChange?: (page: number) => void;
  onInsertSnapshotToCanvas?: (payload: SnapshotInsertPayload) => void;
  onInsertSnapshotToNote?: (payload: SnapshotInsertPayload) => void;
  onClarifyCreated?: (item: ClarifyItem) => void;
  isPdfExpanded?: boolean;
  onTogglePdfExpanded?: () => void;
  className?: string;
}

const INK_COLOR_PRESETS = [
  { hex: "#1E293B", label: "Mực tối", swatchClass: "bg-slate-800 border-slate-600" },
  { hex: "#2563EB", label: "Xanh dương", swatchClass: "bg-blue-600 border-blue-700" },
  { hex: "#BC3461", label: "Hồng Berry", swatchClass: "bg-[#BC3461] border-[#9b284e]" },
  { hex: "#FACC15", label: "Vàng dạ quang", swatchClass: "bg-yellow-400 border-yellow-500" },
  { hex: "#16A34A", label: "Xanh lá", swatchClass: "bg-emerald-600 border-emerald-700" },
] as const;

const INK_SIZE_LABELS: { id: PdfInkSizePreset; label: string }[] = [
  { id: "thin", label: "Mảnh" },
  { id: "medium", label: "Vừa" },
  { id: "thick", label: "Đậm" },
];

interface HighlightColorConfig {
  hex: HighlightColorHex;
  label: string;
  meaning: string;
  bgClass: string;
  swatchClass: string;
}

const HIGHLIGHT_COLORS: HighlightColorConfig[] = [
  {
    hex: "#FEF08A",
    label: "Vàng",
    meaning: "Ý chính / Trọng tâm",
    bgClass: "bg-[#FEF08A]/55 dark:bg-[#FEF08A]/35",
    swatchClass: "bg-[#FEF08A] border-amber-400",
  },
  {
    hex: "#BAE6FD",
    label: "Xanh dương",
    meaning: "Định nghĩa / Công thức",
    bgClass: "bg-[#BAE6FD]/55 dark:bg-[#BAE6FD]/35",
    swatchClass: "bg-[#BAE6FD] border-sky-400",
  },
  {
    hex: "#FECDD3",
    label: "Hồng đỏ",
    meaning: "Chưa hiểu (Cần làm rõ)",
    bgClass: "bg-[#FECDD3]/65 dark:bg-[#FECDD3]/40",
    swatchClass: "bg-[#FECDD3] border-rose-400",
  },
];

function normalizeHighlightColor(rawColor: string): HighlightColorHex {
  const lower = rawColor.toLowerCase();
  if (lower === "yellow" || lower === "#fef08a") return "#FEF08A";
  if (lower === "blue" || lower === "#bae6fd") return "#BAE6FD";
  if (lower === "pink" || lower === "red" || lower === "#fecdd3") return "#FECDD3";
  return "#FEF08A";
}

function getHighlightConfig(rawColor: string): HighlightColorConfig {
  const hex = normalizeHighlightColor(rawColor);
  return HIGHLIGHT_COLORS.find((c) => c.hex === hex) ?? HIGHLIGHT_COLORS[0];
}

function isHighlightPosition(pos: unknown): pos is PdfHighlightPosition {
  return (
    Boolean(pos) &&
    typeof pos === "object" &&
    Array.isArray((pos as PdfHighlightPosition).rects)
  );
}

function isPinPosition(pos: unknown): pos is PdfPinPosition {
  return (
    Boolean(pos) &&
    typeof pos === "object" &&
    typeof (pos as PdfPinPosition).x_pct === "number" &&
    typeof (pos as PdfPinPosition).y_pct === "number"
  );
}

function isInkLayerPosition(pos: unknown): pos is PdfInkLayerPosition {
  return (
    Boolean(pos) &&
    typeof pos === "object" &&
    (pos as PdfInkLayerPosition).kind === "ink_layer" &&
    Array.isArray((pos as PdfInkLayerPosition).strokes)
  );
}

function resolveDocumentFetchUrl(doc: StudyDocument): string {
  if (doc.drive_file_id.startsWith("/")) {
    return doc.drive_file_id;
  }
  if (doc.drive_file_id.startsWith("demo-")) {
    return doc.file_type === "image" ? "" : "/sample-textbook.pdf";
  }
  return `/api/drive/file/${encodeURIComponent(doc.drive_file_id)}`;
}

function normalizeBlobForDoc(blob: Blob, doc: StudyDocument): Blob {
  if (blob.type && blob.type !== "application/octet-stream") {
    return blob;
  }
  const fallbackMime =
    doc.mime_type && doc.mime_type !== "application/octet-stream"
      ? doc.mime_type
      : doc.file_type === "image"
        ? "image/png"
        : "application/pdf";
  return new Blob([blob], { type: fallbackMime });
}

function mergeLineRects(rects: PdfHighlightRect[]): PdfHighlightRect[] {
  if (rects.length <= 1) return rects;
  const sorted = rects
    .slice()
    .sort((a, b) => (Math.abs(a.y_pct - b.y_pct) < 0.8 ? a.x_pct - b.x_pct : a.y_pct - b.y_pct));
  const merged: PdfHighlightRect[] = [];

  for (const rect of sorted) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Math.abs(prev.y_pct - rect.y_pct) < 1.1 &&
      Math.abs(prev.h_pct - rect.h_pct) < 1.5 &&
      rect.x_pct <= prev.x_pct + prev.w_pct + 1.2
    ) {
      const right = Math.max(prev.x_pct + prev.w_pct, rect.x_pct + rect.w_pct);
      const bottom = Math.max(prev.y_pct + prev.h_pct, rect.y_pct + rect.h_pct);
      prev.x_pct = Math.min(prev.x_pct, rect.x_pct);
      prev.y_pct = Math.min(prev.y_pct, rect.y_pct);
      prev.w_pct = right - prev.x_pct;
      prev.h_pct = bottom - prev.y_pct;
    } else {
      merged.push({ ...rect });
    }
  }
  return merged;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Không thể đọc dữ liệu ảnh."));
    };
    reader.onerror = () => reject(new Error("Lỗi FileReader."));
    reader.readAsDataURL(blob);
  });
}

interface MemoizedPdfPageProps {
  fileUrl: string;
  pageNumber: number;
  renderedWidth: number;
  onDocumentLoadSuccess: (numPages: number) => void;
  onDocumentLoadError: (err: Error) => void;
}

const MemoizedPdfPage = React.memo(function MemoizedPdfPage({
  fileUrl,
  pageNumber,
  renderedWidth,
  onDocumentLoadSuccess,
  onDocumentLoadError,
}: MemoizedPdfPageProps) {
  return (
    <Document
      file={fileUrl}
      suspense={false}
      onLoadSuccess={({ numPages }) => onDocumentLoadSuccess(numPages)}
      onLoadError={onDocumentLoadError}
      loading={
        <div className="flex min-h-[420px] w-[320px] items-center justify-center text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Đang render trang PDF...
        </div>
      }
    >
      <Page
        pageNumber={pageNumber}
        width={renderedWidth}
        suspense={false}
        renderTextLayer
        renderAnnotationLayer
        loading={
          <div className="flex min-h-[420px] w-[320px] items-center justify-center text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            Đang tải trang {pageNumber}...
          </div>
        }
      />
    </Document>
  );
});

export function PDFViewerWorkspace({
  doc,
  initialPage,
  isCloudDriveConnected = false,
  isDemoMode = false,
  onPageChange,
  onInsertSnapshotToCanvas,
  onInsertSnapshotToNote,
  onClarifyCreated,
  isPdfExpanded = false,
  onTogglePdfExpanded,
  className,
}: PDFViewerWorkspaceProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageStageRef = useRef<HTMLDivElement | null>(null);
  const isPointerDownRef = useRef(false);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const pointerTypeRef = useRef<string>("mouse");

  const [mode, setMode] = useState<PdfInteractionMode>("read");
  const [highlightColor, setHighlightColor] = useState<HighlightColorHex>("#FEF08A");

  const [numPages, setNumPages] = useState<number>(doc.page_count ?? 1);
  const [pageNumber, setPageNumber] = useState<number>(() =>
    Math.max(1, initialPage ?? doc.last_read_page ?? 1)
  );
  const [pageInput, setPageInput] = useState<string>(() =>
    String(Math.max(1, initialPage ?? doc.last_read_page ?? 1))
  );
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [containerWidth, setContainerWidth] = useState<number>(640);

  // Binary / ObjectURL state
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [cacheStatus, setCacheStatus] = useState<"loading" | "cached" | "online" | "error">(
    "loading"
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [imageLoadFailed, setImageLoadFailed] = useState<boolean>(false);

  // Annotations
  const [annotations, setAnnotations] = useState<PdfAnnotation[]>([]);
  const [activeHighlight, setActiveHighlight] = useState<PdfAnnotation | null>(null);
  const [activePin, setActivePin] = useState<PdfAnnotation | null>(null);
  const [pinDraftCoords, setPinDraftCoords] = useState<PdfPinPosition | null>(null);
  const [pinNoteDraft, setPinNoteDraft] = useState<string>("");
  const [savingAnnotation, setSavingAnnotation] = useState(false);
  const [creatingClarify, setCreatingClarify] = useState(false);

  // Pending selection (especially helpful for iPadOS touch selection)
  const [pendingSelection, setPendingSelection] = useState<{
    text: string;
    rects: PdfHighlightRect[];
  } | null>(null);

  // Region cropper state
  const [cropStart, setCropStart] = useState<{ x: number; y: number } | null>(null);
  const [cropRect, setCropRect] = useState<{ x: number; y: number; w: number; h: number } | null>(
    null
  );
  const [croppingBusy, setCroppingBusy] = useState(false);
  const [snapshotPreview, setSnapshotPreview] = useState<SnapshotInsertPayload | null>(null);

  // Direct Apple Pencil Ink Overlay state (per current page)
  const [inkStrokes, setInkStrokes] = useState<PdfInkStroke[]>([]);
  const [inkUndoStack, setInkUndoStack] = useState<PdfInkStroke[][]>([]);
  const [inkRedoStack, setInkRedoStack] = useState<PdfInkStroke[][]>([]);
  const [showInk, setShowInk] = useState(true);
  const [inkTool, setInkTool] = useState<PdfInkOverlayTool>("pen");
  const [inkColor, setInkColor] = useState<string>("#1E293B");
  const [inkSize, setInkSize] = useState<PdfInkSizePreset>("medium");
  const [pencilOnly, setPencilOnly] = useState<boolean>(() =>
    typeof window !== "undefined" && Boolean(window.matchMedia?.("(pointer: coarse)").matches)
  );
  const [inkSaveState, setInkSaveState] = useState<"idle" | "saving" | "saved">("saved");
  const inkSaveTimerRef = useRef<number | null>(null);
  const dirtyInkRef = useRef<{
    docId: string;
    pageNumber: number;
    strokes: PdfInkStroke[];
    existingAnnId: string | null;
  } | null>(null);
  const loadedInkPageKeyRef = useRef<string>("");

  // Sync pageNumber when doc or initialPage changes externally (e.g., deep-link)
  useEffect(() => {
    const target = Math.max(1, initialPage ?? doc.last_read_page ?? 1);
    setPageNumber(target);
    setPageInput(String(target));
    setNumPages(doc.page_count ?? 1);
    setActiveHighlight(null);
    setActivePin(null);
    setPinDraftCoords(null);
    setSnapshotPreview(null);
  }, [doc.id, initialPage]);

  // Observe container width for crisp responsive PDF sizing
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const updateWidth = () => {
      const next = Math.max(260, el.clientWidth - 24);
      setContainerWidth(next);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Load PDF/Image binary from Dexie cache first, then network
  useEffect(() => {
    let active = true;
    let createdObjectUrl: string | null = null;

    async function loadBinary() {
      setCacheStatus("loading");
      setLoadError(null);
      setImageLoadFailed(false);
      setFileUrl(null);

      try {
        const cachedBlob = await getCachedPdf(doc.id, doc.updated_at);
        if (!active) return;

        if (cachedBlob) {
          const normalized = normalizeBlobForDoc(cachedBlob, doc);
          createdObjectUrl = URL.createObjectURL(normalized);
          setFileUrl(createdObjectUrl);
          setCacheStatus("cached");
          return;
        }

        const fetchUrl = resolveDocumentFetchUrl(doc);
        if (!fetchUrl) {
          throw new Error("Ảnh Demo chưa có dữ liệu trên thiết bị này. Hãy tải ảnh lên lại.");
        }
        const response = await fetch(fetchUrl);
        if (!response.ok) {
          throw new Error(`Không thể tải tài liệu (HTTP ${response.status}).`);
        }
        const rawBlob = await response.blob();
        if (!active) return;

        const blob = normalizeBlobForDoc(rawBlob, doc);
        const stored = await putCachedPdf(doc.id, doc.updated_at, blob, doc.title);
        if (!active) return;

        createdObjectUrl = URL.createObjectURL(blob);
        setFileUrl(createdObjectUrl);
        setCacheStatus(stored ? "cached" : "online");
      } catch (err) {
        if (!active) return;
        const message =
          err instanceof Error
            ? err.message
            : "Không thể tải tài liệu. Kiểm tra kết nối mạng hoặc cache Offline.";
        setLoadError(message);
        setCacheStatus("error");
      }
    }

    void loadBinary();

    return () => {
      active = false;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [doc, reloadNonce]);

  // Load annotations for document
  useEffect(() => {
    let active = true;
    async function loadAnnotations() {
      try {
        const repo = await resolveClientRepository();
        const list = await repo.listPdfAnnotations(doc.id);
        if (active) setAnnotations(list);
      } catch {
        // Ignore transient errors
      }
    }
    void loadAnnotations();
    return () => {
      active = false;
    };
  }, [doc.id]);

  // Debounced auto-save last_read_page
  useEffect(() => {
    onPageChange?.(pageNumber);
    const timer = window.setTimeout(async () => {
      if (pageNumber === doc.last_read_page) return;
      try {
        const repo = await resolveClientRepository();
        await repo.updateDocument(doc.id, { last_read_page: pageNumber });
      } catch {
        // Non-fatal offline page save
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [pageNumber, doc.id, doc.last_read_page, onPageChange]);

  const pageAnnotations = useMemo(
    () => annotations.filter((ann) => ann.page_number === pageNumber),
    [annotations, pageNumber]
  );

  const highlightAnnotations = useMemo(
    () =>
      pageAnnotations.filter(
        (ann) => ann.annotation_type === "highlight" && isHighlightPosition(ann.position_data)
      ),
    [pageAnnotations]
  );

  const pinAnnotations = useMemo(
    () =>
      pageAnnotations.filter(
        (ann) => ann.annotation_type === "pin" && isPinPosition(ann.position_data)
      ),
    [pageAnnotations]
  );

  const pageInkAnnotation = useMemo(
    () => pageAnnotations.find((ann) => isInkLayerPosition(ann.position_data)) ?? null,
    [pageAnnotations]
  );

  const persistInkNow = useCallback(
    async (pending: {
      docId: string;
      pageNumber: number;
      strokes: PdfInkStroke[];
      existingAnnId: string | null;
    }) => {
      setInkSaveState("saving");
      try {
        const repo = await resolveClientRepository();
        const payload: PdfInkLayerPosition = {
          kind: "ink_layer",
          version: 1,
          strokes: pending.strokes,
        };

        if (pending.strokes.length === 0) {
          if (pending.existingAnnId) {
            await repo.deletePdfAnnotation(pending.existingAnnId);
            setAnnotations((prev) => prev.filter((a) => a.id !== pending.existingAnnId));
          }
        } else if (pending.existingAnnId) {
          const updated = await repo.updatePdfAnnotation(pending.existingAnnId, {
            position_data: payload,
          });
          setAnnotations((prev) =>
            prev.map((a) => (a.id === updated.id ? updated : a))
          );
        } else {
          const created = await repo.createPdfAnnotation({
            document_id: pending.docId,
            page_number: pending.pageNumber,
            annotation_type: "highlight",
            color: "#ink",
            selected_text: null,
            note_content: "ink_layer",
            position_data: payload,
          });
          setAnnotations((prev) => [...prev, created]);
        }
        setInkSaveState("saved");
      } catch {
        setInkSaveState("idle");
      }
    },
    []
  );

  const flushPendingInkSave = useCallback(() => {
    if (inkSaveTimerRef.current) {
      window.clearTimeout(inkSaveTimerRef.current);
      inkSaveTimerRef.current = null;
    }
    const pending = dirtyInkRef.current;
    if (pending) {
      dirtyInkRef.current = null;
      void persistInkNow(pending);
    }
  }, [persistInkNow]);

  useEffect(() => {
    return () => {
      flushPendingInkSave();
    };
  }, [flushPendingInkSave]);

  // Sync ink strokes when switching documents/pages or when initial page annotations arrive
  useEffect(() => {
    const key = `${doc.id}:${pageNumber}`;
    if (loadedInkPageKeyRef.current !== key) {
      loadedInkPageKeyRef.current = key;
      const savedStrokes =
        pageInkAnnotation && isInkLayerPosition(pageInkAnnotation.position_data)
          ? pageInkAnnotation.position_data.strokes
          : [];
      setInkStrokes(savedStrokes);
      setInkUndoStack([]);
      setInkRedoStack([]);
      setInkSaveState("saved");
    } else if (
      !dirtyInkRef.current &&
      inkUndoStack.length === 0 &&
      inkRedoStack.length === 0 &&
      inkStrokes.length === 0 &&
      pageInkAnnotation &&
      isInkLayerPosition(pageInkAnnotation.position_data) &&
      pageInkAnnotation.position_data.strokes.length > 0
    ) {
      setInkStrokes(pageInkAnnotation.position_data.strokes);
    }
  }, [
    doc.id,
    pageNumber,
    pageInkAnnotation,
    inkStrokes.length,
    inkUndoStack.length,
    inkRedoStack.length,
  ]);

  const scheduleInkChange = useCallback(
    (nextStrokes: PdfInkStroke[], pushUndo = true) => {
      if (pushUndo) {
        setInkUndoStack((prev) => [...prev.slice(-29), inkStrokes]);
        setInkRedoStack([]);
      }
      setInkStrokes(nextStrokes);
      setInkSaveState("saving");

      const pending = {
        docId: doc.id,
        pageNumber,
        strokes: nextStrokes,
        existingAnnId: pageInkAnnotation?.id ?? null,
      };
      dirtyInkRef.current = pending;

      if (inkSaveTimerRef.current) {
        window.clearTimeout(inkSaveTimerRef.current);
      }
      inkSaveTimerRef.current = window.setTimeout(() => {
        inkSaveTimerRef.current = null;
        dirtyInkRef.current = null;
        void persistInkNow(pending);
      }, 750);
    },
    [doc.id, pageNumber, pageInkAnnotation?.id, inkStrokes, persistInkNow]
  );

  const handleInkUndo = () => {
    if (inkUndoStack.length === 0) return;
    const prevStrokes = inkUndoStack[inkUndoStack.length - 1];
    setInkUndoStack((prev) => prev.slice(0, -1));
    setInkRedoStack((prev) => [...prev.slice(-29), inkStrokes]);
    scheduleInkChange(prevStrokes, false);
  };

  const handleInkRedo = () => {
    if (inkRedoStack.length === 0) return;
    const nextStrokes = inkRedoStack[inkRedoStack.length - 1];
    setInkRedoStack((prev) => prev.slice(0, -1));
    setInkUndoStack((prev) => [...prev.slice(-29), inkStrokes]);
    scheduleInkChange(nextStrokes, false);
  };

  const handleClearPageInk = () => {
    if (inkStrokes.length === 0) return;
    scheduleInkChange([], true);
    toast.success(`Đã xóa nét viết tay ở trang ${pageNumber}.`);
  };

  const goToPage = useCallback(
    (target: number) => {
      flushPendingInkSave();
      const clamped = Math.max(1, Math.min(numPages || 1, Math.round(target)));
      setPageNumber(clamped);
      setPageInput(String(clamped));
      setActiveHighlight(null);
      setActivePin(null);
      setPinDraftCoords(null);
      setPendingSelection(null);
    },
    [numPages, flushPendingInkSave]
  );

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(pageInput, 10);
    if (Number.isFinite(parsed)) {
      goToPage(parsed);
    } else {
      setPageInput(String(pageNumber));
    }
  };

  // Extract normalized % rects from current text selection inside pageStageRef
  const captureSelectionRects = useCallback((): {
    text: string;
    rects: PdfHighlightRect[];
  } | null => {
    const stage = pageStageRef.current;
    const selection = window.getSelection();
    if (!stage || !selection || selection.isCollapsed || selection.rangeCount === 0) {
      return null;
    }

    const text = selection.toString().replace(/\s+/g, " ").trim();
    if (!text) return null;

    const range = selection.getRangeAt(0);
    if (!stage.contains(range.commonAncestorContainer)) {
      return null;
    }

    if (doc.file_type === "pdf") {
      const textLayer = stage.querySelector(".react-pdf__Page__textContent");
      if (!textLayer) return null;
      const startEl =
        range.startContainer.nodeType === Node.TEXT_NODE
          ? range.startContainer.parentElement
          : (range.startContainer as Element | null);
      const endEl =
        range.endContainer.nodeType === Node.TEXT_NODE
          ? range.endContainer.parentElement
          : (range.endContainer as Element | null);
      if (!startEl || !endEl || !textLayer.contains(startEl) || !textLayer.contains(endEl)) {
        return null;
      }
    }

    const stageRect = stage.getBoundingClientRect();
    if (stageRect.width <= 0 || stageRect.height <= 0) return null;

    const rawRects = Array.from(range.getClientRects());
    const pctRects: PdfHighlightRect[] = [];

    for (const r of rawRects) {
      if (r.width < 2 || r.height < 2) continue;
      const x_pct = Math.max(0, Math.min(100, ((r.left - stageRect.left) / stageRect.width) * 100));
      const y_pct = Math.max(0, Math.min(100, ((r.top - stageRect.top) / stageRect.height) * 100));
      const w_pct = Math.max(0.5, Math.min(100 - x_pct, (r.width / stageRect.width) * 100));
      const h_pct = Math.max(0.5, Math.min(100 - y_pct, (r.height / stageRect.height) * 100));
      pctRects.push({
        x_pct: Number(x_pct.toFixed(2)),
        y_pct: Number(y_pct.toFixed(2)),
        w_pct: Number(w_pct.toFixed(2)),
        h_pct: Number(h_pct.toFixed(2)),
      });
    }

    const merged = mergeLineRects(pctRects);
    if (merged.length === 0) return null;
    return { text, rects: merged };
  }, [doc.file_type]);

  const persistHighlight = useCallback(
    async (text: string, rects: PdfHighlightRect[], color: HighlightColorHex) => {
      setSavingAnnotation(true);
      try {
        const repo = await resolveClientRepository();
        const created = await repo.createPdfAnnotation({
          document_id: doc.id,
          page_number: pageNumber,
          annotation_type: "highlight",
          color,
          selected_text: text,
          note_content: null,
          position_data: { rects },
        });
        setAnnotations((prev) => [...prev, created]);
        window.getSelection()?.removeAllRanges();
        setPendingSelection(null);
        const cfg = getHighlightConfig(color);
        toast.success(`Đã lưu highlight (${cfg.label}).`);
        if (color === "#FECDD3") {
          setActiveHighlight(created);
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Không thể lưu highlight.");
      } finally {
        setSavingAnnotation(false);
      }
    },
    [doc.id, pageNumber]
  );

  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (mode !== "highlight") return;
      if ((e.target as HTMLElement).closest("button")) return;

      isPointerDownRef.current = true;
      pointerStartRef.current = { x: e.clientX, y: e.clientY };
      pointerTypeRef.current = e.pointerType || "mouse";
      window.getSelection()?.removeAllRanges();
      setPendingSelection(null);
    },
    [mode]
  );

  const handleStagePointerCancel = useCallback(() => {
    isPointerDownRef.current = false;
    pointerStartRef.current = null;
  }, []);

  // Listen for text selection completion in highlight mode
  const handleStageSelectionEnd = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const start = pointerStartRef.current;
      const pointerType = e.pointerType || pointerTypeRef.current;
      const dx = start ? e.clientX - start.x : 0;
      const dy = start ? e.clientY - start.y : 0;

      isPointerDownRef.current = false;
      pointerStartRef.current = null;

      if (mode !== "highlight") return;
      if ((e.target as HTMLElement).closest("button")) return;

      const isMouse = pointerType === "mouse";
      const isCoarse =
        !isMouse &&
        (pointerType === "touch" ||
          (typeof window !== "undefined" &&
            Boolean(window.matchMedia?.("(pointer: coarse)").matches)));

      // Prevent a simple single mouse click from accidentally highlighting a line/paragraph
      if (!isCoarse) {
        if (!start || Math.hypot(dx, dy) < 5) {
          window.getSelection()?.removeAllRanges();
          setPendingSelection(null);
          return;
        }
      }

      window.setTimeout(() => {
        const captured = captureSelectionRects();
        if (!captured) return;
        if (isCoarse) {
          setPendingSelection(captured);
        } else {
          void persistHighlight(captured.text, captured.rects, highlightColor);
        }
      }, 40);
    },
    [mode, captureSelectionRects, persistHighlight, highlightColor]
  );

  // Track selectionchange so iPadOS touch handle adjustments update pendingSelection
  useEffect(() => {
    if (mode !== "highlight") {
      isPointerDownRef.current = false;
      pointerStartRef.current = null;
      setPendingSelection(null);
      return;
    }
    const onSelectionChange = () => {
      if (isPointerDownRef.current && pointerTypeRef.current === "mouse") {
        return;
      }
      const captured = captureSelectionRects();
      if (captured) {
        setPendingSelection(captured);
      }
    };
    const onWindowPointerUp = () => {
      isPointerDownRef.current = false;
    };
    document.addEventListener("selectionchange", onSelectionChange);
    window.addEventListener("pointerup", onWindowPointerUp);
    return () => {
      document.removeEventListener("selectionchange", onSelectionChange);
      window.removeEventListener("pointerup", onWindowPointerUp);
    };
  }, [mode, captureSelectionRects]);

  // Pin placement handler
  const handleStageClickForPin = (e: React.MouseEvent<HTMLDivElement>) => {
    if (mode !== "pin") return;
    if ((e.target as HTMLElement).closest("[data-pin-marker='true']")) return;
    const stage = pageStageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const x_pct = Number(
      Math.max(4, Math.min(96, ((e.clientX - rect.left) / rect.width) * 100)).toFixed(2)
    );
    const y_pct = Number(
      Math.max(4, Math.min(96, ((e.clientY - rect.top) / rect.height) * 100)).toFixed(2)
    );
    setActivePin(null);
    setActiveHighlight(null);
    setPinDraftCoords({ x_pct, y_pct });
    setPinNoteDraft("");
  };

  const handleSavePin = async () => {
    const content = pinNoteDraft.trim();
    if (!content) {
      toast.error("Vui lòng nhập nội dung ghi chú cho ghim.");
      return;
    }
    setSavingAnnotation(true);
    try {
      const repo = await resolveClientRepository();
      if (activePin) {
        const updated = await repo.updatePdfAnnotation(activePin.id, {
          note_content: content,
        });
        setAnnotations((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
        setActivePin(updated);
        toast.success("Đã cập nhật ghi chú ghim.");
      } else if (pinDraftCoords) {
        const created = await repo.createPdfAnnotation({
          document_id: doc.id,
          page_number: pageNumber,
          annotation_type: "pin",
          color: "#4F46E5",
          selected_text: null,
          note_content: content,
          position_data: pinDraftCoords,
        });
        setAnnotations((prev) => [...prev, created]);
        setPinDraftCoords(null);
        setActivePin(created);
        toast.success("Đã ghim ghi chú lên trang PDF.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu ghim ghi chú.");
    } finally {
      setSavingAnnotation(false);
    }
  };

  const handleDeleteAnnotation = async (ann: PdfAnnotation) => {
    try {
      const repo = await resolveClientRepository();
      await repo.deletePdfAnnotation(ann.id);
      setAnnotations((prev) => prev.filter((item) => item.id !== ann.id));
      if (activeHighlight?.id === ann.id) setActiveHighlight(null);
      if (activePin?.id === ann.id) setActivePin(null);
      toast.success(ann.annotation_type === "pin" ? "Đã xóa ghim." : "Đã xóa highlight.");
    } catch {
      toast.error("Không thể xóa chú thích.");
    }
  };

  const handlePushToClarify = async (opts: {
    title: string;
    detailMarkdown?: string;
    priority?: "normal" | "urgent";
    snapshotDriveFileId?: string | null;
  }) => {
    setCreatingClarify(true);
    try {
      const repo = await resolveClientRepository();
      const created = await repo.createClarifyItem({
        course_id: doc.course_id,
        chapter_id: doc.chapter_id,
        document_id: doc.id,
        page_number: pageNumber,
        snapshot_drive_file_id: opts.snapshotDriveFileId ?? null,
        title: opts.title.slice(0, 180),
        detail_markdown: opts.detailMarkdown ?? null,
        priority: opts.priority ?? "normal",
      });
      onClarifyCreated?.(created);
      toast.success("Đã đẩy vào mục Kiến thức cần làm rõ!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể tạo mục Làm rõ.");
    } finally {
      setCreatingClarify(false);
    }
  };

  // Region Cropper pointer handlers
  const getRelativeStageCoords = (clientX: number, clientY: number) => {
    const stage = pageStageRef.current;
    if (!stage) return null;
    const r = stage.getBoundingClientRect();
    const x = Math.max(0, Math.min(r.width, clientX - r.left));
    const y = Math.max(0, Math.min(r.height, clientY - r.top));
    return { x, y };
  };

  const handleCropPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== "crop") return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getRelativeStageCoords(e.clientX, e.clientY);
    if (!pt) return;
    setCropStart(pt);
    setCropRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const handleCropPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== "crop" || !cropStart) return;
    const pt = getRelativeStageCoords(e.clientX, e.clientY);
    if (!pt) return;
    const x = Math.min(cropStart.x, pt.x);
    const y = Math.min(cropStart.y, pt.y);
    const w = Math.abs(pt.x - cropStart.x);
    const h = Math.abs(pt.y - cropStart.y);
    setCropRect({ x, y, w, h });
  };

  const finalizeRegionCrop = async (rect: { x: number; y: number; w: number; h: number }) => {
    const stage = pageStageRef.current;
    if (!stage) return;

    const sourceCanvas = stage.querySelector<HTMLCanvasElement>("canvas.react-pdf__Page__canvas");
    const sourceImg = stage.querySelector<HTMLImageElement>("img[data-doc-image='true']");
    const sourceEl = sourceCanvas ?? sourceImg;
    if (!sourceEl) {
      toast.error("Trang tài liệu chưa sẵn sàng để cắt ảnh.");
      return;
    }

    const elRect = sourceEl.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    const offsetX = elRect.left - stageRect.left;
    const offsetY = elRect.top - stageRect.top;

    const naturalW = sourceCanvas ? sourceCanvas.width : sourceImg!.naturalWidth;
    const naturalH = sourceCanvas ? sourceCanvas.height : sourceImg!.naturalHeight;
    if (naturalW <= 0 || naturalH <= 0 || elRect.width <= 0 || elRect.height <= 0) {
      toast.error("Kích thước trang không hợp lệ.");
      return;
    }

    const scaleX = naturalW / elRect.width;
    const scaleY = naturalH / elRect.height;

    const sx = Math.max(0, (rect.x - offsetX) * scaleX);
    const sy = Math.max(0, (rect.y - offsetY) * scaleY);
    const sw = Math.min(naturalW - sx, rect.w * scaleX);
    const sh = Math.min(naturalH - sy, rect.h * scaleY);

    if (sw < 12 || sh < 12) {
      toast.error("Vùng chọn quá nhỏ. Kéo khung rộng hơn để cắt ảnh.");
      return;
    }

    setCroppingBusy(true);
    try {
      const maxWidth = 1200;
      const targetScale = sw > maxWidth ? maxWidth / sw : 1;
      const outW = Math.max(1, Math.round(sw * targetScale));
      const outH = Math.max(1, Math.round(sh * targetScale));

      const offscreen = document.createElement("canvas");
      offscreen.width = outW;
      offscreen.height = outH;
      const ctx = offscreen.getContext("2d");
      if (!ctx) throw new Error("Không thể khởi tạo canvas cắt ảnh.");

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(sourceEl, sx, sy, sw, sh, 0, 0, outW, outH);

      const mimeType = "image/webp";
      const blob = await new Promise<Blob>((resolve, reject) => {
        offscreen.toBlob(
          (result) => {
            if (result) resolve(result);
            else reject(new Error("Không thể xuất ảnh WebP."));
          },
          mimeType,
          0.8
        );
      });

      const localBlobKey = `snap-${doc.id}-p${pageNumber}-${Date.now()}`;
      await putSnapshotBlob(localBlobKey, blob, mimeType);
      const dataUrl = await blobToDataUrl(blob);

      let driveFileId: string | undefined;
      if (isCloudDriveConnected && !isDemoMode && navigator.onLine) {
        try {
          const formData = new FormData();
          formData.append(
            "file",
            new File([blob], `${localBlobKey}.webp`, { type: mimeType })
          );
          formData.append("courseId", doc.course_id);
          if (doc.chapter_id) formData.append("chapterId", doc.chapter_id);
          formData.append("title", `Snapshot ${doc.title} - Trang ${pageNumber}`);
          formData.append("isSnapshot", "true");

          const uploadRes = await fetch("/api/drive/upload", {
            method: "POST",
            body: formData,
          });
          if (uploadRes.ok) {
            const json = (await uploadRes.json()) as {
              driveFileId?: string;
              drive_file_id?: string;
              file?: { id?: string };
            };
            driveFileId = json.driveFileId ?? json.drive_file_id ?? json.file?.id;
          }
        } catch {
          // Offline / Drive upload optional fallback to Dexie
        }
      }

      setSnapshotPreview({
        blob,
        dataUrl,
        mimeType,
        width: outW,
        height: outH,
        sourceLabel: `Nguồn: ${doc.title} - Trang ${pageNumber}`,
        documentId: doc.id,
        pageNumber,
        driveFileId,
        localBlobKey,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể cắt ảnh vùng PDF.");
    } finally {
      setCroppingBusy(false);
    }
  };

  const handleCropPointerUp = () => {
    if (mode !== "crop" || !cropStart) return;
    const finalRect = cropRect;
    setCropStart(null);
    setCropRect(null);
    if (finalRect && finalRect.w >= 16 && finalRect.h >= 16) {
      void finalizeRegionCrop(finalRect);
    }
  };

  const pageNumberRef = useRef(pageNumber);
  pageNumberRef.current = pageNumber;
  const docMetaRef = useRef({ id: doc.id, pageCount: doc.page_count });
  docMetaRef.current = { id: doc.id, pageCount: doc.page_count };

  const handleDocumentLoadSuccess = useCallback(
    (loadedPages: number) => {
      setNumPages(loadedPages);
      if (pageNumberRef.current > loadedPages) {
        const clamped = Math.max(1, loadedPages);
        setPageNumber(clamped);
        setPageInput(String(clamped));
      }
      if (docMetaRef.current.pageCount !== loadedPages) {
        const targetDocId = docMetaRef.current.id;
        void resolveClientRepository()
          .then((repo) => repo.updateDocument(targetDocId, { page_count: loadedPages }))
          .catch(() => undefined);
      }
    },
    []
  );

  const handleDocumentLoadError = useCallback((err: Error) => {
    setLoadError(err.message || "Lỗi giải mã PDF.");
    setCacheStatus("error");
  }, []);

  const renderedWidth = Math.max(260, Math.round(Math.min(containerWidth, 920) * zoomScale));

  return (
    <section
      aria-label="Trình xem tài liệu PDF"
      className={cn(
        "flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm",
        className
      )}
    >
      {/* Top Toolbar: Mode Selector + Page Nav + Cache Status */}
      <div className="flex flex-col gap-2 border-b border-border bg-card/95 p-2.5 sm:p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Mode Selector Toolbar */}
          <div
            role="toolbar"
            aria-label="Chế độ tương tác PDF"
            className="flex flex-wrap items-center gap-1.5"
          >
            <Button
              type="button"
              size="sm"
              variant={mode === "read" ? "default" : "outline"}
              aria-pressed={mode === "read"}
              className="min-h-[44px] px-3 text-xs sm:text-sm"
              onClick={() => setMode("read")}
            >
              <MousePointer className="h-4 w-4" />
              Đọc
            </Button>

            <Button
              type="button"
              size="sm"
              variant={mode === "ink" ? "default" : "outline"}
              aria-pressed={mode === "ink"}
              className="min-h-[44px] px-3 text-xs sm:text-sm"
              onClick={() => {
                setMode("ink");
                setShowInk(true);
              }}
            >
              <PenTool className="h-4 w-4" />
              Viết tay
            </Button>

            <Button
              type="button"
              size="sm"
              variant={mode === "highlight" ? "default" : "outline"}
              aria-pressed={mode === "highlight"}
              className="min-h-[44px] px-3 text-xs sm:text-sm"
              onClick={() => setMode("highlight")}
            >
              <Highlighter className="h-4 w-4" />
              Highlight
            </Button>

            <Button
              type="button"
              size="sm"
              variant={mode === "pin" ? "default" : "outline"}
              aria-pressed={mode === "pin"}
              className="min-h-[44px] px-3 text-xs sm:text-sm"
              onClick={() => setMode("pin")}
            >
              <MapPin className="h-4 w-4" />
              Ghim Pin
            </Button>

            <Button
              type="button"
              size="sm"
              variant={mode === "crop" ? "default" : "outline"}
              aria-pressed={mode === "crop"}
              className="min-h-[44px] px-3 text-xs sm:text-sm"
              onClick={() => setMode("crop")}
            >
              <Crop className="h-4 w-4" />
              Cắt ảnh
            </Button>
          </div>

          {/* Visibility, Full-Width PDF & Offline Cache Status */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={!showInk}
              aria-label={showInk ? "Ẩn nét viết" : "Hiện nét viết"}
              title={showInk ? "Ẩn nét viết để xem bản gốc sạch chữ" : "Hiện lại nét viết"}
              onClick={() => setShowInk((prev) => !prev)}
              className="min-h-[40px] gap-1.5 px-2.5 text-xs"
            >
              {showInk ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">
                {showInk ? "Ẩn nét viết" : "Hiện nét viết"}
              </span>
            </Button>

            {onTogglePdfExpanded && (
              <Button
                type="button"
                size="sm"
                variant={isPdfExpanded ? "default" : "outline"}
                onClick={onTogglePdfExpanded}
                title={
                  isPdfExpanded
                    ? "Thu gọn về chế độ chia đôi với ghi chú"
                    : "Mở rộng PDF hết màn hình để viết tay rộng rãi hơn"
                }
                className="min-h-[40px] gap-1.5 px-2.5 text-xs"
              >
                {isPdfExpanded ? (
                  <>
                    <Columns2 className="h-3.5 w-3.5" />
                    <span>Chia đôi</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" />
                    <span>Mở rộng PDF</span>
                  </>
                )}
              </Button>
            )}

            {cacheStatus === "cached" && (
              <Badge variant="success" className="gap-1 py-1 text-[11px]">
                <HardDrive className="h-3 w-3" />
                Đã lưu Offline
              </Badge>
            )}
            {cacheStatus === "online" && (
              <Badge variant="secondary" className="gap-1 py-1 text-[11px]">
                <Cloud className="h-3 w-3" />
                Trực tuyến
              </Badge>
            )}
            {cacheStatus === "loading" && (
              <Badge variant="outline" className="gap-1 py-1 text-[11px]">
                <Loader2 className="h-3 w-3 animate-spin" />
                Đang tải...
              </Badge>
            )}
          </div>
        </div>

        {/* Ink Toolbar (when mode === "ink") */}
        {mode === "ink" && (
          <div
            role="toolbar"
            aria-label="Công cụ viết tay Apple Pencil"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/5 px-2.5 py-2"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Tool selector */}
              <Button
                type="button"
                size="sm"
                variant={inkTool === "pen" ? "default" : "outline"}
                onClick={() => setInkTool("pen")}
                className="min-h-[38px] px-2.5 text-xs"
              >
                <PenTool className="h-3.5 w-3.5" />
                Bút viết
              </Button>
              <Button
                type="button"
                size="sm"
                variant={inkTool === "highlighter" ? "default" : "outline"}
                onClick={() => setInkTool("highlighter")}
                className="min-h-[38px] px-2.5 text-xs"
              >
                <Highlighter className="h-3.5 w-3.5" />
                Dạ quang
              </Button>
              <Button
                type="button"
                size="sm"
                variant={inkTool === "eraser" ? "destructive" : "outline"}
                onClick={() => setInkTool("eraser")}
                className="min-h-[38px] px-2.5 text-xs"
              >
                <Eraser className="h-3.5 w-3.5" />
                Tẩy nét
              </Button>

              {/* 5 Ink Colors */}
              {inkTool !== "eraser" && (
                <div className="mx-1 flex items-center gap-1.5 border-l border-border/70 pl-2">
                  {INK_COLOR_PRESETS.map((preset) => {
                    const activeSwatch = inkColor === preset.hex;
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        aria-label={`Màu ${preset.label}`}
                        title={preset.label}
                        onClick={() => setInkColor(preset.hex)}
                        className={cn(
                          "h-7 w-7 rounded-full border-2 transition-transform",
                          preset.swatchClass,
                          activeSwatch
                            ? "scale-110 ring-2 ring-primary ring-offset-1"
                            : "opacity-85 hover:scale-105"
                        )}
                      />
                    );
                  })}
                </div>
              )}

              {/* 3 Stroke Sizes */}
              {inkTool !== "eraser" && (
                <div className="flex items-center gap-1 border-l border-border/70 pl-2">
                  {INK_SIZE_LABELS.map((sz) => (
                    <button
                      key={sz.id}
                      type="button"
                      onClick={() => setInkSize(sz.id)}
                      className={cn(
                        "rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors",
                        inkSize === sz.id
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={pencilOnly}
                onClick={() => setPencilOnly((prev) => !prev)}
                title="Bật để viết bằng Apple Pencil và dùng ngón tay cuộn/zoom không bị lem mực"
                className={cn(
                  "min-h-[36px] rounded-lg border px-2.5 text-[11px] font-semibold transition-colors",
                  pencilOnly
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                )}
              >
                {pencilOnly ? "Chỉ nhận Pencil ✓" : "Vẽ cả chuột/ngón tay"}
              </button>

              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label="Hoàn tác nét viết"
                disabled={inkUndoStack.length === 0}
                onClick={handleInkUndo}
                className="h-9 w-9"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label="Làm lại nét viết"
                disabled={inkRedoStack.length === 0}
                onClick={handleInkRedo}
                className="h-9 w-9"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={inkStrokes.length === 0}
                onClick={handleClearPageInk}
                className="h-9 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                Xóa trang
              </Button>

              <span className="font-mono text-[11px] text-muted-foreground">
                {inkSaveState === "saving" ? "Đang lưu..." : "Đã lưu nét"}
              </span>
            </div>
          </div>
        )}

        {/* Highlight Color Picker Sub-bar + Page & Zoom Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {mode === "highlight" ? (
            <div
              role="group"
              aria-label="Chọn màu highlight"
              className="flex flex-wrap items-center gap-1.5"
            >
              {HIGHLIGHT_COLORS.map((color) => {
                const selected = highlightColor === color.hex;
                return (
                  <button
                    key={color.hex}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setHighlightColor(color.hex)}
                    className={cn(
                      "inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected
                        ? "border-primary bg-primary/10 text-foreground shadow-sm"
                        : "border-border bg-background/60 text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn("h-3.5 w-3.5 rounded-full border", color.swatchClass)}
                    />
                    <span>{color.label}</span>
                    <span className="hidden text-[11px] text-muted-foreground sm:inline">
                      · {color.meaning}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {mode === "read" && "Cuộn & đọc tài liệu. Nhấn vào Highlight/Ghim có sẵn để xem."}
              {mode === "ink" &&
                (pencilOnly
                  ? "Đang bật chống tì tay: viết bằng Apple Pencil, cuộn/zoom bằng ngón tay."
                  : "Viết tự do bằng chuột, Apple Pencil hoặc ngón tay trực tiếp lên trang.")}
              {mode === "pin" && "Chạm/nhấp lên trang PDF để ghim ghi chú tại vị trí đó."}
              {mode === "crop" &&
                "Kéo khung chữ nhật trên trang PDF để cắt ảnh WebP chèn vào Canvas/Note."}
            </p>
          )}

          {/* Page Navigation + Zoom */}
          <div className="flex flex-wrap items-center gap-1.5">
            {doc.file_type === "pdf" && (
              <form onSubmit={handleJumpSubmit} className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Trang trước"
                  disabled={pageNumber <= 1}
                  onClick={() => goToPage(pageNumber - 1)}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>

                <div className="flex items-center gap-1 rounded-xl border border-border bg-background px-2 py-1 text-xs">
                  <span className="text-muted-foreground">Trang</span>
                  <Input
                    aria-label="Số trang hiện tại"
                    value={pageInput}
                    onChange={(e) => setPageInput(e.target.value)}
                    onBlur={() => {
                      const parsed = Number.parseInt(pageInput, 10);
                      if (Number.isFinite(parsed) && parsed !== pageNumber) {
                        goToPage(parsed);
                      } else {
                        setPageInput(String(pageNumber));
                      }
                    }}
                    className="h-7 min-h-0 w-12 border-0 bg-transparent px-1 py-0 text-center font-mono text-xs shadow-none focus-visible:ring-1"
                  />
                  <span className="font-mono text-muted-foreground tabular-nums">/ {numPages}</span>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Trang sau"
                  disabled={pageNumber >= numPages}
                  onClick={() => goToPage(pageNumber + 1)}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </form>
            )}

            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Thu nhỏ"
                onClick={() => setZoomScale((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
              >
                <ZoomOut className="h-4 w-4" />
              </Button>
              <span className="min-w-[44px] text-center font-mono text-xs text-muted-foreground tabular-nums">
                {Math.round(zoomScale * 100)}%
              </span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Phóng to"
                onClick={() => setZoomScale((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
              >
                <ZoomIn className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable PDF / Image Stage */}
      <div
        ref={scrollContainerRef}
        className="relative flex-1 overflow-auto bg-muted/40 p-3 sm:p-4"
      >
        {cacheStatus === "loading" && (
          <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm font-medium text-muted-foreground">
              Đang chuẩn bị giáo trình &amp; kiểm tra bộ nhớ đệm Offline...
            </p>
          </div>
        )}

        {cacheStatus === "error" && (
          <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-destructive/40 bg-destructive/5 p-6 text-center">
            <BookOpen className="h-8 w-8 text-destructive" />
            <p className="text-sm font-semibold text-destructive">
              {loadError ?? "Không thể mở tài liệu."}
            </p>
            <p className="max-w-md text-xs text-muted-foreground">
              Nếu bạn đang dùng Google Drive, hãy kiểm tra lại kết nối trong phần Cài đặt hoặc
              chuyển sang chế độ Demo.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                await deleteCachedPdf(doc.id).catch(() => undefined);
                setReloadNonce((n) => n + 1);
              }}
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              Tải lại tài liệu
            </Button>
          </div>
        )}

        {fileUrl && cacheStatus !== "error" && (
          <div className="mx-auto flex w-fit flex-col items-center">
            {/* Page Stage */}
            <div
              ref={pageStageRef}
              onPointerDown={handleStagePointerDown}
              onPointerUp={handleStageSelectionEnd}
              onPointerCancel={handleStagePointerCancel}
              onClick={handleStageClickForPin}
              className={cn(
                "relative overflow-hidden rounded-xl border border-border bg-white shadow-md",
                mode === "pin" && "cursor-crosshair",
                mode === "crop" && "select-none"
              )}
            >
              {doc.file_type === "pdf" ? (
                <MemoizedPdfPage
                  fileUrl={fileUrl}
                  pageNumber={pageNumber}
                  renderedWidth={renderedWidth}
                  onDocumentLoadSuccess={handleDocumentLoadSuccess}
                  onDocumentLoadError={handleDocumentLoadError}
                />
              ) : imageLoadFailed ? (
                <div className="flex min-h-[280px] w-[300px] max-w-full flex-col items-center justify-center gap-3 p-6 text-center sm:w-[420px]">
                  <BookOpen className="h-8 w-8 text-muted-foreground" />
                  <p className="text-sm font-semibold text-foreground">
                    Không hiển thị được ảnh trên trình duyệt này
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      await deleteCachedPdf(doc.id).catch(() => undefined);
                      setReloadNonce((n) => n + 1);
                    }}
                  >
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                    Tải lại ảnh
                  </Button>
                </div>
              ) : (
                /* Image Document Fallback */
                <img
                  src={fileUrl}
                  alt={doc.title}
                  data-doc-image="true"
                  decoding="async"
                  style={{ width: `${Math.max(240, renderedWidth)}px` }}
                  className="block h-auto max-w-none"
                  onError={() => setImageLoadFailed(true)}
                />
              )}

              {/* HighlightLayer */}
              <div
                aria-label="Lớp Highlight"
                className="pointer-events-none select-none absolute inset-0 z-10"
              >
                {highlightAnnotations.map((ann) => {
                  if (!isHighlightPosition(ann.position_data)) return null;
                  const cfg = getHighlightConfig(ann.color);
                  return ann.position_data.rects.map((rect, idx) => (
                    <button
                      key={`${ann.id}-${idx}`}
                      type="button"
                      aria-label={`Highlight ${cfg.label}: ${ann.selected_text ?? "Đoạn văn"}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActivePin(null);
                        setPinDraftCoords(null);
                        setActiveHighlight(ann);
                      }}
                      style={{
                        left: `${rect.x_pct}%`,
                        top: `${rect.y_pct}%`,
                        width: `${rect.w_pct}%`,
                        height: `${rect.h_pct}%`,
                      }}
                      className={cn(
                        "pointer-events-auto absolute rounded-[3px] mix-blend-multiply transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        cfg.bgClass,
                        activeHighlight?.id === ann.id && "ring-2 ring-primary"
                      )}
                    />
                  ));
                })}
              </div>

              {/* PinLayer */}
              <div
                aria-label="Lớp Ghim ghi chú"
                className="pointer-events-none select-none absolute inset-0 z-20"
              >
                {pinAnnotations.map((ann) => {
                  if (!isPinPosition(ann.position_data)) return null;
                  const isActive = activePin?.id === ann.id;
                  return (
                    <button
                      key={ann.id}
                      type="button"
                      data-pin-marker="true"
                      aria-label={`Ghim ghi chú: ${ann.note_content ?? ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveHighlight(null);
                        setPinDraftCoords(null);
                        setActivePin(ann);
                        setPinNoteDraft(ann.note_content ?? "");
                      }}
                      style={{
                        left: `${ann.position_data.x_pct}%`,
                        top: `${ann.position_data.y_pct}%`,
                      }}
                      className={cn(
                        "pointer-events-auto absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-7 w-7 items-center justify-center rounded-full border-2 border-white shadow-md transition-transform",
                          isActive
                            ? "scale-110 bg-primary text-primary-foreground"
                            : "bg-indigo-600 text-white hover:scale-110"
                        )}
                      >
                        <StickyNote className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  );
                })}

                {pinDraftCoords && (
                  <span
                    style={{
                      left: `${pinDraftCoords.x_pct}%`,
                      top: `${pinDraftCoords.y_pct}%`,
                    }}
                    className="absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-amber-500 text-white shadow-md"
                  >
                    <Plus className="h-4 w-4" />
                  </span>
                )}
              </div>

              {/* Direct Apple Pencil Ink Overlay (non-destructive overlay on original PDF) */}
              <PdfInkOverlay
                strokes={inkStrokes}
                visible={showInk}
                active={mode === "ink"}
                tool={inkTool}
                color={inkColor}
                sizePreset={inkSize}
                pencilOnly={pencilOnly}
                onStrokesChange={(next) => scheduleInkChange(next, true)}
              />

              {/* RegionCropper Interactive Overlay (only mounted in crop mode) */}
              {mode === "crop" && (
                <div
                  role="application"
                  aria-label="Kéo để chọn vùng cắt ảnh"
                  onPointerDown={handleCropPointerDown}
                  onPointerMove={handleCropPointerMove}
                  onPointerUp={handleCropPointerUp}
                  onPointerCancel={handleCropPointerUp}
                  style={{ touchAction: "none" }}
                  className="absolute inset-0 z-30 cursor-crosshair bg-primary/5"
                >
                  {cropRect && (
                    <div
                      style={{
                        left: `${cropRect.x}px`,
                        top: `${cropRect.y}px`,
                        width: `${cropRect.w}px`,
                        height: `${cropRect.h}px`,
                      }}
                      className="pointer-events-none absolute border-2 border-dashed border-primary bg-primary/15 shadow-sm"
                    >
                      <span className="absolute -top-6 left-0 rounded bg-primary px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary-foreground">
                        {Math.round(cropRect.w)}×{Math.round(cropRect.h)}
                      </span>
                    </div>
                  )}
                  {croppingBusy && (
                    <div className="absolute inset-0 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
                      <span className="inline-flex items-center gap-2 rounded-xl bg-card px-4 py-2 text-xs font-semibold shadow-md">
                        <Loader2 className="h-4 w-4 animate-spin text-primary" />
                        Đang nén ảnh WebP...
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Floating Touch Selection Bar (iPadOS / Coarse touch) */}
      {pendingSelection && mode === "highlight" && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-primary/5 px-3 py-2">
          <p className="max-w-md truncate text-xs font-medium text-foreground">
            Đã chọn: &ldquo;{pendingSelection.text}&rdquo;
          </p>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              className="min-h-[44px]"
              disabled={savingAnnotation}
              onClick={() =>
                persistHighlight(
                  pendingSelection.text,
                  pendingSelection.rects,
                  highlightColor
                )
              }
            >
              <Highlighter className="h-4 w-4" />
              Lưu Highlight ({getHighlightConfig(highlightColor).label})
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Bỏ chọn"
              onClick={() => {
                window.getSelection()?.removeAllRanges();
                setPendingSelection(null);
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Active Highlight Popover Panel */}
      {activeHighlight && (
        <div
          role="dialog"
          aria-label="Chi tiết Highlight"
          className="border-t border-border bg-card p-3 shadow-lg sm:p-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-block h-3 w-3 rounded-full border",
                    getHighlightConfig(activeHighlight.color).swatchClass
                  )}
                />
                <span className="text-xs font-semibold text-foreground">
                  Highlight {getHighlightConfig(activeHighlight.color).label} ·{" "}
                  {getHighlightConfig(activeHighlight.color).meaning}
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  Trang {activeHighlight.page_number}
                </span>
              </div>
              {activeHighlight.selected_text && (
                <p className="line-clamp-3 rounded-xl bg-muted/60 px-3 py-2 text-xs leading-relaxed text-foreground">
                  &ldquo;{activeHighlight.selected_text}&rdquo;
                </p>
              )}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Đóng chi tiết highlight"
              onClick={() => setActiveHighlight(null)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={
                normalizeHighlightColor(activeHighlight.color) === "#FECDD3"
                  ? "default"
                  : "secondary"
              }
              className="min-h-[44px]"
              disabled={creatingClarify}
              onClick={() =>
                handlePushToClarify({
                  title: activeHighlight.selected_text
                    ? `Làm rõ (Trang ${activeHighlight.page_number}): ${activeHighlight.selected_text}`
                    : `Kiến thức chưa hiểu tại ${doc.title} - Trang ${activeHighlight.page_number}`,
                  detailMarkdown: activeHighlight.selected_text
                    ? `> ${activeHighlight.selected_text}\n\nNguồn: **${doc.title}** (Trang ${activeHighlight.page_number})`
                    : undefined,
                  priority:
                    normalizeHighlightColor(activeHighlight.color) === "#FECDD3"
                      ? "urgent"
                      : "normal",
                })
              }
            >
              <HelpCircle className="h-4 w-4" />
              {creatingClarify ? "Đang đẩy..." : "Đẩy vào Kiến thức cần làm rõ"}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="min-h-[44px] text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => handleDeleteAnnotation(activeHighlight)}
            >
              <Trash2 className="h-4 w-4" />
              Xóa
            </Button>
          </div>
        </div>
      )}

      {/* Active Pin / New Pin Popover Panel */}
      {(activePin || pinDraftCoords) && (
        <div
          role="dialog"
          aria-label="Ghim ghi chú PDF"
          className="border-t border-border bg-card p-3 shadow-lg sm:p-4"
        >
          <div className="flex items-center justify-between gap-2 pb-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <MapPin className="h-4 w-4 text-primary" />
              {activePin ? `Ghim tại Trang ${activePin.page_number}` : `Ghim mới tại Trang ${pageNumber}`}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Đóng ghim"
              onClick={() => {
                setActivePin(null);
                setPinDraftCoords(null);
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <Textarea
            aria-label="Nội dung ghi chú ghim"
            placeholder="Nhập ghi chú nhanh tại vị trí này trên trang PDF..."
            value={pinNoteDraft}
            onChange={(e) => setPinNoteDraft(e.target.value)}
            rows={2}
            className="min-h-[72px] text-sm"
          />

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                className="min-h-[44px]"
                disabled={savingAnnotation}
                onClick={handleSavePin}
              >
                <CheckCircle2 className="h-4 w-4" />
                {savingAnnotation ? "Đang lưu..." : "Lưu ghim"}
              </Button>
              {activePin && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="min-h-[44px] text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => handleDeleteAnnotation(activePin)}
                >
                  <Trash2 className="h-4 w-4" />
                  Xóa ghim
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Region Snapshot Action Popover */}
      {snapshotPreview && (
        <div
          role="dialog"
          aria-label="Chèn ảnh vừa cắt từ PDF"
          className="border-t border-border bg-card p-3 shadow-xl sm:p-4"
        >
          <div className="flex items-start gap-3">
            <img
              src={snapshotPreview.dataUrl}
              alt={snapshotPreview.sourceLabel}
              className="h-16 w-24 shrink-0 rounded-lg border border-border object-cover"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-xs font-semibold text-foreground">
                Đã cắt ảnh WebP ({snapshotPreview.width}×{snapshotPreview.height}px)
              </p>
              <p className="truncate text-[11px] text-muted-foreground">
                {snapshotPreview.sourceLabel}
                {snapshotPreview.driveFileId ? " · Đã tải lên Drive" : " · Đã lưu Dexie cục bộ"}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {onInsertSnapshotToCanvas && (
                  <Button
                    type="button"
                    size="sm"
                    className="min-h-[44px]"
                    onClick={() => {
                      onInsertSnapshotToCanvas(snapshotPreview);
                      setSnapshotPreview(null);
                      setMode("read");
                    }}
                  >
                    <PenTool className="h-4 w-4" />
                    Chèn vào Bảng vẽ Pencil
                  </Button>
                )}
                {onInsertSnapshotToNote && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="min-h-[44px]"
                    onClick={() => {
                      onInsertSnapshotToNote(snapshotPreview);
                      setSnapshotPreview(null);
                      setMode("read");
                    }}
                  >
                    <StickyNote className="h-4 w-4" />
                    Chèn vào Ghi chú
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-[44px]"
                  disabled={creatingClarify}
                  onClick={() => {
                    void handlePushToClarify({
                      title: `Cần làm rõ hình từ ${doc.title} (Trang ${snapshotPreview.pageNumber})`,
                      detailMarkdown: `${snapshotPreview.sourceLabel}`,
                      priority: "normal",
                      snapshotDriveFileId: snapshotPreview.driveFileId ?? null,
                    });
                    setSnapshotPreview(null);
                  }}
                >
                  <HelpCircle className="h-4 w-4" />
                  Đẩy vào Làm rõ
                </Button>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Đóng bảng chèn ảnh"
              onClick={() => setSnapshotPreview(null)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
