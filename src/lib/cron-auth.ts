import crypto from "node:crypto";

/**
 * Verifies the Bearer CRON_SECRET header with timing-safe equality.
 * Fails closed in production or whenever `SUPABASE_SERVICE_ROLE_KEY` is configured without a secret.
 */
export function isAuthorizedCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    if (
      process.env.NODE_ENV === "production" ||
      Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim())
    ) {
      return false;
    }
    return true;
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const authBuf = Buffer.from(authHeader, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");

  if (authBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(authBuf, expectedBuf);
}
