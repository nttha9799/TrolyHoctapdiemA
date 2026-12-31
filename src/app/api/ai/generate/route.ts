import { NextResponse } from "next/server";
import {
  GoogleGenAI,
  Type,
  type Part,
  type Schema,
} from "@google/genai";
import { z } from "zod";
import {
  buildCandidateModels,
  classifyGeminiError,
  extractErrorStatus,
  isAuthKeyError,
  resolveServerGeminiKey,
  shouldRetryWithoutSchema,
} from "@/lib/ai/gemini-helpers";
import {
  buildSmartPrompt,
  sanitizeAndParseAiJson,
} from "@/lib/schemas/ai-import";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const MAX_PDF_DECODED_BYTES = 10 * 1024 * 1024; // 10 MB (up to ~40 pages)

const generateAiRequestSchema = z.object({
  outputType: z.enum(["quiz_batch", "study_guide"]),
  courseName: z.string().trim().min(1, "Thiếu tên môn học (courseName)."),
  chapterTitle: z.string().trim().optional(),
  count: z.number().int().min(1).max(100).optional(),
  difficulty: z.enum(["easy", "medium", "hard", "mixed"]).optional(),
  questionFormat: z.enum(["mixed", "mcq_only", "open_ended_only"]).optional(),
  workflow: z.enum(["from_material", "digitize_handout"]).optional(),
  answerMode: z.enum(["has_answers", "solve_missing"]).optional(),
  extractAll: z.boolean().optional(),
  autoSplitChapters: z.boolean().optional(),
  customPrompt: z.string().trim().max(30000).optional(),
  avoidPrompts: z.array(z.string().trim().max(240)).max(120).optional(),
  noteText: z.string().trim().optional(),
  pdfBase64: z.string().trim().optional(),
  images: z
    .array(
      z.object({
        mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
        data: z.string().trim().min(1),
      })
    )
    .max(6)
    .optional(),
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
          chapter_title: { type: Type.STRING, nullable: true },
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
          code: "UNAUTHORIZED",
          error: "Vui lòng đăng nhập để sử dụng tính năng AI.",
        },
        { status: 401 }
      );
    }
  }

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

  // Validate combined PDF + OCR image payload size before calling Gemini
  let cleanPdfBase64: string | null = null;
  let totalDecodedBytes = 0;
  if (input.pdfBase64) {
    cleanPdfBase64 = stripBase64DataUrlPrefix(input.pdfBase64);
    totalDecodedBytes += getDecodedBase64Bytes(cleanPdfBase64);
  }
  const cleanImages: Array<{
    mimeType: "image/jpeg" | "image/png" | "image/webp";
    data: string;
  }> = [];
  for (const img of input.images ?? []) {
    const cleanedData = img.data
      .replace(/^data:image\/[a-z]+;base64,/i, "")
      .replace(/\s+/g, "");
    if (!cleanedData) continue;
    totalDecodedBytes += getDecodedBase64Bytes(cleanedData);
    cleanImages.push({ mimeType: img.mimeType, data: cleanedData });
  }
  if (totalDecodedBytes > MAX_PDF_DECODED_BYTES) {
    return NextResponse.json(
      {
        code: "PAYLOAD_TOO_LARGE",
        suggestMode2: true,
        error:
          "Tổng dung lượng PDF/ảnh vượt quá giới hạn 10 MB mỗi mẻ. Hãy giảm số trang/ảnh hoặc chuyển sang Tạo bằng Prompt.",
      },
      { status: 413 }
    );
  }

  // Resolve Gemini API key (header first, never logged, then encrypted DB key)
  const { apiKey, savedModel } = await resolveServerGeminiKey(request);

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

  const requestedModel = input.model?.trim();
  const candidateModels = buildCandidateModels(
    requestedModel && requestedModel !== "auto" ? requestedModel : savedModel
  );

  const prompt = input.customPrompt
    ? [
        input.customPrompt,
        input.avoidPrompts && input.avoidPrompts.length > 0
          ? `\nTRÁNH LẶP LẠI CÁC CÂU ĐÃ CÓ:\n${input.avoidPrompts
              .slice(0, 80)
              .map((p, idx) => `${idx + 1}. ${p.slice(0, 120)}`)
              .join("\n")}`
          : "",
        input.noteText
          ? `\nNỘI DUNG TÀI LIỆU / ĐỀ CƯƠNG:\n"""\n${input.noteText}\n"""`
          : "",
      ]
        .filter(Boolean)
        .join("\n")
    : buildSmartPrompt({
        courseName: input.courseName,
        chapterTitle: input.chapterTitle,
        outputType: input.outputType,
        count: input.count,
        difficulty: input.difficulty,
        questionFormat: input.questionFormat,
        workflow: input.workflow,
        answerMode: input.answerMode,
        extractAll: input.extractAll,
        autoSplitChapters: input.autoSplitChapters,
        avoidPrompts: input.avoidPrompts,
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
  for (const img of cleanImages) {
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.data,
      },
    });
  }
  parts.push({ text: prompt });

  const responseSchema =
    input.outputType === "study_guide"
      ? STUDY_GUIDE_RESPONSE_SCHEMA
      : QUIZ_RESPONSE_SCHEMA;

  const ai = new GoogleGenAI({ apiKey });
  let lastError: unknown = null;
  let lastModel = candidateModels[0];
  let lastInvalidOutput: { errorSummary: string; issues: unknown[] } | null = null;

  for (const model of candidateModels) {
    lastModel = model;

    const tryGenerate = async (useSchema: boolean) => {
      return ai.models.generateContent({
        model,
        contents: parts,
        config: {
          responseMimeType: "application/json",
          ...(useSchema ? { responseSchema } : {}),
          temperature: 0.3,
        },
      });
    };

    try {
      let response;
      try {
        response = await tryGenerate(true);
      } catch (schemaErr) {
        if (shouldRetryWithoutSchema(schemaErr)) {
          response = await tryGenerate(false);
        } else {
          throw schemaErr;
        }
      }

      const rawText = response.text ?? "";
      const parsed = sanitizeAndParseAiJson(rawText, input.outputType);
      if (parsed.ok) {
        return NextResponse.json({
          ok: true,
          data: parsed.data,
          repairedLatex: parsed.repairedLatex,
          model,
          usedModel: model,
        });
      }

      lastInvalidOutput = {
        errorSummary: parsed.errorSummary,
        issues: parsed.issues,
      };
    } catch (err) {
      lastError = err;
      if (isAuthKeyError(err) || extractErrorStatus(err) === 413) {
        const classified = classifyGeminiError(err, model);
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
  }

  if (lastInvalidOutput && !lastError) {
    return NextResponse.json(
      {
        code: "INVALID_AI_OUTPUT",
        suggestMode2: true,
        error: lastInvalidOutput.errorSummary,
        issues: lastInvalidOutput.issues,
      },
      { status: 422 }
    );
  }

  const classified = classifyGeminiError(lastError, lastModel);
  return NextResponse.json(
    {
      code: classified.code,
      ...(classified.suggestMode2 ? { suggestMode2: true } : {}),
      error: classified.error,
    },
    { status: classified.status }
  );
}
