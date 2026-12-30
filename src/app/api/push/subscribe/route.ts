import { NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";

export const runtime = "nodejs";

const subscribeSchema = z.object({
  subscription: z.object({
    endpoint: z.string().trim().url("Endpoint Web Push không hợp lệ."),
    keys: z.object({
      p256dh: z.string().trim().min(1, "Thiếu khóa p256dh."),
      auth: z.string().trim().min(1, "Thiếu khóa auth."),
    }),
  }),
  deviceLabel: z.string().trim().max(120).nullable().optional(),
});

const unsubscribeBodySchema = z.object({
  endpoint: z.string().trim().min(1).optional(),
});

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Payload JSON không hợp lệ." },
      { status: 400 }
    );
  }

  const parsed = subscribeSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Dữ liệu đăng ký thông báo đẩy không hợp lệ.",
      },
      { status: 400 }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, mode: "demo" }, { status: 200 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { subscription, deviceLabel } = parsed.data;

  // Use service role (after verifying user.id) so switching accounts on a shared browser
  // can reassign the globally UNIQUE push endpoint without hitting RLS 42501.
  const subClient = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
    ? createSupabaseAdminClient()
    : supabase;

  const { error: subError } = await subClient.from("push_subscriptions").upsert(
    {
      user_id: user.id,
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
      device_label: deviceLabel ?? null,
    },
    { onConflict: "endpoint" }
  );

  if (subError) {
    return NextResponse.json(
      { error: `Không thể lưu push subscription: ${subError.message}` },
      { status: 500 }
    );
  }

  const { error: settingsError } = await supabase.from("user_settings").upsert(
    {
      user_id: user.id,
      push_enabled: true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  if (settingsError) {
    return NextResponse.json(
      { error: `Không thể cập nhật user_settings: ${settingsError.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, mode: "supabase" }, { status: 200 });
}

export async function DELETE(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, mode: "demo" }, { status: 200 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let endpoint = new URL(request.url).searchParams.get("endpoint")?.trim() || null;

  if (!endpoint) {
    const text = await request.text().catch(() => "");
    if (text.trim().length > 0) {
      let rawBody: unknown;
      try {
        rawBody = JSON.parse(text);
      } catch {
        return NextResponse.json(
          { error: "Payload JSON không hợp lệ." },
          { status: 400 }
        );
      }
      const parsed = unsubscribeBodySchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Endpoint không hợp lệ." },
          { status: 400 }
        );
      }
      endpoint = parsed.data.endpoint ?? null;
    }
  }

  let deleteQuery = supabase
    .from("push_subscriptions")
    .delete()
    .eq("user_id", user.id);

  if (endpoint) {
    deleteQuery = deleteQuery.eq("endpoint", endpoint);
  }

  const { error: deleteError } = await deleteQuery;
  if (deleteError) {
    return NextResponse.json(
      { error: `Không thể xóa push subscription: ${deleteError.message}` },
      { status: 500 }
    );
  }

  const { count, error: countError } = await supabase
    .from("push_subscriptions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id);

  if (countError) {
    return NextResponse.json(
      { error: `Không thể kiểm tra push subscriptions còn lại: ${countError.message}` },
      { status: 500 }
    );
  }

  const remainingCount = count ?? 0;
  if (remainingCount === 0) {
    const { error: settingsError } = await supabase
      .from("user_settings")
      .update({
        push_enabled: false,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id);

    if (settingsError) {
      return NextResponse.json(
        { error: `Không thể cập nhật user_settings: ${settingsError.message}` },
        { status: 500 }
      );
    }
  }

  return NextResponse.json(
    { ok: true, mode: "supabase", remainingCount },
    { status: 200 }
  );
}
