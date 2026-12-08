import { NextResponse } from "next/server";
import { z } from "zod";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const saveGeminiKeySchema = z.object({
  apiKey: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập Gemini API Key.")
    .max(512, "Gemini API Key quá dài."),
});

async function requireAuthenticatedUser() {
  if (!isSupabaseConfigured()) {
    return {
      errorResponse: NextResponse.json(
        { error: "Supabase chưa được cấu hình." },
        { status: 503 }
      ),
      supabase: null,
      user: null,
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      errorResponse: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
      supabase: null,
      user: null,
    };
  }

  return { errorResponse: null, supabase, user };
}

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ hasKey: false, last4: null, mode: "demo" });
  }

  const { errorResponse, supabase, user } = await requireAuthenticatedUser();
  if (errorResponse || !supabase || !user) {
    return errorResponse!;
  }

  const { data, error } = await supabase
    .from("user_settings")
    .select("encrypted_gemini_key")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Không thể kiểm tra Gemini API Key: ${error.message}` },
      { status: 500 }
    );
  }

  const encrypted = (data as { encrypted_gemini_key?: string | null } | null)
    ?.encrypted_gemini_key;

  if (!encrypted) {
    return NextResponse.json({ hasKey: false, last4: null });
  }

  let last4: string | null = null;
  try {
    const plaintext = decryptSecret(encrypted);
    last4 = plaintext.length >= 4 ? plaintext.slice(-4) : plaintext;
  } catch {
    last4 = null;
  }

  return NextResponse.json({ hasKey: true, last4 });
}

export async function POST(request: Request) {
  const { errorResponse, supabase, user } = await requireAuthenticatedUser();
  if (errorResponse || !supabase || !user) {
    return errorResponse!;
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Payload JSON không hợp lệ." },
      { status: 400 }
    );
  }

  const parsed = saveGeminiKeySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Gemini API Key không hợp lệ.",
      },
      { status: 400 }
    );
  }

  const apiKey = parsed.data.apiKey;

  let encryptedKey: string;
  try {
    encryptedKey = encryptSecret(apiKey);
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Không thể mã hóa Gemini API Key trên máy chủ.";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  const { error } = await supabase.from("user_settings").upsert(
    {
      user_id: user.id,
      encrypted_gemini_key: encryptedKey,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  if (error) {
    return NextResponse.json(
      { error: `Không thể lưu Gemini API Key: ${error.message}` },
      { status: 500 }
    );
  }

  const last4 = apiKey.length >= 4 ? apiKey.slice(-4) : apiKey;
  return NextResponse.json({ hasKey: true, last4 });
}

export async function DELETE() {
  const { errorResponse, supabase, user } = await requireAuthenticatedUser();
  if (errorResponse || !supabase || !user) {
    return errorResponse!;
  }

  const { error } = await supabase
    .from("user_settings")
    .update({
      encrypted_gemini_key: null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json(
      { error: `Không thể xóa Gemini API Key: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ hasKey: false, last4: null });
}
