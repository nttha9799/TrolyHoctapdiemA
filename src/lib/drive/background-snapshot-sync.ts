import { resolveClientRepository } from "@/lib/data/repository";

export interface SnapshotBackgroundUploadItem {
  localBlobKey: string;
  blob: Blob;
  mimeType: string;
  title: string;
}

export interface SyncSnapshotsBackgroundParams {
  boardId: string;
  courseId: string;
  chapterId: string | null;
  items: SnapshotBackgroundUploadItem[];
}

/**
 * Uploads captured classroom snapshot blobs to Google Drive in the background
 * after the local canvas board has already been saved and opened (< 0.5s UX).
 * Patches `scene_json.fileMap` / `scene_json.files` with `driveFileId` silently.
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
    try {
      const ext = item.mimeType === "image/jpeg" ? "jpg" : "webp";
      const formData = new FormData();
      formData.append(
        "file",
        new File([item.blob], `${item.localBlobKey}.${ext}`, {
          type: item.mimeType,
        })
      );
      formData.append("courseId", courseId);
      if (chapterId) {
        formData.append("chapterId", chapterId);
      }
      formData.append("title", item.title);
      formData.append("isSnapshot", "true");

      const res = await fetch("/api/drive/upload", {
        method: "POST",
        body: formData,
      });

      if (res.ok) {
        const json = (await res.json()) as {
          driveFileId?: string;
          drive_file_id?: string;
          file?: { id?: string };
        };
        const resolvedId = json.driveFileId ?? json.drive_file_id ?? json.file?.id;
        if (resolvedId) {
          uploadedDriveMap[item.localBlobKey] = resolvedId;
        }
      }
    } catch {
      // Fail silently — local Dexie blob already keeps canvas working offline
    }
  }

  if (Object.keys(uploadedDriveMap).length === 0) return;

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
      }
    }

    await repo.saveCanvasBoard(board.id, {
      scene_json: {
        ...rawScene,
        files: nextFiles,
        fileMap: nextFileMap,
      },
    });
  } catch {
    // Non-fatal background patch error
  }
}
