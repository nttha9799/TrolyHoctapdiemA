"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Excalidraw, convertToExcalidrawElements } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import {
  Cloud,
  CloudOff,
  EyeOff,
  Loader2,
  PenLine,
  Save,
  Sparkles,
} from "lucide-react";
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
import { cn } from "@/lib/utils";
import type { CanvasBoard } from "@/types/database";

type ExcalidrawComponentProps = React.ComponentProps<typeof Excalidraw>;
type ExcalidrawAPI = Parameters<NonNullable<ExcalidrawComponentProps["excalidrawAPI"]>>[0];
type OnChangeArgs = Parameters<NonNullable<ExcalidrawComponentProps["onChange"]>>;
type BinaryFileEntry = Parameters<ExcalidrawAPI["addFiles"]>[0][number];
type InitialDataType = Exclude<ExcalidrawComponentProps["initialData"], (() => unknown) | undefined>;

export type CanvasSyncBadgeState = "saved" | "saving" | "offline" | "demo" | "dirty" | "error";

export interface ExcalidrawWrapperProps {
  canvas: CanvasBoard;
  syncState?: CanvasSyncBadgeState;
  pendingSnapshot?: SnapshotInsertPayload | null;
  onSnapshotInserted?: () => void;
  onSave: (payload: {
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

  const stageRef = useRef<HTMLDivElement | null>(null);
  const activeTouchesRef = useRef<Set<number>>(new Set());
  const saveTimerRef = useRef<number | null>(null);
  const isHydratingRef = useRef<boolean>(false);
  const localDirtyRef = useRef<boolean>(false);
  const lastCanvasIdRef = useRef<string>(canvas.id);
  const lastSyncedSceneKeyRef = useRef<string>("");
  const hydratedFilesRef = useRef<Record<string, BinaryFileEntry>>({});
  const latestSceneRef = useRef<{
    elements: OnChangeArgs[0];
    appState: OnChangeArgs[1];
    files: OnChangeArgs[2];
  } | null>(null);
  const filePointerMetaRef = useRef<
    Record<string, { driveFileId?: string; localBlobKey?: string; mimeType: string }>
  >({});

  useEffect(() => {
    localDirtyRef.current = localDirty;
  }, [localDirty]);

  // Initial scene data for current canvas
  const [initialData, setInitialData] = useState<InitialDataType>(() => {
    const raw = (canvas.scene_json ?? {}) as unknown as Record<string, unknown>;
    return {
      elements: Array.isArray(raw.elements) ? (raw.elements as never[]) : [],
      appState:
        raw.appState && typeof raw.appState === "object"
          ? (raw.appState as Record<string, unknown>)
          : {},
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
      filePointerMetaRef.current[fileId] = {
        mimeType: typeof ref.mimeType === "string" ? ref.mimeType : "image/webp",
        driveFileId: typeof ref.driveFileId === "string" ? ref.driveFileId : undefined,
        localBlobKey: typeof ref.localBlobKey === "string" ? ref.localBlobKey : undefined,
      };
    }
  }, []);

  // Hydrate stripped fileMap images from Dexie or Drive proxy when canvas loads/switches
  useEffect(() => {
    let active = true;

    async function loadAndHydrate() {
      const rawScene = (canvas.scene_json ?? {}) as unknown as Record<string, unknown>;
      syncPointerMetaFromScene(rawScene);

      const hasFiles =
        (rawScene.fileMap && Object.keys(rawScene.fileMap as object).length > 0) ||
        (rawScene.files && Object.keys(rawScene.files as object).length > 0);

      const baseSceneData: InitialDataType = {
        elements: Array.isArray(rawScene.elements) ? (rawScene.elements as never[]) : [],
        appState:
          rawScene.appState && typeof rawScene.appState === "object"
            ? (rawScene.appState as Record<string, unknown>)
            : {},
      } as InitialDataType;

      const sceneSyncKey = `${canvas.id}:${canvas.updated_at}:${
        Array.isArray(rawScene.elements) ? rawScene.elements.length : 0
      }:${hasFiles ? Object.keys((rawScene.fileMap ?? rawScene.files ?? {}) as object).join(",") : ""}`;

      const canvasChanged = lastCanvasIdRef.current !== canvas.id;
      const externalSceneUpdated =
        !localDirtyRef.current && lastSyncedSceneKeyRef.current !== sceneSyncKey;

      if (canvasChanged || externalSceneUpdated) {
        lastCanvasIdRef.current = canvas.id;
        lastSyncedSceneKeyRef.current = sceneSyncKey;
        if (canvasChanged) {
          setLocalDirty(false);
          localDirtyRef.current = false;
          hydratedFilesRef.current = {};
        }
        setInitialData(baseSceneData);
        if (excalidrawAPI) {
          isHydratingRef.current = true;
          excalidrawAPI.updateScene(baseSceneData as never);
          window.setTimeout(() => {
            isHydratingRef.current = false;
          }, 120);
        }
      }

      if (!hasFiles) return;

      setHydratingImages(true);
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

        const hydratedFiles =
          hydrated.files && typeof hydrated.files === "object"
            ? (hydrated.files as Record<string, BinaryFileEntry>)
            : {};

        hydratedFilesRef.current = hydratedFiles;

        if (excalidrawAPI) {
          const fileList = Object.values(hydratedFiles).filter(
            (entry) => entry && typeof entry.dataURL === "string"
          );
          if (fileList.length > 0) {
            isHydratingRef.current = true;
            excalidrawAPI.addFiles(fileList);
            excalidrawAPI.updateScene(baseSceneData as never);
            window.setTimeout(() => {
              isHydratingRef.current = false;
            }, 120);
          }
        } else {
          setInitialData({
            ...baseSceneData,
            files: hydratedFiles as never,
          } as InitialDataType);
        }
      } finally {
        if (active) setHydratingImages(false);
      }
    }

    void loadAndHydrate();

    return () => {
      active = false;
    };
  }, [canvas.id, canvas.updated_at, canvas.scene_json, excalidrawAPI, syncPointerMetaFromScene]);

  // Ensure late-mounting Excalidraw receives hydrated files as soon as excalidrawAPI is ready
  useEffect(() => {
    if (!excalidrawAPI) return;
    const fileList = Object.values(hydratedFilesRef.current).filter(
      (entry) => entry && typeof entry.dataURL === "string"
    );
    if (fileList.length === 0) return;
    isHydratingRef.current = true;
    excalidrawAPI.addFiles(fileList);
    window.setTimeout(() => {
      isHydratingRef.current = false;
    }, 120);
  }, [excalidrawAPI]);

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

  // Insert PDF Region Snapshot + Source Label into Excalidraw Scene
  useEffect(() => {
    if (!pendingSnapshot || !excalidrawAPI) return;

    const fileId = pendingSnapshot.localBlobKey;
    filePointerMetaRef.current[fileId] = {
      mimeType: pendingSnapshot.mimeType,
      localBlobKey: pendingSnapshot.localBlobKey,
      driveFileId: pendingSnapshot.driveFileId,
    };

    excalidrawAPI.addFiles([
      {
        id: fileId as BinaryFileEntry["id"],
        dataURL: pendingSnapshot.dataUrl as BinaryFileEntry["dataURL"],
        mimeType: pendingSnapshot.mimeType as BinaryFileEntry["mimeType"],
        created: Date.now(),
      },
    ]);

    const appState = excalidrawAPI.getAppState();
    const zoom = typeof appState.zoom?.value === "number" ? appState.zoom.value : 1;
    const viewW = (appState.width || 800) / zoom;
    const viewH = (appState.height || 600) / zoom;
    const centerX = -(appState.scrollX || 0) + viewW / 2;
    const centerY = -(appState.scrollY || 0) + viewH / 2;

    const displayW = Math.min(480, Math.max(180, pendingSnapshot.width));
    const displayH = Math.round(
      (displayW / Math.max(1, pendingSnapshot.width)) * pendingSnapshot.height
    );
    const insertX = Math.round(centerX - displayW / 2);
    const insertY = Math.round(centerY - displayH / 2);

    const newElements = convertToExcalidrawElements([
      {
        type: "image",
        x: insertX,
        y: insertY,
        width: displayW,
        height: displayH,
        fileId: fileId as BinaryFileEntry["id"],
      },
      {
        type: "text",
        x: insertX,
        y: insertY + displayH + 12,
        text: pendingSnapshot.sourceLabel,
        fontSize: 16,
      },
    ]);

    const currentElements = excalidrawAPI.getSceneElements();
    excalidrawAPI.updateScene({
      elements: [...currentElements, ...newElements],
    });
    excalidrawAPI.scrollToContent(newElements, { fitToContent: false });

    onSnapshotInserted?.();
  }, [pendingSnapshot, excalidrawAPI, onSnapshotInserted]);

  // Keep Excalidraw canvas dimensions synced when container expands/resizes (e.g., Full-Width toggle)
  useEffect(() => {
    const container = stageRef.current;
    if (!container || !excalidrawAPI || typeof ResizeObserver === "undefined") return;

    let rafId = 0;
    const observer = new ResizeObserver(() => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        excalidrawAPI.refresh();
      });
    });

    observer.observe(container);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [excalidrawAPI]);

  const persistSceneNow = useCallback(async () => {
    const snapshot = latestSceneRef.current;
    if (!snapshot) return;

    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    try {
      const { elements, appState, files } = snapshot;
      // Attach known driveFileId/localBlobKey pointers to scene files before stripping
      const enrichedFiles: Record<string, Record<string, unknown>> = {};
      for (const [fId, fEntry] of Object.entries(files ?? {})) {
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

      await onSave({
        scene_json: cleanedScene,
      });
      setLocalDirty(false);
      localDirtyRef.current = false;
    } catch {
      // Parent handles offline / error state
    }
  }, [onSave]);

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

  const handleSceneChange = useCallback(
    (elements: OnChangeArgs[0], appState: OnChangeArgs[1], files: OnChangeArgs[2]) => {
      if (isHydratingRef.current) return;

      latestSceneRef.current = { elements, appState, files };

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
    [persistSceneNow]
  );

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
        className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-2"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={pencilOnly ? "default" : "outline"}
            aria-pressed={pencilOnly}
            className="min-h-[44px] px-3 text-[14px] font-semibold"
            onClick={() => setPencilOnly((prev) => !prev)}
          >
            <PenLine className="h-4 w-4" />
            Chỉ vẽ bằng bút: {pencilOnly ? "BẬT" : "TẮT"}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={!excalidrawAPI}
            className="min-h-[44px] bg-accent px-3 text-[14px] font-semibold text-accent-foreground hover:bg-accent/80"
            onClick={handleInsertOcclusionBox}
          >
            <EyeOff className="h-4 w-4" />
            Thêm ô che nhãn
          </Button>

          <Button
            type="button"
            size="sm"
            variant={localDirty ? "default" : "outline"}
            disabled={!excalidrawAPI || !latestSceneRef.current}
            className="min-h-[44px] px-3 text-[14px] font-semibold"
            onClick={() => void persistSceneNow()}
          >
            <Save className="h-4 w-4" />
            Lưu ngay
          </Button>

          <span className="hidden text-[13px] text-muted-foreground xl:inline">
            {pencilOnly
              ? "Chống tì tay: chỉ nhận Apple Pencil & chuột"
              : "Vẽ bằng ngón tay, chuột và Apple Pencil"}
          </span>
        </div>

        <div className="flex items-center gap-2" role="status" aria-live="polite">
          {hydratingImages && (
            <Badge variant="outline" className="gap-1">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Đang tải ảnh...
            </Badge>
          )}
          {effectiveStatus === "saving" && (
            <Badge variant="outline" className="gap-1">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Đang lưu...
            </Badge>
          )}
          {effectiveStatus === "dirty" && (
            <Badge variant="outline" className="gap-1 text-muted-foreground">
              Chưa lưu...
            </Badge>
          )}
          {effectiveStatus === "saved" && (
            <Badge variant="success" className="gap-1">
              <Cloud className="h-3.5 w-3.5" />
              Đã lưu Cloud
            </Badge>
          )}
          {effectiveStatus === "offline" && (
            <Badge variant="warning" className="gap-1">
              <CloudOff className="h-3.5 w-3.5" />
              Đã lưu trên máy
            </Badge>
          )}
          {effectiveStatus === "demo" && (
            <Badge variant="secondary" className="gap-1">
              <Sparkles className="h-3.5 w-3.5" />
              Chế độ dùng thử
            </Badge>
          )}
          {effectiveStatus === "error" && (
            <Badge variant="destructive" className="gap-1">
              Lỗi đồng bộ
            </Badge>
          )}
        </div>
      </div>

      {/* Excalidraw Canvas Surface */}
      <div
        ref={stageRef}
        className="relative min-h-[380px] flex-1"
        style={{ touchAction: "none" }}
      >
        <Excalidraw
          excalidrawAPI={(api) => setExcalidrawAPI(api)}
          initialData={initialData}
          theme={resolvedTheme === "dark" ? "dark" : "light"}
          onChange={handleSceneChange}
          UIOptions={{
            canvasActions: {
              loadScene: false,
              export: false,
            },
          }}
        />
      </div>
    </section>
  );
}
