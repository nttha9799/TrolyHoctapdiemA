import { NextResponse, type NextRequest } from "next/server";
import { decryptSecret } from "@/lib/crypto";
import {
  ensureStudyOSFolder,
  isGoogleDriveConfigured,
  MAX_DIRECT_UPLOAD_BYTES,
  refreshGoogleAccessToken,
  uploadSmallFileToDrive,
  validateUploadFile,
} from "@/lib/drive/client";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import type { DocumentFileType } from "@/types/database";

export const runtime = "nodejs";

function inferMimeType(
  fileName: string,
  rawMime: string,
  fileType: DocumentFileType
): string {
  const normalized = rawMime.split(";")[0]?.trim().toLowerCase();
  if (normalized && normalized !== "application/octet-stream") {
    return normalized;
  }
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf") || fileType === "pdf") return "application/pdf";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".docx")) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  if (lower.endsWith(".doc") || fileType === "word") return "application/msword";
  if (lower.endsWith(".pptx")) {
    return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  }
  if (lower.endsWith(".ppt") || fileType === "powerpoint") {
    return "application/vnd.ms-powerpoint";
  }
  if (lower.endsWith(".xlsx")) {
    return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  }
  if (lower.endsWith(".xls") || fileType === "excel") return "application/vnd.ms-excel";
  if (lower.endsWith(".mov")) return "video/quicktime";
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".m4v")) return "video/x-m4v";
  if (lower.endsWith(".mp4") || fileType === "video") return "video/mp4";
  if (lower.endsWith(".m4a")) return "audio/mp4";
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".mp3") || fileType === "audio") return "audio/mpeg";
  if (lower.endsWith(".md")) return "text/markdown";
  if (lower.endsWith(".csv")) return "text/csv";
  if (lower.endsWith(".txt") || fileType === "text") return "text/plain";
  if (lower.endsWith(".rar")) return "application/vnd.rar";
  if (lower.endsWith(".zip") || fileType === "archive") return "application/zip";
  return "image/png";
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data payload." },
      { status: 400 }
    );
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return NextResponse.json(
      { error: "Thiếu tệp tải lên (field 'file')." },
      { status: 400 }
    );
  }

  if (fileEntry.size > MAX_DIRECT_UPLOAD_BYTES) {
    return NextResponse.json(
      {
        error:
          "Tệp vượt quá 3.5 MB. Vui lòng sử dụng /api/drive/upload/init để tải lên trực tiếp.",
        useResumableInit: true,
      },
      { status: 413 }
    );
  }

  const titleField = formData.get("title");
  const title =
    typeof titleField === "string" && titleField.trim().length > 0
      ? titleField.trim()
      : fileEntry.name || "Untitled";

  const validation = validateUploadFile(fileEntry.name || title, fileEntry.type);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  if (!isGoogleDriveConfigured()) {
    return NextResponse.json(
      { error: "Google Drive OAuth2 chưa được cấu hình trên máy chủ." },
      { status: 503 }
    );
  }

  const { data: settings, error: settingsError } = await supabase
    .from("user_settings")
    .select("encrypted_google_refresh_token, google_drive_folder_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (settingsError) {
    return NextResponse.json(
      { error: `Không thể đọc cấu hình Google Drive: ${settingsError.message}` },
      { status: 500 }
    );
  }

  const encryptedRefreshToken = settings?.encrypted_google_refresh_token as
    | string
    | null
    | undefined;
  if (!encryptedRefreshToken) {
    return NextResponse.json(
      { error: "Google Drive chưa được kết nối. Vui lòng kết nối trong Cài đặt." },
      { status: 400 }
    );
  }

  try {
    const refreshToken = decryptSecret(encryptedRefreshToken);
    const accessToken = await refreshGoogleAccessToken(refreshToken);

    let folderId = settings?.google_drive_folder_id as string | null | undefined;
    if (!folderId) {
      folderId = await ensureStudyOSFolder(accessToken);
      await supabase
        .from("user_settings")
        .update({
          google_drive_folder_id: folderId,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", user.id);
    }

    const effectiveMime =
      validation.normalizedMime ||
      inferMimeType(fileEntry.name || title, fileEntry.type, validation.fileType);
    const bytes = new Uint8Array(await fileEntry.arrayBuffer());

    const uploaded = await uploadSmallFileToDrive(accessToken, {
      name: fileEntry.name || title,
      mimeType: effectiveMime,
      folderId,
      bytes,
    });

    const courseIdField = formData.get("courseId");
    const courseId =
      typeof courseIdField === "string" && courseIdField.trim().length > 0
        ? courseIdField.trim()
        : null;

    if (!courseId) {
      return NextResponse.json(
        { document: null, driveFileId: uploaded.id },
        { status: 201 }
      );
    }

    const chapterIdField = formData.get("chapterId");
    const chapterId =
      typeof chapterIdField === "string" && chapterIdField.trim().length > 0
        ? chapterIdField.trim()
        : null;

    const folderIdField = formData.get("folderId");
    const studyFolderId =
      typeof folderIdField === "string" && folderIdField.trim().length > 0
        ? folderIdField.trim()
        : null;

    const pageCountField = formData.get("pageCount");
    const parsedPageCount =
      typeof pageCountField === "string" && pageCountField.trim().length > 0
        ? Number.parseInt(pageCountField, 10)
        : null;
    const pageCount =
      parsedPageCount !== null && Number.isFinite(parsedPageCount) && parsedPageCount > 0
        ? parsedPageCount
        : null;

    const isSnapshotField = formData.get("isSnapshot");
    const isSnapshot =
      isSnapshotField === "true" || isSnapshotField === "1";

    const linkedDocField = formData.get("linkedDocumentId");
    const linkedDocumentId =
      typeof linkedDocField === "string" && linkedDocField.trim().length > 0
        ? linkedDocField.trim()
        : null;

    const basePayload = {
      user_id: user.id,
      course_id: courseId,
      chapter_id: chapterId,
      title,
      file_type: validation.fileType,
      mime_type: effectiveMime,
      drive_file_id: uploaded.id,
      file_size_bytes: uploaded.sizeBytes,
      page_count: pageCount,
      last_read_page: 1,
      is_snapshot: isSnapshot,
    };

    let { data: document, error: insertError } = await supabase
      .from("documents")
      .insert({
        ...basePayload,
        ...(studyFolderId ? { folder_id: studyFolderId } : {}),
        ...(linkedDocumentId ? { linked_document_id: linkedDocumentId } : {}),
      })
      .select("*")
      .single();

    if (
      insertError &&
      ((linkedDocumentId &&
        insertError.message.toLowerCase().includes("linked_document_id")) ||
        (studyFolderId && insertError.message.toLowerCase().includes("folder_id")))
    ) {
      const fallback = await supabase
        .from("documents")
        .insert(basePayload)
        .select("*")
        .single();
      document = fallback.data;
      insertError = fallback.error;
    }

    if (insertError) {
      return NextResponse.json(
        { error: `Đã tải lên Drive nhưng lưu metadata thất bại: ${insertError.message}` },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { document, driveFileId: uploaded.id },
      { status: 201 }
    );
  } catch (err) {
    console.error("Failed small Drive upload:", err);
    return NextResponse.json(
      { error: "Tải tệp lên Google Drive thất bại." },
      { status: 502 }
    );
  }
}
