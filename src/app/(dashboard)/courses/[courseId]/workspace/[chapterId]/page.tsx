"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Columns2,
  Download,
  ExternalLink,
  FilePlus2,
  FileText,
  Film,
  FolderOpen,
  Link2,
  Loader2,
  Maximize2,
  Music,
  PenTool,
  Plus,
  StickyNote,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import type { CanvasSyncBadgeState } from "@/components/canvas/ExcalidrawWrapper";
import type { EditorSyncBadgeState } from "@/components/editor/TipTapMathEditor";
import { DeleteDocumentDialog } from "@/components/pdf/DeleteDocumentDialog";
import type { SnapshotInsertPayload } from "@/components/pdf/PDFViewerWorkspace";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  resolveClientRepository,
  type ChapterWorkspaceData,
  type SyncState,
} from "@/lib/data/repository";
import { getCachedPdf } from "@/lib/db/dexie";
import {
  getDocumentDownloadUrl,
  getDocumentTypeMeta,
  getGoogleDriveViewUrl,
  groupCourseDocuments,
  isMediaDocument,
  isOfficeDocument,
  isPreviewableDocument,
  type GroupedCourseDocument,
} from "@/lib/documents";
import { DOCUMENT_FILE_INPUT_ACCEPT } from "@/lib/drive/client";
import { uploadStudyDocumentBatch } from "@/lib/drive/upload-client";
import { cn, formatBytes, getCourseColorToken } from "@/lib/utils";
import type {
  CanvasBoard,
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
        <span className="text-sm text-muted-foreground">Đang khởi tạo bảng vẽ Apple Pencil...</span>
      </div>
    ),
  }
);

type RightTab = "note" | "canvas";
type MobileFocusView = "pdf" | "note" | "canvas";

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
  const searchParams = useSearchParams();

  const courseId = params?.courseId ?? "";
  const chapterId = params?.chapterId ?? "";
  const queryDocId = searchParams.get("doc");
  const queryTab = searchParams.get("tab");
  const queryCanvasId = searchParams.get("canvasId");
  const queryPageRaw = searchParams.get("page");
  const queryPage = queryPageRaw ? Number.parseInt(queryPageRaw, 10) : undefined;

  const [loading, setLoading] = useState(true);
  const [workspace, setWorkspace] = useState<ChapterWorkspaceData | null>(null);
  const [userSettings, setUserSettings] = useState<SafeUserSettings | null>(null);
  const [repoMode, setRepoMode] = useState<"demo" | "supabase">("demo");

  const [activeDocId, setActiveDocId] = useState<string>("");
  const [activeNoteId, setActiveNoteId] = useState<string>("");
  const [activeCanvasId, setActiveCanvasId] = useState<string>("");

  const [rightTab, setRightTab] = useState<RightTab>("note");
  const [rightPaneExpanded, setRightPaneExpanded] = useState<boolean>(false);
  const [pdfPaneExpanded, setPdfPaneExpanded] = useState<boolean>(false);
  const [mobileView, setMobileView] = useState<MobileFocusView>("pdf");
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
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

  // Upload & Delete state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pairTargetDocIdRef = useRef<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const loadWorkspace = useCallback(async () => {
    if (!courseId || !chapterId) return;
    setLoading(true);
    try {
      const repo = await resolveClientRepository();
      setRepoMode(repo.mode);
      const [data, settings] = await Promise.all([
        repo.getChapterWorkspaceData(courseId, chapterId),
        repo.getUserSettings(),
      ]);
      setWorkspace(data);
      setUserSettings(settings);

      const defaultBadge = repo.mode === "demo" ? "demo" : "saved";
      setNoteSyncBadge(defaultBadge);
      setCanvasSyncBadge(defaultBadge);

      if (data) {
        const matchedDoc = queryDocId
          ? data.documents.find((d) => d.id === queryDocId)
          : data.documents[0];
        setActiveDocId(matchedDoc?.id ?? data.documents[0]?.id ?? "");
        setActiveNoteId((prev) =>
          prev && data.notes.some((n) => n.id === prev)
            ? prev
            : data.notes[0]?.id ?? ""
        );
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
  }, [courseId, chapterId, queryDocId, queryCanvasId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  // Honor ?tab=canvas&canvasId=... and live refresh events (e.g., from QuickCaptureModal)
  useEffect(() => {
    if (queryTab === "canvas") {
      setRightTab("canvas");
      setMobileView("canvas");
    }
    if (queryCanvasId) {
      setActiveCanvasId(queryCanvasId);
    }
  }, [queryTab, queryCanvasId]);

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
      const clamped = Math.max(30, Math.min(75, Math.round(rawPct)));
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

  // Track responsive Desktop vs Tablet/Mobile breakpoint so only 1 PDF/Editor/Canvas mounts
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(min-width: 1024px)");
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

  // Sync Desktop Full-Width mode with AppShell main container
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent("hstudy:workspace-fullwidth", {
        detail: { fullWidth: isDesktopViewport && (rightPaneExpanded || pdfPaneExpanded) },
      })
    );
  }, [isDesktopViewport, rightPaneExpanded, pdfPaneExpanded]);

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
    if (!workspace) return null;
    return workspace.documents.find((d) => d.id === activeDocId) ?? workspace.documents[0] ?? null;
  }, [workspace, activeDocId]);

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
      title: string;
      content_json: Record<string, unknown>;
      content_text: string;
    }) => {
      if (!activeNote) return;
      setNoteSyncBadge("saving");
      try {
        const repo = await resolveClientRepository();
        const { note: updated, syncState } = await repo.saveNote(activeNote.id, payload);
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
    async (payload: { title?: string; scene_json: Record<string, unknown> }) => {
      if (!activeCanvas) return;
      setCanvasSyncBadge("saving");
      try {
        const repo = await resolveClientRepository();
        const { canvas: updated, syncState } = await repo.saveCanvasBoard(
          activeCanvas.id,
          payload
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
    [activeCanvas]
  );

  const handleCreateNote = async () => {
    if (!workspace) return;
    try {
      const repo = await resolveClientRepository();
      const created = await repo.createNote({
        course_id: workspace.course.id,
        chapter_id: workspace.chapter.id,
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
        chapter_id: workspace.chapter.id,
        title: `Bảng vẽ #${workspace.canvasBoards.length + 1}`,
      });
      setWorkspace((prev) =>
        prev ? { ...prev, canvasBoards: [created, ...prev.canvasBoards] } : prev
      );
      setActiveCanvasId(created.id);
      setRightTab("canvas");
      setMobileView("canvas");
      toast.success("Đã tạo bảng vẽ Pencil mới.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể tạo bảng vẽ mới.");
    }
  };

  const handleFileUploadSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = "";
    const explicitLinkTargetId = pairTargetDocIdRef.current;
    pairTargetDocIdRef.current = null;
    if (fileList.length === 0 || !workspace) return;

    setUploading(true);
    setUploadProgress(10);

    try {
      const { uploaded, pairedCount } = await uploadStudyDocumentBatch({
        files: fileList,
        courseId: workspace.course.id,
        chapterId: workspace.chapter.id,
        explicitLinkTargetId,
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
          <Link href={`/courses/${courseId}`}>
            <Button className="min-h-[44px]">
              <ArrowLeft className="h-4 w-4" />
              Quay lại Môn học
            </Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  const { course, chapter, documents, notes, canvasBoards } = workspace;
  const groupedDocuments = groupCourseDocuments(documents);
  const activeGroup: GroupedCourseDocument | null =
    groupedDocuments.find(
      (g) => g.primary.id === activeDocument?.id || g.companions.some((c) => c.id === activeDocument?.id)
    ) ?? null;
  const token = getCourseColorToken(course.color_token);
  const isCloudDriveConnected = Boolean(userSettings?.has_google_drive_connected);

  const renderPdfPane = () => {
    if (!activeDocument) {
      return (
        <div className="flex h-full min-h-[360px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-card p-6 text-center">
          <FolderOpen className="h-10 w-10 text-muted-foreground" />
          <h2 className="font-heading text-base font-bold text-foreground">
            Môn học chưa có tài liệu nào
          </h2>
          <p className="max-w-sm text-xs text-muted-foreground">
            Tải lên giáo trình PDF, ảnh, Word / PowerPoint / Excel, Video, Audio, TXT/MD/CSV hoặc file nén ZIP/RAR để lưu trữ và học tập ngay trong chương này.
          </p>
          <Button
            type="button"
            className="min-h-[44px]"
            disabled={uploading}
            onClick={() => {
              pairTargetDocIdRef.current = null;
              fileInputRef.current?.click();
            }}
          >
            <Upload className="h-4 w-4" />
            Tải lên tài liệu ngay
          </Button>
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
                  ? "Trình xem trực tiếp và viết tay Apple Pencil hỗ trợ file PDF & Ảnh. Bạn có thể tải file này về mở trên iPad hoặc gắn kèm bản PDF tương ứng ngay bên dưới để gộp chung thành 1 mục."
                  : "Bạn có thể tải tệp này về máy hoặc mở trực tiếp trên Google Drive."}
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
                fileInputRef.current?.click();
              }}
              className="min-h-[44px] text-xs font-semibold"
            >
              <Link2 className="h-4 w-4" />
              Gắn thêm bản PDF để đọc &amp; viết tay
            </Button>
          </div>
        </div>
      );
    }

    return (
      <PDFViewerWorkspace
        doc={activeDocument}
        initialPage={
          queryPage && Number.isFinite(queryPage) && activeDocument.id === queryDocId
            ? queryPage
            : undefined
        }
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
          toast.success("Đã chèn ảnh cắt vào Bảng vẽ Apple Pencil!");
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
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="min-h-[40px] shrink-0 text-xs"
          onClick={handleCreateNote}
        >
          <Plus className="h-3.5 w-3.5" />
          Note mới
        </Button>
      </div>

      {activeNote && (
        <TipTapMathEditor
          note={activeNote}
          syncState={noteSyncBadge}
          pendingImageInsert={pendingNoteSnapshot}
          onImageInserted={() => setPendingNoteSnapshot(null)}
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
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="min-h-[40px] shrink-0 text-xs"
          onClick={handleCreateCanvas}
        >
          <Plus className="h-3.5 w-3.5" />
          Bảng vẽ mới
        </Button>
      </div>

      {activeCanvas && (
        <ExcalidrawWrapper
          canvas={activeCanvas}
          syncState={canvasSyncBadge}
          pendingSnapshot={pendingCanvasSnapshot}
          onSnapshotInserted={() => setPendingCanvasSnapshot(null)}
          onSave={handleSaveCanvas}
          className="min-h-0 flex-1"
        />
      )}
    </div>
  );

  return (
    <div className="flex min-h-[calc(100dvh-10rem)] flex-col gap-3 lg:h-[calc(100dvh-4rem)]">
      {/* Hidden File Input for PDF/Image/Office Upload */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={DOCUMENT_FILE_INPUT_ACCEPT}
        className="hidden"
        onChange={handleFileUploadSelected}
      />

      {/* Workspace Top Header Bar */}
      <header className="flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href={`/courses/${courseId}`}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Môn học</span>
          </Link>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                  token.badge
                )}
              >
                <span>{course.emoji}</span>
                <span className="truncate">{course.code || course.name}</span>
              </span>
              <Badge variant="outline" className="text-[11px]">
                {repoMode === "demo" ? "Demo Offline" : "Cloud Sync"}
              </Badge>
            </div>
            <h1 className="mt-0.5 truncate font-heading text-sm font-bold text-foreground sm:text-base">
              {chapter.title}
            </h1>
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
                options={groupedDocuments.map((g) => {
                  const typeBadges = [
                    getDocumentTypeMeta(g.primary.file_type).shortLabel,
                    ...g.companions.map((c) => getDocumentTypeMeta(c.file_type).shortLabel),
                  ].join(" + ");
                  return {
                    value: g.primary.id,
                    label: `${g.primary.title} (${typeBadges})`,
                  };
                })}
                className="min-h-[44px] text-xs"
              />
            </div>
          )}

          {activeGroup?.companions.map((comp) => (
            <a
              key={comp.id}
              href={getDocumentDownloadUrl(comp)}
              download
              title={`Tải bản gốc ${comp.title}`}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground hover:bg-muted"
            >
              <Download className="h-3.5 w-3.5" />
              {getDocumentTypeMeta(comp.file_type).shortLabel}
            </a>
          ))}

          <Button
            type="button"
            variant="secondary"
            className="min-h-[44px] shrink-0 text-xs font-semibold"
            disabled={uploading}
            onClick={() => {
              pairTargetDocIdRef.current = null;
              fileInputRef.current?.click();
            }}
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FilePlus2 className="h-4 w-4" />
            )}
            {uploading ? `Đang tải ${uploadProgress}%` : "Tải tài liệu"}
          </Button>

          {activeGroup && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Xóa tài liệu đang mở"
              title="Xóa tài liệu đang mở"
              onClick={() => setDeleteDialogOpen(true)}
              className="h-11 w-11 shrink-0 text-destructive hover:border-destructive/50 hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      </header>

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
              aria-valuemin={30}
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
                  setSplitPct((p) => Math.max(30, p - 3));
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
                className="grid flex-1 grid-cols-2 gap-1 rounded-xl border border-border bg-muted/70 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === "note"}
                  onClick={() => setRightTab("note")}
                  className={cn(
                    "inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    rightTab === "note"
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <StickyNote className="h-4 w-4" />
                  Ghi chú Rich-Text
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === "canvas"}
                  onClick={() => setRightTab("canvas")}
                  className={cn(
                    "inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    rightTab === "canvas"
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <PenTool className="h-4 w-4" />
                  Bảng vẽ Pencil
                </button>
              </div>

              <Button
                type="button"
                size="sm"
                variant={rightPaneExpanded ? "default" : "outline"}
                aria-pressed={rightPaneExpanded}
                title={
                  rightPaneExpanded
                    ? "Thu gọn về chế độ chia đôi với PDF"
                    : "Ẩn tạm cột PDF và mở rộng hết chiều ngang"
                }
                onClick={() => {
                  setPdfPaneExpanded(false);
                  setRightPaneExpanded((prev) => !prev);
                }}
                className="min-h-[46px] shrink-0 gap-1.5 px-3 text-xs font-semibold"
              >
                {rightPaneExpanded ? (
                  <>
                    <Columns2 className="h-4 w-4" />
                    Chia đôi PDF
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-4 w-4" />
                    Mở rộng ngang
                  </>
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
          </div>
        </div>
      ) : (
        /* iPad Mini 7 & Mobile (< 1024px): Fullscreen Focus Mode + Floating 1-Tap Switcher */
        <div className="flex min-h-[520px] flex-1 flex-col gap-2">
          {/* Floating 1-Tap Switcher */}
          <div
            role="tablist"
            aria-label="Chế độ Focus toàn màn hình"
            className="sticky top-14 z-20 grid grid-cols-3 gap-1 rounded-2xl border border-border bg-card/95 p-1 shadow-md backdrop-blur-md"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobileView === "pdf"}
              onClick={() => setMobileView("pdf")}
              className={cn(
                "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition-all",
                mobileView === "pdf"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <FileText className="h-4 w-4" />
              PDF
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileView === "note"}
              onClick={() => setMobileView("note")}
              className={cn(
                "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition-all",
                mobileView === "note"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <StickyNote className="h-4 w-4" />
              Ghi chú
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileView === "canvas"}
              onClick={() => setMobileView("canvas")}
              className={cn(
                "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition-all",
                mobileView === "canvas"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <PenTool className="h-4 w-4" />
              Bảng vẽ Pencil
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
        </div>
      )}

      <DeleteDocumentDialog
        group={activeGroup}
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        isCloudMode={repoMode === "supabase"}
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
