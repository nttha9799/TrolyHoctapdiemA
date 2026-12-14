import { resolveClientRepository } from "@/lib/data/repository";
import { putSnapshotBlob } from "@/lib/db/dexie";

export const SNAPSHOT_DRIVE_SYNCED_EVENT = "tha:snapshot-drive-synced";

export interface SnapshotBackgroundUploadItem {
  localBlobKey: string;
  blob: Blob;
  mimeType: string;
  title: string;
}

export interface UploadSnapshotToDriveParams {
  blob: Blob;
  mimeType: string;
  localBlobKey: string;
  courseId: string;
  chapterId: string | null;
  title: string;
  timeoutMs?: number;
}

export interface SyncSnapshotsBackgroundParams {
  boardId: string;
  courseId: string;
  chapterId: string | null;
  items: SnapshotBackgroundUploadItem[];
}

/**
 * Uploads a single snapshot blob to Google Drive and caches it in local Dexie
 * under the returned `driveFileId` as well so previews work both offline and across devices.
 */
export async function uploadSnapshotBlobToDrive({
  blob,
  mimeType,
  localBlobKey,
  courseId,
  chapterId,
  title,
  timeoutMs,
}: UploadSnapshotToDriveParams): Promise<string | null> {
  if (typeof navigator === "undefined" || !navigator.onLine) {
    return null;
  }

  const ext = mimeType === "image/jpeg" ? "jpg" : mimeType === "image/png" ? "png" : "webp";
  const formData = new FormData();
  formData.append(
    "file",
    new File([blob], `${localBlobKey}.${ext}`, {
      type: mimeType,
    })
  );
  formData.append("courseId", courseId);
  if (chapterId) {
    formData.append("chapterId", chapterId);
  }
  formData.append("title", title);
  formData.append("isSnapshot", "true");

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer =
    controller && timeoutMs && timeoutMs > 0
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : null;

  try {
    const res = await fetch("/api/drive/upload", {
      method: "POST",
      body: formData,
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) return null;

    const json = (await res.json()) as {
      driveFileId?: string;
      drive_file_id?: string;
      file?: { id?: string };
    };
    const resolvedId = json.driveFileId ?? json.drive_file_id ?? json.file?.id ?? null;
    if (resolvedId) {
      await putSnapshotBlob(resolvedId, blob, mimeType).catch(() => undefined);
    }
    return resolvedId;
  } catch {
    return null;
  } finally {
    if (timer !== null) {
      window.clearTimeout(timer);
    }
  }
}

/**
 * Uploads captured classroom snapshot blobs to Google Drive in the background
 * after the local canvas board has already been saved and opened (< 0.5s UX).
 * Patches `scene_json.fileMap` / `scene_json.files` with `driveFileId` silently
 * and notifies any open canvas wrapper so auto-save never erases the Drive pointer.
 */
export async function syncSnapshotsToDriveInBackground({
  boardId,
  courseId,
  chapterId,
  items,
}: SyncSnapshotsBackgroundParams): Promise<void> {
  if (
    items.length === 0 ||
    typeof navigator === "undefined" ||
    !navigator.onLine
  ) {
    return;
  }

  const uploadedDriveMap: Record<string, string> = {};

  for (const item of items) {
    const resolvedId = await uploadSnapshotBlobToDrive({
      blob: item.blob,
      mimeType: item.mimeType,
      localBlobKey: item.localBlobKey,
      courseId,
      chapterId,
      title: item.title,
    });
    if (resolvedId) {
      uploadedDriveMap[item.localBlobKey] = resolvedId;
    }
  }

  if (Object.keys(uploadedDriveMap).length === 0) return;

  const notifyMountedCanvas = () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent(SNAPSHOT_DRIVE_SYNCED_EVENT, {
          detail: { boardId, uploadedDriveMap },
        })
      );
    }
  };

  notifyMountedCanvas();

  try {
    const repo = await resolveClientRepository();
    const boards = await repo.listCanvasBoards(courseId, chapterId);
    const board = boards.find((b) => b.id === boardId);
    if (!board) return;

    const rawScene = (board.scene_json ?? {}) as unknown as Record<string, unknown>;
    const nextFiles =
      rawScene.files && typeof rawScene.files === "object"
        ? { ...(rawScene.files as Record<string, Record<string, unknown>>) }
        : {};
    const nextFileMap =
      rawScene.fileMap && typeof rawScene.fileMap === "object"
        ? { ...(rawScene.fileMap as Record<string, Record<string, unknown>>) }
        : {};

    for (const [key, driveFileId] of Object.entries(uploadedDriveMap)) {
      if (nextFiles[key]) {
        nextFiles[key] = { ...nextFiles[key], driveFileId };
      }
      if (nextFileMap[key]) {
        nextFileMap[key] = { ...nextFileMap[key], driveFileId };
      } else {
        const matchedItem = items.find((item) => item.localBlobKey === key);
        nextFileMap[key] = {
          mimeType: matchedItem?.mimeType ?? "image/webp",
          localBlobKey: key,
          driveFileId,
        };
      }
    }

    await repo.saveCanvasBoard(board.id, {
      scene_json: {
        ...rawScene,
        files: nextFiles,
        fileMap: nextFileMap,
      },
    });
    notifyMountedCanvas();
  } catch {
    // Non-fatal background patch error
  }
}
