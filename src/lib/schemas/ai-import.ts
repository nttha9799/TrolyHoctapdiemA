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

export function buildSmartPrompt(options: {
  courseName: string;
  chapterTitle?: string;
  outputType: "quiz_batch" | "study_guide";
  count?: number;
  difficulty?: Difficulty | "mixed";
  extraNotes?: string;
  questionFormat?: QuestionFormatOption;
}): string {
  const courseName = options.courseName.trim();
  const chapterLine = options.chapterTitle?.trim()
    ? `- Chương / Chủ đề trọng tâm: ${options.chapterTitle.trim()}\n`
    : "";
  const extraNotesBlock = options.extraNotes?.trim()
    ? `\nNGỮ CẢNH / GHI CHÚ BỔ SUNG TỪ SINH VIÊN:\n"""\n${options.extraNotes.trim()}\n"""\n`
    : "";

  const commonHeader = [
    "Bạn là Giảng viên Điều dưỡng / Y khoa Việt Nam giàu kinh nghiệm lâm sàng và sư phạm.",
    "NHIỆM VỤ: Dựa CHÍNH XÁC vào tài liệu PDF/ghi chú đính kèm, tuyệt đối KHÔNG bịa đặt kiến thức ngoài giáo trình để tạo học liệu ôn tập cho sinh viên Điều dưỡng.",
    "TRỌNG TÂM CHUYÊN MÔN: Ưu tiên tình huống lâm sàng (clinical case), giải phẫu - sinh lý, dược lý (liều dùng, chống chỉ định, theo dõi tác dụng phụ) và quy trình kỹ thuật điều dưỡng / OSCE.",
    "",
    "THÔNG TIN MÔN HỌC:",
    `- Môn học: ${courseName}`,
    chapterLine.trimEnd(),
  ]
    .filter(Boolean)
    .join("\n");

  const latexAndJsonRules = [
    "QUY TẮC BẮT BUỘC VỀ ĐỊNH DẠNG:",
    "1. CHỈ sử dụng LaTeX (`$...$` cho inline, `$$...$$` cho công thức đứng riêng dòng) khi nội dung thực sự có công thức tính toán y khoa (như tốc độ truyền dịch, liều thuốc theo kg, huyết áp trung bình MAP, độ thanh thải); KHÔNG ép buộc chèn công thức toán học vào câu hỏi lý thuyết hoặc tình huống lâm sàng thuần túy.",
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

  const formatInstruction =
    questionFormat === "open_ended_only"
      ? `- Loại đầu ra: Bộ ${questionCount} câu TỰ LUẬN ('open_ended' — bắt buộc tất cả ${questionCount} câu đều là 'open_ended', KHÔNG tạo câu trắc nghiệm).`
      : questionFormat === "mcq_only"
        ? `- Loại đầu ra: Bộ ${questionCount} câu TRẮC NGHIỆM ('single_choice', 'multi_choice', 'true_false' — chỉ trắc nghiệm, không tạo câu tự luận).`
        : `- Loại đầu ra: Bộ ${questionCount} câu hỏi đa dạng ('single_choice', 'multi_choice', 'true_false' và ít nhất 20–30% câu TỰ LUẬN 'open_ended' kèm barêm chấm điểm).`;

  const quizSchemaExample = JSON.stringify(
    {
      version: "1.0",
      type: "quiz_batch",
      questions: [
        ...(questionFormat === "open_ended_only"
          ? []
          : [
              {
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
    extraNotesBlock,
    latexAndJsonRules,
    "",
    "CẤU TRÚC JSON BẮT BUỘC (khớp chính xác các tên trường):",
    "```json",
    quizSchemaExample,
    "```",
  ]
    .filter((line) => line !== undefined && line !== null)
    .join("\n");
}
