"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  HelpCircle,
  ImagePlus,
  Loader2,
  PenTool,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import { suppressNextOverlayHistoryBack } from "@/hooks/useMobileBackDismiss";
import { resolveClientRepository } from "@/lib/data/repository";
import { putSnapshotBlob } from "@/lib/db/dexie";
import {
  syncSnapshotsToDriveInBackground,
  uploadSnapshotBlobToDrive,
} from "@/lib/drive/background-snapshot-sync";
import { findCurrentOrNextCourseForCapture } from "@/lib/timetable";
import type { Chapter, Course, SafeUserSettings } from "@/types/database";

export interface QuickCaptureModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface CompressedPhoto {
  blob: Blob;
  previewUrl: string;
  mimeType: string;
  width: number;
  height: number;
}

async function compressImageToWebp(file: File): Promise<CompressedPhoto> {
  if (!file || file.size <= 0) {
    throw new Error("Tệp ảnh trống hoặc không hợp lệ.");
  }

  let objectUrl: string | null = null;
  let bitmap: ImageBitmap | null = null;
  let imgEl: HTMLImageElement | null = null;
  let canvas: HTMLCanvasElement | null = null;

  try {
    let srcW = 0;
    let srcH = 0;

    if (typeof createImageBitmap === "function") {
      try {
        bitmap = await createImageBitmap(file);
        srcW = bitmap.width;
        srcH = bitmap.height;
      } catch {
        bitmap = null;
      }
    }

    if (!bitmap) {
      objectUrl = URL.createObjectURL(file);
      imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Không thể đọc ảnh đã chọn (định dạng không hỗ trợ)."));
        el.src = objectUrl!;
      });
      srcW = imgEl.naturalWidth;
      srcH = imgEl.naturalHeight;
    }

    if (srcW <= 0 || srcH <= 0) {
      throw new Error("Kích thước ảnh không hợp lệ.");
    }

    const maxDim = 1200;
    const largestDim = Math.max(srcW, srcH);
    const scale = largestDim > maxDim ? maxDim / largestDim : 1;
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Trình duyệt không hỗ trợ xử lý ảnh.");
    }

    if (bitmap) {
      ctx.drawImage(bitmap, 0, 0, width, height);
    } else if (imgEl) {
      ctx.drawImage(imgEl, 0, 0, width, height);
    }

    const targetCanvas = canvas;
    const tryEncode = (mime: string, quality: number) =>
      new Promise<Blob | null>((resolve) => {
        targetCanvas.toBlob((res) => resolve(res), mime, quality);
      });

    let mimeType = "image/webp";
    let blob = await tryEncode("image/webp", 0.8);
    if (!blob || blob.size <= 0 || blob.type !== "image/webp") {
      mimeType = "image/jpeg";
      blob = await tryEncode("image/jpeg", 0.82);
    }
    if (!blob || blob.size <= 0) {
      throw new Error("Không thể nén ảnh chụp.");
    }

    const previewUrl = URL.createObjectURL(blob);
    return { blob, previewUrl, mimeType, width, height };
  } finally {
    if (bitmap) {
      try {
        bitmap.close();
      } catch {
        // Ignore close errors
      }
    }
    if (imgEl) {
      imgEl.onload = null;
      imgEl.onerror = null;
      imgEl.src = "";
    }
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

function buildExcalidrawImageElement(params: {
  id: string;
  fileId: string;
  x: number;
  y: number;
  width: number;
  height: number;
}): Record<string, unknown> {
  const now = Date.now();
  return {
    id: params.id,
    type: "image",
    x: params.x,
    y: params.y,
    width: params.width,
    height: params.height,
    angle: 0,
    strokeColor: "transparent",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    groupIds: [],
    frameId: null,
    index: null,
    roundness: null,
    seed: Math.floor(Math.random() * 2_000_000_000),
    version: 1,
    versionNonce: Math.floor(Math.random() * 2_000_000_000),
    isDeleted: false,
    boundElements: null,
    updated: now,
    link: null,
    locked: false,
    status: "saved",
    fileId: params.fileId,
    scale: [1, 1],
    crop: null,
  };
}

export function QuickCaptureModal({ open, onOpenChange }: QuickCaptureModalProps) {
  const router = useRouter();
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [loadingContext, setLoadingContext] = useState(false);
  const [courses, setCourses] = useState<Course[]>([]);
  const [chaptersByCourse, setChaptersByCourse] = useState<Record<string, Chapter[]>>({});
  const [userSettings, setUserSettings] = useState<SafeUserSettings | null>(null);
  const [repoMode, setRepoMode] = useState<"demo" | "supabase">("demo");

  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [selectedChapterId, setSelectedChapterId] = useState("");
  const [autoDetectedLabel, setAutoDetectedLabel] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [photos, setPhotos] = useState<Array<CompressedPhoto & { id: string }>>([]);
  const [compressing, setCompressing] = useState(false);
  const [savingTarget, setSavingTarget] = useState<"canvas" | "clarify" | null>(null);
  const photosRef = useRef<Array<CompressedPhoto & { id: string }>>([]);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  // Lazy-load timetable context & only fetch chapters for selected course (eliminates N+1 delay)
  useEffect(() => {
    if (!open) return;
    let active = true;

    async function loadContext() {
      setLoadingContext(true);
      try {
        const repo = await resolveClientRepository();
        const [timetable, settings] = await Promise.all([
          repo.getTimetableData(),
          repo.getUserSettings(),
        ]);
        if (!active) return;

        const activeCourses = timetable.courses.filter((c) => !c.archived_at);
        setRepoMode(repo.mode);
        setUserSettings(settings);
        setCourses(activeCourses);

        const detected = findCurrentOrNextCourseForCapture(
          timetable.activeSemester,
          timetable.schedules,
          timetable.exceptions,
          activeCourses,
          []
        );

        const initialCourseId =
          detected?.courseId ?? activeCourses[0]?.id ?? "";
        setSelectedCourseId(initialCourseId);
        setAutoDetectedLabel(detected?.sessionLabel ?? null);

        if (initialCourseId) {
          const courseChapters = await repo.listChapters(initialCourseId);
          if (!active) return;
          setChaptersByCourse((prev) => ({
            ...prev,
            [initialCourseId]: courseChapters,
          }));
          const inProgress =
            courseChapters.find((ch) => ch.status === "in_progress") ??
            courseChapters[0];
          setSelectedChapterId(inProgress?.id ?? "general");
        } else {
          setSelectedChapterId("general");
        }
      } catch {
        if (active) {
          toast.error("Không thể tải danh sách môn học.");
        }
      } finally {
        if (active) setLoadingContext(false);
      }
    }

    void loadContext();
    return () => {
      active = false;
    };
  }, [open]);

  // Revoke remaining object URLs on unmount only
  useEffect(() => {
    return () => {
      for (const item of photosRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const availableChapters = useMemo(
    () => (selectedCourseId ? chaptersByCourse[selectedCourseId] ?? [] : []),
    [chaptersByCourse, selectedCourseId]
  );

  const handleCourseChange = async (nextCourseId: string) => {
    setSelectedCourseId(nextCourseId);
    const cachedList = chaptersByCourse[nextCourseId];
    if (cachedList) {
      const inProgress = cachedList.find((ch) => ch.status === "in_progress") ?? cachedList[0];
      setSelectedChapterId(inProgress?.id ?? "general");
      return;
    }
    try {
      const repo = await resolveClientRepository();
      const loadedList = await repo.listChapters(nextCourseId);
      setChaptersByCourse((prev) => ({ ...prev, [nextCourseId]: loadedList }));
      const inProgress = loadedList.find((ch) => ch.status === "in_progress") ?? loadedList[0];
      setSelectedChapterId(inProgress?.id ?? "general");
    } catch {
      setSelectedChapterId("general");
    }
  };

  const MAX_BATCH_PHOTOS = 15;

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const pickedFiles = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (pickedFiles.length === 0) return;

    const remainingSlots = Math.max(0, MAX_BATCH_PHOTOS - photos.length);
    if (remainingSlots === 0) {
      toast.warning(`Tối đa ${MAX_BATCH_PHOTOS} ảnh mỗi lượt lưu.`);
      return;
    }

    const filesToProcess = pickedFiles.slice(0, remainingSlots);
    if (pickedFiles.length > remainingSlots) {
      toast.info(`Đã giới hạn thêm ${remainingSlots} ảnh (tối đa ${MAX_BATCH_PHOTOS} ảnh/lần).`);
    }

    setCompressing(true);
    try {
      const compressedList: Array<CompressedPhoto & { id: string }> = [];
      let failedCount = 0;

      // Process sequentially to prevent mobile memory spikes (OOM crash) when picking camera bursts
      for (let i = 0; i < filesToProcess.length; i++) {
        try {
          const item = await compressImageToWebp(filesToProcess[i]);
          compressedList.push({
            ...item,
            id: `qp-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          });
        } catch {
          failedCount += 1;
        }
      }

      if (compressedList.length > 0) {
        setPhotos((prev) => [...prev, ...compressedList]);

        if (!title.trim()) {
          const nowLabel = new Intl.DateTimeFormat("vi-VN", {
            timeZone: "Asia/Ho_Chi_Minh",
            hour: "2-digit",
            minute: "2-digit",
            day: "2-digit",
            month: "2-digit",
          }).format(new Date());
          setTitle(`Ảnh bài giảng (${nowLabel})`);
        }
      }

      if (failedCount > 0) {
        toast.error(
          compressedList.length === 0
            ? "Không thể đọc ảnh đã chọn. Vui lòng thử chụp lại hoặc chọn ảnh JPG/PNG."
            : `${failedCount} ảnh bị lỗi định dạng và đã được bỏ qua.`
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể xử lý ảnh.");
    } finally {
      setCompressing(false);
    }
  };

  const handleRemovePhoto = (photoId: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === photoId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== photoId);
    });
  };

  const resetQueueAndClose = () => {
    setPhotos((prev) => {
      for (const p of prev) URL.revokeObjectURL(p.previewUrl);
      return [];
    });
    setTitle("");
    suppressNextOverlayHistoryBack(1200);
    onOpenChange(false);
  };

  const handleSaveToCanvas = async () => {
    if (photos.length === 0 || !selectedCourseId) return;
    const isGeneral = !selectedChapterId || selectedChapterId === "general";
    const normalizedChapterId = isGeneral ? null : selectedChapterId;
    const routeChapterId = isGeneral ? "general" : selectedChapterId;
    setSavingTarget("canvas");

    try {
      const repo = await resolveClientRepository();
      const baseCaption = title.trim() || "Ảnh chụp bài giảng";

      // 1. Write all blobs locally to IndexedDB in parallel (< 100ms)
      const keyedItems = await Promise.all(
        photos.map(async (item, idx) => {
          const localBlobKey = `capture-${Date.now()}-${idx}-${Math.random()
            .toString(36)
            .slice(2, 7)}`;
          await putSnapshotBlob(localBlobKey, item.blob, item.mimeType);
          return {
            localBlobKey,
            photo: item,
            title: photos.length > 1 ? `${baseCaption} (${idx + 1}/${photos.length})` : baseCaption,
          };
        })
      );

      // 2. Fetch ONLY canvas boards for target chapter (skip heavy full workspace query)
      const existingBoards = await repo.listCanvasBoards(selectedCourseId, normalizedChapterId);
      let board = existingBoards[0] ?? null;
      if (!board) {
        board = await repo.createCanvasBoard({
          course_id: selectedCourseId,
          chapter_id: normalizedChapterId,
          title: isGeneral ? "Bảng vẽ chung" : "Trang viết tay chính",
        });
      }

      const rawScene = (board.scene_json ?? {}) as unknown as Record<string, unknown>;
      const existingElements = Array.isArray(rawScene.elements)
        ? (rawScene.elements as Array<Record<string, unknown>>)
        : [];
      const existingFiles =
        rawScene.files && typeof rawScene.files === "object"
          ? { ...(rawScene.files as Record<string, unknown>) }
          : {};
      const existingFileMap =
        rawScene.fileMap && typeof rawScene.fileMap === "object"
          ? { ...(rawScene.fileMap as Record<string, unknown>) }
          : {};

      // Stack cleanly below existing non-deleted elements (2-col grid if >= 4 photos)
      let startY = 40;
      for (const el of existingElements) {
        if (el.isDeleted) continue;
        const elY = typeof el.y === "number" ? el.y : 0;
        const elH = typeof el.height === "number" ? el.height : 0;
        startY = Math.max(startY, Math.round(elY + elH + 36));
      }

      const useTwoColumnGrid = keyedItems.length >= 4;
      const newImageElements: Array<Record<string, unknown>> = [];
      let currentY = startY;
      let rowMaxH = 0;

      keyedItems.forEach((entry, idx) => {
        const { localBlobKey, photo: p } = entry;
        const maxW = useTwoColumnGrid ? 380 : 520;
        const displayW = Math.min(maxW, Math.max(220, p.width));
        const displayH = Math.round((displayW / Math.max(1, p.width)) * p.height);

        let x = 40;
        let y = currentY;
        if (useTwoColumnGrid) {
          const col = idx % 2;
          x = col === 0 ? 40 : 40 + maxW + 28;
          y = currentY;
          rowMaxH = Math.max(rowMaxH, displayH);
          if (col === 1 || idx === keyedItems.length - 1) {
            currentY += rowMaxH + 28;
            rowMaxH = 0;
          }
        } else {
          currentY += displayH + 28;
        }

        newImageElements.push(
          buildExcalidrawImageElement({
            id: `img-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            fileId: localBlobKey,
            x,
            y,
            width: displayW,
            height: displayH,
          })
        );

        existingFiles[localBlobKey] = {
          id: localBlobKey,
          mimeType: p.mimeType,
          localBlobKey,
          created: Date.now(),
        };
        existingFileMap[localBlobKey] = {
          mimeType: p.mimeType,
          localBlobKey,
        };
      });

      await repo.saveCanvasBoard(board.id, {
        scene_json: {
          ...rawScene,
          elements: [...existingElements, ...newImageElements],
          files: existingFiles,
          fileMap: existingFileMap,
        },
      });

      // Kick off Drive upload asynchronously in background so UI never stalls
      const isCloudDriveConnected = Boolean(userSettings?.has_google_drive_connected);
      if (repoMode === "supabase" && isCloudDriveConnected) {
        void syncSnapshotsToDriveInBackground({
          boardId: board.id,
          courseId: selectedCourseId,
          chapterId: normalizedChapterId,
          items: keyedItems.map((entry) => ({
            localBlobKey: entry.localBlobKey,
            blob: entry.photo.blob,
            mimeType: entry.photo.mimeType,
            title: entry.title,
          })),
        });
      }

      toast.success(
        keyedItems.length === 1
          ? "Đã lưu ảnh vào Trang viết tay!"
          : `Đã lưu ${keyedItems.length} ảnh vào Trang viết tay!`
      );

      const targetHref = `/courses/${selectedCourseId}/workspace/${routeChapterId}?tab=canvas&canvasId=${encodeURIComponent(
        board.id
      )}`;
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("tha:workspace-refresh", {
            detail: {
              courseId: selectedCourseId,
              chapterId: routeChapterId,
              tab: "canvas",
              canvasId: board.id,
            },
          })
        );
      }
      resetQueueAndClose();
      router.push(targetHref);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể dán ảnh vào Trang viết tay.");
    } finally {
      setSavingTarget(null);
    }
  };

  const handleSaveToClarify = async () => {
    if (photos.length === 0 || !selectedCourseId) return;
    const isGeneral = !selectedChapterId || selectedChapterId === "general";
    const normalizedChapterId = isGeneral ? null : selectedChapterId;
    setSavingTarget("clarify");
    try {
      const repo = await resolveClientRepository();
      const baseCaption = title.trim() || "Ảnh chụp thắc mắc";
      const isCloudDriveConnected =
        repoMode === "supabase" && Boolean(userSettings?.has_google_drive_connected);

      for (let idx = 0; idx < photos.length; idx++) {
        const photo = photos[idx];
        const itemTitle =
          photos.length > 1
            ? `${baseCaption} (${idx + 1}/${photos.length})`
            : baseCaption;
        const localBlobKey = `capture-${Date.now()}-${idx}-${Math.random()
          .toString(36)
          .slice(2, 7)}`;

        await putSnapshotBlob(localBlobKey, photo.blob, photo.mimeType);

        let snapshotRefId = localBlobKey;
        if (isCloudDriveConnected) {
          const uploadedDriveId = await uploadSnapshotBlobToDrive({
            blob: photo.blob,
            mimeType: photo.mimeType,
            localBlobKey,
            courseId: selectedCourseId,
            chapterId: normalizedChapterId,
            title: itemTitle,
            timeoutMs: 8000,
          });
          if (uploadedDriveId) {
            snapshotRefId = uploadedDriveId;
          }
        }

        await repo.createClarifyItem({
          course_id: selectedCourseId,
          chapter_id: normalizedChapterId,
          snapshot_drive_file_id: snapshotRefId,
          title: itemTitle,
          detail_markdown: "Ảnh chụp nhanh bài giảng — cần xem kỹ lại.",
          priority: "normal",
        });
      }

      toast.success(
        photos.length === 1
          ? "Đã lưu ảnh vào mục Thắc mắc!"
          : `Đã lưu ${photos.length} ảnh vào mục Thắc mắc!`
      );
      resetQueueAndClose();
      router.push(`/courses/${selectedCourseId}?tab=clarify`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu vào Thắc mắc.");
    } finally {
      setSavingTarget(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Camera className="h-4 w-4" />
            </span>
            Chụp nhanh bài giảng / mô hình
          </DialogTitle>
          <DialogDescription>
            Chụp slide, bảng ghi hoặc mô hình giải phẫu rồi dán thẳng vào bài học đang diễn ra.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4 space-y-4">
          {autoDetectedLabel && (
            <div className="flex items-center gap-2 rounded-xl border border-primary/25 bg-accent/60 px-3.5 py-2.5 text-[14px] text-accent-foreground">
              <Sparkles className="h-4 w-4 shrink-0 text-primary" />
              <span>
                Tự nhận diện theo lịch học: <strong>{autoDetectedLabel}</strong>
              </span>
            </div>
          )}

          {/* Hidden file inputs */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFilePicked}
            className="hidden"
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFilePicked}
            className="hidden"
          />

          {/* Capture / Batch Preview Area */}
          {photos.length > 0 ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="secondary">
                  Đã chọn {photos.length}/{MAX_BATCH_PHOTOS} ảnh
                </Badge>
                {compressing && (
                  <span className="inline-flex items-center gap-1 text-xs text-primary">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Đang xử lý ảnh...
                  </span>
                )}
              </div>

              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {photos.map((item, idx) => (
                  <div
                    key={item.id}
                    className="relative h-28 w-28 shrink-0 overflow-hidden rounded-xl border border-border bg-muted/30"
                  >
                    <img
                      src={item.previewUrl}
                      alt={`Ảnh ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute left-1.5 top-1.5 rounded-md bg-black/70 px-1.5 py-0.5 font-mono text-[12px] font-bold text-white">
                      {idx + 1}
                    </span>
                    <button
                      type="button"
                      aria-label={`Xóa ảnh ${idx + 1}`}
                      onClick={() => handleRemovePhoto(item.id)}
                      className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white hover:bg-destructive"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={photos.length >= MAX_BATCH_PHOTOS || compressing}
                  onClick={() => cameraInputRef.current?.click()}
                >
                  <Plus className="h-4 w-4" />
                  Chụp thêm
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={photos.length >= MAX_BATCH_PHOTOS || compressing}
                  onClick={() => galleryInputRef.current?.click()}
                >
                  <ImagePlus className="h-4 w-4" />
                  Chọn nhiều ảnh
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-primary/30 bg-accent/25 px-4 py-7 text-center">
              {compressing ? (
                <div className="flex items-center gap-2 text-[15px] text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  Đang tối ưu kích thước ảnh...
                </div>
              ) : (
                <>
                  <Button
                    type="button"
                    size="lg"
                    onClick={() => cameraInputRef.current?.click()}
                    className="w-full sm:w-auto"
                  >
                    <Camera className="h-5 w-5" />
                    Mở máy ảnh chụp ngay
                  </Button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="text-[14px] font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    Hoặc chọn nhiều ảnh có sẵn từ máy
                  </button>
                </>
              )}
            </div>
          )}

          {/* Course & Chapter selector */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="quick-capture-course" className="text-[14px] font-semibold text-foreground">
                Môn học
              </label>
              <Select
                id="quick-capture-course"
                value={selectedCourseId}
                disabled={loadingContext || courses.length === 0}
                onValueChange={handleCourseChange}
              >
                {courses.length === 0 ? (
                  <option value="">Chưa có môn học</option>
                ) : (
                  courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.emoji} {c.name}
                    </option>
                  ))
                )}
              </Select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="quick-capture-chapter" className="text-[14px] font-semibold text-foreground">
                Chương / Bài học
              </label>
              <Select
                id="quick-capture-chapter"
                value={selectedChapterId}
                disabled={loadingContext}
                onValueChange={setSelectedChapterId}
              >
                <option value="general">Góc học chung cả môn</option>
                {availableChapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.title}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="quick-capture-title" className="text-[14px] font-semibold text-foreground">
              Tiêu đề ngắn (tuỳ chọn)
            </label>
            <Input
              id="quick-capture-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Sơ đồ giải phẫu tim, Bảng liều thuốc..."
            />
          </div>
        </div>

        <DialogFooter className="mt-5 flex-col gap-2 sm:flex-row">
          <Button
            type="button"
            variant="outline"
            disabled={photos.length === 0 || !selectedCourseId || savingTarget !== null}
            onClick={handleSaveToClarify}
            className="w-full sm:w-auto"
          >
            {savingTarget === "clarify" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <HelpCircle className="h-4 w-4" />
            )}
            Lưu vào Thắc mắc
          </Button>
          <Button
            type="button"
            disabled={photos.length === 0 || !selectedCourseId || savingTarget !== null}
            onClick={handleSaveToCanvas}
            className="w-full sm:w-auto"
          >
            {savingTarget === "canvas" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <PenTool className="h-4 w-4" />
            )}
            {photos.length > 1
              ? `Dán ${photos.length} ảnh & Mở bảng vẽ`
              : "Dán vào Trang viết tay"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
