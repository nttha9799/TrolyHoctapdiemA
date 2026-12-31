"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  ChevronsDown,
  ChevronsUp,
  Download,
  Expand,
  ExternalLink,
  FilePlus2,
  FileText,
  Film,
  FolderOpen,
  HelpCircle,
  Link2,
  Loader2,
  Music,
  PenTool,
  Plus,
  RefreshCw,
  Shrink,
  StickyNote,
  Trash2,
  Upload,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { WorkspaceClarifyPanel } from "@/components/academic/WorkspaceClarifyPanel";
import type { CanvasSyncBadgeState } from "@/components/canvas/ExcalidrawWrapper";
import type { EditorSyncBadgeState } from "@/components/editor/TipTapMathEditor";
import {
  ConfirmAttachCompanionDialog,
  type PendingCompanionAttach,
} from "@/components/pdf/ConfirmAttachCompanionDialog";
import {
  DeleteDocumentDialog,
  deleteStudyDocuments,
  type DeleteDocumentScope,
} from "@/components/pdf/DeleteDocumentDialog";
import type { SnapshotInsertPayload } from "@/components/pdf/PDFViewerWorkspace";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  resolveClientRepository,
  type ChapterWorkspaceData,
  type ClarifyItemListEntry,
  type SyncState,
} from "@/lib/data/repository";
import { getCachedPdf } from "@/lib/db/dexie";
import {
  extractYouTubeVideoId,
  getDocumentDownloadUrl,
  getDocumentTypeMeta,
  getDomainLabel,
  getGoogleDriveViewUrl,
  groupCourseDocuments,
  isLinkDocument,
  isMediaDocument,
  isOfficeDocument,
  isPreviewableDocument,
  isValidExternalHttpUrl,
  type GroupedCourseDocument,
} from "@/lib/documents";
import { DOCUMENT_FILE_INPUT_ACCEPT } from "@/lib/drive/client";
import { uploadStudyDocumentBatch } from "@/lib/drive/upload-client";
import {
  saveLastWorkspace,
} from "@/lib/last-workspace";
import { cn, formatBytes, getCourseColorToken } from "@/lib/utils";
import type {
  CanvasBoard,
  Chapter,
  Note,
  SafeUserSettings,
  StudyDocument,
} from "@/types/database";

const PDFViewerWorkspace = dynamic(
  () => import("@/components/pdf/PDFViewerWorkspace").then((m) => m.PDFViewerWorkspace),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full min-h-[360px] items-center justify-center rounded-2xl border border-border bg-card">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-primary" />
        <span className="text-sm text-muted-foreground">Đang khởi tạo trình xem PDF...</span>
      </div>
    ),
  }
);

const TipTapMathEditor = dynamic(
  () => import("@/components/editor/TipTapMathEditor").then((m) => m.TipTapMathEditor),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full min-h-[360px] items-center justify-center rounded-2xl border border-border bg-card">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-primary" />
        <span className="text-sm text-muted-foreground">Đang khởi tạo trình soạn thảo...</span>
      </div>
    ),
  }
);

const ExcalidrawWrapper = dynamic(
  () => import("@/components/canvas/ExcalidrawWrapper").then((m) => m.ExcalidrawWrapper),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full min-h-[360px] items-center justify-center rounded-2xl border border-border bg-card">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-primary" />
        <span className="text-sm text-muted-foreground">Đang khởi tạo bảng vẽ...</span>
      </div>
    ),
  }
);

type RightTab = "note" | "canvas" | "clarify";
type MobileFocusView = "pdf" | "note" | "canvas" | "clarify";

function mapSyncStateToBadge(
  syncState: SyncState
): EditorSyncBadgeState & CanvasSyncBadgeState {
  if (syncState === "cloud") return "saved";
  if (syncState === "offline") return "offline";
  return "demo";
}

function WorkspaceMediaPlayer({ doc }: { doc: StudyDocument }) {
  const [srcUrl, setSrcUrl] = useState<string | null>(() =>
    doc.drive_file_id.startsWith("/")
      ? doc.drive_file_id
      : doc.drive_file_id.startsWith("demo-")
        ? null
        : `/api/drive/file/${encodeURIComponent(doc.drive_file_id)}`
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setError(null);

    if (doc.drive_file_id.startsWith("/")) {
      setSrcUrl(doc.drive_file_id);
      return;
    }
    if (!doc.drive_file_id.startsWith("demo-")) {
      setSrcUrl(`/api/drive/file/${encodeURIComponent(doc.drive_file_id)}`);
      return;
    }

    setSrcUrl(null);
    void getCachedPdf(doc.id, doc.updated_at)
      .then((blob) => {
        if (!active) return;
        if (!blob) {
          setError("Tệp Demo chưa có dữ liệu trên máy này. Hãy tải lên lại để phát.");
          return;
        }
        const typedBlob =
          blob.type && blob.type !== "application/octet-stream"
            ? blob
            : new Blob([blob], { type: doc.mime_type || "video/mp4" });
        objectUrl = URL.createObjectURL(typedBlob);
        setSrcUrl(objectUrl);
      })
      .catch(() => {
        if (active) setError("Không thể đọc tệp media từ bộ nhớ đệm.");
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [doc.id, doc.updated_at, doc.drive_file_id, doc.mime_type]);

  if (error) {
    return (
      <p className="rounded-xl border border-dashed border-destructive/40 bg-destructive/5 px-4 py-3 text-xs text-destructive">
        {error}
      </p>
    );
  }

  if (!srcUrl) {
    return (
      <div className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Đang chuẩn bị trình phát...
      </div>
    );
  }

  if (doc.file_type === "video") {
    return (
      <video
        key={srcUrl}
        src={srcUrl}
        controls
        playsInline
        preload="metadata"
        className="max-h-[60vh] w-full max-w-3xl rounded-xl border border-border bg-black shadow-sm"
      />
    );
  }

  return (
    <audio
      key={srcUrl}
      src={srcUrl}
      controls
      preload="metadata"
      className="w-full max-w-xl"
    />
  );
}

function ChapterWorkspaceInner() {
  const params = useParams<{ courseId: string; chapterId: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();

  const courseId = params?.courseId ?? "";
  const chapterId = params?.chapterId ?? "";
  const isGeneralWorkspace = chapterId === "general";
  const scopedChapterId = isGeneralWorkspace ? null : chapterId;
  const queryDocId = searchParams.get("doc");
  const queryTab = searchParams.get("tab");
  const queryNoteId = searchParams.get("note");
  const queryCanvasId = searchParams.get("canvasId");
  const queryPageRaw = searchParams.get("page");
  const queryPage = queryPageRaw ? Number.parseInt(queryPageRaw, 10) : undefined;

  const [loading, setLoading] = useState(true);
  const [workspace, setWorkspace] = useState<ChapterWorkspaceData | null>(null);
  const [courseChapters, setCourseChapters] = useState<Chapter[]>([]);
  const [clarifyEntries, setClarifyEntries] = useState<ClarifyItemListEntry[]>([]);
  const [currentPdfPage, setCurrentPdfPage] = useState<number>(queryPage ?? 1);
  const [jumpTarget, setJumpTarget] = useState<{
    docId: string;
    page: number;
    nonce: number;
  } | null>(null);
  const [userSettings, setUserSettings] = useState<SafeUserSettings | null>(null);
  const [repoMode, setRepoMode] = useState<"demo" | "supabase">("demo");

  const [activeDocId, setActiveDocId] = useState<string>("");
  const [showAllCourseDocs, setShowAllCourseDocs] = useState<boolean>(false);
  const [activeNoteId, setActiveNoteId] = useState<string>("");
  const [activeCanvasId, setActiveCanvasId] = useState<string>("");

  const [rightTab, setRightTab] = useState<RightTab>("note");
  const [rightPaneExpanded, setRightPaneExpanded] = useState<boolean>(false);
  const [pdfPaneExpanded, setPdfPaneExpanded] = useState<boolean>(false);
  const [zenMode, setZenMode] = useState<boolean>(false);
  const [mobileView, setMobileView] = useState<MobileFocusView>("pdf");
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 900 : true
  );

  // Resizable desktop split pane (default 55% PDF left)
  const [splitPct, setSplitPct] = useState<number>(55);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const draggingSplitRef = useRef<boolean>(false);

  // Sync badge states
  const [noteSyncBadge, setNoteSyncBadge] = useState<EditorSyncBadgeState>("saved");
  const [canvasSyncBadge, setCanvasSyncBadge] = useState<CanvasSyncBadgeState>("saved");

  // Pending snapshot inserts
  const [pendingCanvasSnapshot, setPendingCanvasSnapshot] =
    useState<SnapshotInsertPayload | null>(null);
  const [pendingNoteSnapshot, setPendingNoteSnapshot] =
    useState<SnapshotInsertPayload | null>(null);
  const handleCanvasSnapshotInserted = useCallback(
    () => setPendingCanvasSnapshot(null),
    []
  );
  const handleNoteSnapshotInserted = useCallback(
    () => setPendingNoteSnapshot(null),
    []
  );

  // Upload & Delete state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pairTargetDocIdRef = useRef<string | null>(null);
  const pairReplaceCompanionsRef = useRef<StudyDocument[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [pendingAttach, setPendingAttach] = useState<PendingCompanionAttach | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteDefaultScope, setDeleteDefaultScope] = useState<DeleteDocumentScope>("all");
  const [deleteNoteTarget, setDeleteNoteTarget] = useState<Note | null>(null);
  const [deleteCanvasTarget, setDeleteCanvasTarget] = useState<CanvasBoard | null>(null);
  const [deletingAsset, setDeletingAsset] = useState(false);
  const [reassignNoteTarget, setReassignNoteTarget] = useState<Note | null>(null);
  const [reassignNoteChapterId, setReassignNoteChapterId] = useState<string>("");
  const [savingNoteChapter, setSavingNoteChapter] = useState(false);

  const loadWorkspace = useCallback(async () => {
    if (!courseId || !chapterId) return;
    setLoading(true);
    setShowAllCourseDocs(false);
    try {
      const repo = await resolveClientRepository();
      setRepoMode(repo.mode);
      const [data, settings, chaptersList, clarifyList] = await Promise.all([
        repo.getChapterWorkspaceData(courseId, chapterId),
        repo.getUserSettings(),
        repo.listChapters(courseId),
        repo.listClarifyItems({ courseId }),
      ]);
      setWorkspace(data);
      setUserSettings(settings);
      setCourseChapters(chaptersList);
      setClarifyEntries(clarifyList);

      const defaultBadge = repo.mode === "demo" ? "demo" : "saved";
      setNoteSyncBadge(defaultBadge);
      setCanvasSyncBadge(defaultBadge);

      if (data) {
        const chapterScopedDocs = isGeneralWorkspace
          ? data.documents
          : data.documents.filter((d) => d.chapter_id === scopedChapterId);
        const chapterScopedDoc = chapterScopedDocs[0];
        const matchedDoc = queryDocId
          ? data.documents.find((d) => d.id === queryDocId) ?? chapterScopedDoc
          : chapterScopedDoc;
        setActiveDocId(matchedDoc?.id ?? "");
        setActiveNoteId((prev) => {
          if (queryNoteId && data.notes.some((n) => n.id === queryNoteId)) {
            return queryNoteId;
          }
          return prev && data.notes.some((n) => n.id === prev)
            ? prev
            : data.notes[0]?.id ?? "";
        });
        setActiveCanvasId((prev) => {
          if (queryCanvasId && data.canvasBoards.some((c) => c.id === queryCanvasId)) {
            return queryCanvasId;
          }
          return prev && data.canvasBoards.some((c) => c.id === prev)
            ? prev
            : data.canvasBoards[0]?.id ?? "";
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể tải không gian học tập.");
    } finally {
      setLoading(false);
    }
  }, [courseId, chapterId, scopedChapterId, queryDocId, queryNoteId, queryCanvasId]);

  const refreshClarifyEntries = useCallback(async () => {
    if (!courseId) return;
    try {
      const repo = await resolveClientRepository();
      const clarifyList = await repo.listClarifyItems({ courseId });
      setClarifyEntries(clarifyList);
    } catch {
      // ignore transient errors
    }
  }, [courseId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  // Honor ?tab=note|canvas|clarify&note=...&canvasId=... and live refresh events (e.g., from QuickCaptureModal)
  useEffect(() => {
    if (queryTab === "canvas") {
      setRightTab("canvas");
      setMobileView("canvas");
    } else if (queryTab === "clarify") {
      setRightTab("clarify");
      setMobileView("clarify");
    } else if (queryTab === "note" || queryNoteId) {
      setRightTab("note");
      setMobileView("note");
    }
    if (queryNoteId) {
      setActiveNoteId(queryNoteId);
    }
    if (queryCanvasId) {
      setActiveCanvasId(queryCanvasId);
    }
  }, [queryTab, queryNoteId, queryCanvasId]);

  useEffect(() => {
    const handleWorkspaceRefresh = (event: Event) => {
      const detail = (event as CustomEvent<{
        courseId?: string;
        chapterId?: string;
        tab?: RightTab;
        canvasId?: string;
      }>).detail;
      if (detail?.courseId && detail.courseId !== courseId) return;
      if (detail?.chapterId && detail.chapterId !== chapterId) return;
      if (detail?.tab === "canvas") {
        setRightTab("canvas");
        setMobileView("canvas");
      }
      if (detail?.canvasId) {
        setActiveCanvasId(detail.canvasId);
      }
      void loadWorkspace();
    };
    window.addEventListener("tha:workspace-refresh", handleWorkspaceRefresh);
    return () => window.removeEventListener("tha:workspace-refresh", handleWorkspaceRefresh);
  }, [courseId, chapterId, loadWorkspace]);

  // Flush offline sync queue on mount and when browser goes back online
  useEffect(() => {
    const flushQueue = async () => {
      try {
        const repo = await resolveClientRepository();
        const { syncedCount } = await repo.flushOfflineSyncQueue();
        if (syncedCount > 0) {
          toast.success(`Đã đồng bộ ${syncedCount} thay đổi Offline lên Cloud.`);
          setNoteSyncBadge("saved");
          setCanvasSyncBadge("saved");
        }
      } catch {
        // Ignore flush failures while offline
      }
    };

    void flushQueue();
    window.addEventListener("online", flushQueue);
    return () => window.removeEventListener("online", flushQueue);
  }, []);

  // Desktop split-pane pointer drag resize
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!draggingSplitRef.current || !splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawPct = ((e.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.max(25, Math.min(75, Math.round(rawPct)));
      setSplitPct(clamped);
    };

    const handlePointerUp = () => {
      if (draggingSplitRef.current) {
        draggingSplitRef.current = false;
        window.dispatchEvent(new Event("resize"));
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  // Track responsive Split-View (>= 900px: Desktop + Tablet Landscape) vs Focus Mode (< 900px)
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(min-width: 900px)");
    const syncViewport = () => setIsDesktopViewport(mq.matches);
    syncViewport();
    mq.addEventListener("change", syncViewport);
    return () => mq.removeEventListener("change", syncViewport);
  }, []);

  // Trigger resize when switching to Canvas or toggling full width so Excalidraw fits container cleanly
  useEffect(() => {
    if (rightTab === "canvas" || mobileView === "canvas" || rightPaneExpanded || pdfPaneExpanded) {
      const raf = requestAnimationFrame(() => {
        window.dispatchEvent(new Event("resize"));
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [rightTab, mobileView, rightPaneExpanded, pdfPaneExpanded]);

  // Sync Full-Width / Zen mode with AppShell main container
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent("hstudy:workspace-fullwidth", {
        detail: { fullWidth: rightPaneExpanded || pdfPaneExpanded || zenMode },
      })
    );
  }, [rightPaneExpanded, pdfPaneExpanded, zenMode]);

  useEffect(() => {
    return () => {
      if (typeof window === "undefined") return;
      window.dispatchEvent(
        new CustomEvent("hstudy:workspace-fullwidth", {
          detail: { fullWidth: false },
        })
      );
    };
  }, []);

  const activeDocument: StudyDocument | null = useMemo(() => {
    if (!workspace || !activeDocId) return null;
    return workspace.documents.find((d) => d.id === activeDocId) ?? null;
  }, [workspace, activeDocId]);

  // Persist last opened Workspace + document + page for 1-tap "Tiếp tục học" on Home
  useEffect(() => {
    if (!workspace) return;
    saveLastWorkspace({
      courseId: workspace.course.id,
      courseName: workspace.course.name,
      courseEmoji: workspace.course.emoji || "📚",
      chapterId,
      chapterTitle: workspace.chapter.title,
      docId: activeDocument?.id,
      docTitle: activeDocument?.title,
      page:
        activeDocument?.file_type === "pdf" && currentPdfPage >= 1
          ? currentPdfPage
          : undefined,
      updatedAt: new Date().toISOString(),
    });
  }, [workspace, chapterId, activeDocument, currentPdfPage]);

  // Escape exits Focus/Zen header mode when not typing inside a form field
  useEffect(() => {
    if (!zenMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }
      setZenMode(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [zenMode]);

  const activeNote: Note | null = useMemo(() => {
    if (!workspace) return null;
    return workspace.notes.find((n) => n.id === activeNoteId) ?? workspace.notes[0] ?? null;
  }, [workspace, activeNoteId]);

  const activeCanvas: CanvasBoard | null = useMemo(() => {
    if (!workspace) return null;
    return (
      workspace.canvasBoards.find((c) => c.id === activeCanvasId) ??
      workspace.canvasBoards[0] ??
      null
    );
  }, [workspace, activeCanvasId]);

  const handleSaveNote = useCallback(
    async (payload: {
      noteId?: string;
      title: string;
      content_json: Record<string, unknown>;
      content_text: string;
    }) => {
      const targetNoteId = payload.noteId ?? activeNote?.id;
      if (!targetNoteId) return;
      setNoteSyncBadge("saving");
      try {
        const repo = await resolveClientRepository();
        const { note: updated, syncState } = await repo.saveNote(targetNoteId, {
          title: payload.title,
          content_json: payload.content_json,
          content_text: payload.content_text,
        });
        setNoteSyncBadge(mapSyncStateToBadge(syncState));
        setWorkspace((prev) =>
          prev
            ? {
                ...prev,
                notes: prev.notes.map((n) => (n.id === updated.id ? updated : n)),
              }
            : prev
        );
      } catch {
        setNoteSyncBadge("error");
      }
    },
    [activeNote]
  );

  const handleSaveCanvas = useCallback(
    async (payload: { canvasId?: string; title?: string; scene_json: Record<string, unknown> }) => {
      const targetCanvasId = payload.canvasId ?? activeCanvas?.id;
      if (!targetCanvasId) return;
      setCanvasSyncBadge("saving");
      try {
        const repo = await resolveClientRepository();
        const { canvas: updated, syncState } = await repo.saveCanvasBoard(
          targetCanvasId,
          { title: payload.title, scene_json: payload.scene_json }
        );
        setCanvasSyncBadge(mapSyncStateToBadge(syncState));
        setWorkspace((prev) =>
          prev
            ? {
                ...prev,
                canvasBoards: prev.canvasBoards.map((c) =>
                  c.id === updated.id ? updated : c
                ),
              }
            : prev
        );
      } catch {
        setCanvasSyncBadge("error");
      }
    },
    [activeCanvas?.id]
  );

  const handleCreateNote = async () => {
    if (!workspace) return;
    try {
      const repo = await resolveClientRepository();
      const created = await repo.createNote({
        course_id: workspace.course.id,
        chapter_id: scopedChapterId,
        title: `Ghi chú bổ sung #${workspace.notes.length + 1}`,
      });
      setWorkspace((prev) =>
        prev ? { ...prev, notes: [created, ...prev.notes] } : prev
      );
      setActiveNoteId(created.id);
      setRightTab("note");
      setMobileView("note");
      toast.success("Đã tạo ghi chú mới.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể tạo ghi chú mới.");
    }
  };

  const handleCreateCanvas = async () => {
    if (!workspace) return;
    try {
      const repo = await resolveClientRepository();
      const created = await repo.createCanvasBoard({
        course_id: workspace.course.id,
        chapter_id: scopedChapterId,
        title: `Bảng vẽ #${workspace.canvasBoards.length + 1}`,
      });
      setWorkspace((prev) =>
        prev ? { ...prev, canvasBoards: [created, ...prev.canvasBoards] } : prev
      );
      setActiveCanvasId(created.id);
      setRightTab("canvas");
      setMobileView("canvas");
      toast.success("Đã tạo bảng vẽ mới.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể tạo bảng vẽ mới.");
    }
  };

  const handleConfirmReassignNoteChapter = async () => {
    if (!reassignNoteTarget || savingNoteChapter) return;
    setSavingNoteChapter(true);
    try {
      const repo = await resolveClientRepository();
      const targetChapterId = reassignNoteChapterId || null;
      await repo.updateNoteChapter(reassignNoteTarget.id, targetChapterId);
      const targetLabel = targetChapterId
        ? courseChapters.find((c) => c.id === targetChapterId)?.title ?? "chương đã chọn"
        : "Góc học chung";
      toast.success(`Đã chuyển "${reassignNoteTarget.title}" sang ${targetLabel}.`);
      setReassignNoteTarget(null);
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể đổi chương cho ghi chú.");
    } finally {
      setSavingNoteChapter(false);
    }
  };

  const handleConfirmDeleteNoteOrCanvas = async () => {
    if (deletingAsset) return;
    setDeletingAsset(true);
    try {
      const repo = await resolveClientRepository();
      if (deleteNoteTarget) {
        await repo.deleteNote(deleteNoteTarget.id);
        setWorkspace((prev) => {
          if (!prev) return prev;
          const remaining = prev.notes.filter((n) => n.id !== deleteNoteTarget.id);
          setActiveNoteId((curr) =>
            curr === deleteNoteTarget.id ? (remaining[0]?.id ?? "") : curr
          );
          return { ...prev, notes: remaining };
        });
        toast.success(`Đã xóa "${deleteNoteTarget.title}".`);
        setDeleteNoteTarget(null);
      } else if (deleteCanvasTarget) {
        await repo.deleteCanvasBoard(deleteCanvasTarget.id);
        setWorkspace((prev) => {
          if (!prev) return prev;
          const remaining = prev.canvasBoards.filter((c) => c.id !== deleteCanvasTarget.id);
          setActiveCanvasId((curr) =>
            curr === deleteCanvasTarget.id ? (remaining[0]?.id ?? "") : curr
          );
          return { ...prev, canvasBoards: remaining };
        });
        toast.success(`Đã xóa "${deleteCanvasTarget.title}".`);
        setDeleteCanvasTarget(null);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể xóa lúc này.");
    } finally {
      setDeletingAsset(false);
    }
  };

  const handleFileUploadSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = "";
    const explicitLinkTargetId = pairTargetDocIdRef.current;
    const replacingCompanions = pairReplaceCompanionsRef.current;
    pairTargetDocIdRef.current = null;
    pairReplaceCompanionsRef.current = [];
    if (fileList.length === 0 || !workspace) return;

    if (explicitLinkTargetId) {
      const targetDoc = workspace.documents.find((d) => d.id === explicitLinkTargetId);
      if (targetDoc) {
        setPendingAttach({
          targetDoc,
          replacingCompanions,
          file: fileList[0],
        });
        return;
      }
    }

    setUploading(true);
    setUploadProgress(10);

    try {
      const { uploaded, pairedCount } = await uploadStudyDocumentBatch({
        files: fileList,
        courseId: workspace.course.id,
        chapterId: scopedChapterId,
        existingDocuments: workspace.documents,
        onProgress: setUploadProgress,
      });

      setWorkspace((prev) =>
        prev ? { ...prev, documents: [...uploaded, ...prev.documents] } : prev
      );
      const preferredDoc = uploaded.find((d) => isPreviewableDocument(d)) ?? uploaded[0];
      if (preferredDoc) {
        setActiveDocId(preferredDoc.id);
      }
      setMobileView("pdf");
      toast.success(
        uploaded.length === 1
          ? pairedCount > 0
            ? `Đã tải "${uploaded[0].title}" và gộp cặp thành công!`
            : `Đã tải lên "${uploaded[0].title}"!`
          : pairedCount > 0
            ? `Đã tải lên ${uploaded.length} tài liệu và gộp ${pairedCount} cặp bản!`
            : `Đã tải lên ${uploaded.length} tài liệu!`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Tải lên tài liệu thất bại.");
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const handleConfirmAttachCompanion = async () => {
    if (!pendingAttach || !workspace || uploading) return;
    const { targetDoc, replacingCompanions, file } = pendingAttach;

    setUploading(true);
    setUploadProgress(10);

    try {
      const { uploaded } = await uploadStudyDocumentBatch({
        files: [file],
        courseId: workspace.course.id,
        chapterId: targetDoc.chapter_id ?? scopedChapterId,
        explicitLinkTargetId: targetDoc.id,
        existingDocuments: workspace.documents,
        onProgress: setUploadProgress,
      });

      let deletedIds: string[] = [];
      if (replacingCompanions.length > 0) {
        deletedIds = await deleteStudyDocuments(replacingCompanions);
      }
      const deletedSet = new Set(deletedIds);

      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              documents: [
                ...uploaded,
                ...prev.documents.filter((d) => !deletedSet.has(d.id)),
              ],
            }
          : prev
      );

      const preferredDoc = uploaded.find((d) => isPreviewableDocument(d));
      if (preferredDoc) {
        setActiveDocId(preferredDoc.id);
      }

      setPendingAttach(null);
      setMobileView("pdf");
      toast.success(
        replacingCompanions.length > 0
          ? `Đã đổi bản gốc sang "${uploaded[0]?.title ?? file.name}"!`
          : `Đã gắn "${uploaded[0]?.title ?? file.name}" vào "${targetDoc.title}"!`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể gắn tài liệu.");
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const handleChooseAnotherAttachFile = () => {
    if (!pendingAttach) return;
    pairTargetDocIdRef.current = pendingAttach.targetDoc.id;
    pairReplaceCompanionsRef.current = pendingAttach.replacingCompanions;
    setPendingAttach(null);
    fileInputRef.current?.click();
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-14 w-full rounded-2xl" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Skeleton className="h-[520px] w-full rounded-2xl" />
          <Skeleton className="h-[520px] w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!workspace) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-3 p-10 text-center">
          <BookOpen className="h-10 w-10 text-muted-foreground" />
          <h1 className="font-heading text-xl font-bold">Không tìm thấy Workspace Chương</h1>
          <p className="max-w-md text-sm text-muted-foreground">
            Chương học này chưa được tạo hoặc không thuộc môn học hiện tại. Vui lòng tạo chương
            trước trong trang chi tiết môn học.
          </p>
          <Link
            href={`/courses/${courseId}?tab=materials`}
            className={cn(buttonVariants(), "min-h-[44px]")}
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại Môn học
          </Link>
        </CardContent>
      </Card>
    );
  }

  const { course, chapter, documents, notes, canvasBoards } = workspace;
  const scopedDocuments =
    isGeneralWorkspace || showAllCourseDocs
      ? documents
      : documents.filter(
          (d) =>
            d.chapter_id === scopedChapterId ||
            (queryDocId && d.id === queryDocId)
        );
  const groupedDocuments = groupCourseDocuments(scopedDocuments);
  const generalDocs = documents.filter((d) => d.chapter_id === null);
  const activeGroup: GroupedCourseDocument | null =
    groupedDocuments.find(
      (g) => g.primary.id === activeDocument?.id || g.companions.some((c) => c.id === activeDocument?.id)
    ) ?? null;
  const token = getCourseColorToken(course.color_token);
  const isCloudDriveConnected = Boolean(userSettings?.has_google_drive_connected);
  const openClarifyCount = (
    isGeneralWorkspace
      ? clarifyEntries
      : clarifyEntries.filter((e) => e.item.chapter_id === scopedChapterId)
  ).filter((e) => e.item.status !== "resolved").length;

  const handleJumpToDocumentPage = (docId: string, page: number) => {
    setActiveDocId(docId);
    setJumpTarget((prev) => ({
      docId,
      page: Math.max(1, page),
      nonce: (prev?.nonce ?? 0) + 1,
    }));
    if (!isDesktopViewport) {
      setMobileView("pdf");
    }
  };

  const renderPdfPane = () => {
    if (!activeDocument) {
      return (
        <div className="flex h-full min-h-[360px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-card p-6 text-center">
          <FolderOpen className="h-10 w-10 text-muted-foreground" />
          <h2 className="font-heading text-base font-bold text-foreground">
            {isGeneralWorkspace
              ? "Góc học chung chưa có tài liệu nào"
              : "Chương này chưa có tài liệu riêng"}
          </h2>
          <p className="max-w-sm text-xs text-muted-foreground">
            {isGeneralWorkspace
              ? "Tải lên giáo trình PDF, ảnh, Word / PPT / Excel, Video, Audio hoặc thêm link YouTube / web ở trang Môn học."
              : "Bạn có thể tải tài liệu riêng cho chương này để tách biệt với các chương khác, hoặc mở tài liệu chung của môn học."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              type="button"
              className="min-h-[44px]"
              disabled={uploading}
              onClick={() => {
                pairTargetDocIdRef.current = null;
                pairReplaceCompanionsRef.current = [];
                fileInputRef.current?.click();
              }}
            >
              <Upload className="h-4 w-4" />
              {isGeneralWorkspace ? "Tải tài liệu chung" : "Tải tài liệu cho chương này"}
            </Button>

            {!isGeneralWorkspace && generalDocs.length > 0 && (
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                onClick={() => {
                  setShowAllCourseDocs(true);
                  setActiveDocId(generalDocs[0].id);
                }}
              >
                <BookOpen className="h-4 w-4 text-primary" />
                Mở tài liệu chung ({generalDocs.length})
              </Button>
            )}
          </div>
        </div>
      );
    }

    if (isLinkDocument(activeDocument)) {
      const ytId = extractYouTubeVideoId(activeDocument.external_url);
      const validUrl =
        activeDocument.external_url && isValidExternalHttpUrl(activeDocument.external_url)
          ? activeDocument.external_url
          : null;
      const domainLabel = getDomainLabel(activeDocument.external_url);

      if (ytId) {
        return (
          <div className="flex h-full min-h-[360px] flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <Badge variant="default" className="gap-1 text-xs">
                    <Video className="h-3 w-3" />
                    YouTube
                  </Badge>
                  {activeDocument.link_tag && (
                    <Badge variant="secondary" className="text-xs">
                      {activeDocument.link_tag}
                    </Badge>
                  )}
                </div>
                <h2 className="truncate font-heading text-sm font-bold text-foreground sm:text-base">
                  {activeDocument.title}
                </h2>
              </div>
              {validUrl && (
                <a
                  href={validUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Mở trên YouTube
                </a>
              )}
            </div>

            <div className="relative w-full flex-1 overflow-hidden rounded-xl border border-border bg-black min-h-[240px]">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${ytId}`}
                title={activeDocument.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="h-full w-full min-h-[240px]"
              />
            </div>
          </div>
        );
      }

      return (
        <div className="flex h-full min-h-[360px] flex-col items-center justify-center gap-4 rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Link2 className="h-7 w-7" />
          </div>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <h2 className="font-heading text-lg font-bold text-foreground">
                {activeDocument.title}
              </h2>
              <Badge variant="outline" className="font-mono text-xs">
                {domainLabel}
              </Badge>
            </div>
            {activeDocument.link_tag && (
              <p className="text-xs text-muted-foreground">{activeDocument.link_tag}</p>
            )}
            <p className="mx-auto max-w-md pt-1 text-xs text-muted-foreground">
              Trang web bên ngoài sẽ mở ở tab mới để đảm bảo bảo mật và hiển thị đầy đủ.
            </p>
          </div>
          {validUrl && (
            <a
              href={validUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90"
            >
              <ExternalLink className="h-4 w-4" />
              Mở trang web ({domainLabel})
            </a>
          )}
        </div>
      );
    }

    if (!isPreviewableDocument(activeDocument)) {
      const meta = getDocumentTypeMeta(activeDocument.file_type);
      const driveViewUrl = getGoogleDriveViewUrl(activeDocument.drive_file_id);
      const isMedia = isMediaDocument(activeDocument);
      const isOffice = isOfficeDocument(activeDocument);
      return (
        <div className="flex h-full min-h-[360px] flex-col items-center justify-center gap-4 rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            {activeDocument.file_type === "video" ? (
              <Film className="h-7 w-7" />
            ) : activeDocument.file_type === "audio" ? (
              <Music className="h-7 w-7" />
            ) : (
              <FileText className="h-7 w-7" />
            )}
          </div>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <h2 className="font-heading text-lg font-bold text-foreground">
                {activeDocument.title}
              </h2>
              <Badge variant="outline" className={cn("font-mono text-xs", meta.badgeClass)}>
                {meta.label}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {formatBytes(activeDocument.file_size_bytes)} · Định dạng {meta.label} ({meta.extHint})
            </p>
            {!isMedia && (
              <p className="mx-auto max-w-md pt-1 text-xs text-muted-foreground">
                {isOffice
                  ? "Tải về chỉnh sửa hoặc gắn thêm bản PDF để xem trực tiếp."
                  : "Tải tệp về máy hoặc mở trên Google Drive."}
              </p>
            )}
          </div>

          {isMedia && <WorkspaceMediaPlayer doc={activeDocument} />}

          <div className="flex flex-wrap items-center justify-center gap-2">
            <a
              href={getDocumentDownloadUrl(activeDocument)}
              download
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-sm hover:bg-primary/90"
            >
              <Download className="h-4 w-4" />
              Tải về ({meta.shortLabel})
            </a>

            {driveViewUrl && (
              <a
                href={driveViewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
              >
                <ExternalLink className="h-4 w-4" />
                Mở trên Google Drive
              </a>
            )}

            <Button
              type="button"
              variant="secondary"
              disabled={uploading}
              onClick={() => {
                pairTargetDocIdRef.current = activeDocument.id;
                pairReplaceCompanionsRef.current = [];
                fileInputRef.current?.click();
              }}
              className="min-h-[44px] text-xs font-semibold"
            >
              <Link2 className="h-4 w-4" />
              Gắn bản PDF
            </Button>
          </div>
        </div>
      );
    }

    return (
      <PDFViewerWorkspace
        doc={activeDocument}
        initialPage={
          jumpTarget && jumpTarget.docId === activeDocument.id
            ? jumpTarget.page
            : queryPage && Number.isFinite(queryPage) && activeDocument.id === queryDocId
              ? queryPage
              : undefined
        }
        onPageChange={setCurrentPdfPage}
        onClarifyCreated={() => {
          void refreshClarifyEntries();
        }}
        isCloudDriveConnected={isCloudDriveConnected}
        isDemoMode={repoMode === "demo"}
        isPdfExpanded={isDesktopViewport && pdfPaneExpanded}
        onTogglePdfExpanded={
          isDesktopViewport
            ? () => {
                setRightPaneExpanded(false);
                setPdfPaneExpanded((prev) => !prev);
              }
            : undefined
        }
        onInsertSnapshotToCanvas={(payload) => {
          setPendingCanvasSnapshot(payload);
          setRightTab("canvas");
          setMobileView("canvas");
          toast.success("Đã chèn ảnh cắt vào Bảng vẽ!");
        }}
        onInsertSnapshotToNote={(payload) => {
          setPendingNoteSnapshot(payload);
          setRightTab("note");
          setMobileView("note");
          toast.success("Đã chèn ảnh cắt kèm nguồn vào Ghi chú!");
        }}
      />
    );
  };

  const renderNoteToolbarAndEditor = () => (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-2.5 py-1.5">
        <div className="min-w-0 flex-1">
          <Select
            aria-label="Chọn ghi chú trong chương"
            value={activeNote?.id ?? ""}
            onValueChange={setActiveNoteId}
            options={notes.map((n) => ({ value: n.id, label: n.title }))}
            className="min-h-[38px] text-xs"
          />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {activeNote && courseChapters.length > 0 && (
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label="Chuyển ghi chú sang chương khác"
              title="Chuyển ghi chú sang chương khác"
              className="h-10 w-10 min-h-[40px] min-w-[40px] shrink-0"
              onClick={() => {
                setReassignNoteChapterId(activeNote.chapter_id ?? "");
                setReassignNoteTarget(activeNote);
              }}
            >
              <BookOpen className="h-4 w-4" />
            </Button>
          )}
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label="Note mới"
            title="Note mới"
            className="h-10 w-10 min-h-[40px] min-w-[40px] shrink-0"
            onClick={handleCreateNote}
          >
            <Plus className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="outline"
            disabled={!activeNote || notes.length <= 1}
            aria-label="Xóa ghi chú đang mở"
            title={notes.length <= 1 ? "Giữ lại ít nhất 1 ghi chú" : "Xóa ghi chú đang mở"}
            className="h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 text-destructive hover:border-destructive/50 hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
            onClick={() => activeNote && setDeleteNoteTarget(activeNote)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {activeNote && (
        <TipTapMathEditor
          note={activeNote}
          syncState={noteSyncBadge}
          driveConnected={
            repoMode === "supabase" &&
            Boolean(userSettings?.has_google_drive_connected)
          }
          pendingImageInsert={pendingNoteSnapshot}
          onImageInserted={handleNoteSnapshotInserted}
          onSave={handleSaveNote}
          className="min-h-0 flex-1"
        />
      )}
    </div>
  );

  const renderCanvasToolbarAndBoard = () => (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-2.5 py-1.5">
        <div className="min-w-0 flex-1">
          <Select
            aria-label="Chọn bảng vẽ trong chương"
            value={activeCanvas?.id ?? ""}
            onValueChange={setActiveCanvasId}
            options={canvasBoards.map((c) => ({ value: c.id, label: c.title }))}
            className="min-h-[38px] text-xs"
          />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label="Bảng vẽ mới"
            title="Bảng vẽ mới"
            className="h-10 w-10 min-h-[40px] min-w-[40px] shrink-0"
            onClick={handleCreateCanvas}
          >
            <Plus className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="outline"
            disabled={!activeCanvas || canvasBoards.length <= 1}
            aria-label="Xóa bảng vẽ đang mở"
            title={canvasBoards.length <= 1 ? "Giữ lại ít nhất 1 bảng vẽ" : "Xóa bảng vẽ đang mở"}
            className="h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 text-destructive hover:border-destructive/50 hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
            onClick={() => activeCanvas && setDeleteCanvasTarget(activeCanvas)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {activeCanvas && (
        <ExcalidrawWrapper
          key={activeCanvas.id}
          canvas={activeCanvas}
          syncState={canvasSyncBadge}
          pendingSnapshot={pendingCanvasSnapshot}
          onSnapshotInserted={handleCanvasSnapshotInserted}
          onSave={handleSaveCanvas}
          className="min-h-0 flex-1"
        />
      )}
    </div>
  );

  return (
    <div
      className={cn(
        "flex flex-col gap-3 lg:h-[calc(100dvh-2.5rem)]",
        pdfPaneExpanded || rightPaneExpanded || zenMode
          ? "min-h-[calc(100dvh-2rem)]"
          : "min-h-[calc(100dvh-5rem)]"
      )}
    >
      {/* Hidden File Input for PDF/Image/Office Upload */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={DOCUMENT_FILE_INPUT_ACCEPT}
        className="hidden"
        onChange={handleFileUploadSelected}
      />

      {/* Workspace Top Header Bar (Slim Single-Row, collapsible in Zen Mode) */}
      {zenMode ? (
        <div className="flex items-center justify-end">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setZenMode(false)}
            title="Hiện thanh tiêu đề & chọn tài liệu (Esc)"
            className="h-9 gap-1.5 rounded-xl px-3 text-xs font-semibold shadow-xs"
          >
            <ChevronsDown className="h-4 w-4 text-primary" />
            Hiện thanh tiêu đề
          </Button>
        </div>
      ) : (
        <header className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-2.5 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href={`/courses/${courseId}?tab=materials`}
            title="Quay lại Tài liệu môn học"
            className="hidden min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-border bg-background px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted lg:inline-flex"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Môn học</span>
          </Link>

          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold",
                token.badge
              )}
            >
              <span>{course.emoji}</span>
              <span className="hidden sm:inline truncate max-w-[140px]">
                {course.code || course.name}
              </span>
            </span>
            <div className="min-w-[165px] max-w-[260px] flex-1 sm:w-56 sm:flex-none">
              <Select
                aria-label="Chuyển nhanh góc học tập"
                value={chapterId}
                onValueChange={(nextChapterId) => {
                  if (nextChapterId && nextChapterId !== chapterId) {
                    setShowAllCourseDocs(false);
                    router.push(`/courses/${courseId}/workspace/${nextChapterId}`);
                  }
                }}
                options={[
                  { value: "general", label: "Góc học chung" },
                  ...(courseChapters.length > 0
                    ? courseChapters.map((ch, idx) => ({
                        value: ch.id,
                        label: `Chương ${idx + 1}: ${ch.title}`,
                      }))
                    : !isGeneralWorkspace
                      ? [{ value: chapter.id, label: chapter.title }]
                      : []),
                ]}
                className="h-9 min-h-[36px] rounded-xl font-heading text-xs font-bold sm:text-sm"
              />
            </div>
          </div>
        </div>

        {/* Document Switcher + Companion Download + Upload + Delete */}
        <div className="flex flex-wrap items-center gap-2">
          {groupedDocuments.length > 0 && (
            <div className="w-full min-w-[200px] sm:w-64">
              <Select
                aria-label="Chọn tài liệu"
                value={activeGroup?.primary.id ?? activeDocument?.id ?? ""}
                onValueChange={setActiveDocId}
                options={[
                  ...(!activeDocument
                    ? [{ value: "", label: "— Chọn tài liệu hoặc mở bên dưới —" }]
                    : []),
                  ...groupedDocuments.map((g) => {
                    const typeBadges = [
                      getDocumentTypeMeta(g.primary.file_type).shortLabel,
                      ...g.companions.map((c) => getDocumentTypeMeta(c.file_type).shortLabel),
                    ].join(" + ");
                    const scopePrefix =
                      g.primary.chapter_id === scopedChapterId
                        ? ""
                        : g.primary.chapter_id === null
                          ? "[Chung] "
                          : "[Chương khác] ";
                    return {
                      value: g.primary.id,
                      label: `${scopePrefix}${g.primary.title} (${typeBadges})`,
                    };
                  }),
                ]}
                className="min-h-[44px] text-xs"
              />
            </div>
          )}

          {activeGroup && activeGroup.companions.length > 0 && (
            <div className="inline-flex shrink-0 items-center overflow-hidden rounded-xl border border-border bg-background">
              {activeGroup.companions.map((comp) => (
                <a
                  key={comp.id}
                  href={getDocumentDownloadUrl(comp)}
                  download
                  title={`Tải bản gốc ${comp.title}`}
                  className="inline-flex min-h-[44px] items-center gap-1.5 px-3 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  <Download className="h-3.5 w-3.5" />
                  {getDocumentTypeMeta(comp.file_type).shortLabel}
                </a>
              ))}
              <button
                type="button"
                disabled={uploading}
                title="Đổi bản gốc"
                aria-label="Đổi bản gốc"
                onClick={() => {
                  pairTargetDocIdRef.current = activeGroup.primary.id;
                  pairReplaceCompanionsRef.current = activeGroup.companions;
                  fileInputRef.current?.click();
                }}
                className="inline-flex min-h-[44px] w-9 items-center justify-center border-l border-border text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={uploading}
                title="Gỡ bản gốc"
                aria-label="Gỡ bản gốc"
                onClick={() => {
                  setDeleteDefaultScope("companions");
                  setDeleteDialogOpen(true);
                }}
                className="inline-flex min-h-[44px] w-9 items-center justify-center border-l border-border text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label="Tải tài liệu"
            title={uploading ? `Đang tải ${uploadProgress}%` : "Tải tài liệu"}
            className="h-10 w-10 min-h-[40px] min-w-[40px] shrink-0"
            disabled={uploading}
            onClick={() => {
              pairTargetDocIdRef.current = null;
              pairReplaceCompanionsRef.current = [];
              fileInputRef.current?.click();
            }}
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FilePlus2 className="h-4 w-4" />
            )}
          </Button>

          {activeGroup && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Xóa tài liệu đang mở"
              title="Xóa tài liệu đang mở"
              onClick={() => {
                setDeleteDefaultScope("all");
                setDeleteDialogOpen(true);
              }}
              className="h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 text-destructive hover:border-destructive/50 hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Chế độ tập trung (ẩn thanh tiêu đề)"
            title="Chế độ tập trung (ẩn thanh tiêu đề để tăng không gian đọc/viết)"
            onClick={() => setZenMode(true)}
            className="h-10 w-10 min-h-[40px] min-w-[40px] shrink-0"
          >
            <ChevronsUp className="h-4 w-4" />
          </Button>
        </div>
      </header>
      )}

      {/* Upload Progress Bar */}
      {uploading && (
        <div className="space-y-1 rounded-xl border border-border bg-card px-3 py-2">
          <div className="flex items-center justify-between text-xs font-medium">
            <span>Đang tải tài liệu lên {repoMode === "demo" ? "Dexie Offline" : "Google Drive"}...</span>
            <span className="font-mono tabular-nums">{uploadProgress}%</span>
          </div>
          <Progress value={uploadProgress} />
        </div>
      )}

      {isDesktopViewport ? (
        /* Desktop (>= 1024px): Resizable Horizontal Split-Pane (55% PDF Left | 45% Tabbed Right) or Full-Width Right Pane */
        <div
          ref={splitContainerRef}
          className="flex min-h-0 flex-1 items-stretch"
        >
          {/* Left Pane: PDF Viewer (kept mounted via CSS hidden when right pane expands) */}
          <div
            style={
              rightPaneExpanded
                ? undefined
                : pdfPaneExpanded
                  ? { width: "100%" }
                  : { width: `${splitPct}%` }
            }
            className={cn(
              "min-h-0 flex-col",
              rightPaneExpanded ? "hidden" : "flex",
              pdfPaneExpanded ? "pr-0" : "pr-1.5"
            )}
          >
            {renderPdfPane()}
          </div>

          {/* Resizable Vertical Divider */}
          {!rightPaneExpanded && !pdfPaneExpanded && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Kéo để điều chỉnh tỷ lệ PDF và Ghi chú"
              aria-valuemin={25}
              aria-valuemax={75}
              aria-valuenow={splitPct}
              tabIndex={0}
              onPointerDown={(e) => {
                e.preventDefault();
                draggingSplitRef.current = true;
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  setSplitPct((p) => Math.max(25, p - 3));
                } else if (e.key === "ArrowRight") {
                  e.preventDefault();
                  setSplitPct((p) => Math.min(75, p + 3));
                }
              }}
              className="group flex w-3 shrink-0 cursor-col-resize items-center justify-center rounded-full transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="h-12 w-1 rounded-full bg-border transition-colors group-hover:bg-primary" />
            </div>
          )}

          {/* Right Pane: Tabbed Note / Canvas (kept mounted via CSS hidden when PDF expands) */}
          <div
            style={
              pdfPaneExpanded
                ? undefined
                : rightPaneExpanded
                  ? { width: "100%" }
                  : { width: `calc(${100 - splitPct}% - 0.75rem)` }
            }
            className={cn(
              "min-h-0 flex-col",
              pdfPaneExpanded ? "hidden" : "flex",
              rightPaneExpanded ? "pl-0" : "pl-1.5"
            )}
          >
            {/* Tab Header + Full-Width Toggle */}
            <div className="mb-2 flex items-center gap-2">
              <div
                role="tablist"
                aria-label="Không gian ghi chú song song"
                className="grid flex-1 grid-cols-3 gap-1 rounded-xl border border-border bg-muted/70 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === "note"}
                  onClick={() => setRightTab("note")}
                  className={cn(
                    "inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    rightTab === "note"
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-card/60 hover:text-foreground"
                  )}
                >
                  <StickyNote className="h-4 w-4 shrink-0" />
                  Ghi chú
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === "canvas"}
                  onClick={() => setRightTab("canvas")}
                  className={cn(
                    "inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    rightTab === "canvas"
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-card/60 hover:text-foreground"
                  )}
                >
                  <PenTool className="h-4 w-4 shrink-0" />
                  Bảng vẽ
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === "clarify"}
                  onClick={() => setRightTab("clarify")}
                  className={cn(
                    "inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    rightTab === "clarify"
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-card/60 hover:text-foreground"
                  )}
                >
                  <HelpCircle className="h-4 w-4 shrink-0" />
                  <span>Thắc mắc</span>
                  {openClarifyCount > 0 && (
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.2 text-[12px] font-bold tabular-nums",
                        rightTab === "clarify"
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-primary/15 text-primary"
                      )}
                    >
                      {openClarifyCount}
                    </span>
                  )}
                </button>
              </div>

              <Button
                type="button"
                size="icon"
                variant={rightPaneExpanded ? "default" : "outline"}
                aria-pressed={rightPaneExpanded}
                aria-label={rightPaneExpanded ? "Thu gọn chia đôi" : "Mở rộng ngang"}
                title={
                  rightPaneExpanded
                    ? "Thu gọn chia đôi"
                    : "Mở rộng ngang"
                }
                onClick={() => {
                  setPdfPaneExpanded(false);
                  setRightPaneExpanded((prev) => !prev);
                }}
                className="h-10 w-10 min-h-[40px] min-w-[40px] shrink-0"
              >
                {rightPaneExpanded ? (
                  <Shrink className="h-4 w-4" />
                ) : (
                  <Expand className="h-4 w-4" />
                )}
              </Button>
            </div>

            {/* Keep both mounted via CSS hidden so state/scroll never resets */}
            <div className={cn("min-h-0 flex-1 flex-col", rightTab === "note" ? "flex" : "hidden")}>
              {renderNoteToolbarAndEditor()}
            </div>
            <div className={cn("min-h-0 flex-1 flex-col", rightTab === "canvas" ? "flex" : "hidden")}>
              {renderCanvasToolbarAndBoard()}
            </div>
            <div className={cn("min-h-0 flex-1 flex-col", rightTab === "clarify" ? "flex" : "hidden")}>
              <WorkspaceClarifyPanel
                courseId={courseId}
                scopedChapterId={scopedChapterId}
                isGeneralWorkspace={isGeneralWorkspace}
                chapters={courseChapters}
                documents={documents}
                activeDocumentId={activeDocument?.id ?? null}
                currentPdfPage={currentPdfPage}
                entries={clarifyEntries}
                onMutated={refreshClarifyEntries}
                onJumpToDocumentPage={handleJumpToDocumentPage}
              />
            </div>
          </div>
        </div>
      ) : (
        /* Mobile & Portrait Tablet (< 900px): Fullscreen Focus Mode + Floating 1-Tap Switcher */
        <div className="flex min-h-[520px] flex-1 flex-col gap-2">
          {/* Floating 1-Tap Switcher */}
          <div
            role="tablist"
            aria-label="Chế độ Focus toàn màn hình"
            className="sticky top-14 z-20 grid grid-cols-4 gap-1 rounded-2xl border border-border bg-card/95 p-1 shadow-md backdrop-blur-md transition-[top] duration-200 [[data-tha-chrome-hidden=true]_&]:top-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobileView === "pdf"}
              onClick={() => setMobileView("pdf")}
              className={cn(
                "inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1 rounded-xl px-0.5 text-[12px] font-semibold transition-all sm:px-1.5 sm:text-xs",
                mobileView === "pdf"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <FileText className="hidden h-3.5 w-3.5 shrink-0 min-[420px]:inline-block sm:h-4 sm:w-4" />
              <span className="truncate">
                {activeDocument?.file_type === "pdf"
                  ? "PDF"
                  : activeDocument?.file_type === "video"
                    ? "Video"
                    : activeDocument?.file_type === "audio"
                      ? "Audio"
                      : activeDocument?.file_type === "link"
                        ? "Link"
                        : activeDocument?.file_type === "image"
                          ? "Ảnh"
                          : "Tài liệu"}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileView === "note"}
              onClick={() => setMobileView("note")}
              className={cn(
                "inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1 rounded-xl px-0.5 text-[12px] font-semibold transition-all sm:px-1.5 sm:text-xs",
                mobileView === "note"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <StickyNote className="hidden h-3.5 w-3.5 shrink-0 min-[420px]:inline-block sm:h-4 sm:w-4" />
              <span className="truncate">Ghi chú</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileView === "canvas"}
              onClick={() => setMobileView("canvas")}
              className={cn(
                "inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1 rounded-xl px-0.5 text-[12px] font-semibold transition-all sm:px-1.5 sm:text-xs",
                mobileView === "canvas"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <PenTool className="hidden h-3.5 w-3.5 shrink-0 min-[420px]:inline-block sm:h-4 sm:w-4" />
              <span className="truncate">Bảng vẽ</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileView === "clarify"}
              onClick={() => setMobileView("clarify")}
              className={cn(
                "inline-flex min-h-[44px] min-w-0 items-center justify-center gap-0.5 rounded-xl px-0.5 text-[12px] font-semibold transition-all sm:gap-1 sm:px-1.5 sm:text-xs",
                mobileView === "clarify"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <HelpCircle className="hidden h-3.5 w-3.5 shrink-0 min-[420px]:inline-block sm:h-4 sm:w-4" />
              <span className="whitespace-nowrap">Thắc mắc</span>
              {openClarifyCount > 0 && (
                <span
                  className={cn(
                    "shrink-0 rounded-full px-1 text-[12px] font-bold tabular-nums sm:px-1.5",
                    mobileView === "clarify"
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-primary/15 text-primary"
                  )}
                >
                  {openClarifyCount}
                </span>
              )}
            </button>
          </div>

          {/* Focus Views: kept mounted with CSS hidden so PDF scroll/page never resets */}
          <div className={cn("min-h-[480px] flex-1 flex-col", mobileView === "pdf" ? "flex" : "hidden")}>
            {renderPdfPane()}
          </div>
          <div className={cn("min-h-[480px] flex-1 flex-col", mobileView === "note" ? "flex" : "hidden")}>
            {renderNoteToolbarAndEditor()}
          </div>
          <div className={cn("min-h-[480px] flex-1 flex-col", mobileView === "canvas" ? "flex" : "hidden")}>
            {renderCanvasToolbarAndBoard()}
          </div>
          <div className={cn("min-h-[480px] flex-1 flex-col", mobileView === "clarify" ? "flex" : "hidden")}>
            <WorkspaceClarifyPanel
              courseId={courseId}
              scopedChapterId={scopedChapterId}
              isGeneralWorkspace={isGeneralWorkspace}
              chapters={courseChapters}
              documents={documents}
              activeDocumentId={activeDocument?.id ?? null}
              currentPdfPage={currentPdfPage}
              entries={clarifyEntries}
              onMutated={refreshClarifyEntries}
              onJumpToDocumentPage={handleJumpToDocumentPage}
            />
          </div>
        </div>
      )}

      <DeleteDocumentDialog
        group={activeGroup}
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        isCloudMode={repoMode === "supabase"}
        defaultScope={deleteDefaultScope}
        onDeleted={(deletedIds) => {
          const deletedSet = new Set(deletedIds);
          setWorkspace((prev) => {
            if (!prev) return prev;
            const remaining = prev.documents.filter((d) => !deletedSet.has(d.id));
            setActiveDocId((curr) =>
              deletedSet.has(curr) ? (remaining[0]?.id ?? "") : curr
            );
            return { ...prev, documents: remaining };
          });
        }}
      />

      <ConfirmAttachCompanionDialog
        open={Boolean(pendingAttach)}
        onOpenChange={(open) => {
          if (!open) setPendingAttach(null);
        }}
        pending={pendingAttach}
        busy={uploading}
        onChooseAnother={handleChooseAnotherAttachFile}
        onConfirm={handleConfirmAttachCompanion}
      />

      <Dialog
        open={Boolean(reassignNoteTarget)}
        onOpenChange={(open) => {
          if (!open && !savingNoteChapter) {
            setReassignNoteTarget(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-primary" />
              Đổi chương cho ghi chú
            </DialogTitle>
            <DialogDescription>
              Chuyển ghi chú{" "}
              <strong className="text-foreground">
                {reassignNoteTarget?.title}
              </strong>{" "}
              sang đúng chương học.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-3 space-y-1.5">
            <label
              htmlFor="workspace-reassign-note-chapter"
              className="text-xs font-semibold text-foreground"
            >
              Chương học đích
            </label>
            <Select
              id="workspace-reassign-note-chapter"
              value={reassignNoteChapterId}
              onValueChange={setReassignNoteChapterId}
              options={[
                { value: "", label: "Góc học chung (không gắn chương)" },
                ...courseChapters.map((ch, idx) => {
                  const clean = ch.title.trim();
                  return {
                    value: ch.id,
                    label: /^chương\s+\d+/i.test(clean)
                      ? clean
                      : `Chương ${idx + 1}: ${clean}`,
                  };
                }),
              ]}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={savingNoteChapter}
              onClick={() => setReassignNoteTarget(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              disabled={savingNoteChapter}
              onClick={() => void handleConfirmReassignNoteChapter()}
            >
              {savingNoteChapter && <Loader2 className="h-4 w-4 animate-spin" />}
              Chuyển
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deleteNoteTarget || deleteCanvasTarget)}
        onOpenChange={(open) => {
          if (!open && !deletingAsset) {
            setDeleteNoteTarget(null);
            setDeleteCanvasTarget(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-5 w-5" />
              {deleteNoteTarget ? "Xóa ghi chú?" : "Xóa bảng vẽ?"}
            </DialogTitle>
            <DialogDescription>
              Bạn sắp xóa{" "}
              <strong className="text-foreground">
                {deleteNoteTarget?.title ?? deleteCanvasTarget?.title}
              </strong>
              . Hành động này không thể hoàn tác.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deletingAsset}
              onClick={() => {
                setDeleteNoteTarget(null);
                setDeleteCanvasTarget(null);
              }}
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deletingAsset}
              onClick={() => void handleConfirmDeleteNoteOrCanvas()}
            >
              {deletingAsset && <Loader2 className="h-4 w-4 animate-spin" />}
              {deletingAsset ? "Đang xóa..." : "Xác nhận xóa"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function ChapterWorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-14 w-full rounded-2xl" />
          <Skeleton className="h-[520px] w-full rounded-2xl" />
        </div>
      }
    >
      <ChapterWorkspaceInner />
    </Suspense>
  );
}
