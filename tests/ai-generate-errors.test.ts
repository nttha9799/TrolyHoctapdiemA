import { describe, expect, it } from "vitest";
import {
  buildCandidateModels,
  classifyGeminiError,
  isAuthKeyError,
  sanitizeErrorDetail,
  shouldRetryWithoutSchema,
} from "@/lib/ai/gemini-helpers";

describe("Gemini Helpers & Error Classification", () => {
  it("builds candidate model chain skipping retired gemini-2.0-flash", () => {
    expect(buildCandidateModels("gemini-2.0-flash")).toEqual([
      "gemini-3.5-flash-lite",
      "gemini-3.6-flash",
      "gemini-2.5-flash-lite",
      "gemini-2.5-flash",
    ]);

    expect(buildCandidateModels("gemini-2.5-pro")).toEqual([
      "gemini-2.5-pro",
      "gemini-3.5-flash-lite",
      "gemini-3.6-flash",
      "gemini-2.5-flash-lite",
      "gemini-2.5-flash",
    ]);
  });

  it("redacts any leaked Gemini API keys from error details", () => {
    const raw = "Invalid key AIzaSyD1234567890_SECRETKEY for request";
    expect(sanitizeErrorDetail(raw)).toBe("Invalid key [REDACTED_KEY] for request");
  });

  it("classifies 401/403/invalid key cleanly and blocks schema retry", () => {
    const err = { status: 400, message: "API key not valid. Please pass a valid API key." };
    expect(isAuthKeyError(err)).toBe(true);
    expect(shouldRetryWithoutSchema(err)).toBe(false);
    expect(classifyGeminiError(err)).toMatchObject({
      status: 401,
      code: "INVALID_API_KEY",
    });
  });

  it("retries without schema on non-auth 400 errors and classifies 404/503/429/413 clearly", () => {
    const schemaErr = { status: 400, message: "Invalid JSON payload received in response_schema." };
    expect(shouldRetryWithoutSchema(schemaErr)).toBe(true);
    expect(classifyGeminiError(schemaErr)).toMatchObject({
      status: 400,
      code: "AI_BAD_REQUEST",
      suggestMode2: true,
    });

    const notFoundErr = { status: 404, message: "models/gemini-2.0-flash is not found" };
    expect(classifyGeminiError(notFoundErr, "gemini-2.0-flash")).toMatchObject({
      status: 404,
      code: "MODEL_NOT_FOUND",
      suggestMode2: true,
    });

    const overloadedErr = { status: 503, message: "The model is overloaded." };
    expect(classifyGeminiError(overloadedErr)).toMatchObject({
      status: 503,
      code: "MODEL_OVERLOADED",
      suggestMode2: true,
    });

    const quotaErr = { status: 429, message: "RESOURCE_EXHAUSTED: quota exceeded" };
    expect(classifyGeminiError(quotaErr)).toMatchObject({
      status: 429,
      code: "RATE_LIMIT",
      suggestMode2: true,
    });
  });
});
