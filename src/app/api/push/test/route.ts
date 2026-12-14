import { NextResponse, type NextRequest } from "next/server";
import * as webpush from "web-push";
import { DEMO_COOKIE_NAME, isSupabaseConfigured } from "@/lib/supabase/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { PushSubscriptionRow } from "@/types/database";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { ok: true, mode: "demo", sentCount: 1 },
      { status: 200 }
    );
  }

  const hasDemoCookie = request.cookies.get(DEMO_COOKIE_NAME)?.value === "1";

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    if (hasDemoCookie) {
      return NextResponse.json(
        { ok: true, mode: "demo", sentCount: 1 },
        { status: 200 }
      );
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const vapidSubject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:studyos@example.com";

  if (!vapidPublicKey || !vapidPrivateKey) {
    return NextResponse.json(
      { error: "Máy chủ chưa cấu hình khóa Web Push (VAPID)." },
      { status: 503 }
    );
  }

  const { data: subsData, error: subsError } = await supabase
    .from("push_subscriptions")
    .select("*")
    .eq("user_id", user.id);

  if (subsError) {
    return NextResponse.json(
      { error: `Không thể đọc đăng ký thông báo: ${subsError.message}` },
      { status: 500 }
    );
  }

  const subs = (subsData ?? []) as PushSubscriptionRow[];
  if (subs.length === 0) {
    return NextResponse.json(
      { error: "Chưa có thiết bị nào đăng ký nhận thông báo. Hãy bật công tắc nhận thông báo trước." },
      { status: 400 }
    );
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const payload = JSON.stringify({
    title: "🔔 THA — Kiểm tra thông báo thành công!",
    body: "Thiết bị này đã sẵn sàng nhận nhắc lịch học và lịch thi của bạn.",
    url: "/timetable",
    tag: `tha-test-push-${Date.now()}`,
  });

  let sentCount = 0;
  let expiredCleaned = 0;
  const expiredSubIds: string[] = [];

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          payload
        );
        sentCount += 1;
      } catch (err) {
        const statusCode =
          typeof err === "object" &&
          err !== null &&
          "statusCode" in err &&
          typeof (err as { statusCode: unknown }).statusCode === "number"
            ? (err as { statusCode: number }).statusCode
            : null;

        if (statusCode === 410 || statusCode === 404) {
          expiredSubIds.push(sub.id);
          expiredCleaned += 1;
        }
      }
    })
  );

  if (expiredSubIds.length > 0) {
    await supabase.from("push_subscriptions").delete().in("id", expiredSubIds);
  }

  if (sentCount === 0) {
    return NextResponse.json(
      {
        error:
          "Không thể gửi tới thiết bị đã đăng ký (có thể quyền thông báo trên máy đã bị thu hồi). Hãy tắt rồi bật lại thông báo.",
      },
      { status: 502 }
    );
  }

  return NextResponse.json(
    { ok: true, mode: "supabase", sentCount, expiredCleaned },
    { status: 200 }
  );
}
