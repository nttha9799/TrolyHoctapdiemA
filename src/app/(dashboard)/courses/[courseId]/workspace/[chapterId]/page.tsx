"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Columns2,
  FilePlus2,
  FileText,
  FolderOpen,
  Loader2,
  Maximize2,
  PenTool,
  Plus,
  StickyNote,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import type { CanvasSyncBadgeState } from "@/components/canvas/ExcalidrawWrapper";
import type { EditorSyncBadgeState } from "@/components/editor/TipTapMathEditor";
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
import { putCachedPdf } from "@/lib/db/dexie";
import { MAX_DIRECT_UPLOAD_BYTES, validateUploadFile } from "@/lib/drive/client";
import { cn, getCourseColorToken } from "@/lib/utils";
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

function uploadWithXhrPut(
  uploadUrl: string,
  file: File,
  onProgress: (pct: number) => void
): Promise<{ id?: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl, true);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(95, Math.round((event.loaded / event.total) * 95)));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText || "{}") as { id?: string };
          resolve(parsed);
        } catch {
          resolve({});
        }
      } else {
        reject(new Error(`Google Drive PUT failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error("Lỗi mạng hoặc CORS khi tải trực tiếp lên Drive."));
    xhr.send(file);
  });
}

function ChapterWorkspaceInner() {
  const params = useParams<{ courseId: string; chapterId: string }>();
  const searchParams = useSearchParams();

  const courseId = params?.courseId ?? "";
  const chapterId = params?.chapterId ?? "";
  const queryDocId = searchParams.get("doc");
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

  // Upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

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
        setActiveCanvasId((prev) =>
          prev && data.canvasBoards.some((c) => c.id === prev)
            ? prev
            : data.canvasBoards[0]?.id ?? ""
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể tải không gian học tập.");
    } finally {
      setLoading(false);
    }
  }, [courseId, chapterId, queryDocId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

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
    if (rightTab === "canvas" || mobileView === "canvas" || rightPaneExpanded) {
      const raf = requestAnimationFrame(() => {
        window.dispatchEvent(new Event("resize"));
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [rightTab, mobileView, rightPaneExpanded]);

  // Sync Desktop Full-Width mode with AppShell main container
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent("hstudy:workspace-fullwidth", {
        detail: { fullWidth: isDesktopViewport && rightPaneExpanded },
      })
    );
  }, [isDesktopViewport, rightPaneExpanded]);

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
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !workspace) return;

    const validation = validateUploadFile(file.name, file.type);
    if (!validation.ok) {
      toast.error(validation.error);
      return;
    }

    setUploading(true);
    setUploadProgress(10);

    try {
      const repo = await resolveClientRepository();
      const driveConnected = Boolean(userSettings?.has_google_drive_connected);

      let createdDoc: StudyDocument;

      if (repo.mode === "demo") {
        setUploadProgress(50);
        createdDoc = await repo.createDocument({
          course_id: workspace.course.id,
          chapter_id: workspace.chapter.id,
          title: file.name.replace(/\.[^/.]+$/, ""),
          file_type: validation.fileType,
          mime_type:
            file.type || (validation.fileType === "pdf" ? "application/pdf" : "image/png"),
          drive_file_id: `demo-upload-${Date.now()}`,
          file_size_bytes: file.size,
          last_read_page: 1,
          is_snapshot: false,
        });
        await putCachedPdf(createdDoc.id, createdDoc.updated_at, file, createdDoc.title);
        setUploadProgress(100);
      } else {
        if (!driveConnected) {
          toast.error("Vui lòng kết nối Google Drive trong Cài đặt trước khi tải lên Cloud.");
          return;
        }

        const effectiveMime =
          file.type || (validation.fileType === "pdf" ? "application/pdf" : "image/png");
        const cleanTitle = file.name.replace(/\.[^/.]+$/, "");

        let uploadedDoc: StudyDocument | null = null;

        // Prefer resumable init + PUT for progress bar; fallback to /api/drive/upload for small files
        try {
          const initRes = await fetch("/api/drive/upload/init", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              fileName: file.name,
              mimeType: effectiveMime,
              fileSizeBytes: file.size,
            }),
          });
          if (!initRes.ok) {
            const errJson = (await initRes.json().catch(() => ({}))) as { error?: string };
            throw new Error(errJson.error || "Không thể khởi tạo phiên tải lên Drive.");
          }
          const { uploadUrl } = (await initRes.json()) as { uploadUrl: string };
          const driveResult = await uploadWithXhrPut(uploadUrl, file, setUploadProgress);
          if (!driveResult.id) {
            throw new Error("Không nhận được driveFileId sau khi tải lên.");
          }
          const completeRes = await fetch("/api/drive/upload/complete", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              driveFileId: driveResult.id,
              title: cleanTitle,
              mimeType: effectiveMime,
              fileSizeBytes: file.size,
              courseId: workspace.course.id,
              chapterId: workspace.chapter.id,
              isSnapshot: false,
            }),
          });
          if (!completeRes.ok) {
            const errJson = (await completeRes.json().catch(() => ({}))) as { error?: string };
            throw new Error(errJson.error || "Không thể lưu metadata tài liệu.");
          }
          const completeJson = (await completeRes.json()) as { document: StudyDocument };
          uploadedDoc = completeJson.document;
        } catch (resumableErr) {
          if (file.size <= MAX_DIRECT_UPLOAD_BYTES) {
            const formData = new FormData();
            formData.append("file", file);
            formData.append("title", cleanTitle);
            formData.append("courseId", workspace.course.id);
            formData.append("chapterId", workspace.chapter.id);
            formData.append("isSnapshot", "false");

            setUploadProgress(65);
            const fallbackRes = await fetch("/api/drive/upload", {
              method: "POST",
              body: formData,
            });
            if (!fallbackRes.ok) {
              const errJson = (await fallbackRes.json().catch(() => ({}))) as { error?: string };
              throw new Error(errJson.error || "Tải lên Google Drive thất bại.");
            }
            const fallbackJson = (await fallbackRes.json()) as { document: StudyDocument };
            uploadedDoc = fallbackJson.document;
          } else {
            throw resumableErr;
          }
        }

        if (!uploadedDoc) {
          throw new Error("Không nhận được thông tin tài liệu sau khi tải lên.");
        }
        createdDoc = uploadedDoc;
        await putCachedPdf(createdDoc.id, createdDoc.updated_at, file, createdDoc.title);
        setUploadProgress(100);
      }

      setWorkspace((prev) =>
        prev ? { ...prev, documents: [createdDoc, ...prev.documents] } : prev
      );
      setActiveDocId(createdDoc.id);
      setMobileView("pdf");
      toast.success(`Đã tải lên "${createdDoc.title}" và lưu đệm Offline!`);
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
  const token = getCourseColorToken(course.color_token);
  const isCloudDriveConnected = Boolean(userSettings?.has_google_drive_connected);

  const renderPdfPane = () => {
    if (!activeDocument) {
      return (
        <div className="flex h-full min-h-[360px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-card p-6 text-center">
          <FolderOpen className="h-10 w-10 text-muted-foreground" />
          <h2 className="font-heading text-base font-bold text-foreground">
            Môn học chưa có tài liệu PDF/Ảnh nào
          </h2>
          <p className="max-w-sm text-xs text-muted-foreground">
            Tải lên giáo trình PDF hoặc ảnh chụp bảng để đọc, highlight 3 màu, ghim note và cắt
            vùng ảnh đưa sang Apple Pencil Canvas.
          </p>
          <Button
            type="button"
            className="min-h-[44px]"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-4 w-4" />
            Tải lên PDF / Ảnh ngay
          </Button>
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
      {/* Hidden File Input for PDF/Image Upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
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

        {/* Document Switcher + Upload Trigger */}
        <div className="flex flex-wrap items-center gap-2">
          {documents.length > 0 && (
            <div className="w-full min-w-[200px] sm:w-64">
              <Select
                aria-label="Chọn tài liệu PDF"
                value={activeDocument?.id ?? ""}
                onValueChange={setActiveDocId}
                options={documents.map((d) => ({
                  value: d.id,
                  label: `${d.title} (${d.file_type.toUpperCase()})`,
                }))}
                className="min-h-[44px] text-xs"
              />
            </div>
          )}

          <Button
            type="button"
            variant="secondary"
            className="min-h-[44px] shrink-0 text-xs font-semibold"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FilePlus2 className="h-4 w-4" />
            )}
            {uploading ? `Đang tải ${uploadProgress}%` : "Tải lên PDF/Ảnh"}
          </Button>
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
            style={rightPaneExpanded ? undefined : { width: `${splitPct}%` }}
            className={cn(
              "min-h-0 flex-col pr-1.5",
              rightPaneExpanded ? "hidden" : "flex"
            )}
          >
            {renderPdfPane()}
          </div>

          {/* Resizable Vertical Divider */}
          {!rightPaneExpanded && (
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

          {/* Right Pane: Tabbed Note / Canvas */}
          <div
            style={
              rightPaneExpanded
                ? { width: "100%" }
                : { width: `calc(${100 - splitPct}% - 0.75rem)` }
            }
            className={cn(
              "flex min-h-0 flex-col",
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
                onClick={() => setRightPaneExpanded((prev) => !prev)}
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
