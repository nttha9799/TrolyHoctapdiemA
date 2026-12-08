import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import {
  buildGoogleDriveAuthUrl,
  isGoogleDriveConfigured,
} from "@/lib/drive/client";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const DRIVE_STATE_COOKIE_NAME = "studyos_drive_state";

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isGoogleDriveConfigured()) {
    return NextResponse.redirect(
      new URL("/settings?drive_error=not_configured", request.url)
    );
  }

  const state = crypto.randomBytes(24).toString("hex");
  const authUrl = buildGoogleDriveAuthUrl(state);
  const response = NextResponse.redirect(authUrl);

  response.cookies.set(DRIVE_STATE_COOKIE_NAME, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 10,
  });

  return response;
}
