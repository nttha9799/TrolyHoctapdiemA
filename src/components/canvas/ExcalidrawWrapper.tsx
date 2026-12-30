"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Excalidraw,
  convertToExcalidrawElements,
  restoreElements,
} from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import {
  AlertTriangle,
  Cloud,
  CloudOff,
  EyeOff,
  Grid3x3,
  Grip,
  Loader2,
  PenLine,
  RotateCcw,
  Rows3,
  Save,
  Sparkles,
  Square,
} from "lucide-react";
import { toast } from "sonner";
import type { SnapshotInsertPayload } from "@/components/pdf/PDFViewerWorkspace";
import { useTheme } from "@/components/providers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  dataUrlToBlob,
  hydrateSceneFiles,
  stripDataUrlsFromScene,
} from "@/lib/canvas-utils";
import { getSnapshotBlob, putSnapshotBlob } from "@/lib/db/dexie";
import { SNAPSHOT_DRIVE_SYNCED_EVENT } from "@/lib/drive/background-snapshot-sync";
import { cn } from "@/lib/utils";
import type { CanvasBoard } from "@/types/database";

type ExcalidrawComponentProps = React.ComponentProps<typeof Excalidraw>;
type ExcalidrawAPI = Parameters<NonNullable<ExcalidrawComponentProps["excalidrawAPI"]>>[0];
type OnChangeArgs = Parameters<NonNullable<ExcalidrawComponentProps["onChange"]>>;
type BinaryFileEntry = Parameters<ExcalidrawAPI["addFiles"]>[0][number];
type InitialDataType = Exclude<ExcalidrawComponentProps["initialData"], (() => unknown) | undefined>;

function sanitizeSceneElements(rawElements: unknown): OnChangeArgs[0] {
  if (!Array.isArray(rawElements)) return [] as unknown as OnChangeArgs[0];
  const validObjects = rawElements.filter(
    (item): item is Record<string, unknown> =>
      typeof item === "object" && item !== null && typeof (item as { type?: unknown }).type === "string"
  );
  try {
    return restoreElements(validObjects as never, null) as unknown as OnChangeArgs[0];
  } catch {
    return validObjects as unknown as OnChangeArgs[0];
  }
}

function filterValidBinaryFiles(rawFiles: unknown): Record<string, BinaryFileEntry> {
  if (!rawFiles || typeof rawFiles !== "object") return {};
  const valid: Record<string, BinaryFileEntry> = {};
  for (const [fileId, entry] of Object.entries(rawFiles as Record<string, unknown>)) {
    if (!entry || typeof entry !== "object") continue;
    const candidate = entry as Partial<BinaryFileEntry>;
    if (typeof candidate.dataURL === "string" && candidate.dataURL.startsWith("data:")) {
      valid[fileId] = {
        ...(candidate as BinaryFileEntry),
        id: (candidate.id ?? fileId) as BinaryFileEntry["id"],
      };
    }
  }
  return valid;
}

function computeSceneSignature(
  elements: readonly Record<string, unknown>[] | OnChangeArgs[0] | undefined,
  files: Record<string, unknown> | undefined
): string {
  const elPart = Array.isArray(elements)
    ? elements
        .map((el) => {
          const item = el as { id?: unknown; version?: unknown; isDeleted?: unknown };
          return `${String(item.id ?? "")}:${String(item.version ?? 0)}:${item.isDeleted ? 1 : 0}`;
        })
        .join("|")
    : "";
  const filePart = files
    ? Object.keys(files)
        .filter((k) => {
          const entry = files[k] as { dataURL?: unknown } | undefined;
          return typeof entry?.dataURL === "string" && entry.dataURL.startsWith("data:");
        })
        .sort()
        .join(",")
    : "";
  return `${elPart}::${filePart}`;
}

interface ExcalidrawErrorBoundaryProps {
  boardKey: string;
  children: React.ReactNode;
  onReset?: () => void;
}

interface ExcalidrawErrorBoundaryState {
  hasError: boolean;
}

class ExcalidrawErrorBoundary extends React.Component<
  ExcalidrawErrorBoundaryProps,
  ExcalidrawErrorBoundaryState
> {
  state: ExcalidrawErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ExcalidrawErrorBoundaryState {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: ExcalidrawErrorBoundaryProps) {
    if (prevProps.boardKey !== this.props.boardKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 p-6 text-center">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div className="max-w-sm space-y-1">
            <p className="font-heading text-base font-bold text-foreground">
              Không thể hiển thị bảng vẽ lúc này
            </p>
            <p className="text-sm text-muted-foreground">
              Dữ liệu ảnh hoặc khung vẽ gặp sự cố tạm thời. Nhấn tải lại để khôi phục bảng vẽ.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              this.setState({ hasError: false });
              this.props.onReset?.();
            }}
          >
            <RotateCcw className="h-4 w-4" />
            Tải lại bảng vẽ
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}

export type CanvasSyncBadgeState = "saved" | "saving" | "offline" | "demo" | "dirty" | "error";

export type CanvasPaperPattern = "blank" | "lined" | "grid" | "dots";

const PAPER_PATTERN_OPTIONS: Array<{
  id: CanvasPaperPattern;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "blank", label: "Trắng trơn", Icon: Square },
  { id: "lined", label: "Kẻ ngang", Icon: Rows3 },
  { id: "grid", label: "Ô vuông", Icon: Grid3x3 },
  { id: "dots", label: "Chấm dot-grid", Icon: Grip },
];

function isCanvasPaperPattern(value: unknown): value is CanvasPaperPattern {
  return value === "blank" || value === "lined" || value === "grid" || value === "dots";
}

function readInitialPaperPattern(
  canvasId: string,
  sceneJson: Record<string, unknown> | null | undefined
): CanvasPaperPattern {
  if (sceneJson && isCanvasPaperPattern(sceneJson.paperPattern)) {
    return sceneJson.paperPattern;
  }
  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage.getItem(`tha:canvas-paper:${canvasId}`);
      if (isCanvasPaperPattern(saved)) return saved;
    } catch {
      // ignore storage errors
    }
  }
  return "blank";
}

export interface ExcalidrawWrapperProps {
  canvas: CanvasBoard;
  syncState?: CanvasSyncBadgeState;
  pendingSnapshot?: SnapshotInsertPayload | null;
  onSnapshotInserted?: () => void;
  onSave: (payload: {
    canvasId?: string;
    title?: string;
    scene_json: Record<string, unknown>;
  }) => Promise<void> | void;
  className?: string;
}

export function ExcalidrawWrapper({
  canvas,
  syncState = "saved",
  pendingSnapshot,
  onSnapshotInserted,
  onSave,
  className,
}: ExcalidrawWrapperProps) {
  const { resolvedTheme } = useTheme();
  const [excalidrawAPI, setExcalidrawAPI] = useState<ExcalidrawAPI | null>(null);
  const [pencilOnly, setPencilOnly] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const isNarrow = window.innerWidth < 1024;
    const isCoarse =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches;
    return isNarrow || isCoarse;
  });
  const [localDirty, setLocalDirty] = useState(false);
  const [hydratingImages, setHydratingImages] = useState(false);
  const [initialHydrated, setInitialHydrated] = useState<boolean>(() => {
    const raw = (canvas.scene_json ?? {}) as unknown as Record<string, unknown>;
    const hasInitialFiles =
      (raw.fileMap && Object.keys(raw.fileMap as object).length > 0) ||
      (raw.files && Object.keys(raw.files as object).length > 0);
    return !hasInitialFiles;
  });
  const [missingImagesCount, setMissingImagesCount] = useState(0);
  const [canvasRetryNonce, setCanvasRetryNonce] = useState(0);
  const [stageSizeReady, setStageSizeReady] = useState(false);
  const [paperPattern, setPaperPattern] = useState<CanvasPaperPattern>(() =>
    readInitialPaperPattern(
      canvas.id,
      (canvas.scene_json ?? {}) as unknown as Record<string, unknown>
    )
  );
  const paperPatternRef = useRef<CanvasPaperPattern>(paperPattern);
  paperPatternRef.current = paperPattern;

  const stageRef = useRef<HTMLDivElement | null>(null);
  const gridOverlayRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<{ scrollX: number; scrollY: number; zoom: number }>({
    scrollX: 0,
    scrollY: 0,
    zoom: 1,
  });
  const activeTouchesRef = useRef<Set<number>>(new Set());
  const saveTimerRef = useRef<number | null>(null);
  const hydratingTimerRef = useRef<number | null>(null);
  const isHydratingRef = useRef<boolean>(true);
  const localDirtyRef = useRef<boolean>(false);
  const lastCanvasIdRef = useRef<string>(canvas.id);
  const lastSyncedSceneKeyRef = useRef<string>("");
  const lastCommittedSignatureRef = useRef<string>("");
  const hydratedFilesRef = useRef<Record<string, BinaryFileEntry>>({});
  const onSnapshotInsertedRef = useRef(onSnapshotInserted);
  onSnapshotInsertedRef.current = onSnapshotInserted;
  const latestSceneRef = useRef<{
    elements: OnChangeArgs[0];
    appState: OnChangeArgs[1];
    files: OnChangeArgs[2];
  } | null>(null);
  const filePointerMetaRef = useRef<
    Record<string, { driveFileId?: string; localBlobKey?: string; mimeType: string }>
  >({});

  const scheduleHydratingUnlock = useCallback((delayMs = 240) => {
    if (hydratingTimerRef.current) {
      window.clearTimeout(hydratingTimerRef.current);
    }
    isHydratingRef.current = true;
    hydratingTimerRef.current = window.setTimeout(() => {
      hydratingTimerRef.current = null;
      isHydratingRef.current = false;
    }, delayMs);
  }, []);

  useEffect(() => {
    return () => {
      if (hydratingTimerRef.current) {
        window.clearTimeout(hydratingTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    localDirtyRef.current = localDirty;
  }, [localDirty]);

  // Initial scene data for current canvas
  const [initialData, setInitialData] = useState<InitialDataType>(() => {
    const raw = (canvas.scene_json ?? {}) as unknown as Record<string, unknown>;
    const rawAppState =
      raw.appState && typeof raw.appState === "object"
        ? (raw.appState as Record<string, unknown>)
        : {};
    const sanitized = sanitizeSceneElements(raw.elements);
    return {
      elements: sanitized as never[],
      appState: {
        ...rawAppState,
        viewBackgroundColor: "transparent",
      },
    } as InitialDataType;
  });

  // Track pointer meta from saved fileMap
  const syncPointerMetaFromScene = useCallback((scene: Record<string, unknown>) => {
    const rawFileMap =
      scene.fileMap && typeof scene.fileMap === "object"
        ? (scene.fileMap as Record<string, Record<string, unknown>>)
        : {};
    for (const [fileId, ref] of Object.entries(rawFileMap)) {
      if (!ref || typeof ref !== "object") continue;
      const existing = filePointerMetaRef.current[fileId];
      filePointerMetaRef.current[fileId] = {
        mimeType: typeof ref.mimeType === "string" ? ref.mimeType : existing?.mimeType ?? "image/webp",
        driveFileId: typeof ref.driveFileId === "string" ? ref.driveFileId : existing?.driveFileId,
        localBlobKey: typeof ref.localBlobKey === "string" ? ref.localBlobKey : existing?.localBlobKey,
      };
    }
  }, []);

  // Keep Drive fileId pointers synced when background upload finishes while board is open
  useEffect(() => {
    const onDriveSynced = (event: Event) => {
      const detail = (
        event as CustomEvent<{ boardId?: string; uploadedDriveMap?: Record<string, string> }>
      ).detail;
      if (!detail || detail.boardId !== canvas.id || !detail.uploadedDriveMap) return;
      for (const [localBlobKey, driveFileId] of Object.entries(detail.uploadedDriveMap)) {
        const existing = filePointerMetaRef.current[localBlobKey];
        filePointerMetaRef.current[localBlobKey] = {
          mimeType: existing?.mimeType ?? "image/webp",
          localBlobKey: existing?.localBlobKey ?? localBlobKey,
          driveFileId,
        };
      }
    };
    window.addEventListener(SNAPSHOT_DRIVE_SYNCED_EVENT, onDriveSynced);
    return () => window.removeEventListener(SNAPSHOT_DRIVE_SYNCED_EVENT, onDriveSynced);
  }, [canvas.id]);

  // Hydrate stripped fileMap images from Dexie or Drive proxy when canvas loads/switches
  useEffect(() => {
    let active = true;
    let postHydrateTimer: number | null = null;

    async function loadAndHydrate() {
      const rawScene = (canvas.scene_json ?? {}) as unknown as Record<string, unknown>;
      syncPointerMetaFromScene(rawScene);

      const hasFiles =
        (rawScene.fileMap && Object.keys(rawScene.fileMap as object).length > 0) ||
        (rawScene.files && Object.keys(rawScene.files as object).length > 0);

      const rawAppState =
        rawScene.appState && typeof rawScene.appState === "object"
          ? (rawScene.appState as Record<string, unknown>)
          : {};
      const sanitizedElements = sanitizeSceneElements(rawScene.elements);
      const baseSceneData: InitialDataType = {
        elements: sanitizedElements as never[],
        appState: {
          ...rawAppState,
          viewBackgroundColor: "transparent",
        },
      } as InitialDataType;

      const sceneSyncKey = `${canvas.id}:${canvas.updated_at}:${
        sanitizedElements.length
      }:${hasFiles ? Object.keys((rawScene.fileMap ?? rawScene.files ?? {}) as object).join(",") : ""}`;

      const canvasChanged = lastCanvasIdRef.current !== canvas.id;
      const externalSceneUpdated =
        !localDirtyRef.current && lastSyncedSceneKeyRef.current !== sceneSyncKey;

      if (canvasChanged || externalSceneUpdated) {
        lastCanvasIdRef.current = canvas.id;
        lastSyncedSceneKeyRef.current = sceneSyncKey;
        lastCommittedSignatureRef.current = computeSceneSignature(sanitizedElements, undefined);
        if (canvasChanged) {
          setLocalDirty(false);
          localDirtyRef.current = false;
          setMissingImagesCount(0);
          hydratedFilesRef.current = {};
          filePointerMetaRef.current = {};
          const nextPattern = readInitialPaperPattern(canvas.id, rawScene);
          setPaperPattern(nextPattern);
          paperPatternRef.current = nextPattern;
        }
        setInitialData(baseSceneData);
        if (excalidrawAPI) {
          scheduleHydratingUnlock(240);
          excalidrawAPI.updateScene(baseSceneData as never);
          excalidrawAPI.refresh();
        }
      }

      if (!hasFiles) {
        if (active) {
          setMissingImagesCount(0);
          setInitialHydrated(true);
        }
        scheduleHydratingUnlock(180);
        return;
      }

      setHydratingImages(true);
      isHydratingRef.current = true;
      try {
        const hydrated = await hydrateSceneFiles(rawScene, {
          resolveLocalBlob: async (localBlobKey) => {
            const cached = await getSnapshotBlob(localBlobKey);
            return cached?.blob ?? null;
          },
          fetchDriveFile: async (driveFileId) => {
            const res = await fetch(`/api/drive/file/${encodeURIComponent(driveFileId)}`);
            if (!res.ok) return null;
            const blob = await res.blob();
            await putSnapshotBlob(driveFileId, blob, blob.type || "image/webp").catch(
              () => undefined
            );
            return blob;
          },
        });

        if (!active) return;

        const validFiles = filterValidBinaryFiles(hydrated.files);
        hydratedFilesRef.current = validFiles;
        lastCommittedSignatureRef.current = computeSceneSignature(sanitizedElements, validFiles);

        const activeImageFileIds = new Set<string>();
        for (const el of sanitizedElements as readonly Record<string, unknown>[]) {
          if (!el.isDeleted && el.type === "image" && typeof el.fileId === "string") {
            activeImageFileIds.add(el.fileId);
          }
        }
        let missingCount = 0;
        for (const fid of activeImageFileIds) {
          if (!validFiles[fid]) missingCount += 1;
        }
        setMissingImagesCount(missingCount);

        const fileList = Object.values(validFiles);
        if (excalidrawAPI) {
          scheduleHydratingUnlock(260);
          // Populate elements FIRST so addFiles -> addNewImagesToImageCache finds & decodes them
          if (!localDirtyRef.current) {
            excalidrawAPI.updateScene(baseSceneData as never);
          }
          if (fileList.length > 0) {
            excalidrawAPI.addFiles(fileList);
          }
          excalidrawAPI.refresh();
          if (fileList.length > 0) {
            postHydrateTimer = window.setTimeout(() => {
              if (!active) return;
              excalidrawAPI.addFiles(fileList);
              excalidrawAPI.refresh();
            }, 180);
          }
          if (
            rawAppState.scrollX === undefined &&
            rawAppState.scrollY === undefined &&
            activeImageFileIds.size > 0
          ) {
            window.requestAnimationFrame(() => {
              excalidrawAPI.scrollToContent(undefined, { fitToContent: false });
            });
          }
        } else {
          setInitialData({
            ...baseSceneData,
            files: validFiles as never,
          } as InitialDataType);
          setInitialHydrated(true);
          scheduleHydratingUnlock(260);
        }
      } catch {
        if (active) {
          setInitialHydrated(true);
          scheduleHydratingUnlock(180);
        }
      } finally {
        if (active) {
          setInitialHydrated(true);
          setHydratingImages(false);
        }
      }
    }

    void loadAndHydrate();

    return () => {
      active = false;
      if (postHydrateTimer !== null) {
        window.clearTimeout(postHydrateTimer);
      }
    };
  }, [
    canvas.id,
    canvas.updated_at,
    canvas.scene_json,
    excalidrawAPI,
    syncPointerMetaFromScene,
    scheduleHydratingUnlock,
    canvasRetryNonce,
  ]);

  // Ensure late-mounting Excalidraw receives hydrated files as soon as excalidrawAPI is ready
  useEffect(() => {
    if (!excalidrawAPI) return;
    const validFiles = filterValidBinaryFiles(hydratedFilesRef.current);
    const fileList = Object.values(validFiles);
    if (fileList.length === 0) return;
    scheduleHydratingUnlock(240);
    excalidrawAPI.addFiles(fileList);
    excalidrawAPI.refresh();
    const retryTimer = window.setTimeout(() => {
      excalidrawAPI.addFiles(fileList);
      excalidrawAPI.refresh();
    }, 180);
    return () => window.clearTimeout(retryTimer);
  }, [excalidrawAPI, scheduleHydratingUnlock]);

  // Palm-rejection capture listener for iPad / Apple Pencil Pencil-Only mode
  useEffect(() => {
    const container = stageRef.current;
    if (!container) return;

    const onPointerDownCapture = (e: PointerEvent) => {
      if (!pencilOnly || e.pointerType !== "touch") return;
      const target = e.target as HTMLElement | null;
      if (!target || target.tagName !== "CANVAS") return;

      activeTouchesRef.current.add(e.pointerId);
      // Block single-finger touch from drawing stray strokes on <canvas>
      // Allow 2-finger pinch/pan (size >= 2) and Apple Pencil ("pen")
      if (activeTouchesRef.current.size === 1) {
        e.stopPropagation();
      }
    };

    const onPointerMoveCapture = (e: PointerEvent) => {
      if (!pencilOnly || e.pointerType !== "touch") return;
      const target = e.target as HTMLElement | null;
      if (!target || target.tagName !== "CANVAS") return;
      if (activeTouchesRef.current.size === 1) {
        e.stopPropagation();
      }
    };

    const onPointerEndCapture = (e: PointerEvent) => {
      if (e.pointerType === "touch") {
        activeTouchesRef.current.delete(e.pointerId);
      }
    };

    container.addEventListener("pointerdown", onPointerDownCapture, { capture: true });
    container.addEventListener("pointermove", onPointerMoveCapture, { capture: true });
    container.addEventListener("pointerup", onPointerEndCapture, { capture: true });
    container.addEventListener("pointercancel", onPointerEndCapture, { capture: true });

    return () => {
      container.removeEventListener("pointerdown", onPointerDownCapture, { capture: true });
      container.removeEventListener("pointermove", onPointerMoveCapture, { capture: true });
      container.removeEventListener("pointerup", onPointerEndCapture, { capture: true });
      container.removeEventListener("pointercancel", onPointerEndCapture, { capture: true });
    };
  }, [pencilOnly]);

  // Forward-declared later after persistSceneNow
  const persistSceneNowRef = useRef<(() => Promise<void>) | null>(null);

  // Insert PDF Region Snapshot + Source Label into Excalidraw Scene
  useEffect(() => {
    const container = stageRef.current;
    if (!pendingSnapshot || !excalidrawAPI || !stageSizeReady || !container) return;

    const containerW = container.clientWidth;
    const containerH = container.clientHeight;
    if (containerW <= 0 || containerH <= 0) return;

    const fileId = pendingSnapshot.localBlobKey;
    filePointerMetaRef.current[fileId] = {
      mimeType: pendingSnapshot.mimeType,
      localBlobKey: pendingSnapshot.localBlobKey,
      driveFileId: pendingSnapshot.driveFileId,
    };

    const newFileEntry: BinaryFileEntry = {
      id: fileId as BinaryFileEntry["id"],
      dataURL: pendingSnapshot.dataUrl as BinaryFileEntry["dataURL"],
      mimeType: pendingSnapshot.mimeType as BinaryFileEntry["mimeType"],
      created: Date.now(),
    };

    isHydratingRef.current = false;

    const appState = excalidrawAPI.getAppState();
    const zoom = typeof appState.zoom?.value === "number" ? appState.zoom.value : 1;
    const stageW = containerW > 0 ? containerW : appState.width || 800;
    const stageH = containerH > 0 ? containerH : appState.height || 520;
    const viewW = stageW / zoom;
    const viewH = stageH / zoom;
    const baseScrollX = appState.scrollX || 0;
    const baseScrollY = appState.scrollY || 0;
    const centerX = -baseScrollX + viewW / 2;
    const centerY = -baseScrollY + viewH / 2;

    const maxFitW = Math.max(160, Math.min(440, viewW - 72));
    const displayW = Math.min(maxFitW, Math.max(160, pendingSnapshot.width));
    const displayH = Math.round(
      (displayW / Math.max(1, pendingSnapshot.width)) * pendingSnapshot.height
    );
    const minSafeX = Math.round(-baseScrollX + 48 / zoom);
    const minSafeY = Math.round(-baseScrollY + 96 / zoom);
    const insertX = Math.max(minSafeX, Math.round(centerX - displayW / 2));
    const insertY = Math.max(minSafeY, Math.round(centerY - displayH / 2));

    const newElements = convertToExcalidrawElements([
      {
        type: "image",
        x: insertX,
        y: insertY,
        width: displayW,
        height: displayH,
        fileId: fileId as BinaryFileEntry["id"],
        status: "saved",
      },
      {
        type: "text",
        x: insertX,
        y: insertY + displayH + 12,
        text: pendingSnapshot.sourceLabel,
        fontSize: 15,
      },
    ]);

    const currentElements = excalidrawAPI.getSceneElements();
    const nextElements = [...currentElements, ...newElements];
    excalidrawAPI.updateScene({
      elements: nextElements,
    });
    excalidrawAPI.addFiles([newFileEntry]);
    excalidrawAPI.refresh();
    excalidrawAPI.scrollToContent(newElements, { fitToContent: false });

    const nextAppState = excalidrawAPI.getAppState();
    const nextFiles = {
      ...excalidrawAPI.getFiles(),
      [fileId]: newFileEntry,
    };
    latestSceneRef.current = {
      elements: nextElements,
      appState: nextAppState,
      files: nextFiles,
    };
    setLocalDirty(true);
    localDirtyRef.current = true;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void persistSceneNowRef.current?.();
    }, 150);

    onSnapshotInsertedRef.current?.();
  }, [pendingSnapshot, excalidrawAPI, stageSizeReady]);

  // Keep Excalidraw canvas dimensions synced when container expands/resizes (e.g., Full-Width toggle or Mobile tab switch)
  useEffect(() => {
    const container = stageRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;

    const syncDimensions = () => {
      const hasSize = container.clientWidth > 0 && container.clientHeight > 0;
      setStageSizeReady(hasSize);
      if (hasSize && excalidrawAPI) {
        excalidrawAPI.refresh();
      }
    };

    syncDimensions();
    let rafId = 0;
    const observer = new ResizeObserver(() => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        syncDimensions();
      });
    });

    observer.observe(container);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [excalidrawAPI]);

  const applyPaperOverlayStyle = useCallback(
    (pattern: CanvasPaperPattern, isDark: boolean) => {
      const el = gridOverlayRef.current;
      if (!el) return;

      if (pattern === "blank") {
        el.style.backgroundImage = "none";
        el.style.backgroundSize = "";
        el.style.backgroundPosition = "";
        return;
      }

      const { scrollX, scrollY, zoom } = viewportRef.current;
      const safeZoom = Math.max(0.2, zoom || 1);
      const offsetX = Math.round(scrollX * safeZoom);
      const offsetY = Math.round(scrollY * safeZoom);

      if (pattern === "lined") {
        const step = Math.max(12, 32 * safeZoom);
        const lineColor = isDark
          ? "rgba(244, 143, 177, 0.22)"
          : "rgba(148, 163, 184, 0.36)";
        el.style.backgroundImage = `linear-gradient(to bottom, ${lineColor} 1px, transparent 1px)`;
        el.style.backgroundSize = `100% ${step}px`;
        el.style.backgroundPosition = `0px ${offsetY}px`;
      } else if (pattern === "grid") {
        const step = Math.max(10, 28 * safeZoom);
        const lineColor = isDark
          ? "rgba(244, 143, 177, 0.18)"
          : "rgba(148, 163, 184, 0.3)";
        el.style.backgroundImage = `linear-gradient(to right, ${lineColor} 1px, transparent 1px), linear-gradient(to bottom, ${lineColor} 1px, transparent 1px)`;
        el.style.backgroundSize = `${step}px ${step}px`;
        el.style.backgroundPosition = `${offsetX}px ${offsetY}px`;
      } else {
        const step = Math.max(10, 24 * safeZoom);
        const dotColor = isDark
          ? "rgba(244, 143, 177, 0.3)"
          : "rgba(100, 116, 139, 0.36)";
        const dotRadius = Math.max(1, 1.35 * Math.min(safeZoom, 1.4));
        el.style.backgroundImage = `radial-gradient(circle, ${dotColor} ${dotRadius}px, transparent ${dotRadius}px)`;
        el.style.backgroundSize = `${step}px ${step}px`;
        el.style.backgroundPosition = `${offsetX}px ${offsetY}px`;
      }
    },
    []
  );

  useEffect(() => {
    applyPaperOverlayStyle(paperPattern, resolvedTheme === "dark");
  }, [paperPattern, resolvedTheme, applyPaperOverlayStyle]);

  const persistSceneNow = useCallback(async () => {
    const snapshot = latestSceneRef.current;
    if (!snapshot) return;

    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    try {
      const { elements, appState, files } = snapshot;
      const mergedFiles: Record<string, unknown> = {
        ...hydratedFilesRef.current,
        ...(excalidrawAPI ? excalidrawAPI.getFiles() : {}),
        ...(files ?? {}),
      };
      // Attach known driveFileId/localBlobKey pointers to scene files before stripping
      const enrichedFiles: Record<string, Record<string, unknown>> = {};
      for (const [fId, fEntry] of Object.entries(mergedFiles)) {
        if (!fEntry || typeof fEntry !== "object") continue;
        const meta = filePointerMetaRef.current[fId];
        enrichedFiles[fId] = {
          ...(fEntry as Record<string, unknown>),
          ...(meta?.driveFileId ? { driveFileId: meta.driveFileId } : {}),
          ...(meta?.localBlobKey ? { localBlobKey: meta.localBlobKey } : {}),
        };
      }

      const serializableAppState = {
        viewBackgroundColor: appState.viewBackgroundColor,
        gridSize: appState.gridSize,
        currentItemFontFamily: appState.currentItemFontFamily,
        ...(typeof appState.scrollX === "number" && Number.isFinite(appState.scrollX)
          ? { scrollX: appState.scrollX }
          : {}),
        ...(typeof appState.scrollY === "number" && Number.isFinite(appState.scrollY)
          ? { scrollY: appState.scrollY }
          : {}),
      };

      const { cleanedScene, extractedFiles } = stripDataUrlsFromScene({
        elements: elements as unknown as Record<string, unknown>[],
        appState: serializableAppState,
        files: enrichedFiles,
        fileMap: filePointerMetaRef.current,
      });

      // Cache any newly embedded/pasted images locally in Dexie so offline reload preserves them
      await Promise.all(
        extractedFiles.map(async (item) => {
          const existingMeta = filePointerMetaRef.current[item.fileId];
          const blobKey = existingMeta?.localBlobKey ?? item.fileId;
          filePointerMetaRef.current[item.fileId] = {
            ...existingMeta,
            mimeType: item.mimeType,
            localBlobKey: blobKey,
          };
          const blob = dataUrlToBlob(item.dataURL);
          if (blob) {
            await putSnapshotBlob(blobKey, blob, item.mimeType).catch(() => undefined);
          }
        })
      );

      const targetCanvasId = canvas.id;
      const savedSignature = computeSceneSignature(elements, mergedFiles);
      lastCommittedSignatureRef.current = savedSignature;
      await onSave({
        canvasId: targetCanvasId,
        scene_json: {
          ...cleanedScene,
          paperPattern: paperPatternRef.current,
        },
      });
      // Only clear dirty flag if user did not draw further while autosave was in flight.
      const currentSnapshot = latestSceneRef.current;
      const currentSignature = currentSnapshot
        ? computeSceneSignature(currentSnapshot.elements, mergedFiles)
        : savedSignature;
      if (currentSignature === savedSignature && lastCanvasIdRef.current === targetCanvasId) {
        setLocalDirty(false);
        localDirtyRef.current = false;
      }
    } catch {
      // Parent handles offline / error state
    }
  }, [onSave, excalidrawAPI, canvas.id]);
  persistSceneNowRef.current = persistSceneNow;

  // Flush pending debounced save on unmount so recent edits or pasted snapshots are not lost
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        void persistSceneNow();
      }
    };
  }, [persistSceneNow]);

  // Ctrl/Cmd + S quick save shortcut for Laptop / iPad with hardware keyboard
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "s") return;
      if (!excalidrawAPI) return;
      e.preventDefault();
      if (!latestSceneRef.current) {
        latestSceneRef.current = {
          elements: excalidrawAPI.getSceneElements(),
          appState: excalidrawAPI.getAppState(),
          files: excalidrawAPI.getFiles(),
        };
      }
      void persistSceneNow().then(() => {
        toast.success("Đã lưu bảng vẽ!");
      });
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [excalidrawAPI, persistSceneNow]);

  const handleSceneChange = useCallback(
    (elements: OnChangeArgs[0], appState: OnChangeArgs[1], files: OnChangeArgs[2]) => {
      const nextZoom =
        typeof appState?.zoom?.value === "number" ? appState.zoom.value : 1;
      viewportRef.current = {
        scrollX: typeof appState?.scrollX === "number" ? appState.scrollX : 0,
        scrollY: typeof appState?.scrollY === "number" ? appState.scrollY : 0,
        zoom: nextZoom,
      };
      applyPaperOverlayStyle(paperPatternRef.current, resolvedTheme === "dark");

      const validCurrentFiles = filterValidBinaryFiles(files);
      if (Object.keys(validCurrentFiles).length > 0) {
        hydratedFilesRef.current = {
          ...hydratedFilesRef.current,
          ...validCurrentFiles,
        };
      }
      latestSceneRef.current = {
        elements,
        appState,
        files: {
          ...hydratedFilesRef.current,
          ...(files ?? {}),
        },
      };

      const nextSig = computeSceneSignature(elements, latestSceneRef.current.files);
      if (isHydratingRef.current) {
        lastCommittedSignatureRef.current = nextSig;
        return;
      }

      if (nextSig === lastCommittedSignatureRef.current) {
        return;
      }

      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      setLocalDirty(true);
      localDirtyRef.current = true;

      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void persistSceneNow();
      }, 1500);
    },
    [persistSceneNow, applyPaperOverlayStyle, resolvedTheme]
  );

  const handleSelectPaperPattern = (next: CanvasPaperPattern) => {
    setPaperPattern(next);
    paperPatternRef.current = next;
    applyPaperOverlayStyle(next, resolvedTheme === "dark");
    if (excalidrawAPI) {
      excalidrawAPI.updateScene({
        appState: { viewBackgroundColor: "transparent" },
      });
    }
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(`tha:canvas-paper:${canvas.id}`, next);
      } catch {
        // ignore storage errors
      }
    }
    if (latestSceneRef.current) {
      setLocalDirty(true);
      localDirtyRef.current = true;
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void persistSceneNow();
      }, 600);
    } else if (excalidrawAPI) {
      latestSceneRef.current = {
        elements: excalidrawAPI.getSceneElements(),
        appState: excalidrawAPI.getAppState(),
        files: excalidrawAPI.getFiles(),
      };
      setLocalDirty(true);
      localDirtyRef.current = true;
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void persistSceneNow();
      }, 600);
    }
  };

  const handleInsertOcclusionBox = useCallback(() => {
    if (!excalidrawAPI) return;
    const appState = excalidrawAPI.getAppState();
    const zoom = typeof appState.zoom?.value === "number" ? appState.zoom.value : 1;
    const viewW = (appState.width || 800) / zoom;
    const viewH = (appState.height || 600) / zoom;
    const centerX = -(appState.scrollX || 0) + viewW / 2;
    const centerY = -(appState.scrollY || 0) + viewH / 2;

    const occlusionElements = convertToExcalidrawElements([
      {
        type: "rectangle",
        x: Math.round(centerX - 80),
        y: Math.round(centerY - 24),
        width: 160,
        height: 48,
        backgroundColor: "#fbcfe8",
        strokeColor: "#be3463",
        fillStyle: "solid",
        strokeWidth: 2,
        roundness: { type: 3 },
      },
    ]);

    const currentElements = excalidrawAPI.getSceneElements();
    excalidrawAPI.updateScene({
      elements: [...currentElements, ...occlusionElements],
    });
  }, [excalidrawAPI]);

  const effectiveStatus: CanvasSyncBadgeState =
    syncState === "saving"
      ? "saving"
      : localDirty
        ? "dirty"
        : syncState;

  return (
    <section
      aria-label="Trang viết tay"
      className={cn(
        "flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm",
        className
      )}
    >
      {/* Prominent Pencil-Only + Anatomy Occlusion + Sync Status Toolbar */}
      <div
        role="toolbar"
        aria-label="Thanh công cụ Trang viết tay"
        className="flex flex-wrap items-center justify-between gap-1.5 border-b border-border bg-card px-2.5 py-2 sm:gap-2 sm:px-3"
      >
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <Button
            type="button"
            size="sm"
            variant={pencilOnly ? "default" : "outline"}
            aria-pressed={pencilOnly}
            aria-label="Chế độ chỉ vẽ bằng bút"
            title={pencilOnly ? "Chỉ nhận bút cảm ứng (Chống tì tay)" : "Vẽ bằng tay, chuột & bút"}
            className="min-h-[40px] shrink-0 whitespace-nowrap px-2.5 text-xs font-semibold"
            onClick={() => setPencilOnly((prev) => !prev)}
          >
            <PenLine className="h-4 w-4" />
            Chỉ bút
          </Button>

          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={!excalidrawAPI}
            title="Thêm ô che nhãn tự kiểm tra"
            className="min-h-[40px] shrink-0 whitespace-nowrap bg-accent px-2.5 text-xs font-semibold text-accent-foreground hover:bg-accent/80"
            onClick={handleInsertOcclusionBox}
          >
            <EyeOff className="h-4 w-4" />
            Ô che
          </Button>

          <Button
            type="button"
            size="sm"
            variant={localDirty ? "default" : "outline"}
            disabled={!excalidrawAPI || !latestSceneRef.current}
            title="Lưu bảng vẽ"
            className="min-h-[40px] shrink-0 whitespace-nowrap px-2.5 text-xs font-semibold"
            onClick={() => void persistSceneNow()}
          >
            <Save className="h-4 w-4" />
            Lưu
          </Button>

          <div
            role="group"
            aria-label="Kiểu nền giấy bảng vẽ"
            className="inline-flex shrink-0 items-center gap-0.5 rounded-[10px] border border-border bg-muted/45 p-0.5"
          >
            {PAPER_PATTERN_OPTIONS.map(({ id, label, Icon }) => {
              const active = paperPattern === id;
              return (
                <Button
                  key={id}
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-pressed={active}
                  aria-label={label}
                  title={`Nền: ${label}`}
                  onClick={() => handleSelectPaperPattern(id)}
                  className={cn(
                    "h-8 w-8 min-h-[32px] min-w-[32px] rounded-[7px] transition-colors",
                    active
                      ? "bg-primary text-primary-foreground shadow-xs hover:bg-primary hover:text-primary-foreground"
                      : "text-muted-foreground hover:bg-background/80 hover:text-foreground"
                  )}
                >
                  <Icon className="h-4 w-4" />
                </Button>
              );
            })}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2" role="status" aria-live="polite">
          {hydratingImages && (
            <Badge variant="outline" className="gap-1">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span className="hidden sm:inline">Đang tải ảnh...</span>
            </Badge>
          )}
          {!hydratingImages && missingImagesCount > 0 && (
            <Badge
              variant="warning"
              className="gap-1"
              title="Một số ảnh trên bảng vẽ chỉ lưu offline ở thiết bị chụp hoặc chưa tải được từ Drive"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {missingImagesCount} ảnh chưa tải được
              </span>
            </Badge>
          )}
          {effectiveStatus === "saving" && (
            <Badge variant="outline" className="gap-1">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span className="hidden sm:inline">Đang lưu...</span>
            </Badge>
          )}
          {effectiveStatus === "dirty" && (
            <Badge variant="outline" className="gap-1 text-muted-foreground">
              <span className="sm:hidden">•</span>
              <span className="hidden sm:inline">Chưa lưu...</span>
            </Badge>
          )}
          {effectiveStatus === "saved" && (
            <Badge variant="success" className="gap-1" title="Đã lưu Cloud">
              <Cloud className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Đã lưu Cloud</span>
            </Badge>
          )}
          {effectiveStatus === "offline" && (
            <Badge variant="warning" className="gap-1" title="Đã lưu trên máy">
              <CloudOff className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Đã lưu trên máy</span>
            </Badge>
          )}
          {effectiveStatus === "demo" && (
            <Badge variant="secondary" className="gap-1" title="Chế độ dùng thử">
              <Sparkles className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Chế độ dùng thử</span>
            </Badge>
          )}
          {effectiveStatus === "error" && (
            <Badge variant="destructive" className="gap-1">
              Lỗi đồng bộ
            </Badge>
          )}
        </div>
      </div>

      {/* Excalidraw Canvas Surface (paper grid sits at z-0 underneath transparent canvas z-[1]) */}
      <div
        ref={stageRef}
        className="relative h-[500px] min-h-[420px] flex-1 lg:h-auto lg:min-h-[460px]"
        style={{ touchAction: "none" }}
      >
        <div
          ref={gridOverlayRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 bg-white dark:bg-[#121212]"
        />
        <div className="tha-excalidraw-transparent absolute inset-0 z-[1]">
          {!initialHydrated ? (
            <div className="flex h-full min-h-[320px] items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              <span>Đang tải ảnh bảng vẽ...</span>
            </div>
          ) : (
            <ExcalidrawErrorBoundary
              boardKey={`${canvas.id}:${canvasRetryNonce}`}
              onReset={() => setCanvasRetryNonce((n) => n + 1)}
            >
              <Excalidraw
                key={canvasRetryNonce}
                excalidrawAPI={(api) => setExcalidrawAPI(api)}
                initialData={initialData}
                theme={resolvedTheme === "dark" ? "dark" : "light"}
                onChange={handleSceneChange}
                onScrollChange={(scrollX, scrollY, zoom) => {
                  viewportRef.current = {
                    scrollX,
                    scrollY,
                    zoom: typeof zoom?.value === "number" ? zoom.value : 1,
                  };
                  applyPaperOverlayStyle(paperPatternRef.current, resolvedTheme === "dark");
                }}
                UIOptions={{
                  canvasActions: {
                    loadScene: false,
                    export: false,
                  },
                }}
              />
            </ExcalidrawErrorBoundary>
          )}
        </div>
      </div>
    </section>
  );
}
