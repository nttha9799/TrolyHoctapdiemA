import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { decryptSecret } from "@/lib/crypto";
import {
  createDriveResumableSession,
  ensureStudyOSFolder,
  isGoogleDriveConfigured,
  refreshGoogleAccessToken,
  validateUploadFile,
} from "@/lib/drive/client";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const initUploadSchema = z.object({
  fileName: z.string().trim().min(1, "Tên tệp không được để trống"),
  mimeType: z.string().trim(),
  fileSizeBytes: z.number().positive("Kích thước tệp phải lớn hơn 0"),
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

  const parsed = initUploadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." },
      { status: 400 }
    );
  }

  const validation = validateUploadFile(
    parsed.data.fileName,
    parsed.data.mimeType
  );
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
      parsed.data.mimeType ||
      (validation.fileType === "pdf" ? "application/pdf" : "image/png");

    const uploadUrl = await createDriveResumableSession(accessToken, {
      name: parsed.data.fileName,
      mimeType: effectiveMime,
      folderId,
      origin: request.headers.get("origin"),
    });

    return NextResponse.json({
      uploadUrl,
      folderId,
      fileType: validation.fileType,
    });
  } catch (err) {
    console.error("Failed to initiate Google Drive resumable upload:", err);
    return NextResponse.json(
      { error: "Không thể khởi tạo phiên tải lên Google Drive." },
      { status: 502 }
    );
  }
}
