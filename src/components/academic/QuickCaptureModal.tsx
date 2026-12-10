"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  HelpCircle,
  ImagePlus,
  Loader2,
  PenTool,
  Sparkles,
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
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Không thể đọc ảnh đã chọn."));
      el.src = objectUrl;
    });

    const maxWidth = 1200;
    const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Trình duyệt không hỗ trợ xử lý ảnh.");
    }
    ctx.drawImage(img, 0, 0, width, height);

    const tryEncode = (mime: string) =>
      new Promise<Blob | null>((resolve) => {
        canvas.toBlob((res) => resolve(res), mime, 0.8);
      });

    let mimeType = "image/webp";
    let blob = await tryEncode("image/webp");
    if (!blob || blob.type !== "image/webp") {
      mimeType = "image/jpeg";
      blob = await tryEncode("image/jpeg");
    }
    if (!blob) {
      throw new Error("Không thể nén ảnh chụp.");
    }

    const previewUrl = URL.createObjectURL(blob);
    return { blob, previewUrl, mimeType, width, height };
  } finally {
    URL.revokeObjectURL(objectUrl);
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
  const [photo, setPhoto] = useState<CompressedPhoto | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [savingTarget, setSavingTarget] = useState<"canvas" | "clarify" | null>(null);

  // Load timetable context and auto-pick current/next course + chapter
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
        const chapterLists = await Promise.all(
          timetable.courses.map((c) => repo.listChapters(c.id))
        );
        if (!active) return;

        const map: Record<string, Chapter[]> = {};
        const allChapters: Chapter[] = [];
        timetable.courses.forEach((course, idx) => {
          const list = chapterLists[idx] ?? [];
          map[course.id] = list;
          allChapters.push(...list);
        });

        setRepoMode(repo.mode);
        setUserSettings(settings);
        setCourses(timetable.courses);
        setChaptersByCourse(map);

        const detected = findCurrentOrNextCourseForCapture(
          timetable.activeSemester,
          timetable.schedules,
          timetable.exceptions,
          timetable.courses,
          allChapters
        );

        if (detected) {
          setSelectedCourseId(detected.courseId);
          setSelectedChapterId(detected.chapterId ?? map[detected.courseId]?.[0]?.id ?? "");
          setAutoDetectedLabel(detected.sessionLabel);
        } else if (timetable.courses.length > 0) {
          const fallbackCourse = timetable.courses[0];
          setSelectedCourseId(fallbackCourse.id);
          setSelectedChapterId(map[fallbackCourse.id]?.[0]?.id ?? "");
          setAutoDetectedLabel(null);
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

  // Revoke object URL on change/unmount
  useEffect(() => {
    return () => {
      if (photo?.previewUrl) {
        URL.revokeObjectURL(photo.previewUrl);
      }
    };
  }, [photo]);

  const availableChapters = useMemo(
    () => (selectedCourseId ? chaptersByCourse[selectedCourseId] ?? [] : []),
    [chaptersByCourse, selectedCourseId]
  );

  const handleCourseChange = (nextCourseId: string) => {
    setSelectedCourseId(nextCourseId);
    const list = chaptersByCourse[nextCourseId] ?? [];
    const inProgress = list.find((ch) => ch.status === "in_progress") ?? list[0];
    setSelectedChapterId(inProgress?.id ?? "");
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setCompressing(true);
    try {
      const compressed = await compressImageToWebp(file);
      setPhoto((prev) => {
        if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
        return compressed;
      });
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
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể xử lý ảnh.");
    } finally {
      setCompressing(false);
    }
  };

  const persistSnapshotAndUpload = async (
    currentPhoto: CompressedPhoto,
    caption: string
  ): Promise<{ localBlobKey: string; driveFileId?: string }> => {
    const localBlobKey = `capture-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    await putSnapshotBlob(localBlobKey, currentPhoto.blob, currentPhoto.mimeType);

    let driveFileId: string | undefined;
    const isCloudDriveConnected = Boolean(userSettings?.has_google_drive_connected);
    if (
      repoMode === "supabase" &&
      isCloudDriveConnected &&
      typeof navigator !== "undefined" &&
      navigator.onLine
    ) {
      try {
        const ext = currentPhoto.mimeType === "image/jpeg" ? "jpg" : "webp";
        const formData = new FormData();
        formData.append(
          "file",
          new File([currentPhoto.blob], `${localBlobKey}.${ext}`, {
            type: currentPhoto.mimeType,
          })
        );
        formData.append("courseId", selectedCourseId);
        if (selectedChapterId) formData.append("chapterId", selectedChapterId);
        formData.append("title", caption);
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
        // Fallback silently to local Dexie storage
      }
    }

    return { localBlobKey, driveFileId };
  };

  const handleSaveToCanvas = async () => {
    if (!photo || !selectedCourseId) return;
    let targetChapterId = selectedChapterId;
    setSavingTarget("canvas");

    try {
      const repo = await resolveClientRepository();

      if (!targetChapterId) {
        const createdChapter = await repo.createChapter({
          course_id: selectedCourseId,
          title: "Bài giảng & Hình chụp nhanh",
          status: "in_progress",
        });
        targetChapterId = createdChapter.id;
      }

      const caption = title.trim() || "Ảnh chụp bài giảng";
      const { localBlobKey, driveFileId } = await persistSnapshotAndUpload(photo, caption);

      const workspace = await repo.getChapterWorkspaceData(selectedCourseId, targetChapterId);
      let board = workspace?.canvasBoards[0] ?? null;
      if (!board) {
        board = await repo.createCanvasBoard({
          course_id: selectedCourseId,
          chapter_id: targetChapterId,
          title: "Trang viết tay chính",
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

      // Stack below existing elements so we never cover earlier notes
      let nextY = 40;
      for (const el of existingElements) {
        if (el.isDeleted) continue;
        const elY = typeof el.y === "number" ? el.y : 0;
        const elH = typeof el.height === "number" ? el.height : 0;
        nextY = Math.max(nextY, Math.round(elY + elH + 36));
      }

      const displayW = Math.min(540, Math.max(220, photo.width));
      const displayH = Math.round((displayW / Math.max(1, photo.width)) * photo.height);

      const imgElement = buildExcalidrawImageElement({
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fileId: localBlobKey,
        x: 40,
        y: nextY,
        width: displayW,
        height: displayH,
      });

      existingFiles[localBlobKey] = {
        id: localBlobKey,
        mimeType: photo.mimeType,
        localBlobKey,
        ...(driveFileId ? { driveFileId } : {}),
        created: Date.now(),
      };
      existingFileMap[localBlobKey] = {
        mimeType: photo.mimeType,
        localBlobKey,
        ...(driveFileId ? { driveFileId } : {}),
      };

      await repo.saveCanvasBoard(board.id, {
        scene_json: {
          ...rawScene,
          elements: [...existingElements, imgElement],
          files: existingFiles,
          fileMap: existingFileMap,
        },
      });

      toast.success("Đã dán ảnh vào Trang viết tay!");
      suppressNextOverlayHistoryBack();
      onOpenChange(false);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("tha:workspace-refresh", {
            detail: {
              courseId: selectedCourseId,
              chapterId: targetChapterId,
              tab: "canvas",
              canvasId: board.id,
            },
          })
        );
      }
      router.push(
        `/courses/${selectedCourseId}/workspace/${targetChapterId}?tab=canvas&canvasId=${encodeURIComponent(board.id)}`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể dán ảnh vào Trang viết tay.");
    } finally {
      setSavingTarget(null);
    }
  };

  const handleSaveToClarify = async () => {
    if (!photo || !selectedCourseId) return;
    setSavingTarget("clarify");
    try {
      const repo = await resolveClientRepository();
      const caption = title.trim() || "Ảnh chụp cần hỏi lại";
      const { localBlobKey, driveFileId } = await persistSnapshotAndUpload(photo, caption);

      await repo.createClarifyItem({
        course_id: selectedCourseId,
        chapter_id: selectedChapterId || null,
        snapshot_drive_file_id: driveFileId ?? localBlobKey,
        title: caption,
        detail_markdown: "Ảnh chụp nhanh trên lớp / bệnh viện — cần xem kỹ lại.",
        priority: "normal",
      });

      toast.success("Đã lưu vào mục Cần hỏi lại!");
      suppressNextOverlayHistoryBack();
      onOpenChange(false);
      router.push("/clarify");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu vào Cần hỏi lại.");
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
            onChange={handleFilePicked}
            className="hidden"
          />

          {/* Capture / Preview Area */}
          {photo ? (
            <div className="space-y-2">
              <div className="overflow-hidden rounded-2xl border border-border bg-muted/30 p-2">
                <img
                  src={photo.previewUrl}
                  alt="Ảnh chụp nhanh bài giảng"
                  className="mx-auto max-h-[240px] w-auto rounded-xl object-contain"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="secondary">
                  {photo.width}×{photo.height}px
                </Badge>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => cameraInputRef.current?.click()}
                  >
                    <Camera className="h-4 w-4" />
                    Chụp lại
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => galleryInputRef.current?.click()}
                  >
                    <ImagePlus className="h-4 w-4" />
                    Chọn ảnh khác
                  </Button>
                </div>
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
                    Hoặc chọn ảnh có sẵn từ máy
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
                disabled={loadingContext || availableChapters.length === 0}
                onValueChange={setSelectedChapterId}
              >
                {availableChapters.length === 0 ? (
                  <option value="">Tự tạo chương mới</option>
                ) : (
                  availableChapters.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.title}
                    </option>
                  ))
                )}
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
            disabled={!photo || !selectedCourseId || savingTarget !== null}
            onClick={handleSaveToClarify}
            className="w-full sm:w-auto"
          >
            {savingTarget === "clarify" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <HelpCircle className="h-4 w-4" />
            )}
            Lưu vào Cần hỏi lại
          </Button>
          <Button
            type="button"
            disabled={!photo || !selectedCourseId || savingTarget !== null}
            onClick={handleSaveToCanvas}
            className="w-full sm:w-auto"
          >
            {savingTarget === "canvas" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <PenTool className="h-4 w-4" />
            )}
            Dán vào Trang viết tay
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
