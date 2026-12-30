import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  buildCandidateModels,
  classifyGeminiError,
  isAuthKeyError,
  resolveServerGeminiKey,
} from "@/lib/ai/gemini-helpers";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const testKeySchema = z.object({
  model: z.string().trim().optional(),
});

export async function POST(request: Request) {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json(
        {
          ok: false,
          code: "UNAUTHORIZED",
          error: "Vui lòng đăng nhập để sử dụng tính năng AI.",
        },
        { status: 401 }
      );
    }
  }

  let requestedModel: string | undefined;
  try {
    const raw = (await request.json().catch(() => ({}))) as unknown;
    const parsed = testKeySchema.safeParse(raw);
    if (parsed.success) {
      requestedModel = parsed.data.model;
    }
  } catch {
    // Optional body
  }

  const { apiKey, savedModel } = await resolveServerGeminiKey(request);
  if (!apiKey) {
    return NextResponse.json(
      {
        ok: false,
        code: "MISSING_API_KEY",
        error: "Chưa có Gemini API Key để kiểm tra. Hãy dán Key hoặc lưu Key trước.",
      },
      { status: 400 }
    );
  }

  const candidates = buildCandidateModels(requestedModel || savedModel);
  const ai = new GoogleGenAI({ apiKey });

  let lastError: unknown = null;
  let lastModel = candidates[0];

  for (const model of candidates) {
    lastModel = model;
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ text: "Trả lời đúng 1 từ: OK" }],
        config: {
          maxOutputTokens: 16,
          temperature: 0,
        },
      });
      const text = (response.text ?? "").trim();
      if (text.length > 0) {
        return NextResponse.json({
          ok: true,
          model,
          message: `Kết nối Gemini AI thành công (model hoạt động: ${model}).`,
        });
      }
      lastError = new Error("Gemini trả về phản hồi rỗng.");
    } catch (err) {
      lastError = err;
      if (isAuthKeyError(err)) {
        const classified = classifyGeminiError(err, model);
        return NextResponse.json(
          { ok: false, code: classified.code, error: classified.error },
          { status: classified.status }
        );
      }
    }
  }

  const classified = classifyGeminiError(lastError, lastModel);
  return NextResponse.json(
    { ok: false, code: classified.code, error: classified.error },
    { status: classified.status }
  );
}
