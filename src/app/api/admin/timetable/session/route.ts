import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ADMIN_VIEWER_COOKIE_NAME,
  checkAdminLoginRateLimit,
  clearAdminLoginFailures,
  createAdminViewerSessionToken,
  getAdminClientIp,
  getAdminViewerCookieOptions,
  getAdminViewerSessionFromCookies,
  isAdminViewerConfigured,
  recordAdminLoginFailure,
  verifyAdminViewerCredentials,
} from "@/lib/admin-viewer-auth";

const loginSchema = z.object({
  username: z.string().trim().min(1, "Vui lòng nhập tài khoản."),
  password: z.string().min(1, "Vui lòng nhập mật khẩu."),
});

export async function GET() {
  const configured = isAdminViewerConfigured();
  const session = await getAdminViewerSessionFromCookies();
  return NextResponse.json({
    authenticated: Boolean(session),
    configured,
    username: session?.username ?? null,
  });
}

export async function POST(request: Request) {
  if (!isAdminViewerConfigured()) {
    return NextResponse.json(
      {
        error:
          "Chưa cấu hình biến môi trường ADMIN_VIEWER_PASSWORD và ADMIN_SESSION_SECRET (hoặc APP_ENCRYPTION_SECRET).",
      },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu gửi lên không hợp lệ." },
      { status: 400 }
    );
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Thiếu thông tin đăng nhập." },
      { status: 400 }
    );
  }

  const ip = getAdminClientIp(request);
  const limit = checkAdminLoginRateLimit(ip);
  if (limit.blocked) {
    return NextResponse.json(
      {
        error: `Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau ${Math.ceil(
          limit.retryAfterSec / 60
        )} phút.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSec) },
      }
    );
  }

  const { username, password } = parsed.data;
  if (!verifyAdminViewerCredentials(username, password)) {
    recordAdminLoginFailure(ip);
    return NextResponse.json(
      { error: "Sai tài khoản hoặc mật khẩu quản trị." },
      { status: 401 }
    );
  }

  clearAdminLoginFailures(ip);

  const token = createAdminViewerSessionToken(username);
  const response = NextResponse.json({
    authenticated: true,
    username,
  });
  response.cookies.set(
    ADMIN_VIEWER_COOKIE_NAME,
    token,
    getAdminViewerCookieOptions()
  );
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ authenticated: false });
  response.cookies.set(
    ADMIN_VIEWER_COOKIE_NAME,
    "",
    getAdminViewerCookieOptions(0)
  );
  return response;
}
