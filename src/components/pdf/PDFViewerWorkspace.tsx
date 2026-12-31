"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Crop,
  Eraser,
  Expand,
  Eye,
  EyeOff,
  HardDrive,
  HelpCircle,
  Highlighter,
  Loader2,
  Lock,
  MapPin,
  Moon,
  MoreHorizontal,
  MousePointer,
  PenTool,
  Plus,
  Redo2,
  RefreshCw,
  Shrink,
  StickyNote,
  Sun,
  Trash2,
  Undo2,
  Unlock,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import {
  PdfInkOverlay,
  resolvePdfInkShortcut,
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
    meaning: "Chưa hiểu (Thắc mắc)",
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

interface MemoizedPdfPageTileProps {
  pageNumber: number;
  renderedWidth: number;
}

const MemoizedPdfPageTile = React.memo(function MemoizedPdfPageTile({
  pageNumber,
  renderedWidth,
}: MemoizedPdfPageTileProps) {
  return (
    <Page
      pageNumber={pageNumber}
      width={renderedWidth}
      suspense={false}
      renderTextLayer
      renderAnnotationLayer
      loading={
        <div
          style={{
            width: `${renderedWidth}px`,
            minHeight: `${Math.round(renderedWidth * 1.414)}px`,
          }}
          className="flex items-center justify-center text-sm text-muted-foreground"
        >
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Đang tải trang {pageNumber}...
        </div>
      }
    />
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
  const pageContainerMapRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const isProgrammaticScrollRef = useRef(false);
  const programmaticScrollTimerRef = useRef<number | null>(null);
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
  const [pinchScale, setPinchScale] = useState<number | null>(null);
  const zoomScaleRef = useRef<number>(zoomScale);
  zoomScaleRef.current = zoomScale;
  const modeRef = useRef<PdfInteractionMode>(mode);
  modeRef.current = mode;
  const pinchRef = useRef<{
    initialDist: number;
    initialZoom: number;
    lastScaleRatio: number;
  } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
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
  const [snapshotClarifyDraft, setSnapshotClarifyDraft] = useState<{
    title: string;
    detail: string;
    priority: "normal" | "urgent";
  } | null>(null);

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
  const [inkScrollLocked, setInkScrollLocked] = useState<boolean>(false);
  const [desktopInkCollapsed, setDesktopInkCollapsed] = useState<boolean>(false);
  const [desktopInkPopover, setDesktopInkPopover] = useState<"style" | "more" | null>(null);
  const desktopInkDockRef = useRef<HTMLDivElement | null>(null);
  const [mountedPages, setMountedPages] = useState<Set<number>>(() => new Set([1, 2, 3]));
  const [documentLoadedNonce, setDocumentLoadedNonce] = useState<number>(0);
  const [pdfNightMode, setPdfNightMode] = useState<boolean>(false);
  const [assistiveOpen, setAssistiveOpen] = useState<boolean>(false);
  const [assistiveIdle, setAssistiveIdle] = useState<boolean>(false);
  const assistiveIdleTimerRef = useRef<number | null>(null);
  const [assistivePos, setAssistivePos] = useState<{
    edge: "left" | "right";
    topPx: number;
  }>({ edge: "left", topPx: 420 });
  const [assistiveDragCoords, setAssistiveDragCoords] = useState<{
    left: number;
    top: number;
  } | null>(null);
  const assistiveDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
    moved: boolean;
  } | null>(null);
  const assistiveContainerRef = useRef<HTMLDivElement | null>(null);

  const scheduleAssistiveIdle = useCallback(() => {
    setAssistiveIdle(false);
    if (assistiveIdleTimerRef.current) {
      window.clearTimeout(assistiveIdleTimerRef.current);
      assistiveIdleTimerRef.current = null;
    }
    assistiveIdleTimerRef.current = window.setTimeout(() => {
      assistiveIdleTimerRef.current = null;
      setAssistiveIdle(true);
    }, 2500);
  }, []);

  useEffect(() => {
    if (assistiveOpen) {
      setAssistiveIdle(false);
      if (assistiveIdleTimerRef.current) {
        window.clearTimeout(assistiveIdleTimerRef.current);
        assistiveIdleTimerRef.current = null;
      }
      return;
    }
    scheduleAssistiveIdle();
    return () => {
      if (assistiveIdleTimerRef.current) {
        window.clearTimeout(assistiveIdleTimerRef.current);
        assistiveIdleTimerRef.current = null;
      }
    };
  }, [assistiveOpen, mode, scheduleAssistiveIdle]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      setPdfNightMode(window.localStorage.getItem("tha:pdf-night-mode") === "1");
      const rawPos = window.localStorage.getItem("tha:pdf-assistive-pos");
      const maxTop = Math.max(80, window.innerHeight - 132);
      if (rawPos) {
        const parsed = JSON.parse(rawPos) as { edge?: string; topPx?: number };
        setAssistivePos({
          edge: parsed.edge === "right" ? "right" : "left",
          topPx:
            typeof parsed.topPx === "number" && Number.isFinite(parsed.topPx)
              ? Math.max(72, Math.min(maxTop, parsed.topPx))
              : Math.round(window.innerHeight * 0.62),
        });
      } else {
        setAssistivePos({
          edge: "left",
          topPx: Math.max(72, Math.min(maxTop, Math.round(window.innerHeight * 0.62))),
        });
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const togglePdfNightMode = useCallback(() => {
    setPdfNightMode((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem("tha:pdf-night-mode", next ? "1" : "0");
        } catch {
          // ignore
        }
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!assistiveOpen) return;
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (target && assistiveContainerRef.current?.contains(target)) return;
      setAssistiveOpen(false);
    };
    window.addEventListener("pointerdown", handleOutside);
    return () => window.removeEventListener("pointerdown", handleOutside);
  }, [assistiveOpen]);

  useEffect(() => {
    if (mode !== "ink") {
      setDesktopInkPopover(null);
    }
  }, [mode]);

  useEffect(() => {
    if (!desktopInkPopover) return;
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (target && desktopInkDockRef.current?.contains(target)) return;
      setDesktopInkPopover(null);
    };
    window.addEventListener("pointerdown", handleOutside);
    return () => window.removeEventListener("pointerdown", handleOutside);
  }, [desktopInkPopover]);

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
    setSnapshotClarifyDraft(null);
    if (initialPage && initialPage >= 1 && pageContainerMapRef.current.has(initialPage)) {
      window.requestAnimationFrame(() => {
        pageContainerMapRef.current
          .get(initialPage)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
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

  // Mobile/Tablet pinch-to-zoom (2 fingers) and double-tap quick zoom in read mode
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const getTouchDist = (touches: TouchList) => {
      const t0 = touches[0];
      const t1 = touches[1];
      return Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2 && modeRef.current !== "crop") {
        const dist = getTouchDist(e.touches);
        if (dist > 0) {
          pinchRef.current = {
            initialDist: dist,
            initialZoom: zoomScaleRef.current,
            lastScaleRatio: 1,
          };
          lastTapRef.current = null;
          e.preventDefault();
        }
        return;
      }

      if (e.touches.length === 1 && modeRef.current === "read") {
        const target = e.target as HTMLElement | null;
        if (target?.closest("button, a, input, textarea, [data-pin-marker='true']")) {
          return;
        }
        const touch = e.touches[0];
        const now = Date.now();
        const prev = lastTapRef.current;
        if (
          prev &&
          now - prev.time < 300 &&
          Math.hypot(touch.clientX - prev.x, touch.clientY - prev.y) < 28
        ) {
          lastTapRef.current = null;
          setZoomScale((z) => (Math.abs(z - 1) < 0.12 ? 1.6 : 1));
        } else {
          lastTapRef.current = { time: now, x: touch.clientX, y: touch.clientY };
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const active = pinchRef.current;
      if (!active || e.touches.length !== 2) return;
      e.preventDefault();
      const dist = getTouchDist(e.touches);
      const rawZoom = active.initialZoom * (dist / active.initialDist);
      const clampedZoom = Math.max(0.5, Math.min(3.0, rawZoom));
      const visualRatio = clampedZoom / active.initialZoom;
      active.lastScaleRatio = visualRatio;
      setPinchScale(visualRatio);
    };

    const commitPinch = () => {
      const active = pinchRef.current;
      if (!active) return;
      pinchRef.current = null;
      const nextZoom = Number(
        Math.max(0.5, Math.min(3.0, active.initialZoom * active.lastScaleRatio)).toFixed(2)
      );
      setPinchScale(null);
      setZoomScale(nextZoom);
    };

    el.addEventListener("touchstart", onTouchStart, { passive: false });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", commitPinch);
    el.addEventListener("touchcancel", commitPinch);

    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", commitPinch);
      el.removeEventListener("touchcancel", commitPinch);
    };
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

  // Per-page annotation ID cache & promise queue prevent duplicate ink_layer rows on rapid strokes.
  const inkAnnIdByPageRef = useRef<Map<string, string>>(new Map());
  const inkSaveQueueRef = useRef<Map<string, Promise<void>>>(new Map());

  useEffect(() => {
    const map = inkAnnIdByPageRef.current;
    for (const ann of annotations) {
      if (isInkLayerPosition(ann.position_data)) {
        map.set(`${ann.document_id}:${ann.page_number}`, ann.id);
      }
    }
  }, [annotations]);

  const persistInkNow = useCallback(
    (pending: {
      docId: string;
      pageNumber: number;
      strokes: PdfInkStroke[];
      existingAnnId: string | null;
    }) => {
      const pageKey = `${pending.docId}:${pending.pageNumber}`;
      const previous = inkSaveQueueRef.current.get(pageKey) ?? Promise.resolve();

      const nextTask = previous
        .catch(() => undefined)
        .then(async () => {
          setInkSaveState("saving");
          try {
            const repo = await resolveClientRepository();
            const resolvedAnnId =
              inkAnnIdByPageRef.current.get(pageKey) ?? pending.existingAnnId;
            const payload: PdfInkLayerPosition = {
              kind: "ink_layer",
              version: 1,
              strokes: pending.strokes,
            };

            if (pending.strokes.length === 0) {
              if (resolvedAnnId) {
                await repo.deletePdfAnnotation(resolvedAnnId);
                inkAnnIdByPageRef.current.delete(pageKey);
                setAnnotations((prev) => prev.filter((a) => a.id !== resolvedAnnId));
              }
            } else if (resolvedAnnId) {
              const updated = await repo.updatePdfAnnotation(resolvedAnnId, {
                position_data: payload,
              });
              inkAnnIdByPageRef.current.set(pageKey, updated.id);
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
              inkAnnIdByPageRef.current.set(pageKey, created.id);
              setAnnotations((prev) => [...prev, created]);
            }
            setInkSaveState("saved");
          } catch {
            setInkSaveState("idle");
          }
        });

      inkSaveQueueRef.current.set(pageKey, nextTask);
      return nextTask;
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

  useEffect(() => {
    setMountedPages(new Set([1, 2, 3]));
  }, [doc.id]);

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

  const handleInkUndo = useCallback(() => {
    if (inkUndoStack.length === 0) return;
    const prevStrokes = inkUndoStack[inkUndoStack.length - 1];
    setInkUndoStack((prev) => prev.slice(0, -1));
    setInkRedoStack((prev) => [...prev.slice(-29), inkStrokes]);
    scheduleInkChange(prevStrokes, false);
  }, [inkUndoStack, inkStrokes, scheduleInkChange]);

  const handleInkRedo = useCallback(() => {
    if (inkRedoStack.length === 0) return;
    const nextStrokes = inkRedoStack[inkRedoStack.length - 1];
    setInkRedoStack((prev) => prev.slice(0, -1));
    setInkUndoStack((prev) => [...prev.slice(-29), inkStrokes]);
    scheduleInkChange(nextStrokes, false);
  }, [inkRedoStack, inkStrokes, scheduleInkChange]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (desktopInkPopover !== null) {
          e.preventDefault();
          setDesktopInkPopover(null);
          return;
        }
        if (assistiveOpen) {
          e.preventDefault();
          setAssistiveOpen(false);
          return;
        }
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
          return;
        }
        if (mode !== "read") {
          setMode("read");
        }
        return;
      }

      if (mode !== "ink") return;
      const action = resolvePdfInkShortcut(e);
      if (!action) return;
      const target = (e.target as HTMLElement | null) ?? (document.activeElement as HTMLElement | null);
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable ||
        Boolean(target?.closest?.(".excalidraw, [contenteditable='true'], input, textarea, select"))
      ) {
        return;
      }
      e.preventDefault();
      if (action === "undo") {
        handleInkUndo();
      } else {
        handleInkRedo();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [assistiveOpen, desktopInkPopover, mode, handleInkUndo, handleInkRedo]);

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

      const pageEl = pageContainerMapRef.current.get(clamped);
      if (pageEl) {
        isProgrammaticScrollRef.current = true;
        if (programmaticScrollTimerRef.current) {
          window.clearTimeout(programmaticScrollTimerRef.current);
        }
        pageEl.scrollIntoView({ behavior: "smooth", block: "start" });
        programmaticScrollTimerRef.current = window.setTimeout(() => {
          isProgrammaticScrollRef.current = false;
        }, 650);
      }
    },
    [numPages, flushPendingInkSave]
  );

  const registerPageContainer = useCallback(
    (pageNum: number) => (el: HTMLDivElement | null) => {
      if (el) {
        pageContainerMapRef.current.set(pageNum, el);
        if (pageNum === pageNumberRef.current && !pageStageRef.current) {
          pageStageRef.current = el;
        }
      } else {
        pageContainerMapRef.current.delete(pageNum);
      }
    },
    []
  );

  // Sync visible PDF pages & current reading page continuously on scroll
  useEffect(() => {
    if (doc.file_type !== "pdf" || !fileUrl || numPages <= 0) return;
    const root = scrollContainerRef.current;
    if (!root) return;

    let rafId: number | null = null;

    const syncVisiblePages = () => {
      rafId = null;
      const rootRect = root.getBoundingClientRect();
      if (rootRect.height <= 0) return;

      const viewportTop = Math.max(rootRect.top, 0);
      const viewportBottom = Math.min(
        rootRect.bottom,
        typeof window !== "undefined" ? window.innerHeight : rootRect.bottom
      );
      if (viewportBottom <= viewportTop) return;

      const mountTop = viewportTop - 900;
      const mountBottom = viewportBottom + 900;
      const focusLineY = viewportTop + (viewportBottom - viewportTop) * 0.35;

      const pagesToMount: number[] = [];
      let containingPage = 0;
      let maxOverlapPage = 0;
      let maxOverlapPx = 0;
      let closestDistPage = 0;
      let minCenterDist = Number.POSITIVE_INFINITY;

      for (const [p, el] of pageContainerMapRef.current.entries()) {
        const rect = el.getBoundingClientRect();
        if (rect.height <= 0) continue;

        if (rect.bottom >= mountTop && rect.top <= mountBottom) {
          pagesToMount.push(p);
        }

        if (rect.top <= focusLineY && rect.bottom >= focusLineY) {
          containingPage = p;
        }

        const overlap = Math.min(rect.bottom, viewportBottom) - Math.max(rect.top, viewportTop);
        if (overlap > maxOverlapPx) {
          maxOverlapPx = overlap;
          maxOverlapPage = p;
        }

        const centerY = rect.top + rect.height / 2;
        const dist = Math.abs(centerY - focusLineY);
        if (dist < minCenterDist) {
          minCenterDist = dist;
          closestDistPage = p;
        }
      }

      if (pagesToMount.length > 0) {
        // Keep a sliding window around visible pages + current page ±3 to prevent iPadOS RAM exhaustion.
        const keepSet = new Set<number>(pagesToMount);
        const anchor = pageNumberRef.current || 1;
        for (let p = Math.max(1, anchor - 3); p <= Math.min(numPages, anchor + 3); p += 1) {
          keepSet.add(p);
        }
        setMountedPages((prev) => {
          if (prev.size === keepSet.size) {
            let identical = true;
            for (const p of keepSet) {
              if (!prev.has(p)) {
                identical = false;
                break;
              }
            }
            if (identical) return prev;
          }
          return keepSet;
        });
      }

      if (isProgrammaticScrollRef.current) return;

      const bestPage = containingPage || maxOverlapPage || closestDistPage;
      if (bestPage > 0 && bestPage !== pageNumberRef.current) {
        flushPendingInkSave();
        pageNumberRef.current = bestPage;
        setPageNumber(bestPage);
        setPageInput(String(bestPage));
        const stageEl = pageContainerMapRef.current.get(bestPage);
        if (stageEl) {
          pageStageRef.current = stageEl;
        }
      }
    };

    const scheduleSync = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(syncVisiblePages);
    };

    // Initial sync shortly after Document renders page containers
    scheduleSync();
    root.addEventListener("scroll", scheduleSync, { passive: true });
    window.addEventListener("scroll", scheduleSync, { passive: true });
    window.addEventListener("resize", scheduleSync, { passive: true });

    return () => {
      root.removeEventListener("scroll", scheduleSync);
      window.removeEventListener("scroll", scheduleSync);
      window.removeEventListener("resize", scheduleSync);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [
    doc.id,
    doc.file_type,
    fileUrl,
    numPages,
    documentLoadedNonce,
    zoomScale,
    flushPendingInkSave,
  ]);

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
        setActivePin(null);
        setPinDraftCoords(null);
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
        setActivePin(null);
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
      toast.success("Đã đẩy vào mục Thắc mắc!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể tạo thắc mắc.");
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
    if (mode !== "crop" || snapshotPreview || croppingBusy) return;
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

      setSnapshotClarifyDraft(null);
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
      setMode("read");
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
      setDocumentLoadedNonce((n) => n + 1);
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
      if (pageNumberRef.current > 1 && pageNumberRef.current <= loadedPages) {
        const targetPage = pageNumberRef.current;
        window.requestAnimationFrame(() => {
          pageContainerMapRef.current
            .get(targetPage)
            ?.scrollIntoView({ behavior: "auto", block: "start" });
        });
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
        "relative flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm",
        className
      )}
    >
      {/* Top Toolbar: Mode Selector + Page Nav + Cache Status */}
      <div className="flex flex-col gap-2 border-b border-border bg-card/95 p-2.5 sm:p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Mode Selector Toolbar (Desktop >= 1024px; Mobile/Tablet uses floating AssistiveTouch FAB) */}
          <div
            role="toolbar"
            aria-label="Chế độ tương tác tài liệu"
            className="hidden flex-wrap items-center gap-1.5 lg:flex"
          >
            <Button
              type="button"
              size="sm"
              variant={mode === "read" ? "default" : "outline"}
              aria-pressed={mode === "read"}
              aria-label="Đọc tài liệu"
              title="Đọc tài liệu"
              className={cn(
                "group h-10 min-h-[40px] gap-0 rounded-xl transition-all duration-200 motion-reduce:transition-none",
                mode === "read"
                  ? "px-3"
                  : "px-2.5 [@media(hover:hover)_and_(pointer:fine)]:hover:px-3"
              )}
              onClick={() => setMode("read")}
            >
              <MousePointer className="h-4 w-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-110" />
              <span
                className={cn(
                  "overflow-hidden whitespace-nowrap text-xs font-semibold transition-all duration-200 motion-reduce:transition-none",
                  mode === "read"
                    ? "ml-1.5 max-w-[80px] opacity-100"
                    : "max-w-0 opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:ml-1.5 [@media(hover:hover)_and_(pointer:fine)]:group-hover:max-w-[80px] [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100"
                )}
              >
                Đọc
              </span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant={mode === "ink" ? "default" : "outline"}
              aria-pressed={mode === "ink"}
              aria-label="Viết tay trực tiếp"
              title="Viết tay trực tiếp"
              className={cn(
                "group h-10 min-h-[40px] gap-0 rounded-xl transition-all duration-200 motion-reduce:transition-none",
                mode === "ink"
                  ? "px-3"
                  : "px-2.5 [@media(hover:hover)_and_(pointer:fine)]:hover:px-3"
              )}
              onClick={() => {
                setMode("ink");
                setShowInk(true);
              }}
            >
              <PenTool className="h-4 w-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-110" />
              <span
                className={cn(
                  "overflow-hidden whitespace-nowrap text-xs font-semibold transition-all duration-200 motion-reduce:transition-none",
                  mode === "ink"
                    ? "ml-1.5 max-w-[88px] opacity-100"
                    : "max-w-0 opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:ml-1.5 [@media(hover:hover)_and_(pointer:fine)]:group-hover:max-w-[88px] [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100"
                )}
              >
                Viết tay
              </span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant={mode === "highlight" ? "default" : "outline"}
              aria-pressed={mode === "highlight"}
              aria-label="Highlight đoạn văn"
              title="Highlight đoạn văn"
              className={cn(
                "group h-10 min-h-[40px] gap-0 rounded-xl transition-all duration-200 motion-reduce:transition-none",
                mode === "highlight"
                  ? "px-3"
                  : "px-2.5 [@media(hover:hover)_and_(pointer:fine)]:hover:px-3"
              )}
              onClick={() => setMode("highlight")}
            >
              <Highlighter className="h-4 w-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-110" />
              <span
                className={cn(
                  "overflow-hidden whitespace-nowrap text-xs font-semibold transition-all duration-200 motion-reduce:transition-none",
                  mode === "highlight"
                    ? "ml-1.5 max-w-[96px] opacity-100"
                    : "max-w-0 opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:ml-1.5 [@media(hover:hover)_and_(pointer:fine)]:group-hover:max-w-[96px] [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100"
                )}
              >
                Highlight
              </span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant={mode === "pin" ? "default" : "outline"}
              aria-pressed={mode === "pin"}
              aria-label="Ghim ghi chú lên trang"
              title="Ghim ghi chú lên trang"
              className={cn(
                "group h-10 min-h-[40px] gap-0 rounded-xl transition-all duration-200 motion-reduce:transition-none",
                mode === "pin"
                  ? "px-3"
                  : "px-2.5 [@media(hover:hover)_and_(pointer:fine)]:hover:px-3"
              )}
              onClick={() => setMode("pin")}
            >
              <MapPin className="h-4 w-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-110" />
              <span
                className={cn(
                  "overflow-hidden whitespace-nowrap text-xs font-semibold transition-all duration-200 motion-reduce:transition-none",
                  mode === "pin"
                    ? "ml-1.5 max-w-[80px] opacity-100"
                    : "max-w-0 opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:ml-1.5 [@media(hover:hover)_and_(pointer:fine)]:group-hover:max-w-[80px] [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100"
                )}
              >
                Ghim
              </span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant={mode === "crop" ? "default" : "outline"}
              aria-pressed={mode === "crop"}
              aria-label="Cắt ảnh"
              title="Cắt vùng ảnh"
              className={cn(
                "group h-10 min-h-[40px] gap-0 rounded-xl transition-all duration-200 motion-reduce:transition-none",
                mode === "crop"
                  ? "px-3"
                  : "px-2.5 [@media(hover:hover)_and_(pointer:fine)]:hover:px-3"
              )}
              onClick={() => setMode("crop")}
            >
              <Crop className="h-4 w-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-110" />
              <span
                className={cn(
                  "overflow-hidden whitespace-nowrap text-xs font-semibold transition-all duration-200 motion-reduce:transition-none",
                  mode === "crop"
                    ? "ml-1.5 max-w-[88px] opacity-100"
                    : "max-w-0 opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:ml-1.5 [@media(hover:hover)_and_(pointer:fine)]:group-hover:max-w-[88px] [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100"
                )}
              >
                Cắt ảnh
              </span>
            </Button>
          </div>

          {/* Single-Row Page Jump, Zoom, Visibility, Full-Width & Cache Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            {doc.file_type === "pdf" && (
              <form
                onSubmit={handleJumpSubmit}
                className="flex h-10 items-center gap-1 rounded-xl border border-border bg-background px-2.5 text-sm shadow-xs"
                title="Nhập số trang để cuộn nhanh"
              >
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
                  className="h-7 min-h-0 w-10 border-0 bg-transparent px-0.5 py-0 text-center font-sans text-sm font-semibold tabular-nums text-foreground shadow-none focus-visible:ring-1"
                />
                <span className="font-sans text-sm font-medium text-muted-foreground tabular-nums">
                  / {numPages}
                </span>
              </form>
            )}

            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Thu nhỏ"
                className="h-10 w-10 min-h-[40px] min-w-[40px]"
                onClick={() => setZoomScale((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
              >
                <ZoomOut className="h-4 w-4" />
              </Button>
              <span className="min-w-[44px] text-center font-sans text-xs font-semibold text-muted-foreground tabular-nums">
                {Math.round(zoomScale * 100)}%
              </span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Phóng to"
                className="h-10 w-10 min-h-[40px] min-w-[40px]"
                onClick={() => setZoomScale((z) => Math.min(3.0, Number((z + 0.15).toFixed(2))))}
              >
                <ZoomIn className="h-4 w-4" />
              </Button>
            </div>

            <Button
              type="button"
              size="icon"
              variant={showInk ? "outline" : "secondary"}
              aria-pressed={!showInk}
              aria-label={showInk ? "Ẩn nét viết" : "Hiện nét viết"}
              title={showInk ? "Ẩn nét viết" : "Hiện nét viết"}
              onClick={() => setShowInk((prev) => !prev)}
              className="h-10 w-10 min-h-[40px] min-w-[40px]"
            >
              {showInk ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            </Button>

            {doc.file_type === "pdf" && (
              <Button
                type="button"
                size="icon"
                variant={pdfNightMode ? "default" : "outline"}
                aria-pressed={pdfNightMode}
                aria-label={pdfNightMode ? "Tắt chế độ đọc đêm PDF" : "Bật chế độ đọc đêm cho PDF"}
                title={pdfNightMode ? "Tắt chế độ đọc đêm PDF" : "Chế độ đọc đêm PDF"}
                onClick={togglePdfNightMode}
                className="h-10 w-10 min-h-[40px] min-w-[40px]"
              >
                {pdfNightMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
            )}

            {onTogglePdfExpanded && (
              <Button
                type="button"
                size="icon"
                variant={isPdfExpanded ? "default" : "outline"}
                onClick={onTogglePdfExpanded}
                aria-label={isPdfExpanded ? "Thu gọn chia đôi" : "Mở rộng tài liệu"}
                title={isPdfExpanded ? "Thu gọn chia đôi" : "Mở rộng tài liệu"}
                className="h-10 w-10 min-h-[40px] min-w-[40px]"
              >
                {isPdfExpanded ? (
                  <Shrink className="h-4 w-4" />
                ) : (
                  <Expand className="h-4 w-4" />
                )}
              </Button>
            )}

            {cacheStatus === "cached" && (
              <span
                title="Đã lưu Offline trên máy"
                aria-label="Đã lưu Offline"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-900/75 dark:text-emerald-100"
              >
                <HardDrive className="h-4 w-4" />
              </span>
            )}
            {cacheStatus === "online" && (
              <span
                title="Đang mở trực tuyến (Cloud)"
                aria-label="Trực tuyến"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-secondary text-secondary-foreground"
              >
                <Cloud className="h-4 w-4" />
              </span>
            )}
            {cacheStatus === "loading" && (
              <span
                title="Đang tải tài liệu..."
                aria-label="Đang tải"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground"
              >
                <Loader2 className="h-4 w-4 animate-spin" />
              </span>
            )}
          </div>
        </div>

        {/* Highlight Color Picker Sub-bar (Desktop >= 1024px in Highlight mode; Mobile/Tablet uses AssistiveTouch) */}
        {mode === "highlight" && (
          <div
            role="group"
            aria-label="Chọn màu highlight"
            className="hidden flex-wrap items-center gap-1.5 lg:flex"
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
                    "inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
                  <span className="hidden text-xs text-muted-foreground sm:inline">
                    · {color.meaning}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Scrollable PDF / Image Stage */}
      <div
        ref={scrollContainerRef}
        className={cn(
          "relative flex-1 bg-muted/40 p-3 sm:p-4",
          mode === "ink" && inkScrollLocked
            ? "overflow-hidden touch-none select-none"
            : "overflow-auto"
        )}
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
          <div
            style={
              pinchScale !== null
                ? {
                    transform: `scale(${pinchScale})`,
                    transformOrigin: "top center",
                    willChange: "transform",
                  }
                : undefined
            }
          >
            {doc.file_type === "pdf" ? (
            <Document
              file={fileUrl}
              suspense={false}
              onLoadSuccess={({ numPages: loaded }) => handleDocumentLoadSuccess(loaded)}
              onLoadError={handleDocumentLoadError}
              loading={
                <div className="mx-auto flex min-h-[420px] w-[320px] items-center justify-center rounded-xl border border-border bg-white text-sm text-muted-foreground">
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                  Đang mở giáo trình PDF...
                </div>
              }
              className="mx-auto flex w-fit flex-col items-center gap-4"
            >
              {Array.from({ length: Math.max(1, numPages) }, (_, idx) => {
                const p = idx + 1;
                const shouldMountPage =
                  numPages <= 15 || mountedPages.has(p) || Math.abs(p - pageNumber) <= 2;
                const pAnnotations = annotations.filter((ann) => ann.page_number === p);
                const pHighlights = pAnnotations.filter(
                  (ann) => ann.annotation_type === "highlight" && isHighlightPosition(ann.position_data)
                );
                const pPins = pAnnotations.filter(
                  (ann) => ann.annotation_type === "pin" && isPinPosition(ann.position_data)
                );
                const pSavedInk = pAnnotations.find((ann) => isInkLayerPosition(ann.position_data));
                const pInkStrokes =
                  p === pageNumber
                    ? inkStrokes
                    : pSavedInk && isInkLayerPosition(pSavedInk.position_data)
                      ? pSavedInk.position_data.strokes
                      : [];

                return (
                  <div
                    key={p}
                    ref={registerPageContainer(p)}
                    data-pdf-page={p}
                    onPointerDownCapture={(e) => {
                      pageStageRef.current = e.currentTarget;
                      if (p !== pageNumber) {
                        flushPendingInkSave();
                        setPageNumber(p);
                        setPageInput(String(p));
                      }
                    }}
                    onPointerDown={handleStagePointerDown}
                    onPointerUp={handleStageSelectionEnd}
                    onPointerCancel={handleStagePointerCancel}
                    onClick={handleStageClickForPin}
                    style={
                      shouldMountPage
                        ? undefined
                        : {
                            width: `${renderedWidth}px`,
                            minHeight: `${Math.round(renderedWidth * 1.414)}px`,
                          }
                    }
                    className={cn(
                      "relative overflow-hidden rounded-xl border border-border shadow-md",
                      pdfNightMode ? "bg-[#1e1e1e]" : "bg-white",
                      mode === "pin" && "cursor-crosshair",
                      mode === "crop" && "select-none"
                    )}
                  >
                    {shouldMountPage ? (
                      <div
                        style={
                          pdfNightMode
                            ? { filter: "invert(0.88) hue-rotate(180deg) contrast(0.95)" }
                            : undefined
                        }
                      >
                        <MemoizedPdfPageTile pageNumber={p} renderedWidth={renderedWidth} />
                      </div>
                    ) : (
                      <div className="flex h-full min-h-[420px] items-center justify-center text-xs text-muted-foreground">
                        Trang {p}
                      </div>
                    )}

                    {/* HighlightLayer */}
                    <div
                      aria-label={`Lớp Highlight trang ${p}`}
                      className="pointer-events-none select-none absolute inset-0 z-10"
                    >
                      {pHighlights.map((ann) => {
                        if (!isHighlightPosition(ann.position_data)) return null;
                        const cfg = getHighlightConfig(ann.color);
                        return ann.position_data.rects.map((rect, rIdx) => (
                          <button
                            key={`${ann.id}-${rIdx}`}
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
                      aria-label={`Lớp Ghim ghi chú trang ${p}`}
                      className="pointer-events-none select-none absolute inset-0 z-20"
                    >
                      {pPins.map((ann) => {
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

                      {pinDraftCoords && p === pageNumber && (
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

                    {/* Direct Ink Overlay */}
                    <PdfInkOverlay
                      strokes={pInkStrokes}
                      visible={showInk}
                      active={mode === "ink" && p === pageNumber}
                      tool={inkTool}
                      color={inkColor}
                      sizePreset={inkSize}
                      pencilOnly={pencilOnly}
                      onStrokesChange={(next) => scheduleInkChange(next, true)}
                    />

                    {/* RegionCropper Interactive Overlay */}
                    {mode === "crop" && p === pageNumber && (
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
                            <span className="absolute -top-6 left-0 rounded bg-primary px-1.5 py-0.5 font-mono text-[12px] font-semibold text-primary-foreground">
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
                );
              })}
            </Document>
          ) : (
            <div className="mx-auto flex w-fit flex-col items-center">
              {/* Image Page Stage */}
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
                {imageLoadFailed ? (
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

                {/* Direct Ink Overlay */}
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

                {/* RegionCropper Interactive Overlay */}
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
                        <span className="absolute -top-6 left-0 rounded bg-primary px-1.5 py-0.5 font-mono text-[12px] font-semibold text-primary-foreground">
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
        )}
      </div>

      {/* Floating Touch Selection Bar (iPadOS / Coarse touch) */}
      {pendingSelection && mode === "highlight" && (
        <div className="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] z-50 flex max-h-[65vh] flex-wrap items-center justify-between gap-2 overflow-y-auto rounded-2xl border border-border bg-card p-3.5 shadow-2xl lg:static lg:inset-auto lg:z-auto lg:max-h-none lg:rounded-none lg:border-0 lg:border-t lg:p-4 lg:shadow-xl">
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
          className="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] z-50 max-h-[65vh] overflow-y-auto rounded-2xl border border-border bg-card p-3.5 shadow-2xl lg:static lg:inset-auto lg:z-auto lg:max-h-none lg:rounded-none lg:border-0 lg:border-t lg:p-4 lg:shadow-xl"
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
                <span className="font-mono text-xs text-muted-foreground">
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
              {creatingClarify ? "Đang đẩy..." : "Đẩy vào Thắc mắc"}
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
          className="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] z-50 max-h-[65vh] overflow-y-auto rounded-2xl border border-border bg-card p-3.5 shadow-2xl lg:static lg:inset-auto lg:z-auto lg:max-h-none lg:rounded-none lg:border-0 lg:border-t lg:p-4 lg:shadow-xl"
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

      {/* Mobile/Tablet Floating Crop Hint Pill */}
      {mode === "crop" && !snapshotPreview && !croppingBusy && (
        <div className="fixed left-1/2 top-[4.5rem] z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-card/95 px-3.5 py-1.5 text-xs font-semibold text-foreground shadow-lg backdrop-blur-md lg:hidden">
          <Crop className="h-3.5 w-3.5 text-primary" />
          <span className="whitespace-nowrap">Kéo khung để cắt ảnh</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 rounded-full px-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
            onClick={() => setMode("read")}
          >
            Hủy
          </Button>
        </div>
      )}

      {/* Region Snapshot Action Popover */}
      {snapshotPreview && (
        <div
          role="dialog"
          aria-label="Chèn ảnh vừa cắt từ PDF"
          className="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] z-50 max-h-[65vh] overflow-y-auto rounded-2xl border border-border bg-card p-3.5 shadow-2xl lg:static lg:inset-auto lg:z-auto lg:max-h-none lg:rounded-none lg:border-0 lg:border-t lg:p-4 lg:shadow-xl"
        >
          <div className="flex items-start gap-3">
            <img
              src={snapshotPreview.dataUrl}
              alt={snapshotPreview.sourceLabel}
              className="h-16 w-24 shrink-0 rounded-lg border border-border object-cover"
            />
            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="text-xs font-semibold text-foreground">
                  Đã cắt ảnh WebP ({snapshotPreview.width}×{snapshotPreview.height}px)
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {snapshotPreview.sourceLabel}
                  {snapshotPreview.driveFileId ? " · Đã tải lên Drive" : " · Đã lưu Dexie cục bộ"}
                </p>
              </div>

              {snapshotClarifyDraft ? (
                <div className="space-y-2.5 rounded-xl border border-border bg-muted/35 p-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="snapshot-clarify-title"
                      className="text-xs font-semibold text-foreground"
                    >
                      Tiêu đề thắc mắc
                    </label>
                    <Input
                      id="snapshot-clarify-title"
                      value={snapshotClarifyDraft.title}
                      onChange={(e) =>
                        setSnapshotClarifyDraft((prev) =>
                          prev ? { ...prev, title: e.target.value } : prev
                        )
                      }
                      placeholder="Nhập ngắn gọn vấn đề cần hỏi..."
                      className="h-9 bg-background text-sm"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="snapshot-clarify-detail"
                      className="text-xs font-semibold text-foreground"
                    >
                      Ghi chú / Caption cho vùng ảnh vừa cắt
                    </label>
                    <Textarea
                      id="snapshot-clarify-detail"
                      value={snapshotClarifyDraft.detail}
                      onChange={(e) =>
                        setSnapshotClarifyDraft((prev) =>
                          prev ? { ...prev, detail: e.target.value } : prev
                        )
                      }
                      placeholder="Ghi rõ bạn đang thắc mắc điều gì ở phần ảnh này..."
                      rows={3}
                      className="min-h-[76px] bg-background text-sm"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div
                      role="group"
                      aria-label="Mức độ ưu tiên thắc mắc"
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-background p-0.5"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setSnapshotClarifyDraft((prev) =>
                            prev ? { ...prev, priority: "normal" } : prev
                          )
                        }
                        className={cn(
                          "rounded-md px-2.5 py-1 text-xs font-semibold transition-colors",
                          snapshotClarifyDraft.priority === "normal"
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        Bình thường
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSnapshotClarifyDraft((prev) =>
                            prev ? { ...prev, priority: "urgent" } : prev
                          )
                        }
                        className={cn(
                          "rounded-md px-2.5 py-1 text-xs font-semibold transition-colors",
                          snapshotClarifyDraft.priority === "urgent"
                            ? "bg-destructive text-destructive-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        Cần hỏi gấp
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="min-h-[40px]"
                        disabled={creatingClarify}
                        onClick={() => setSnapshotClarifyDraft(null)}
                      >
                        Quay lại
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="min-h-[40px]"
                        disabled={creatingClarify || !snapshotClarifyDraft.title.trim()}
                        onClick={async () => {
                          const draft = snapshotClarifyDraft;
                          if (!draft || !draft.title.trim()) return;
                          const trimmedDetail = draft.detail.trim();
                          await handlePushToClarify({
                            title: draft.title.trim(),
                            detailMarkdown: trimmedDetail
                              ? `${trimmedDetail}\n\n_${snapshotPreview.sourceLabel}_`
                              : snapshotPreview.sourceLabel,
                            priority: draft.priority,
                            snapshotDriveFileId:
                              snapshotPreview.driveFileId ?? snapshotPreview.localBlobKey,
                          });
                          setSnapshotClarifyDraft(null);
                          setSnapshotPreview(null);
                        }}
                      >
                        <HelpCircle className="h-4 w-4" />
                        {creatingClarify ? "Đang lưu..." : "Lưu vào Thắc mắc"}
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {onInsertSnapshotToCanvas && (
                    <Button
                      type="button"
                      size="sm"
                      className="min-h-[44px]"
                      onClick={() => {
                        onInsertSnapshotToCanvas(snapshotPreview);
                        setSnapshotClarifyDraft(null);
                        setSnapshotPreview(null);
                        setMode("read");
                      }}
                    >
                      <PenTool className="h-4 w-4" />
                      Chèn vào Bảng vẽ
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
                        setSnapshotClarifyDraft(null);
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
                    onClick={() =>
                      setSnapshotClarifyDraft({
                        title: `Thắc mắc hình từ ${doc.title} (Trang ${snapshotPreview.pageNumber})`,
                        detail: "",
                        priority: "normal",
                      })
                    }
                  >
                    <HelpCircle className="h-4 w-4" />
                    Đẩy vào Thắc mắc
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-[40px]"
                    onClick={() => {
                      setSnapshotClarifyDraft(null);
                      setSnapshotPreview(null);
                      setMode("crop");
                    }}
                  >
                    <Crop className="h-4 w-4" />
                    Cắt lại
                  </Button>
                </div>
              )}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Đóng bảng chèn ảnh"
              onClick={() => {
                setSnapshotClarifyDraft(null);
                setSnapshotPreview(null);
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Desktop Floating Ink Pill Toolbar (>= 1024px when mode === "ink") */}
      {mode === "ink" && (
        <div
          ref={desktopInkDockRef}
          data-testid="desktop-ink-floating-pill"
          className={cn(
            "absolute bottom-3 z-30 hidden lg:flex",
            desktopInkCollapsed ? "right-3" : "left-1/2 -translate-x-1/2"
          )}
        >
          {desktopInkCollapsed ? (
            <button
              type="button"
              onClick={() => setDesktopInkCollapsed(false)}
              aria-label="Mở thanh công cụ viết tay"
              title="Mở thanh công cụ viết tay"
              className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-card/95 px-3 py-1.5 text-xs font-semibold text-foreground shadow-lg backdrop-blur-md transition-colors hover:border-primary hover:bg-card"
            >
              {inkTool !== "eraser" && (
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: inkColor }}
                  className="h-3 w-3 rounded-full border border-black/15"
                />
              )}
              {inkTool === "pen" ? (
                <PenTool className="h-3.5 w-3.5 text-primary" />
              ) : inkTool === "highlighter" ? (
                <Highlighter className="h-3.5 w-3.5 text-primary" />
              ) : (
                <Eraser className="h-3.5 w-3.5 text-destructive" />
              )}
              <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
            </button>
          ) : (
            <div
              role="toolbar"
              aria-label="Công cụ viết tay"
              className="relative flex items-center gap-1 rounded-2xl border border-border/90 bg-card/95 px-2 py-1.5 shadow-xl backdrop-blur-md"
            >
              <button
                type="button"
                aria-label="Bút viết"
                aria-pressed={inkTool === "pen"}
                title="Bút viết"
                onClick={() => setInkTool("pen")}
                className={cn(
                  "inline-flex h-8 w-8 items-center justify-center rounded-xl transition-colors",
                  inkTool === "pen"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <PenTool className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Dạ quang"
                aria-pressed={inkTool === "highlighter"}
                title="Dạ quang"
                onClick={() => setInkTool("highlighter")}
                className={cn(
                  "inline-flex h-8 w-8 items-center justify-center rounded-xl transition-colors",
                  inkTool === "highlighter"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <Highlighter className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Tẩy nét"
                aria-pressed={inkTool === "eraser"}
                title="Tẩy nét"
                onClick={() => {
                  setInkTool("eraser");
                  if (desktopInkPopover === "style") {
                    setDesktopInkPopover(null);
                  }
                }}
                className={cn(
                  "inline-flex h-8 w-8 items-center justify-center rounded-xl transition-colors",
                  inkTool === "eraser"
                    ? "bg-destructive text-destructive-foreground shadow-xs"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <Eraser className="h-4 w-4" />
              </button>

              <div aria-hidden="true" className="mx-0.5 h-5 w-px bg-border/80" />

              {inkTool !== "eraser" && (
                <div className="relative">
                  <button
                    type="button"
                    aria-expanded={desktopInkPopover === "style"}
                    aria-label="Chọn màu và cỡ nét"
                    title="Màu & cỡ nét"
                    onClick={() =>
                      setDesktopInkPopover((prev) => (prev === "style" ? null : "style"))
                    }
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-xl border px-2 text-xs font-semibold transition-colors",
                      desktopInkPopover === "style"
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-background/80 text-foreground hover:bg-muted"
                    )}
                  >
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: inkColor }}
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
                    />
                    <span className="whitespace-nowrap">
                      {INK_SIZE_LABELS.find((sz) => sz.id === inkSize)?.label ?? "Vừa"}
                    </span>
                    <ChevronDown
                      className={cn(
                        "h-3 w-3 text-muted-foreground transition-transform",
                        desktopInkPopover === "style" && "rotate-180"
                      )}
                    />
                  </button>

                  {desktopInkPopover === "style" && (
                    <div
                      role="dialog"
                      aria-label="Chọn màu và cỡ nét"
                      className="absolute bottom-full left-1/2 z-40 mb-2 w-56 -translate-x-1/2 space-y-2.5 rounded-2xl border border-border bg-popover/95 p-2.5 shadow-2xl backdrop-blur-md"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        {INK_COLOR_PRESETS.map((preset) => {
                          const activeSwatch = inkColor === preset.hex;
                          return (
                            <button
                              key={preset.hex}
                              type="button"
                              aria-label={`Màu ${preset.label}`}
                              title={preset.label}
                              onClick={() => {
                                setInkColor(preset.hex);
                                setDesktopInkPopover(null);
                              }}
                              className={cn(
                                "h-7 w-7 shrink-0 rounded-full border-2 transition-transform",
                                preset.swatchClass,
                                activeSwatch
                                  ? "scale-110 ring-2 ring-primary ring-offset-1"
                                  : "opacity-85 hover:scale-105"
                              )}
                            />
                          );
                        })}
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {INK_SIZE_LABELS.map((sz) => (
                          <button
                            key={sz.id}
                            type="button"
                            onClick={() => {
                              setInkSize(sz.id);
                              setDesktopInkPopover(null);
                            }}
                            className={cn(
                              "min-h-[32px] rounded-lg border px-2 py-1 text-xs font-semibold transition-colors",
                              inkSize === sz.id
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-card text-muted-foreground hover:text-foreground"
                            )}
                          >
                            {sz.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                aria-label="Hoàn tác nét viết"
                title="Hoàn tác nét viết (Ctrl+Z)"
                disabled={inkUndoStack.length === 0}
                onClick={handleInkUndo}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40"
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Làm lại nét viết"
                title="Làm lại nét viết (Ctrl+Y)"
                disabled={inkRedoStack.length === 0}
                onClick={handleInkRedo}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40"
              >
                <Redo2 className="h-4 w-4" />
              </button>

              <div className="relative">
                <button
                  type="button"
                  aria-expanded={desktopInkPopover === "more"}
                  aria-label="Tùy chọn viết tay khác"
                  title="Tùy chọn thêm"
                  onClick={() =>
                    setDesktopInkPopover((prev) => (prev === "more" ? null : "more"))
                  }
                  className={cn(
                    "inline-flex h-8 w-8 items-center justify-center rounded-xl transition-colors",
                    desktopInkPopover === "more"
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>

                {desktopInkPopover === "more" && (
                  <div
                    role="menu"
                    aria-label="Tùy chọn viết tay khác"
                    className="absolute bottom-full right-0 z-40 mb-2 w-56 space-y-1 rounded-2xl border border-border bg-popover/95 p-1.5 shadow-2xl backdrop-blur-md"
                  >
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={inkScrollLocked}
                      onClick={() => {
                        setInkScrollLocked((prev) => !prev);
                        setDesktopInkPopover(null);
                      }}
                      className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-foreground hover:bg-muted"
                    >
                      <span className="flex items-center gap-2">
                        {inkScrollLocked ? (
                          <Lock className="h-3.5 w-3.5 text-primary" />
                        ) : (
                          <Unlock className="h-3.5 w-3.5 text-muted-foreground" />
                        )}
                        Khóa cuộn
                      </span>
                      <span className="text-xs font-bold text-primary">
                        {inkScrollLocked ? "BẬT" : "TẮT"}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={pencilOnly}
                      onClick={() => {
                        setPencilOnly((prev) => !prev);
                        setDesktopInkPopover(null);
                      }}
                      className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-foreground hover:bg-muted"
                    >
                      <span className="flex items-center gap-2">
                        <PenTool className="h-3.5 w-3.5 text-muted-foreground" />
                        Chỉ nhận bút
                      </span>
                      <span className="text-xs font-bold text-primary">
                        {pencilOnly ? "BẬT" : "TẮT"}
                      </span>
                    </button>

                    <div className="my-1 border-t border-border" />

                    <button
                      type="button"
                      role="menuitem"
                      disabled={inkStrokes.length === 0}
                      onClick={() => {
                        handleClearPageInk();
                        setDesktopInkPopover(null);
                      }}
                      className="flex min-h-[36px] w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs font-semibold text-destructive hover:bg-destructive/10 disabled:pointer-events-none disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Xóa nét trang {pageNumber}</span>
                    </button>
                  </div>
                )}
              </div>

              {inkSaveState === "saving" ? (
                <Loader2
                  className="mx-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground"
                  aria-label="Đang lưu nét"
                />
              ) : (
                <span
                  title="Đã lưu nét"
                  aria-label="Đã lưu nét"
                  className="mx-0.5 inline-flex shrink-0 items-center"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                </span>
              )}

              <button
                type="button"
                aria-label="Thu gọn thanh viết tay"
                title="Thu gọn thanh viết tay"
                onClick={() => {
                  setDesktopInkPopover(null);
                  setDesktopInkCollapsed(true);
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <ChevronDown className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* AssistiveTouch-Style Draggable Floating PDF Tool Button (< 1024px) */}
      {fileUrl && cacheStatus !== "error" && (doc.file_type === "pdf" || doc.file_type === "image") && (
        <div
          ref={assistiveContainerRef}
          style={
            assistiveDragCoords
              ? { left: `${assistiveDragCoords.left}px`, top: `${assistiveDragCoords.top}px` }
              : assistivePos.edge === "left"
                ? { left: "12px", top: `${assistivePos.topPx}px` }
                : { right: "12px", top: `${assistivePos.topPx}px` }
          }
          className="fixed z-40 lg:hidden"
        >
          <button
            type="button"
            aria-label={`Công cụ PDF (đang chọn: ${
              mode === "read"
                ? "Đọc"
                : mode === "ink"
                  ? "Viết tay"
                  : mode === "highlight"
                    ? "Highlight"
                    : mode === "pin"
                      ? "Ghim"
                      : "Cắt ảnh"
            })`}
            aria-expanded={assistiveOpen}
            onPointerDown={(e) => {
              if (e.button !== 0 && e.pointerType === "mouse") return;
              scheduleAssistiveIdle();
              const origLeft =
                assistiveDragCoords?.left ??
                (assistivePos.edge === "left"
                  ? 12
                  : Math.max(12, window.innerWidth - 68));
              const origTop = assistiveDragCoords?.top ?? assistivePos.topPx;
              assistiveDragRef.current = {
                pointerId: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
                origLeft,
                origTop,
                moved: false,
              };
              try {
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              } catch {
                // ignore if unsupported
              }
            }}
            onPointerMove={(e) => {
              const drag = assistiveDragRef.current;
              if (!drag || drag.pointerId !== e.pointerId) return;
              const dx = e.clientX - drag.startX;
              const dy = e.clientY - drag.startY;
              if (!drag.moved && Math.hypot(dx, dy) >= 8) {
                drag.moved = true;
                setAssistiveOpen(false);
              }
              if (drag.moved) {
                scheduleAssistiveIdle();
                const clampedLeft = Math.max(
                  8,
                  Math.min(window.innerWidth - 64, drag.origLeft + dx)
                );
                const clampedTop = Math.max(
                  68,
                  Math.min(window.innerHeight - 138, drag.origTop + dy)
                );
                setAssistiveDragCoords({ left: clampedLeft, top: clampedTop });
              }
            }}
            onPointerUp={(e) => {
              const drag = assistiveDragRef.current;
              if (!drag || drag.pointerId !== e.pointerId) return;
              assistiveDragRef.current = null;
              try {
                (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              if (drag.moved) {
                const dx = e.clientX - drag.startX;
                const dy = e.clientY - drag.startY;
                const finalLeft = Math.max(
                  8,
                  Math.min(window.innerWidth - 64, drag.origLeft + dx)
                );
                const finalTop = Math.max(
                  68,
                  Math.min(window.innerHeight - 138, drag.origTop + dy)
                );
                const nextEdge: "left" | "right" =
                  finalLeft + 28 < window.innerWidth / 2 ? "left" : "right";
                const snapped = { edge: nextEdge, topPx: Math.round(finalTop) };
                setAssistivePos(snapped);
                setAssistiveDragCoords(null);
                scheduleAssistiveIdle();
                try {
                  window.localStorage.setItem(
                    "tha:pdf-assistive-pos",
                    JSON.stringify(snapped)
                  );
                } catch {
                  // ignore
                }
              } else {
                setAssistiveOpen((prev) => !prev);
              }
            }}
            onPointerCancel={() => {
              assistiveDragRef.current = null;
              setAssistiveDragCoords(null);
            }}
            className={cn(
              "relative flex h-14 w-14 touch-none select-none items-center justify-center rounded-full border-2 bg-card/95 shadow-xl backdrop-blur-md transition-[opacity,transform,background-color] duration-300 active:scale-95",
              mode === "read"
                ? "border-border text-foreground"
                : "border-primary bg-primary text-primary-foreground",
              assistiveIdle && !assistiveOpen && !assistiveDragCoords
                ? "opacity-45 hover:opacity-100"
                : "opacity-100"
            )}
          >
            {mode === "read" ? (
              <MousePointer className="h-6 w-6" />
            ) : mode === "ink" ? (
              <PenTool className="h-6 w-6" />
            ) : mode === "highlight" ? (
              <Highlighter className="h-6 w-6" />
            ) : mode === "pin" ? (
              <MapPin className="h-6 w-6" />
            ) : (
              <Crop className="h-6 w-6" />
            )}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-1 rounded-full border border-current/20"
            />
          </button>

          {assistiveOpen && (
            <div
              role="menu"
              aria-label="Chọn chế độ tương tác PDF"
              className={cn(
                "absolute max-h-[75vh] w-56 space-y-1 overflow-y-auto rounded-2xl border border-border bg-popover/95 p-2 shadow-2xl backdrop-blur-md",
                assistivePos.edge === "left" ? "left-0" : "right-0",
                assistivePos.topPx > 320 ? "bottom-16" : "top-16"
              )}
            >
              <div className="flex items-center justify-between gap-2 px-2 pb-1 pt-0.5">
                <span className="text-xs font-semibold text-muted-foreground">
                  Công cụ PDF
                </span>
                <button
                  type="button"
                  onClick={() => setAssistiveOpen(false)}
                  aria-label="Đóng menu công cụ PDF"
                  className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-primary hover:bg-muted"
                >
                  <span>Xong</span>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {(
                [
                  { id: "read", label: "Đọc tài liệu", Icon: MousePointer },
                  { id: "ink", label: "Viết tay", Icon: PenTool },
                  { id: "highlight", label: "Highlight", Icon: Highlighter },
                  { id: "pin", label: "Ghim ghi chú", Icon: MapPin },
                  { id: "crop", label: "Cắt ảnh", Icon: Crop },
                ] as Array<{
                  id: PdfInteractionMode;
                  label: string;
                  Icon: React.ComponentType<{ className?: string }>;
                }>
              ).map(({ id, label, Icon }) => {
                const active = mode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => {
                      setMode(id);
                      if (id === "ink") setShowInk(true);
                      if (id !== "ink" && id !== "highlight") {
                        setAssistiveOpen(false);
                      }
                    }}
                    className={cn(
                      "flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors",
                      active
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-foreground hover:bg-muted"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}

              <div className="my-1 border-t border-border" />

              {doc.file_type === "pdf" && (
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={pdfNightMode}
                  onClick={() => {
                    togglePdfNightMode();
                    setAssistiveOpen(false);
                  }}
                  className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-left text-xs font-medium text-foreground hover:bg-muted"
                >
                  <span className="flex items-center gap-2">
                    {pdfNightMode ? (
                      <Sun className="h-4 w-4 text-amber-500" />
                    ) : (
                      <Moon className="h-4 w-4 text-primary" />
                    )}
                    Đọc đêm PDF
                  </span>
                  <span className="text-xs font-bold text-primary">
                    {pdfNightMode ? "BẬT" : "TẮT"}
                  </span>
                </button>
              )}

              {mode === "highlight" && (
                <div className="space-y-1.5 rounded-xl bg-muted/50 p-2">
                  <p className="px-1 text-xs font-semibold text-muted-foreground">
                    Màu Highlight
                  </p>
                  <div className="space-y-1">
                    {HIGHLIGHT_COLORS.map((color) => {
                      const isSelected =
                        normalizeHighlightColor(highlightColor) === color.hex;
                      return (
                        <button
                          key={color.hex}
                          type="button"
                          onClick={() => {
                            setHighlightColor(color.hex);
                            setAssistiveOpen(false);
                          }}
                          className={cn(
                            "flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors",
                            isSelected
                              ? "border-primary bg-primary/10"
                              : "border-transparent bg-card/80 hover:bg-card"
                          )}
                        >
                          <span
                            className={cn(
                              "h-4 w-4 shrink-0 rounded-full border",
                              color.swatchClass
                            )}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-foreground">
                              {color.label}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {color.meaning}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {mode === "ink" && (
                <>
                  <div className="space-y-2 rounded-xl bg-muted/50 p-2">
                    <div className="grid grid-cols-4 gap-1">
                      <button
                        type="button"
                        onClick={() => setInkTool("pen")}
                        title="Bút viết"
                        aria-label="Bút viết"
                        className={cn(
                          "flex h-8 items-center justify-center rounded-lg border text-xs font-semibold",
                          inkTool === "pen"
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-card text-foreground"
                        )}
                      >
                        <PenTool className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setInkTool("highlighter")}
                        title="Dạ quang"
                        aria-label="Dạ quang"
                        className={cn(
                          "flex h-8 items-center justify-center rounded-lg border text-xs font-semibold",
                          inkTool === "highlighter"
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-card text-foreground"
                        )}
                      >
                        <Highlighter className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setInkTool("eraser")}
                        title="Tẩy nét"
                        aria-label="Tẩy nét"
                        className={cn(
                          "flex h-8 items-center justify-center rounded-lg border text-xs font-semibold",
                          inkTool === "eraser"
                            ? "border-destructive bg-destructive text-destructive-foreground"
                            : "border-border bg-card text-foreground"
                        )}
                      >
                        <Eraser className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={inkUndoStack.length === 0}
                        onClick={handleInkUndo}
                        title="Hoàn tác"
                        aria-label="Hoàn tác"
                        className="flex h-8 items-center justify-center rounded-lg border border-border bg-card text-foreground disabled:opacity-40"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {inkTool !== "eraser" && (
                      <>
                        <div className="flex items-center justify-between gap-1 pt-0.5">
                          {INK_COLOR_PRESETS.map((preset) => (
                            <button
                              key={preset.hex}
                              type="button"
                              aria-label={`Màu ${preset.label}`}
                              onClick={() => setInkColor(preset.hex)}
                              className={cn(
                                "h-6 w-6 rounded-full border-2",
                                preset.swatchClass,
                                inkColor === preset.hex
                                  ? "scale-110 ring-2 ring-primary ring-offset-1"
                                  : "opacity-85"
                              )}
                            />
                          ))}
                        </div>
                        <div className="grid grid-cols-3 gap-1 pt-0.5">
                          {INK_SIZE_LABELS.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => setInkSize(preset.id)}
                              className={cn(
                                "h-7 rounded-lg border text-xs font-semibold transition-colors",
                                inkSize === preset.id
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-border bg-card text-foreground hover:bg-muted"
                              )}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-1 pt-0.5">
                          <button
                            type="button"
                            disabled={inkRedoStack.length === 0}
                            onClick={handleInkRedo}
                            className="flex h-7 items-center justify-center gap-1 rounded-lg border border-border bg-card text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-40"
                          >
                            <Redo2 className="h-3.5 w-3.5" />
                            Làm lại
                          </button>
                          <button
                            type="button"
                            disabled={inkStrokes.length === 0}
                            onClick={handleClearPageInk}
                            className="flex h-7 items-center justify-center gap-1 rounded-lg border border-border bg-card text-xs font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Xóa trang
                          </button>
                        </div>
                      </>
                    )}
                    {inkTool === "eraser" && (
                      <div className="grid grid-cols-2 gap-1 pt-0.5">
                        <button
                          type="button"
                          disabled={inkRedoStack.length === 0}
                          onClick={handleInkRedo}
                          className="flex h-7 items-center justify-center gap-1 rounded-lg border border-border bg-card text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-40"
                        >
                          <Redo2 className="h-3.5 w-3.5" />
                          Làm lại
                        </button>
                        <button
                          type="button"
                          disabled={inkStrokes.length === 0}
                          onClick={handleClearPageInk}
                          className="flex h-7 items-center justify-center gap-1 rounded-lg border border-border bg-card text-xs font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Xóa trang
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={inkScrollLocked}
                    onClick={() => {
                      setInkScrollLocked((prev) => !prev);
                    }}
                    className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-left text-xs font-medium text-foreground hover:bg-muted"
                  >
                    <span className="flex items-center gap-2">
                      {inkScrollLocked ? (
                        <Lock className="h-4 w-4 text-primary" />
                      ) : (
                        <Unlock className="h-4 w-4 text-muted-foreground" />
                      )}
                      Khóa cuộn
                    </span>
                    <span className="text-xs font-bold text-primary">
                      {inkScrollLocked ? "BẬT" : "TẮT"}
                    </span>
                  </button>
                </>
              )}

              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={showInk}
                onClick={() => {
                  setShowInk((prev) => !prev);
                  setAssistiveOpen(false);
                }}
                className="flex min-h-[38px] w-full items-center gap-2 rounded-xl px-3 py-1.5 text-left text-xs font-medium text-foreground hover:bg-muted"
              >
                {showInk ? (
                  <EyeOff className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <Eye className="h-4 w-4 text-primary" />
                )}
                <span>{showInk ? "Ẩn nét viết tay" : "Hiện nét viết tay"}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
