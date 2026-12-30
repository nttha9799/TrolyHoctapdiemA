import crypto from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_VIEWER_COOKIE_NAME = "tha_admin_viewer_session";
export const ADMIN_VIEWER_SESSION_TTL_SECONDS = 60 * 60 * 12;

export interface AdminViewerSession {
  username: string;
  exp: number;
}

function resolveSigningKey(): Buffer | null {
  const raw =
    process.env.ADMIN_SESSION_SECRET?.trim() ||
    process.env.APP_ENCRYPTION_SECRET?.trim() ||
    "";
  if (!raw) return null;
  return crypto
    .createHash("sha256")
    .update(`${raw}:admin-viewer-v1`, "utf8")
    .digest();
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function isAdminViewerConfigured(): boolean {
  return (
    Boolean(process.env.ADMIN_VIEWER_PASSWORD?.trim()) &&
    resolveSigningKey() !== null
  );
}

export function verifyAdminViewerCredentials(
  username: string,
  password: string
): boolean {
  if (!isAdminViewerConfigured()) {
    return false;
  }
  const expectedUser = process.env.ADMIN_VIEWER_USERNAME?.trim() || "admin";
  const expectedPass = process.env.ADMIN_VIEWER_PASSWORD!.trim();

  return (
    timingSafeStringEqual(username.trim(), expectedUser) &&
    timingSafeStringEqual(password, expectedPass)
  );
}

export function createAdminViewerSessionToken(
  username: string,
  ttlSeconds = ADMIN_VIEWER_SESSION_TTL_SECONDS,
  nowSec = Math.floor(Date.now() / 1000)
): string {
  const signingKey = resolveSigningKey();
  if (!signingKey) {
    throw new Error(
      "ADMIN_SESSION_SECRET or APP_ENCRYPTION_SECRET is not configured."
    );
  }
  const payload: AdminViewerSession = {
    username,
    exp: nowSec + ttlSeconds,
  };
  const payloadB64 = Buffer.from(
    JSON.stringify({ u: payload.username, exp: payload.exp }),
    "utf8"
  ).toString("base64url");
  const sigB64 = crypto
    .createHmac("sha256", signingKey)
    .update(payloadB64, "utf8")
    .digest("base64url");
  return `${payloadB64}.${sigB64}`;
}

export function verifyAdminViewerSessionToken(
  token: string | null | undefined,
  nowSec = Math.floor(Date.now() / 1000)
): AdminViewerSession | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const signingKey = resolveSigningKey();
  if (!signingKey) return null;

  const expectedSig = crypto
    .createHmac("sha256", signingKey)
    .update(payloadB64, "utf8")
    .digest("base64url");

  if (!timingSafeStringEqual(sigB64, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as { u?: unknown; exp?: unknown };
    if (
      typeof parsed.u !== "string" ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= nowSec
    ) {
      return null;
    }
    return { username: parsed.u, exp: parsed.exp };
  } catch {
    return null;
  }
}

export function getAdminViewerCookieOptions(
  maxAgeSeconds = ADMIN_VIEWER_SESSION_TTL_SECONDS
) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

export async function getAdminViewerSessionFromCookies(): Promise<AdminViewerSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_VIEWER_COOKIE_NAME)?.value;
  return verifyAdminViewerSessionToken(token);
}

const MAX_LOGIN_FAILURES = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const failedLoginMap = new Map<string, { count: number; resetAt: number }>();

export function getAdminClientIp(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  return "unknown";
}

export function checkAdminLoginRateLimit(
  ip: string,
  now = Date.now()
): { blocked: boolean; retryAfterSec: number } {
  if (failedLoginMap.size >= 200) {
    for (const [key, entry] of failedLoginMap.entries()) {
      if (entry.resetAt <= now) failedLoginMap.delete(key);
    }
  }
  const entry = failedLoginMap.get(ip);
  if (entry && entry.resetAt > now && entry.count >= MAX_LOGIN_FAILURES) {
    return {
      blocked: true,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { blocked: false, retryAfterSec: 0 };
}

export function recordAdminLoginFailure(ip: string, now = Date.now()): void {
  const entry = failedLoginMap.get(ip);
  const nextCount = entry && entry.resetAt > now ? entry.count + 1 : 1;
  const nextResetAt = entry && entry.resetAt > now ? entry.resetAt : now + LOGIN_WINDOW_MS;
  failedLoginMap.set(ip, { count: nextCount, resetAt: nextResetAt });
}

export function clearAdminLoginFailures(ip: string): void {
  failedLoginMap.delete(ip);
}

export function resetAdminLoginRateLimitForTests(): void {
  failedLoginMap.clear();
}
