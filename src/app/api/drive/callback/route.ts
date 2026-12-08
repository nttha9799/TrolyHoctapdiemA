import { NextResponse, type NextRequest } from "next/server";
import { encryptSecret } from "@/lib/crypto";
import {
  ensureStudyOSFolder,
  exchangeGoogleDriveCode,
  isGoogleDriveConfigured,
} from "@/lib/drive/client";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const DRIVE_STATE_COOKIE_NAME = "studyos_drive_state";

function redirectWithClearCookie(target: URL): NextResponse {
  const response = NextResponse.redirect(target);
  response.cookies.set(DRIVE_STATE_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const oauthError = requestUrl.searchParams.get("error");
  if (oauthError) {
    return redirectWithClearCookie(
      new URL(
        `/settings?drive_error=${encodeURIComponent(oauthError)}`,
        requestUrl.origin
      )
    );
  }

  const code = requestUrl.searchParams.get("code");
  const state = requestUrl.searchParams.get("state");
  const cookieState = request.cookies.get(DRIVE_STATE_COOKIE_NAME)?.value;

  if (!code || !state || !cookieState || state !== cookieState) {
    return redirectWithClearCookie(
      new URL("/settings?drive_error=invalid_state", requestUrl.origin)
    );
  }

  if (!isGoogleDriveConfigured()) {
    return redirectWithClearCookie(
      new URL("/settings?drive_error=not_configured", requestUrl.origin)
    );
  }

  if (!isSupabaseConfigured()) {
    return redirectWithClearCookie(
      new URL("/settings?drive_error=supabase_not_configured", requestUrl.origin)
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return redirectWithClearCookie(
        new URL("/settings?drive_error=unauthorized", requestUrl.origin)
      );
    }

    const tokens = await exchangeGoogleDriveCode(code);

    const { data: existingSettings, error: fetchError } = await supabase
      .from("user_settings")
      .select("encrypted_google_refresh_token")
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchError) {
      throw new Error(`Failed to load user_settings: ${fetchError.message}`);
    }

    const encryptedRefreshToken = tokens.refresh_token
      ? encryptSecret(tokens.refresh_token)
      : (existingSettings?.encrypted_google_refresh_token as string | null) ??
        null;

    if (!encryptedRefreshToken) {
      return redirectWithClearCookie(
        new URL("/settings?drive_error=missing_refresh_token", requestUrl.origin)
      );
    }

    const folderId = await ensureStudyOSFolder(tokens.access_token);

    const { error: upsertError } = await supabase.from("user_settings").upsert(
      {
        user_id: user.id,
        encrypted_google_refresh_token: encryptedRefreshToken,
        google_drive_folder_id: folderId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );

    if (upsertError) {
      throw new Error(`Failed to save Google Drive settings: ${upsertError.message}`);
    }

    return redirectWithClearCookie(
      new URL("/settings?drive=connected", requestUrl.origin)
    );
  } catch (err) {
    console.error("Google Drive callback failed:", err);
    return redirectWithClearCookie(
      new URL("/settings?drive_error=callback_failed", requestUrl.origin)
    );
  }
}
