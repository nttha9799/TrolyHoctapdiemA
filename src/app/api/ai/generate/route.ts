import { NextResponse } from "next/server";
import {
  ApiError,
  GoogleGenAI,
  Type,
  type Part,
  type Schema,
} from "@google/genai";
import { z } from "zod";
import { decryptSecret } from "@/lib/crypto";
import {
  buildSmartPrompt,
  sanitizeAndParseAiJson,
} from "@/lib/schemas/ai-import";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const MAX_PDF_DECODED_BYTES = Math.floor(3.5 * 1024 * 1024); // 3.5 MB

const generateAiRequestSchema = z.object({
  outputType: z.enum(["quiz_batch", "study_guide"]),
  courseName: z.string().trim().min(1, "Thiếu tên môn học (courseName)."),
  chapterTitle: z.string().trim().optional(),
  count: z.number().int().min(1).max(50).optional(),
  difficulty: z.enum(["easy", "medium", "hard", "mixed"]).optional(),
  noteText: z.string().trim().optional(),
  pdfBase64: z.string().trim().optional(),
  model: z.string().trim().min(1).optional(),
});

const QUIZ_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    version: { type: Type.STRING, enum: ["1.0"] },
    type: { type: Type.STRING, enum: ["quiz_batch"] },
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          question_type: {
            type: Type.STRING,
            enum: ["single_choice", "multi_choice", "true_false", "open_ended"],
          },
          difficulty: {
            type: Type.STRING,
            enum: ["easy", "medium", "hard"],
          },
          prompt_md: { type: Type.STRING },
          options: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                text_md: { type: Type.STRING },
              },
              required: ["id", "text_md"],
            },
          },
          correct_option_ids: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          explanation_md: { type: Type.STRING, nullable: true },
          source_page: { type: Type.STRING, nullable: true },
        },
        required: [
          "question_type",
          "difficulty",
          "prompt_md",
          "options",
          "correct_option_ids",
        ],
      },
    },
  },
  required: ["version", "type", "questions"],
};

const STUDY_GUIDE_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    version: { type: Type.STRING, enum: ["1.0"] },
    type: { type: Type.STRING, enum: ["study_guide"] },
    title: { type: Type.STRING },
    topics: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          topic: { type: Type.STRING },
          summary_md: { type: Type.STRING },
          key_formulas: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          common_traps: { type: Type.STRING, nullable: true },
        },
        required: ["topic", "summary_md", "key_formulas"],
      },
    },
  },
  required: ["version", "type", "title", "topics"],
};

function stripBase64DataUrlPrefix(rawBase64: string): string {
  const cleaned = rawBase64
    .replace(/^data:application\/pdf;base64,/i, "")
    .replace(/\s+/g, "");
  return cleaned;
}

function getDecodedBase64Bytes(cleanBase64: string): number {
  if (!cleanBase64) return 0;
  return Buffer.byteLength(cleanBase64, "base64");
}

function classifyGeminiError(err: unknown): {
  status: number;
  code: string;
  suggestMode2?: boolean;
  error: string;
} {
  const status =
    err instanceof ApiError
      ? err.status
      : typeof err === "object" &&
          err !== null &&
          "status" in err &&
          typeof (err as { status: unknown }).status === "number"
        ? (err as { status: number }).status
        : 500;

  const rawMessage = err instanceof Error ? err.message : String(err ?? "");
  const lower = rawMessage.toLowerCase();

  if (
    status === 429 ||
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit")
  ) {
    return {
      status: 429,
      code: "RATE_LIMIT",
      suggestMode2: true,
      error:
        "Hệ thống AI tạm thời vượt lượt dùng miễn phí. Bạn có thể bấm chuyển sang Tạo bằng Prompt (không cần khóa AI) ngay nhé.",
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("invalid api key") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthorized")
  ) {
    return {
      status: 401,
      code: "INVALID_API_KEY",
      error:
        "Khóa Gemini AI chưa đúng hoặc đã hết hiệu lực. Vui lòng kiểm tra lại trong Cài đặt.",
    };
  }

  if (status === 413 || lower.includes("payload too large")) {
    return {
      status: 413,
      code: "PAYLOAD_TOO_LARGE",
      suggestMode2: true,
      error:
        "Tài liệu PDF vượt quá dung lượng cho phép. Hãy chọn ít trang hơn hoặc dùng Tạo bằng Prompt.",
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    code: "AI_GENERATION_FAILED",
    suggestMode2: true,
    error:
      "Không thể tạo nội dung tự động lúc này. Bạn có thể thử lại hoặc chuyển sang Tạo bằng Prompt.",
  };
}

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { code: "INVALID_JSON", error: "Dữ liệu gửi lên chưa đúng định dạng." },
      { status: 400 }
    );
  }

  const bodyParsed = generateAiRequestSchema.safeParse(rawBody);
  if (!bodyParsed.success) {
    return NextResponse.json(
      {
        code: "INVALID_REQUEST",
        error:
          bodyParsed.error.issues[0]?.message ?? "Dữ liệu yêu cầu không hợp lệ.",
      },
      { status: 400 }
    );
  }

  const input = bodyParsed.data;

  // Validate PDF payload size before resolving API key / calling Gemini
  let cleanPdfBase64: string | null = null;
  if (input.pdfBase64) {
    cleanPdfBase64 = stripBase64DataUrlPrefix(input.pdfBase64);
    const decodedBytes = getDecodedBase64Bytes(cleanPdfBase64);
    if (decodedBytes > MAX_PDF_DECODED_BYTES) {
      return NextResponse.json(
        {
          code: "PAYLOAD_TOO_LARGE",
          suggestMode2: true,
          error:
            "File PDF vượt quá giới hạn 3.5 MB. Hãy chọn ít trang hơn hoặc chuyển sang Tạo bằng Prompt.",
        },
        { status: 413 }
      );
    }
  }

  // Resolve Gemini API key (header first, never logged, then encrypted DB key)
  let apiKey = request.headers.get("x-gemini-api-key")?.trim() || null;
  let savedModel: string | null = null;

  if (!apiKey && isSupabaseConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { data: settingsRow } = await supabase
          .from("user_settings")
          .select("encrypted_gemini_key, ai_model")
          .eq("user_id", user.id)
          .maybeSingle();

        const typedSettings = settingsRow as {
          encrypted_gemini_key?: string | null;
          ai_model?: string | null;
        } | null;

        savedModel = typedSettings?.ai_model?.trim() || null;
        if (typedSettings?.encrypted_gemini_key) {
          apiKey = decryptSecret(typedSettings.encrypted_gemini_key);
        }
      }
    } catch {
      // Fall through to missing key check if session/decryption fails
    }
  }

  if (!apiKey) {
    return NextResponse.json(
      {
        code: "MISSING_API_KEY",
        suggestMode2: true,
        error:
          "Chưa có khóa Gemini AI. Hãy nhập khóa miễn phí trong Cài đặt hoặc chuyển sang Tạo bằng Prompt (không cần khóa AI).",
      },
      { status: 400 }
    );
  }

  const resolvedModel =
    input.model?.trim() || savedModel || DEFAULT_GEMINI_MODEL;

  const prompt = buildSmartPrompt({
    courseName: input.courseName,
    chapterTitle: input.chapterTitle,
    outputType: input.outputType,
    count: input.count,
    difficulty: input.difficulty,
    extraNotes: input.noteText,
  });

  const parts: Part[] = [];
  if (cleanPdfBase64) {
    parts.push({
      inlineData: {
        mimeType: "application/pdf",
        data: cleanPdfBase64,
      },
    });
  }
  parts.push({ text: prompt });

  const responseSchema =
    input.outputType === "study_guide"
      ? STUDY_GUIDE_RESPONSE_SCHEMA
      : QUIZ_RESPONSE_SCHEMA;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: resolvedModel,
      contents: parts,
      config: {
        responseMimeType: "application/json",
        responseSchema,
        temperature: 0.3,
      },
    });

    const rawText = response.text ?? "";
    const parsed = sanitizeAndParseAiJson(rawText, input.outputType);
    if (!parsed.ok) {
      return NextResponse.json(
        {
          code: "INVALID_AI_OUTPUT",
          suggestMode2: true,
          error: parsed.errorSummary,
          issues: parsed.issues,
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      ok: true,
      data: parsed.data,
      repairedLatex: parsed.repairedLatex,
      model: resolvedModel,
    });
  } catch (err) {
    const classified = classifyGeminiError(err);
    return NextResponse.json(
      {
        code: classified.code,
        ...(classified.suggestMode2 ? { suggestMode2: true } : {}),
        error: classified.error,
      },
      { status: classified.status }
    );
  }
}
