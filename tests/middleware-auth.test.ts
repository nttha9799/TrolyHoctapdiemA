// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateSession } from "@/lib/supabase/middleware";

const mockGetUser = vi.fn(async () => ({ data: { user: null } }));

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: mockGetUser,
    },
  }),
}));

describe("supabase middleware auth & public routing", () => {
  const savedUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const savedAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const savedDemo = process.env.NEXT_PUBLIC_DEMO_MODE;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-test";
    process.env.NEXT_PUBLIC_DEMO_MODE = "false";
    mockGetUser.mockResolvedValue({ data: { user: null } });
  });

  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = savedUrl;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = savedAnon;
    process.env.NEXT_PUBLIC_DEMO_MODE = savedDemo;
  });

  it("allows cron endpoints and standalone admin timetable routes without Supabase cookie", async () => {
    for (const path of [
      "/api/cron/daily-notify",
      "/api/cron/schedule-reminders",
      "/admin/timetable",
      "/api/admin/timetable/session",
      "/api/admin/timetable/data",
    ]) {
      const req = new NextRequest(`https://trolyhoctap.thaiha.workers.dev${path}`);
      const res = await updateSession(req);
      expect(res.status, `Expected ${path} to pass middleware`).toBe(200);
      expect(res.headers.get("location")).toBeNull();
    }
  });

  it("blocks unauthenticated private API routes with 401", async () => {
    const req = new NextRequest(
      "https://trolyhoctap.thaiha.workers.dev/api/settings/gemini-key"
    );
    const res = await updateSession(req);
    expect(res.status).toBe(401);
  });

  it("redirects unauthenticated page requests to /login with next param", async () => {
    const req = new NextRequest(
      "https://trolyhoctap.thaiha.workers.dev/courses"
    );
    const res = await updateSession(req);
    expect(res.status).toBe(307);
    const location = res.headers.get("location") ?? "";
    expect(location).toContain("/login?next=%2Fcourses");
  });
});
