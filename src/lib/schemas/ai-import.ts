import { z } from "zod";
import type { Difficulty } from "@/types/database";

// ============================================================================
// 5.1. Quiz Import Zod Schemas (SRS 5.1)
// ============================================================================

export const QuizQuestionOptionSchema = z.object({
  id: z.string().trim().min(1, "Mã phương án (id) không được để trống"),
  text_md: z.string().trim().min(1, "Nội dung phương án (text_md) không được để trống"),
});

export const QuizImportQuestionSchema = z
  .object({
    chapter_title: z.string().trim().max(160).nullable().optional(),
    question_type: z.enum(
      ["single_choice", "multi_choice", "true_false", "open_ended"],
      {
        errorMap: () => ({
          message:
            "question_type phải là 'single_choice', 'multi_choice', 'true_false' hoặc 'open_ended'",
        }),
      }
    ),
    difficulty: z.enum(["easy", "medium", "hard"], {
      errorMap: () => ({
        message: "difficulty phải là 'easy', 'medium' hoặc 'hard'",
      }),
    }),
    prompt_md: z
      .string()
      .trim()
      .min(1, "Nội dung câu hỏi (prompt_md) không được để trống"),
    options: z.array(QuizQuestionOptionSchema).default([]),
    correct_option_ids: z
      .array(z.string().trim().min(1, "Mã đáp án đúng không được để trống"))
      .default([]),
    explanation_md: z.string().trim().nullable().optional(),
    source_page: z.string().trim().nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.question_type === "open_ended") {
      if (val.options.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["options"],
          message:
            "Câu hỏi tự luận (open_ended) phải để mảng options rỗng []",
        });
      }
      if (val.correct_option_ids.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["correct_option_ids"],
          message:
            "Câu hỏi tự luận (open_ended) phải để mảng correct_option_ids rỗng []",
        });
      }
      if (!val.explanation_md || val.explanation_md.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["explanation_md"],
          message:
            "Câu hỏi tự luận (open_ended) bắt buộc phải có barêm đáp án chi tiết trong explanation_md",
        });
      }
      return;
    }

    if (val.options.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["options"],
        message: "Câu hỏi phải có ít nhất 2 phương án trả lời",
      });
    }

    if (val.correct_option_ids.length < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["correct_option_ids"],
        message: "Phải có ít nhất 1 đáp án đúng trong correct_option_ids",
      });
    }

    const optionIds = new Set<string>();
    val.options.forEach((opt, idx) => {
      if (optionIds.has(opt.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["options", idx, "id"],
          message: `Trùng mã phương án '${opt.id}' trong options`,
        });
      } else {
        optionIds.add(opt.id);
      }
    });

    const seenCorrect = new Set<string>();
    val.correct_option_ids.forEach((cid, idx) => {
      if (!optionIds.has(cid)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["correct_option_ids", idx],
          message: `Đáp án đúng '${cid}' không tồn tại trong danh sách options`,
        });
      }
      if (seenCorrect.has(cid)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["correct_option_ids", idx],
          message: `Trùng đáp án đúng '${cid}' trong correct_option_ids`,
        });
      } else {
        seenCorrect.add(cid);
      }
    });

    if (
      (val.question_type === "single_choice" ||
        val.question_type === "true_false") &&
      val.correct_option_ids.length !== 1
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["correct_option_ids"],
        message: `Câu hỏi ${val.question_type} phải có đúng 1 đáp án đúng (hiện có ${val.correct_option_ids.length})`,
      });
    }

    if (val.question_type === "multi_choice" && val.correct_option_ids.length < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["correct_option_ids"],
        message: "Câu hỏi multi_choice phải có ít nhất 1 đáp án đúng",
      });
    }
  });

export const QuizImportPayloadSchema = z.object({
  version: z.literal("1.0", {
    errorMap: () => ({ message: "version phải là '1.0'" }),
  }),
  type: z.literal("quiz_batch", {
    errorMap: () => ({ message: "type phải là 'quiz_batch'" }),
  }),
  questions: z
    .array(QuizImportQuestionSchema)
    .min(1, "Danh sách questions phải có ít nhất 1 câu hỏi"),
});

// ============================================================================
// 5.2. Study Guide Import Zod Schemas (SRS 5.2)
// ============================================================================

export const StudyGuideTopicSchema = z.object({
  topic: z.string().trim().min(1, "Tên chủ đề (topic) không được để trống"),
  summary_md: z
    .string()
    .trim()
    .min(1, "Tóm tắt nội dung (summary_md) không được để trống"),
  key_formulas: z.array(z.string().trim()).default([]),
  common_traps: z.string().trim().nullable().optional(),
});

export const StudyGuideImportPayloadSchema = z.object({
  version: z.literal("1.0", {
    errorMap: () => ({ message: "version phải là '1.0'" }),
  }),
  type: z.literal("study_guide", {
    errorMap: () => ({ message: "type phải là 'study_guide'" }),
  }),
  title: z.string().trim().min(1, "Tiêu đề đề cương (title) không được để trống"),
  topics: z
    .array(StudyGuideTopicSchema)
    .min(1, "Đề cương phải có ít nhất 1 chủ đề (topics)"),
});

export type QuizQuestionOption = z.infer<typeof QuizQuestionOptionSchema>;
export type QuizImportQuestion = z.infer<typeof QuizImportQuestionSchema>;
export type QuizImportPayload = z.infer<typeof QuizImportPayloadSchema>;
export type StudyGuideImportTopic = z.infer<typeof StudyGuideTopicSchema>;
export type StudyGuideImportPayload = z.infer<typeof StudyGuideImportPayloadSchema>;

export type AiImportPayload = QuizImportPayload | StudyGuideImportPayload;

export interface AiImportIssue {
  path: string;
  message: string;
}

export type SanitizeAndParseResult =
  | {
      ok: true;
      data: AiImportPayload;
      repairedLatex: boolean;
    }
  | {
      ok: false;
      errorSummary: string;
      issues: AiImportIssue[];
    };

// ============================================================================
// JSON Extraction & Smart LaTeX Escape Repairer
// ============================================================================

/**
 * LaTeX commands whose leading character (`b`, `f`, `n`, `r`, `t`) collides
 * with valid single-letter JSON escapes (`\b`, `\f`, `\n`, `\r`, `\t`).
 */
const COLLIDING_LATEX_COMMAND_REGEX =
  /^(?:begin(?![a-zA-Z])|beta(?![a-zA-Z])|bar(?![a-zA-Z])|binom(?![a-zA-Z])|boldsymbol|boxed|bullet|bmod(?![a-zA-Z])|bot(?![a-zA-Z])|big(?:[lrm]|cap|cup|oplus)?(?![a-zA-Z])|frac(?![a-zA-Z])|forall(?![a-zA-Z])|fbox|flat(?![a-zA-Z])|frown(?![a-zA-Z])|neq(?![a-zA-Z])|ne(?![a-zA-Z])|nabla(?![a-zA-Z])|notin(?![a-zA-Z])|nexists(?![a-zA-Z])|nu(?![a-zA-Z])|natural(?![a-zA-Z])|not(?![a-zA-Z])|right(?:arrow|harpoondown|harpoonup)?(?![a-zA-Z])|rangle(?![a-zA-Z])|rceil(?![a-zA-Z])|rfloor(?![a-zA-Z])|rbrace(?![a-zA-Z])|rbrack(?![a-zA-Z])|rho(?![a-zA-Z])|text(?:bf|it|rm|tt|style|color|normal)?(?![a-zA-Z])|theta(?![a-zA-Z])|times(?![a-zA-Z])|to(?![a-zA-Z])|tan(?:h)?(?![a-zA-Z])|tau(?![a-zA-Z])|tilde(?![a-zA-Z])|triangle(?:down|left|right)?(?![a-zA-Z])|top(?![a-zA-Z])|tfrac(?![a-zA-Z])|therefore(?![a-zA-Z])|tiny(?![a-zA-Z]))/;

const HEX_4_REGEX = /^[0-9a-fA-F]{4}/;

/**
 * Strips leading/trailing markdown code fences (if present) and extracts the
 * outer JSON object `{ ... }`, ignoring prose outside the object while keeping
 * nested code blocks inside JSON string literals intact.
 */
function extractOuterJsonObject(rawText: string): string | null {
  let working = rawText.trim();
  if (!working) return null;

  // Strip an outer markdown code fence like ```json ... ``` without touching
  // inner triple-backtick code blocks inside JSON string values.
  const openFenceMatch = /(?:^|\r?\n)\s*```(?:json|JSON)?\s*\r?\n?/.exec(working);
  if (openFenceMatch) {
    const afterFence = working.slice(
      openFenceMatch.index + openFenceMatch[0].length
    );
    const firstBraceAfterFence = afterFence.indexOf("{");
    if (firstBraceAfterFence !== -1) {
      working = afterFence.slice(firstBraceAfterFence);
      const closeFenceMatch = /\r?\n\s*```\s*(?:[\s\S]*)$/.exec(working);
      if (closeFenceMatch) {
        working = working.slice(0, closeFenceMatch.index).trim();
      }
    }
  }

  const firstBrace = working.indexOf("{");
  if (firstBrace === -1) return null;

  const candidate = working.slice(firstBrace);

  // Attempt balanced-brace extraction respecting JSON string literals.
  let inString = false;
  let depth = 0;
  let i = 0;

  while (i < candidate.length) {
    const ch = candidate[i];
    if (inString) {
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === '"') {
        inString = false;
      }
    } else {
      if (ch === '"') {
        inString = true;
      } else if (ch === "{") {
        depth += 1;
      } else if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          return candidate.slice(0, i + 1);
        }
      }
    }
    i += 1;
  }

  // Fallback if unescaped characters caused brace tracking to lose alignment.
  const lastBrace = candidate.lastIndexOf("}");
  if (lastBrace === -1) return null;
  return candidate.slice(0, lastBrace + 1);
}

/**
 * Repairs unescaped single backslashes inside JSON string literals (such as
 * `\frac`, `\lim`, `\int`, `\theta`, `\text`, `\begin`, `\right`, `\neq`)
 * without double-escaping valid `\\`, `\"`, `\/`, `\uXXXX`, or real `\n`/`\t`.
 */
export function repairJsonLatexEscapes(jsonText: string): {
  repairedText: string;
  repaired: boolean;
} {
  let out = "";
  let inString = false;
  let repaired = false;
  let i = 0;

  while (i < jsonText.length) {
    const ch = jsonText[i];

    if (!inString) {
      out += ch;
      if (ch === '"') {
        inString = true;
      }
      i += 1;
      continue;
    }

    // Inside a JSON string literal
    if (ch === '"') {
      out += ch;
      inString = false;
      i += 1;
      continue;
    }

    if (ch === "\n") {
      out += "\\n";
      repaired = true;
      i += 1;
      continue;
    }

    if (ch === "\r") {
      out += "\\r";
      repaired = true;
      i += 1;
      continue;
    }

    if (ch !== "\\") {
      out += ch;
      i += 1;
      continue;
    }

    // ch === "\\"
    const next = jsonText[i + 1];
    if (next === undefined) {
      out += "\\\\";
      repaired = true;
      i += 1;
      continue;
    }

    if (next === "\\" || next === '"' || next === "/") {
      out += ch + next;
      i += 2;
      continue;
    }

    if (next === "u") {
      const hexCandidate = jsonText.slice(i + 2, i + 6);
      if (HEX_4_REGEX.test(hexCandidate)) {
        out += jsonText.slice(i, i + 6);
        i += 6;
      } else {
        // e.g. \underline, \upsilon, \uparrow
        out += "\\\\";
        repaired = true;
        i += 1;
      }
      continue;
    }

    if (
      next === "b" ||
      next === "f" ||
      next === "n" ||
      next === "r" ||
      next === "t"
    ) {
      const rest = jsonText.slice(i + 1);
      if (COLLIDING_LATEX_COMMAND_REGEX.test(rest)) {
        out += "\\\\";
        repaired = true;
        i += 1;
      } else {
        out += ch + next;
        i += 2;
      }
      continue;
    }

    // Any other `\x` (e.g. \lim, \int, \sum, \sqrt, \alpha, \infty, \end, \sin)
    // is invalid in JSON, so escape the backslash.
    out += "\\\\";
    repaired = true;
    i += 1;
  }

  return { repairedText: out, repaired };
}

function formatZodIssues(error: z.ZodError): AiImportIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.join(".") : "(root)",
    message: issue.message,
  }));
}

/**
 * Strips markdown fences & surrounding prose, repairs broken LaTeX escapes
 * inside JSON strings if needed, parses JSON, and validates via strict Zod
 * schemas matching SRS 5.1 & 5.2.
 */
export function sanitizeAndParseAiJson(
  rawText: string,
  expectedType?: "quiz_batch" | "study_guide"
): SanitizeAndParseResult {
  if (typeof rawText !== "string" || rawText.trim().length === 0) {
    return {
      ok: false,
      errorSummary: "Dữ liệu JSON trống.",
      issues: [{ path: "(root)", message: "Vui lòng dán nội dung JSON do AI tạo." }],
    };
  }

  const extracted = extractOuterJsonObject(rawText);
  if (!extracted) {
    return {
      ok: false,
      errorSummary: "Không tìm thấy khối JSON hợp lệ ({ ... }).",
      issues: [
        {
          path: "(root)",
          message: "Không tìm thấy đối tượng JSON hợp lệ trong văn bản đầu vào.",
        },
      ],
    };
  }

  let parsedValue: unknown;
  let repairedLatex = false;

  const { repairedText, repaired } = repairJsonLatexEscapes(extracted);

  try {
    const initialValue = JSON.parse(extracted);
    if (repaired) {
      // Re-parse repaired version so broken LaTeX commands like \frac, \theta,
      // \begin, \right, \neq are not silently turned into \f, \t, \b, \r, \n.
      parsedValue = JSON.parse(repairedText);
      repairedLatex = true;
    } else {
      parsedValue = initialValue;
    }
  } catch (initialError) {
    if (!repaired) {
      const msg =
        initialError instanceof Error
          ? initialError.message
          : "Lỗi cú pháp JSON";
      return {
        ok: false,
        errorSummary: `JSON không hợp lệ: ${msg}`,
        issues: [{ path: "(root)", message: `Lỗi cú pháp JSON: ${msg}` }],
      };
    }

    try {
      parsedValue = JSON.parse(repairedText);
      repairedLatex = true;
    } catch (repairError) {
      const msg =
        repairError instanceof Error
          ? repairError.message
          : "Lỗi cú pháp JSON";
      return {
        ok: false,
        errorSummary: `Không thể phân tích JSON ngay cả sau khi sửa escape LaTeX: ${msg}`,
        issues: [{ path: "(root)", message: `Lỗi cú pháp JSON: ${msg}` }],
      };
    }
  }

  if (expectedType === "quiz_batch") {
    const validated = QuizImportPayloadSchema.safeParse(parsedValue);
    if (!validated.success) {
      const issues = formatZodIssues(validated.error);
      return {
        ok: false,
        errorSummary: `Dữ liệu Quiz không khớp schema (${issues.length} lỗi).`,
        issues,
      };
    }
    return { ok: true, data: validated.data, repairedLatex };
  }

  if (expectedType === "study_guide") {
    const validated = StudyGuideImportPayloadSchema.safeParse(parsedValue);
    if (!validated.success) {
      const issues = formatZodIssues(validated.error);
      return {
        ok: false,
        errorSummary: `Dữ liệu Đề cương không khớp schema (${issues.length} lỗi).`,
        issues,
      };
    }
    return { ok: true, data: validated.data, repairedLatex };
  }

  // Auto-detect by `type`
  if (
    typeof parsedValue === "object" &&
    parsedValue !== null &&
    "type" in parsedValue
  ) {
    const rawType = (parsedValue as { type?: unknown }).type;
    if (rawType === "study_guide") {
      const validated = StudyGuideImportPayloadSchema.safeParse(parsedValue);
      if (!validated.success) {
        const issues = formatZodIssues(validated.error);
        return {
          ok: false,
          errorSummary: `Dữ liệu Đề cương không khớp schema (${issues.length} lỗi).`,
          issues,
        };
      }
      return { ok: true, data: validated.data, repairedLatex };
    }
    if (rawType === "quiz_batch") {
      const validated = QuizImportPayloadSchema.safeParse(parsedValue);
      if (!validated.success) {
        const issues = formatZodIssues(validated.error);
        return {
          ok: false,
          errorSummary: `Dữ liệu Quiz không khớp schema (${issues.length} lỗi).`,
          issues,
        };
      }
      return { ok: true, data: validated.data, repairedLatex };
    }
  }

  return {
    ok: false,
    errorSummary: "Trường 'type' phải là 'quiz_batch' hoặc 'study_guide'.",
    issues: [
      {
        path: "type",
        message: "Trường 'type' phải là 'quiz_batch' hoặc 'study_guide'.",
      },
    ],
  };
}

// ============================================================================
// 5.3. Smart Prompt Generator (SRS 5.3)
// ============================================================================

function formatDifficultyInstruction(
  difficulty?: Difficulty | "mixed"
): string {
  switch (difficulty) {
    case "easy":
      return "Độ khó: Cơ bản (easy) — kiểm tra kiến thức giải phẫu, sinh lý nền tảng, định nghĩa và ngưỡng chỉ số bình thường.";
    case "medium":
      return "Độ khó: Trung bình (medium) — vận dụng quy trình chăm sóc điều dưỡng, nhận định triệu chứng và tính liều/tốc độ truyền.";
    case "hard":
      return "Độ khó: Nâng cao (hard) — phân tích ca lâm sàng (clinical case), xử trí biến chứng, chống chỉ định dược lý và ưu tiên cấp cứu.";
    default:
      return "Độ khó: Phân bổ hỗn hợp (mixed) gồm các mức easy, medium, hard hợp lý.";
  }
}

/**
 * Generates a strict Vietnamese Nursing / Medical Master Prompt matching SRS 5.3 for Mode 1 & Mode 2.
 */
export type QuestionFormatOption = "mixed" | "mcq_only" | "open_ended_only";
export type AiWorkflowMode = "from_material" | "digitize_handout";
export type HandoutAnswerMode = "has_answers" | "solve_missing";
export type PromptExportFormat = "json" | "csv";

export function normalizeQuestionPromptKey(promptMd: string): string {
  return promptMd
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function deduplicateQuizQuestions(
  existing: QuizImportQuestion[],
  incoming: QuizImportQuestion[]
): {
  merged: QuizImportQuestion[];
  addedCount: number;
  skippedCount: number;
} {
  const seen = new Set<string>();
  const merged: QuizImportQuestion[] = [];
  for (const item of existing) {
    const key = normalizeQuestionPromptKey(item.prompt_md);
    if (key) seen.add(key);
    merged.push(item);
  }

  let addedCount = 0;
  let skippedCount = 0;
  for (const item of incoming) {
    const key = normalizeQuestionPromptKey(item.prompt_md);
    if (key && seen.has(key)) {
      skippedCount += 1;
      continue;
    }
    if (key) seen.add(key);
    merged.push(item);
    addedCount += 1;
  }

  return { merged, addedCount, skippedCount };
}

export function buildSmartPrompt(options: {
  courseName: string;
  chapterTitle?: string;
  outputType: "quiz_batch" | "study_guide";
  count?: number;
  difficulty?: Difficulty | "mixed";
  extraNotes?: string;
  questionFormat?: QuestionFormatOption;
  workflow?: AiWorkflowMode;
  answerMode?: HandoutAnswerMode;
  exportFormat?: PromptExportFormat;
  extractAll?: boolean;
  autoSplitChapters?: boolean;
  avoidPrompts?: string[];
}): string {
  const courseName = options.courseName.trim();
  const workflow: AiWorkflowMode = options.workflow ?? "from_material";
  const answerMode: HandoutAnswerMode = options.answerMode ?? "solve_missing";
  const exportFormat: PromptExportFormat = options.exportFormat ?? "json";
  const extractAll = Boolean(options.extractAll);
  const autoSplitChapters = Boolean(options.autoSplitChapters);
  const avoidPrompts = (options.avoidPrompts ?? [])
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 80);

  const chapterLine = options.chapterTitle?.trim()
    ? `- Chương / Chủ đề trọng tâm: ${options.chapterTitle.trim()}\n`
    : autoSplitChapters
      ? "- Phân loại chương/chủ đề: TỰ ĐỘNG điền tên chương/chủ đề tương ứng vào trường `chapter_title` cho từng câu dựa trên tiêu đề trong tài liệu.\n"
      : "";
  const extraNotesBlock = options.extraNotes?.trim()
    ? `\nNGỮ CẢNH / YÊU CẦU BỔ SUNG TỪ SINH VIÊN:\n"""\n${options.extraNotes.trim()}\n"""\n`
    : "";
  const avoidBlock =
    avoidPrompts.length > 0
      ? `\nTRÁNH LẶP LẠI CÁC CÂU ĐÃ CÓ SAU ĐÂY (không tạo lại nội dung trùng ý):\n${avoidPrompts
          .map((p, idx) => `${idx + 1}. ${p.slice(0, 120)}`)
          .join("\n")}\n`
      : "";

  const missionLine =
    workflow === "digitize_handout"
      ? answerMode === "has_answers"
        ? "NHIỆM VỤ (OCR & SỐ HÓA ĐỀ CƯƠNG CÓ ĐÁP ÁN): Đọc/OCR chính xác từng câu hỏi, các phương án và đáp án ĐÃ CÓ trong ảnh chụp/file đề cương đính kèm. Giữ nguyên nội dung gốc, KHÔNG bịa thêm câu hỏi mới ngoài tài liệu."
        : "NHIỆM VỤ (OCR & GIẢI ĐÁP ÁN ĐỀ CƯƠNG): Đọc/OCR chính xác từng câu hỏi và các phương án từ ảnh chụp/file đề cương đính kèm. Với những câu CHƯA có đáp án hoặc thiếu giải thích, hãy tra cứu/phân tích kiến thức chuẩn y khoa - giáo trình để ĐIỀN đáp án đúng (`correct_option_ids`) và giải thích ngắn gọn, rõ ràng (`explanation_md`)."
      : "NHIỆM VỤ: Dựa CHÍNH XÁC vào tài liệu PDF/ghi chú đính kèm, tuyệt đối KHÔNG bịa đặt kiến thức ngoài giáo trình để tạo ngân hàng câu hỏi ôn tập cho sinh viên.";

  const commonHeader = [
    "Bạn là Giảng viên Điều dưỡng / Y khoa Việt Nam giàu kinh nghiệm lâm sàng và biên soạn đề thi đại học.",
    missionLine,
    workflow === "from_material"
      ? "TRỌNG TÂM CHUYÊN MÔN: Bao quát đầy đủ các ý chính, tình huống lâm sàng (nếu có), cơ chế, số liệu/liều lượng, chống chỉ định và quy trình thực hành."
      : "ĐỘ CHÍNH XÁC OCR: Kiểm tra kỹ dấu tiếng Việt, số liệu, đơn vị, công thức và ký hiệu viết tay/in mờ trước khi xuất kết quả.",
    "",
    "THÔNG TIN MÔN HỌC:",
    `- Môn học: ${courseName}`,
    chapterLine.trimEnd(),
  ]
    .filter(Boolean)
    .join("\n");

  const latexAndJsonRules = [
    "QUY TẮC BẮT BUỘC VỀ ĐỊNH DẠNG:",
    "1. CHỈ sử dụng LaTeX (`$...$` cho inline, `$$...$$` cho công thức đứng riêng dòng) khi nội dung thực sự có công thức tính toán (như tốc độ truyền dịch, liều thuốc theo kg, huyết áp trung bình MAP, độ thanh thải); KHÔNG ép buộc chèn công thức toán học vào câu hỏi lý thuyết thuần túy.",
    "2. Nếu có dùng LaTeX bên trong JSON, mọi dấu gạch chéo ngược `\\` PHẢI được escape thành 2 dấu `\\\\` (ví dụ: `\\\\frac{V \\\\times 20}{t \\\\times 60}`, `\\\\text{giọt/phút}`).",
    "3. CHỈ trả về DUY NHẤT 1 khối JSON thuần (hoặc 1 khối code ```json ... ```), tuyệt đối KHÔNG kèm lời chào, giải thích hay bình luận nào bên ngoài khối JSON.",
  ].join("\n");

  if (options.outputType === "study_guide") {
    const topicCount = options.count && options.count > 0 ? options.count : 5;
    const schemaExample = JSON.stringify(
      {
        version: "1.0",
        type: "study_guide",
        title: options.chapterTitle?.trim()
          ? `Đề cương ${options.chapterTitle.trim()} - ${courseName}`
          : `Đề cương ôn tập ${courseName}`,
        topics: [
          {
            topic: "Quy trình truyền dịch tĩnh mạch an toàn & tính tốc độ truyền",
            summary_md:
              "Kiểm tra 5 đúng, sát khuẩn vị trí tiêm truyền, theo dõi phản vệ và biến chứng phù phổi cấp, thoát mạch.",
            key_formulas: [
              "$$\\text{Tốc độ truyền (giọt/phút)} = \\frac{V \\times 20}{t \\times 60}$$",
            ],
            common_traps:
              "Nhầm hệ số dây truyền (20 giọt/mL với dây thường, 60 giọt/mL với dây vi giọt nhi khoa) hoặc quên đổi giờ sang phút.",
          },
        ],
      },
      null,
      2
    );

    return [
      commonHeader,
      `- Loại đầu ra: Đề cương ôn luyện có cấu trúc (khoảng ${topicCount} chủ đề trọng tâm). Nếu chủ đề không có công thức tính toán, có thể để mảng \`key_formulas: []\`.`,
      extraNotesBlock,
      latexAndJsonRules,
      "",
      "CẤU TRÚC JSON BẮT BUỘC (khớp chính xác các tên trường):",
      "```json",
      schemaExample,
      "```",
    ]
      .filter((line) => line !== undefined && line !== null)
      .join("\n");
  }

  const questionCount = options.count && options.count > 0 ? options.count : 10;
  const difficultyInstruction = formatDifficultyInstruction(options.difficulty);
  const questionFormat: QuestionFormatOption = options.questionFormat ?? "mixed";

  const countPhrase =
    workflow === "digitize_handout" && extractAll
      ? "TOÀN BỘ câu hỏi có trong tài liệu/ảnh (không bỏ sót, không tự cắt ngắn ở 10–20 câu)"
      : `Bộ ${questionCount} câu`;

  const formatInstruction =
    workflow === "digitize_handout"
      ? `- Số lượng & loại đầu ra: Trích xuất ${countPhrase}. Nhận diện đúng \`question_type\` từng câu ('single_choice', 'multi_choice', 'true_false', hoặc 'open_ended' cho tự luận).`
      : questionFormat === "open_ended_only"
        ? `- Loại đầu ra: ${countPhrase} TỰ LUẬN ('open_ended' — bắt buộc tất cả đều là 'open_ended', KHÔNG tạo câu trắc nghiệm).`
        : questionFormat === "mcq_only"
          ? `- Loại đầu ra: ${countPhrase} TRẮC NGHIỆM ('single_choice', 'multi_choice', 'true_false' — chỉ trắc nghiệm, không tạo câu tự luận).`
          : `- Loại đầu ra: ${countPhrase} hỏi đa dạng ('single_choice', 'multi_choice', 'true_false' và khoảng 15–25% câu TỰ LUẬN 'open_ended' kèm barêm chấm điểm).`;

  if (exportFormat === "csv") {
    const csvRules = [
      "QUY TẮC BẮT BUỘC VỀ ĐỊNH DẠNG CSV (RFC-4180 — rất gọn, phù hợp tạo đề dài hàng trăm câu):",
      "1. CHỈ trả về DUY NHẤT 1 khối code ```csv ... ``` (không thêm lời chào hay giải thích bên ngoài).",
      "2. Dòng 1 bắt buộc là đúng tiêu đề cột sau:",
      "   `chapter_title,question_type,difficulty,prompt_md,option_a,option_b,option_c,option_d,correct_option_ids,explanation_md,source_page`",
      "3. Bọc giá trị trong dấu ngoặc kép `\"...\"` bất cứ khi nào ô có dấu phẩy `,`, ngoặc kép `\"` (nhân đôi thành `\"\"`), hoặc xuống dòng.",
      "4. `question_type`: `single_choice` | `multi_choice` | `true_false` | `open_ended`.",
      "5. `difficulty`: `easy` | `medium` | `hard`.",
      "6. `correct_option_ids`: ghi `A` (1 đáp án) hoặc `A,C` (nhiều đáp án); với `open_ended` để trống `option_a..d` và `correct_option_ids`, ghi barêm đáp án trong `explanation_md`.",
      "7. Nếu `chapter_title` chưa xác định hoặc theo chương đã chọn, có thể để trống hoặc ghi đúng tên chương/chủ đề.",
      "",
      "MẪU CSV CHUẨN:",
      "```csv",
      "chapter_title,question_type,difficulty,prompt_md,option_a,option_b,option_c,option_d,correct_option_ids,explanation_md,source_page",
      'Chương 1: Đại cương,single_choice,medium,"Tốc độ truyền 500 mL NaCl 0,9% trong 4 giờ (dây 20 giọt/mL) là:",21 giọt/phút,42 giọt/phút,60 giọt/phút,84 giọt/phút,B,"Áp dụng (500 x 20) / (4 x 60) ≈ 42 giọt/phút.",Trang 18',
      'Chương 2: Quy trình,open_ended,hard,"Nêu 3 nguyên tắc ưu tiên khi theo dõi người bệnh sau tiêm truyền.",,,,,""Barêm: (1) Theo dõi sinh hiệu; (2) Quan sát dấu hiệu phản vệ; (3) Kiểm tra vị trí tiêm tránh thoát mạch."",Trang 25',
      "```",
    ].join("\n");

    return [
      commonHeader,
      formatInstruction,
      `- ${difficultyInstruction}`,
      extraNotesBlock,
      avoidBlock,
      csvRules.replace('""Barêm:', '"Barêm:').replace('."",Trang 25', '.",Trang 25'),
    ]
      .filter((line) => line !== undefined && line !== null)
      .join("\n");
  }

  const quizSchemaExample = JSON.stringify(
    {
      version: "1.0",
      type: "quiz_batch",
      questions: [
        ...(questionFormat === "open_ended_only"
          ? []
          : [
              {
                ...(autoSplitChapters
                  ? { chapter_title: "Chương 1: Đại cương" }
                  : {}),
                question_type: "single_choice",
                difficulty: "medium",
                prompt_md:
                  "Bệnh nhân được chỉ định truyền tĩnh mạch $500\\text{ mL}$ NaCl $0.9\\%$ trong $4$ giờ bằng dây truyền thường ($20$ giọt/mL). Tốc độ truyền đúng là bao nhiêu?",
                options: [
                  { id: "A", text_md: "21 giọt/phút" },
                  { id: "B", text_md: "42 giọt/phút" },
                  { id: "C", text_md: "60 giọt/phút" },
                  { id: "D", text_md: "84 giọt/phút" },
                ],
                correct_option_ids: ["B"],
                explanation_md:
                  "Áp dụng công thức $\\frac{500 \\times 20}{4 \\times 60} \\approx 41.7 \\approx 42$ giọt/phút.",
                source_page: "Trang 18",
              },
            ]),
        ...(questionFormat === "mcq_only"
          ? []
          : [
              {
                ...(autoSplitChapters
                  ? { chapter_title: "Chương 2: Xử trí lâm sàng" }
                  : {}),
                question_type: "open_ended",
                difficulty: "hard",
                prompt_md:
                  "Tình huống / Tự luận: Hãy trình bày 3 ý trọng tâm hoặc các bước xử trí ưu tiên dựa trên tài liệu đã cung cấp.",
                options: [],
                correct_option_ids: [],
                explanation_md:
                  "Barêm đáp án chi tiết: (1) Ý chính thứ nhất; (2) Ý chính thứ hai; (3) Ý chính thứ ba kèm giải thích cơ chế.",
                source_page: "Trang 25",
              },
            ]),
      ],
    },
    null,
    2
  );

  return [
    commonHeader,
    formatInstruction,
    `- ${difficultyInstruction}`,
    "- Với 'single_choice' và 'true_false', mảng `correct_option_ids` phải có ĐÚNG 1 phần tử; với 'multi_choice', có thể có từ 1 trở lên và mọi id trong `correct_option_ids` phải khớp với `options[].id`.",
    "- Với 'open_ended' (tự luận / ca lâm sàng), bắt buộc để `options: []`, `correct_option_ids: []` và ghi barêm đáp án chi tiết, rõ ý chấm điểm trong `explanation_md`.",
    "- Ghi rõ `source_page` (ví dụ: `Trang 12`) nếu xác định được số trang trong tài liệu.",
    autoSplitChapters
      ? "- Bắt buộc điền `chapter_title` ngắn gọn cho từng câu hỏi theo tên chương/chủ đề trong tài liệu."
      : "",
    extraNotesBlock,
    avoidBlock,
    latexAndJsonRules,
    "",
    "CẤU TRÚC JSON BẮT BUỘC (khớp chính xác các tên trường):",
    "```json",
    quizSchemaExample,
    "```",
  ]
    .filter((line) => line !== undefined && line !== null && line !== "")
    .join("\n");
}

function stripDiacriticsLower(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();
}

/**
 * Normalizes a Vietnamese chapter title for fuzzy matching against existing course chapters
 * (ignores diacritics, casing, punctuation, and leading "Chương/Bài/Phần/Ghi chú/Mục" prefixes).
 */
export function normalizeChapterMatchKey(title: string): string {
  return stripDiacriticsLower(title)
    .trim()
    .replace(/^(?:chuong|bai|phan|ghi\s*chu|muc|ch\.?)\s*\d*\s*[:.\-–—]?\s*/i, "")
    .replace(/[:.\-–—]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Finds an existing chapter whose title matches `rawTitle` (exact normalized first, then stripped prefix).
 */
export function matchExistingChapterByTitle<T extends { id: string; title: string }>(
  rawTitle: string | null | undefined,
  chapters: T[]
): T | null {
  const clean = (rawTitle ?? "").trim();
  if (!clean) return null;

  const exactLower = clean.toLowerCase();
  const exactHit = chapters.find((ch) => ch.title.trim().toLowerCase() === exactLower);
  if (exactHit) return exactHit;

  const exactAscii = stripDiacriticsLower(clean).replace(/\s+/g, " ").trim();
  const asciiHit = chapters.find(
    (ch) => stripDiacriticsLower(ch.title).replace(/\s+/g, " ").trim() === exactAscii
  );
  if (asciiHit) return asciiHit;

  const targetKey = normalizeChapterMatchKey(clean);
  if (!targetKey) return null;
  return (
    chapters.find((ch) => normalizeChapterMatchKey(ch.title) === targetKey) ?? null
  );
}
