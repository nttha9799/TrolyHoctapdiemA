import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as dailyNotifyGet } from "@/app/api/cron/daily-notify/route";
import {
  DELETE as pushDelete,
  POST as pushSubscribePost,
} from "@/app/api/push/subscribe/route";

describe("Phase 6: Vercel Cron Daily Notify & Web Push Subscribe Routes", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.CRON_SECRET;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("returns 401 when CRON_SECRET is set and Authorization header is missing or invalid", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token";

    const missingAuthReq = new Request("http://localhost/api/cron/daily-notify");
    const resMissing = await dailyNotifyGet(missingAuthReq);
    expect(resMissing.status).toBe(401);

    const wrongAuthReq = new Request("http://localhost/api/cron/daily-notify", {
      headers: {
        authorization: "Bearer wrong-token",
      },
    });
    const resWrong = await dailyNotifyGet(wrongAuthReq);
    expect(resWrong.status).toBe(401);
  });

  it("fails closed (401) when SUPABASE_SERVICE_ROLE_KEY is set without CRON_SECRET", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret";
    delete process.env.CRON_SECRET;

    const req = new Request("http://localhost/api/cron/daily-notify");
    const res = await dailyNotifyGet(req);
    expect(res.status).toBe(401);
  });

  it("returns 200 OK with valid Bearer CRON_SECRET when Supabase env vars are not configured", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token";

    const validReq = new Request("http://localhost/api/cron/daily-notify", {
      headers: {
        authorization: "Bearer super-secret-cron-token",
      },
    });
    const res = await dailyNotifyGet(validReq);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json).toEqual({
      ok: true,
      status: "supabase_not_configured",
      notifiedUsers: 0,
    });
  });

  it("handles POST and DELETE /api/push/subscribe gracefully in demo mode", async () => {
    const postRes = await pushSubscribePost(
      new Request("http://localhost/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          subscription: {
            endpoint: "https://fcm.googleapis.com/fcm/send/demo-endpoint",
            keys: {
              p256dh: "demo-p256dh-key",
              auth: "demo-auth-secret",
            },
          },
          deviceLabel: "iPad Mini 7",
        }),
      })
    );
    expect(postRes.status).toBe(200);
    expect(await postRes.json()).toEqual({ ok: true, mode: "demo" });

    const invalidPostRes = await pushSubscribePost(
      new Request("http://localhost/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subscription: { endpoint: "not-a-url" } }),
      })
    );
    expect(invalidPostRes.status).toBe(400);

    const deleteRes = await pushDelete(
      new Request("http://localhost/api/push/subscribe", {
        method: "DELETE",
      })
    );
    expect(deleteRes.status).toBe(200);
    expect(await deleteRes.json()).toEqual({ ok: true, mode: "demo" });
  });
});
