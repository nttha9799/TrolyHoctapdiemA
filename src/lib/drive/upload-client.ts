import { resolveClientRepository } from "@/lib/data/repository";
import { putCachedPdf } from "@/lib/db/dexie";
import { isMediaDocument, isOfficeDocument, isPreviewableDocument, normalizeDocumentStem } from "@/lib/documents";
import { MAX_DIRECT_UPLOAD_BYTES, validateUploadFile } from "@/lib/drive/client";
import type { DocumentFileType, StudyDocument } from "@/types/database";

export interface UploadStudyDocumentParams {
  file: File;
  courseId: string;
  chapterId?: string | null;
  folderId?: string | null;
  linkedDocumentId?: string | null;
  onProgress?: (pct: number) => void;
}

function uploadWithXhrPut(
  uploadUrl: string,
  file: File,
  mimeType: string,
  onProgress?: (pct: number) => void
): Promise<{ id?: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl, true);
    xhr.setRequestHeader("Content-Type", mimeType);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(95, Math.round((event.loaded / event.total) * 95)));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText || "{}") as { id?: string });
        } catch {
          resolve({});
        }
      } else {
        reject(new Error(`Google Drive PUT lỗi (${xhr.status})`));
      }
    };
    xhr.onerror = () =>
      reject(new Error("Lỗi mạng hoặc CORS khi tải trực tiếp lên Google Drive."));
    xhr.send(file);
  });
}

export async function uploadSingleStudyDocument({
  file,
  courseId,
  chapterId = null,
  folderId = null,
  linkedDocumentId = null,
  onProgress,
}: UploadStudyDocumentParams): Promise<{
  document: StudyDocument;
  fileType: DocumentFileType;
}> {
  const validation = validateUploadFile(file.name, file.type);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  onProgress?.(10);
  const repo = await resolveClientRepository();
  const cleanTitle = file.name.replace(/\.[^/.]+$/, "") || file.name;
  const effectiveMime = validation.normalizedMime;

  if (repo.mode === "demo") {
    onProgress?.(55);
    const createdDoc = await repo.createDocument({
      course_id: courseId,
      chapter_id: chapterId,
      folder_id: folderId,
      title: cleanTitle,
      file_type: validation.fileType,
      mime_type: effectiveMime,
      drive_file_id: `demo-upload-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      file_size_bytes: file.size,
      last_read_page: 1,
      is_snapshot: false,
      linked_document_id: linkedDocumentId,
    });
    if (isPreviewableDocument(createdDoc) || (isMediaDocument(createdDoc) && file.size <= 40 * 1024 * 1024)) {
      await putCachedPdf(createdDoc.id, createdDoc.updated_at, file, createdDoc.title);
    }
    onProgress?.(100);
    return { document: createdDoc, fileType: validation.fileType };
  }

  const settings = await repo.getUserSettings();
  if (!settings?.has_google_drive_connected) {
    throw new Error("Vui lòng kết nối Google Drive trong Cài đặt trước khi tải lên Cloud.");
  }

  let uploadedDoc: StudyDocument | null = null;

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
    const driveResult = await uploadWithXhrPut(uploadUrl, file, effectiveMime, onProgress);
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
        courseId,
        chapterId,
        folderId,
        isSnapshot: false,
        linkedDocumentId,
      }),
    });
    if (!completeRes.ok) {
      const errJson = (await completeRes.json().catch(() => ({}))) as { error?: string };
      throw new Error(errJson.error || "Không thể lưu thông tin tài liệu.");
    }
    const completeJson = (await completeRes.json()) as { document: StudyDocument };
    uploadedDoc = completeJson.document;
  } catch (resumableErr) {
    if (file.size <= MAX_DIRECT_UPLOAD_BYTES) {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("title", cleanTitle);
      formData.append("courseId", courseId);
      if (chapterId) formData.append("chapterId", chapterId);
      if (folderId) formData.append("folderId", folderId);
      if (linkedDocumentId) formData.append("linkedDocumentId", linkedDocumentId);
      formData.append("isSnapshot", "false");

      onProgress?.(65);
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

  if (isPreviewableDocument(uploadedDoc)) {
    await putCachedPdf(uploadedDoc.id, uploadedDoc.updated_at, file, uploadedDoc.title);
  }
  onProgress?.(100);
  return { document: uploadedDoc, fileType: validation.fileType };
}

export async function uploadStudyDocumentBatch({
  files,
  courseId,
  chapterId = null,
  folderId = null,
  explicitLinkTargetId = null,
  existingDocuments = [],
  onProgress,
}: {
  files: File[];
  courseId: string;
  chapterId?: string | null;
  folderId?: string | null;
  explicitLinkTargetId?: string | null;
  existingDocuments?: StudyDocument[];
  onProgress?: (pct: number) => void;
}): Promise<{
  uploaded: StudyDocument[];
  pairedCount: number;
}> {
  if (files.length === 0) {
    return { uploaded: [], pairedCount: 0 };
  }

  // Sort previewable files first so PDF/Image anchors are created before companion Office files
  const sorted = files.slice().sort((a, b) => {
    const va = validateUploadFile(a.name, a.type);
    const vb = validateUploadFile(b.name, b.type);
    const pa = va.ok && (va.fileType === "pdf" || va.fileType === "image") ? 0 : 1;
    const pb = vb.ok && (vb.fileType === "pdf" || vb.fileType === "image") ? 0 : 1;
    return pa - pb;
  });

  const knownPool = existingDocuments.slice();
  const uploaded: StudyDocument[] = [];
  let pairedCount = 0;

  for (let i = 0; i < sorted.length; i += 1) {
    const file = sorted[i];
    const validation = validateUploadFile(file.name, file.type);
    if (!validation.ok) {
      throw new Error(`${file.name}: ${validation.error}`);
    }

    let linkedDocumentId: string | null = explicitLinkTargetId;
    if (!linkedDocumentId) {
      const stem = normalizeDocumentStem(file.name);
      const wantPreviewCounterpart =
        validation.fileType === "word" ||
        validation.fileType === "powerpoint" ||
        validation.fileType === "excel";
      const match = knownPool.find((candidate) => {
        if (candidate.course_id !== courseId) return false;
        if (normalizeDocumentStem(candidate.title) !== stem) return false;
        return wantPreviewCounterpart
          ? isPreviewableDocument(candidate)
          : isOfficeDocument(candidate);
      });
      if (match) {
        linkedDocumentId = match.id;
      }
    }

    const { document } = await uploadSingleStudyDocument({
      file,
      courseId,
      chapterId,
      folderId,
      linkedDocumentId,
      onProgress: (singlePct) => {
        const overall = Math.round(((i + singlePct / 100) / sorted.length) * 100);
        onProgress?.(overall);
      },
    });

    if (linkedDocumentId) {
      pairedCount += 1;
    }

    uploaded.push(document);
    knownPool.push(document);
  }

  return { uploaded, pairedCount };
}
