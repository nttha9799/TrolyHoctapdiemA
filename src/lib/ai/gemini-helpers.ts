import { ApiError } from "@google/genai";
import { decryptSecret } from "@/lib/crypto";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export const GEMINI_MODEL_FALLBACK_CHAIN = [
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
] as const;

const RETIRED_MODELS = new Set(["gemini-2.0-flash", "gemini-2.0-flash-001"]);

export function buildCandidateModels(preferredModel?: string | null): string[] {
  const candidates: string[] = [];
  const trimmed = preferredModel?.trim();
  if (trimmed && !RETIRED_MODELS.has(trimmed)) {
    candidates.push(trimmed);
  }
  for (const m of GEMINI_MODEL_FALLBACK_CHAIN) {
    if (!candidates.includes(m)) {
      candidates.push(m);
    }
  }
  return candidates;
}

export async function resolveServerGeminiKey(request: Request): Promise<{
  apiKey: string | null;
  savedModel: string | null;
}> {
  let apiKey = request.headers.get("x-gemini-api-key")?.trim() || null;
  let savedModel: string | null = null;

  if (isSupabaseConfigured()) {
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
        if (!apiKey && typedSettings?.encrypted_gemini_key) {
          apiKey = decryptSecret(typedSettings.encrypted_gemini_key);
        }
      }
    } catch {
      // Fall through if session/decryption fails
    }
  }

  return { apiKey, savedModel };
}

export function extractErrorStatus(err: unknown): number {
  if (err instanceof ApiError && typeof err.status === "number") {
    return err.status;
  }
  if (
    typeof err === "object" &&
    err !== null &&
    "status" in err &&
    typeof (err as { status: unknown }).status === "number"
  ) {
    return (err as { status: number }).status;
  }
  return 500;
}

export function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (
    typeof err === "object" &&
    err !== null &&
    "message" in err &&
    typeof (err as { message: unknown }).message === "string"
  ) {
    return (err as { message: string }).message;
  }
  return String(err ?? "");
}

export function sanitizeErrorDetail(raw: string): string {
  return raw
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED_KEY]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

export function isAuthKeyError(err: unknown): boolean {
  const status = extractErrorStatus(err);
  const rawMessage = extractErrorMessage(err);
  const lower = rawMessage.toLowerCase();

  return (
    status === 401 ||
    status === 403 ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("invalid api key") ||
    lower.includes("api key expired") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthorized")
  );
}

export function shouldRetryWithoutSchema(err: unknown): boolean {
  if (isAuthKeyError(err)) return false;
  const status = extractErrorStatus(err);
  const rawMessage = extractErrorMessage(err);
  const lower = rawMessage.toLowerCase();
  return (
    status === 400 &&
    !lower.includes("location") &&
    !lower.includes("unable to process input") &&
    !lower.includes("no pages")
  );
}

export interface ClassifiedGeminiError {
  status: number;
  code: string;
  suggestMode2?: boolean;
  error: string;
}

export function classifyGeminiError(
  err: unknown,
  attemptedModel?: string
): ClassifiedGeminiError {
  const status = extractErrorStatus(err);
  const rawMessage = extractErrorMessage(err);
  const lower = rawMessage.toLowerCase();
  const detail = sanitizeErrorDetail(rawMessage);

  if (isAuthKeyError(err)) {
    return {
      status: 401,
      code: "INVALID_API_KEY",
      error:
        "Khóa Gemini AI chưa đúng, chưa bật quyền API hoặc đã hết hiệu lực. Vui lòng kiểm tra lại trong Cài đặt.",
    };
  }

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
        "Hệ thống AI tạm thời vượt lượt dùng miễn phí (429). Bạn có thể chờ 1 phút thử lại hoặc chuyển sang Tạo bằng Prompt ngay nhé.",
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

  if (
    status === 404 ||
    lower.includes("not found") ||
    lower.includes("no longer available") ||
    lower.includes("deprecated")
  ) {
    const modelLabel = attemptedModel ? ` (${attemptedModel})` : "";
    return {
      status: 404,
      code: "MODEL_NOT_FOUND",
      suggestMode2: true,
      error: `Model AI${modelLabel} không còn khả dụng cho khóa API này. Hãy vào Cài đặt chọn model mới hơn (như gemini-3.5-flash-lite) hoặc chuyển sang Tạo bằng Prompt.`,
    };
  }

  if (
    status === 503 ||
    status === 504 ||
    lower.includes("overloaded") ||
    lower.includes("unavailable") ||
    lower.includes("deadline") ||
    lower.includes("timeout")
  ) {
    return {
      status: 503,
      code: "MODEL_OVERLOADED",
      suggestMode2: true,
      error:
        "Máy chủ Google Gemini đang quá tải hoặc phản hồi chậm. Bạn hãy bấm thử lại sau vài giây hoặc chuyển sang Tạo bằng Prompt.",
    };
  }

  if (lower.includes("user location is not supported")) {
    return {
      status: 400,
      code: "REGION_UNSUPPORTED",
      suggestMode2: true,
      error:
        "Khu vực mạng máy chủ hiện tại chưa được Google Gemini hỗ trợ cho khóa API này. Hãy dùng tab Tạo bằng Prompt (hoàn toàn miễn phí trên web Gemini).",
    };
  }

  if (status === 400) {
    return {
      status: 400,
      code: "AI_BAD_REQUEST",
      suggestMode2: true,
      error: detail
        ? `Google Gemini từ chối yêu cầu (${detail}). Hãy thử giảm số trang PDF, đổi model trong Cài đặt hoặc chuyển sang Tạo bằng Prompt.`
        : "Google Gemini từ chối yêu cầu (HTTP 400). Hãy thử giảm số trang PDF hoặc chuyển sang Tạo bằng Prompt.",
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    code: "AI_GENERATION_FAILED",
    suggestMode2: true,
    error: detail
      ? `Không thể tạo nội dung tự động lúc này (${detail}). Bạn có thể thử lại hoặc chuyển sang Tạo bằng Prompt.`
      : "Không thể tạo nội dung tự động lúc này. Bạn có thể thử lại hoặc chuyển sang Tạo bằng Prompt.",
  };
}
