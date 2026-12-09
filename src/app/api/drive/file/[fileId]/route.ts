import { NextResponse, type NextRequest } from "next/server";
import { decryptSecret } from "@/lib/crypto";
import {
  fetchDriveFileResponse,
  isGoogleDriveConfigured,
  refreshGoogleAccessToken,
  trashDriveFile,
} from "@/lib/drive/client";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ fileId: string }> }
) {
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

  const { fileId } = await context.params;
  const trimmedFileId = fileId?.trim();
  if (!trimmedFileId) {
    return NextResponse.json({ error: "Missing fileId." }, { status: 400 });
  }

  if (!isGoogleDriveConfigured()) {
    return NextResponse.json(
      { error: "Google Drive OAuth2 chưa được cấu hình trên máy chủ." },
      { status: 503 }
    );
  }

  const { data: settings, error: settingsError } = await supabase
    .from("user_settings")
    .select("encrypted_google_refresh_token")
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
      { error: "Google Drive chưa được kết nối." },
      { status: 400 }
    );
  }

  try {
    const refreshToken = decryptSecret(encryptedRefreshToken);
    const accessToken = await refreshGoogleAccessToken(refreshToken);

    const rangeHeader = request.headers.get("range");
    const driveResponse = await fetchDriveFileResponse(
      accessToken,
      trimmedFileId,
      rangeHeader
    );

    if (!driveResponse.ok && driveResponse.status !== 206) {
      return NextResponse.json(
        { error: "Không thể tải tệp từ Google Drive." },
        { status: driveResponse.status }
      );
    }

    const headers = new Headers();
    headers.set(
      "Content-Type",
      driveResponse.headers.get("content-type") ?? "application/octet-stream"
    );
    headers.set("Accept-Ranges", "bytes");
    headers.set("Cache-Control", "private, max-age=3600");

    const contentLength = driveResponse.headers.get("content-length");
    if (contentLength) {
      headers.set("Content-Length", contentLength);
    }

    const contentRange = driveResponse.headers.get("content-range");
    if (contentRange) {
      headers.set("Content-Range", contentRange);
    }

    const downloadFlag = request.nextUrl.searchParams.get("download");
    if (downloadFlag === "1" || downloadFlag === "true") {
      const requestedName =
        request.nextUrl.searchParams.get("name")?.trim() || `document-${trimmedFileId}`;
      headers.set(
        "Content-Disposition",
        `attachment; filename*=UTF-8''${encodeURIComponent(requestedName)}`
      );
    }

    const status = driveResponse.status === 206 ? 206 : 200;
    return new NextResponse(driveResponse.body, {
      status,
      headers,
    });
  } catch (err) {
    console.error("Failed streaming Drive file:", err);
    return NextResponse.json(
      { error: "Không thể stream tệp từ Google Drive." },
      { status: 502 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ fileId: string }> }
) {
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

  const { fileId } = await context.params;
  const trimmedFileId = fileId?.trim();
  if (!trimmedFileId) {
    return NextResponse.json({ error: "Missing fileId." }, { status: 400 });
  }

  if (!isGoogleDriveConfigured()) {
    return NextResponse.json({ ok: true, trashedOnDrive: false });
  }

  const { data: settings } = await supabase
    .from("user_settings")
    .select("encrypted_google_refresh_token")
    .eq("user_id", user.id)
    .maybeSingle();

  const encryptedRefreshToken = settings?.encrypted_google_refresh_token as
    | string
    | null
    | undefined;
  if (!encryptedRefreshToken) {
    return NextResponse.json({ ok: true, trashedOnDrive: false });
  }

  try {
    const refreshToken = decryptSecret(encryptedRefreshToken);
    const accessToken = await refreshGoogleAccessToken(refreshToken);
    const trashed = await trashDriveFile(accessToken, trimmedFileId);
    return NextResponse.json({ ok: true, trashedOnDrive: trashed });
  } catch (err) {
    console.error("Failed trashing Drive file:", err);
    return NextResponse.json({ ok: true, trashedOnDrive: false });
  }
}
