export interface ExtractedCanvasFile {
  fileId: string;
  dataURL: string;
  mimeType: string;
}

export interface CanvasFileReference {
  driveFileId?: string;
  localBlobKey?: string;
  mimeType: string;
}

export interface StripSceneResult {
  cleanedScene: Record<string, unknown>;
  extractedFiles: ExtractedCanvasFile[];
}

export interface HydrateSceneFilesOptions {
  resolveLocalBlob?: (localBlobKey: string) => Promise<Blob | null>;
  fetchDriveFile?: (driveFileId: string) => Promise<Blob | null>;
  blobToDataUrl?: (blob: Blob, mimeType: string) => Promise<string>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Strips heavy base64 `dataURL` strings from Excalidraw `scene.files` before saving to
 * PostgreSQL, keeping lightweight metadata and a `fileMap` of Drive/IndexedDB pointers.
 */
export function stripDataUrlsFromScene(
  scene: Record<string, unknown>
): StripSceneResult {
  const extractedFiles: ExtractedCanvasFile[] = [];
  const nextFiles: Record<string, Record<string, unknown>> = {};
  const nextFileMap: Record<string, CanvasFileReference> = {};

  if (isPlainObject(scene.fileMap)) {
    for (const [fileId, rawRef] of Object.entries(scene.fileMap)) {
      if (!isPlainObject(rawRef)) continue;
      const mimeType =
        typeof rawRef.mimeType === "string" && rawRef.mimeType.trim()
          ? rawRef.mimeType
          : "image/png";
      const ref: CanvasFileReference = { mimeType };
      if (typeof rawRef.driveFileId === "string" && rawRef.driveFileId.trim()) {
        ref.driveFileId = rawRef.driveFileId;
      }
      if (typeof rawRef.localBlobKey === "string" && rawRef.localBlobKey.trim()) {
        ref.localBlobKey = rawRef.localBlobKey;
      }
      nextFileMap[fileId] = ref;
    }
  }

  if (isPlainObject(scene.files)) {
    for (const [fileId, rawEntry] of Object.entries(scene.files)) {
      if (!isPlainObject(rawEntry)) continue;

      const existingRef = nextFileMap[fileId];
      const mimeType =
        typeof rawEntry.mimeType === "string" && rawEntry.mimeType.trim()
          ? rawEntry.mimeType
          : existingRef?.mimeType ?? "image/png";

      const dataURL =
        typeof rawEntry.dataURL === "string" ? rawEntry.dataURL : undefined;

      if (dataURL && dataURL.startsWith("data:")) {
        extractedFiles.push({
          fileId,
          dataURL,
          mimeType,
        });
      }

      const cleanedEntry: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(rawEntry)) {
        if (key === "dataURL") continue;
        cleanedEntry[key] = val;
      }
      if (!cleanedEntry.id) {
        cleanedEntry.id = fileId;
      }
      if (!cleanedEntry.mimeType) {
        cleanedEntry.mimeType = mimeType;
      }
      nextFiles[fileId] = cleanedEntry;

      const driveFileId =
        typeof rawEntry.driveFileId === "string" && rawEntry.driveFileId.trim()
          ? rawEntry.driveFileId
          : typeof rawEntry.drive_file_id === "string" &&
              rawEntry.drive_file_id.trim()
            ? rawEntry.drive_file_id
            : existingRef?.driveFileId;

      const localBlobKey =
        typeof rawEntry.localBlobKey === "string" && rawEntry.localBlobKey.trim()
          ? rawEntry.localBlobKey
          : existingRef?.localBlobKey ?? (dataURL ? fileId : undefined);

      const nextRef: CanvasFileReference = { mimeType };
      if (driveFileId) nextRef.driveFileId = driveFileId;
      if (localBlobKey) nextRef.localBlobKey = localBlobKey;
      nextFileMap[fileId] = nextRef;
    }
  }

  const cleanedScene: Record<string, unknown> = {
    ...scene,
    files: nextFiles,
    fileMap: nextFileMap,
  };

  return {
    cleanedScene,
    extractedFiles,
  };
}

/**
 * Converts a base64 `data:` URL into a `Blob` for local Dexie caching or Drive upload.
 */
export function dataUrlToBlob(dataURL: string): Blob | null {
  if (!dataURL.startsWith("data:")) return null;
  const commaIdx = dataURL.indexOf(",");
  if (commaIdx < 0) return null;

  const header = dataURL.slice(5, commaIdx);
  const body = dataURL.slice(commaIdx + 1);
  const mimeType = header.split(";")[0] || "application/octet-stream";
  const isBase64 = header.includes(";base64");

  if (!isBase64) {
    const decoded = decodeURIComponent(body);
    return new Blob([decoded], { type: mimeType });
  }

  const binary =
    typeof atob === "function"
      ? atob(body)
      : Buffer.from(body, "base64").toString("binary");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

/**
 * Default browser/Node helper to convert a `Blob` into a `data:` URL.
 */
export async function defaultBlobToDataUrl(
  blob: Blob,
  mimeType: string
): Promise<string> {
  if (typeof FileReader !== "undefined") {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          resolve(reader.result);
        } else {
          reject(new Error("Failed to read Blob as data URL."));
        }
      };
      reader.onerror = () =>
        reject(reader.error ?? new Error("FileReader error."));
      reader.readAsDataURL(blob);
    });
  }

  const buffer = Buffer.from(await blob.arrayBuffer());
  const effectiveMime = blob.type || mimeType || "application/octet-stream";
  return `data:${effectiveMime};base64,${buffer.toString("base64")}`;
}

/**
 * Hydrates stripped Excalidraw `files` on the client by resolving image blobs from
 * local IndexedDB (`localBlobKey`) or the Google Drive stream proxy (`driveFileId`).
 */
export async function hydrateSceneFiles(
  scene: Record<string, unknown>,
  options: HydrateSceneFilesOptions = {}
): Promise<Record<string, unknown>> {
  const rawFiles = isPlainObject(scene.files) ? scene.files : {};
  const rawFileMap = isPlainObject(scene.fileMap) ? scene.fileMap : {};

  const inputFiles: Record<string, Record<string, unknown>> = {};
  for (const [fileId, entry] of Object.entries(rawFiles)) {
    if (isPlainObject(entry)) {
      inputFiles[fileId] = { ...entry };
    }
  }

  const hydratedFiles: Record<string, Record<string, unknown>> = {};
  const toDataUrl = options.blobToDataUrl ?? defaultBlobToDataUrl;
  const fileIds = new Set([
    ...Object.keys(inputFiles),
    ...Object.keys(rawFileMap),
  ]);

  await Promise.all(
    Array.from(fileIds).map(async (fileId) => {
      const existing = inputFiles[fileId] ?? { id: fileId };
      if (
        typeof existing.dataURL === "string" &&
        existing.dataURL.startsWith("data:")
      ) {
        hydratedFiles[fileId] = {
          ...existing,
          id: fileId,
        };
        return;
      }

      const rawRef = isPlainObject(rawFileMap[fileId]) ? rawFileMap[fileId] : null;
      const mimeType =
        (rawRef && typeof rawRef.mimeType === "string" && rawRef.mimeType) ||
        (typeof existing.mimeType === "string" && existing.mimeType) ||
        "image/png";

      const localBlobKey =
        (rawRef &&
          typeof rawRef.localBlobKey === "string" &&
          rawRef.localBlobKey) ||
        (typeof existing.localBlobKey === "string" && existing.localBlobKey) ||
        fileId;

      const driveFileId =
        (rawRef &&
          typeof rawRef.driveFileId === "string" &&
          rawRef.driveFileId) ||
        (typeof existing.driveFileId === "string" && existing.driveFileId) ||
        (typeof existing.drive_file_id === "string" && existing.drive_file_id) ||
        undefined;

      let blob: Blob | null = null;
      if (options.resolveLocalBlob && localBlobKey) {
        blob = await options.resolveLocalBlob(localBlobKey).catch(() => null);
      }

      if (!blob && options.resolveLocalBlob && driveFileId && driveFileId !== localBlobKey) {
        blob = await options.resolveLocalBlob(driveFileId).catch(() => null);
      }

      if (!blob && driveFileId) {
        if (options.fetchDriveFile) {
          blob = await options.fetchDriveFile(driveFileId).catch(() => null);
        } else if (typeof fetch !== "undefined") {
          try {
            const res = await fetch(
              `/api/drive/file/${encodeURIComponent(driveFileId)}`
            );
            if (res.ok) {
              blob = await res.blob();
            }
          } catch {
            blob = null;
          }
        }
      }

      if (!blob || blob.size <= 0) return;

      try {
        const dataURL = await toDataUrl(blob, mimeType);
        if (typeof dataURL !== "string" || !dataURL.startsWith("data:")) {
          return;
        }
        hydratedFiles[fileId] = {
          ...existing,
          id: fileId,
          mimeType: blob.type || mimeType,
          dataURL,
        };
      } catch {
        // Skip corrupted/unreadable blobs rather than leaking broken file stubs
      }
    })
  );

  return {
    ...scene,
    files: hydratedFiles,
  };
}
