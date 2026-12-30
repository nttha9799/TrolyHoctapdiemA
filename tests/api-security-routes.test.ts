import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockGetUser = vi.fn(async () => ({
  data: { user: null },
  error: null,
}));

vi.mock("@/lib/supabase/client", () => ({
  isSupabaseConfigured: () => true,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: mockGetUser,
    },
  }),
  createSupabaseAdminClient: () => {
    throw new Error("Admin client should not be called for invalid input tests");
  },
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
  }),
}));

import { POST as aiGeneratePost } from "@/app/api/ai/generate/route";
import { POST as aiTestKeyPost } from "@/app/api/ai/test-key/route";
import { GET as adminDataGet } from "@/app/api/admin/timetable/data/route";
import { POST as adminSessionPost } from "@/app/api/admin/timetable/session/route";
import {
  createAdminViewerSessionToken,
  resetAdminLoginRateLimitForTests,
} from "@/lib/admin-viewer-auth";

describe("API security guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAdminLoginRateLimitForTests();
    process.env.ADMIN_VIEWER_PASSWORD = "strong-test-password";
    process.env.ADMIN_SESSION_SECRET = "test-session-secret-0123456789";
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
  });

  it("rejects unauthenticated requests to /api/ai/generate and /api/ai/test-key even with demo cookie", async () => {
    const genReq = new NextRequest("https://example.com/api/ai/generate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: "studyos_demo=1",
        "x-gemini-api-key": "fake-key",
      },
      body: JSON.stringify({}),
    });
    const genRes = await aiGeneratePost(genReq);
    expect(genRes.status).toBe(401);

    const testReq = new NextRequest("https://example.com/api/ai/test-key", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: "studyos_demo=1",
        "x-gemini-api-key": "fake-key",
      },
      body: JSON.stringify({}),
    });
    const testRes = await aiTestKeyPost(testReq);
    expect(testRes.status).toBe(401);
  });

  it("rate-limits repeated failed admin viewer logins with HTTP 429", async () => {
    for (let i = 0; i < 5; i += 1) {
      const req = new NextRequest("https://example.com/api/admin/timetable/session", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "cf-connecting-ip": "203.0.113.42",
        },
        body: JSON.stringify({ username: "admin", password: "wrong-password" }),
      });
      const res = await adminSessionPost(req);
      expect(res.status).toBe(401);
    }

    const blockedReq = new NextRequest(
      "https://example.com/api/admin/timetable/session",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "cf-connecting-ip": "203.0.113.42",
        },
        body: JSON.stringify({ username: "admin", password: "strong-test-password" }),
      }
    );
    const blockedRes = await adminSessionPost(blockedReq);
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.headers.get("retry-after")).toBeTruthy();
  });

  it("rejects malformed non-UUID userId on /api/admin/timetable/data with 400", async () => {
    const validToken = createAdminViewerSessionToken("admin");
    const mod = await import("next/headers");
    vi.spyOn(mod, "cookies").mockResolvedValue({
      get: (name: string) =>
        name === "tha_admin_viewer_session" ? { value: validToken } : undefined,
    } as never);

    const req = new NextRequest(
      "https://example.com/api/admin/timetable/data?userId=not-a-uuid"
    );
    const res = await adminDataGet(req);
    expect(res.status).toBe(400);
  });
});
