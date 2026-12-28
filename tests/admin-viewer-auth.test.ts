import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createAdminViewerSessionToken,
  isAdminViewerConfigured,
  verifyAdminViewerCredentials,
  verifyAdminViewerSessionToken,
} from "@/lib/admin-viewer-auth";

describe("admin-viewer-auth", () => {
  const savedEnv = {
    ADMIN_VIEWER_USERNAME: process.env.ADMIN_VIEWER_USERNAME,
    ADMIN_VIEWER_PASSWORD: process.env.ADMIN_VIEWER_PASSWORD,
    ADMIN_SESSION_SECRET: process.env.ADMIN_SESSION_SECRET,
    APP_ENCRYPTION_SECRET: process.env.APP_ENCRYPTION_SECRET,
  };

  beforeEach(() => {
    delete process.env.ADMIN_VIEWER_USERNAME;
    delete process.env.ADMIN_VIEWER_PASSWORD;
    delete process.env.ADMIN_SESSION_SECRET;
    delete process.env.APP_ENCRYPTION_SECRET;
  });

  afterEach(() => {
    for (const [key, val] of Object.entries(savedEnv)) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
  });

  it("fails closed when ADMIN_VIEWER_PASSWORD or signing secret is missing", () => {
    expect(isAdminViewerConfigured()).toBe(false);
    expect(verifyAdminViewerCredentials("admin", "anything")).toBe(false);
    expect(() => createAdminViewerSessionToken("admin")).toThrow();

    process.env.ADMIN_VIEWER_PASSWORD = "secret-password";
    expect(isAdminViewerConfigured()).toBe(false);
    expect(verifyAdminViewerCredentials("admin", "secret-password")).toBe(false);
  });

  it("verifies configured credentials (defaulting username to admin)", () => {
    process.env.ADMIN_VIEWER_PASSWORD = "test-pass-123";
    process.env.APP_ENCRYPTION_SECRET = "a".repeat(64);

    expect(isAdminViewerConfigured()).toBe(true);
    expect(verifyAdminViewerCredentials("admin", "test-pass-123")).toBe(true);
    expect(verifyAdminViewerCredentials(" admin ", "test-pass-123")).toBe(true);
    expect(verifyAdminViewerCredentials("other", "test-pass-123")).toBe(false);
    expect(verifyAdminViewerCredentials("admin", "wrong-pass")).toBe(false);

    process.env.ADMIN_VIEWER_USERNAME = "quan_tri";
    expect(verifyAdminViewerCredentials("quan_tri", "test-pass-123")).toBe(true);
    expect(verifyAdminViewerCredentials("admin", "test-pass-123")).toBe(false);
  });

  it("signs, verifies, and rejects tampered or expired session tokens", () => {
    process.env.ADMIN_VIEWER_PASSWORD = "test-pass-123";
    process.env.ADMIN_SESSION_SECRET = "session-secret-xyz";

    const nowSec = 1_700_000_000;
    const token = createAdminViewerSessionToken("admin", 60, nowSec);

    expect(verifyAdminViewerSessionToken(token, nowSec + 30)).toEqual({
      username: "admin",
      exp: nowSec + 60,
    });
    expect(verifyAdminViewerSessionToken(token, nowSec + 60)).toBeNull();
    expect(verifyAdminViewerSessionToken(`${token}tampered`, nowSec + 10)).toBeNull();
    expect(verifyAdminViewerSessionToken("bad-token", nowSec + 10)).toBeNull();
    expect(verifyAdminViewerSessionToken(null, nowSec + 10)).toBeNull();

    // Changing secret invalidates existing token
    process.env.ADMIN_SESSION_SECRET = "rotated-secret";
    expect(verifyAdminViewerSessionToken(token, nowSec + 10)).toBeNull();
  });
});
