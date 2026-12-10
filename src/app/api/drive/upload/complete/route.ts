import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { validateUploadFile } from "@/lib/drive/client";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const completeUploadSchema = z.object({
  driveFileId: z.string().trim().min(1, "Thiếu driveFileId"),
  title: z.string().trim().min(1, "Tiêu đề tài liệu không được để trống"),
  mimeType: z.string().trim().min(1, "Thiếu mimeType"),
  fileSizeBytes: z.number().nonnegative("Kích thước tệp không hợp lệ"),
  courseId: z.string().trim().min(1, "Thiếu courseId"),
  chapterId: z.string().trim().nullable().optional(),
  folderId: z.string().trim().nullable().optional(),
  pageCount: z.number().int().positive().nullable().optional(),
  isSnapshot: z.boolean().optional(),
  linkedDocumentId: z.string().trim().nullable().optional(),
});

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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = completeUploadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." },
      { status: 400 }
    );
  }

  const validation = validateUploadFile(parsed.data.title, parsed.data.mimeType);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const basePayload = {
    user_id: user.id,
    course_id: parsed.data.courseId,
    chapter_id: parsed.data.chapterId ?? null,
    title: parsed.data.title,
    file_type: validation.fileType,
    mime_type: validation.normalizedMime,
    drive_file_id: parsed.data.driveFileId,
    file_size_bytes: Math.round(parsed.data.fileSizeBytes),
    page_count: parsed.data.pageCount ?? null,
    last_read_page: 1,
    is_snapshot: parsed.data.isSnapshot ?? false,
  };

  let { data: document, error: insertError } = await supabase
    .from("documents")
    .insert({
      ...basePayload,
      ...(parsed.data.folderId ? { folder_id: parsed.data.folderId } : {}),
      ...(parsed.data.linkedDocumentId
        ? { linked_document_id: parsed.data.linkedDocumentId }
        : {}),
    })
    .select("*")
    .single();

  if (
    insertError &&
    ((parsed.data.linkedDocumentId &&
      insertError.message.toLowerCase().includes("linked_document_id")) ||
      (parsed.data.folderId &&
        insertError.message.toLowerCase().includes("folder_id")))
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
      { error: `Không thể lưu thông tin tài liệu: ${insertError.message}` },
      { status: 400 }
    );
  }

  return NextResponse.json({ document }, { status: 201 });
}
