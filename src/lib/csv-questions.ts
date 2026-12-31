import {
  QuizImportQuestionSchema,
  sanitizeAndParseAiJson,
  type QuizImportQuestion,
} from "@/lib/schemas/ai-import";

const CSV_BOM = "\uFEFF";

const CSV_HEADERS = [
  "chapter_title",
  "question_type",
  "difficulty",
  "prompt_md",
  "option_a",
  "option_b",
  "option_c",
  "option_d",
  "correct_option_ids",
  "explanation_md",
  "source_page",
] as const;

const REQUIRED_CSV_HEADERS = [
  "question_type",
  "difficulty",
  "prompt_md",
] as const;

export function stripMarkdownCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:csv|json|tsv|text)?\s*\r?\n([\s\S]*?)\r?\n?```$/i.exec(
    trimmed
  );
  if (fenced?.[1] !== undefined) {
    return fenced[1].trim();
  }
  return trimmed;
}

function normalizeQuestionTypeAlias(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (lower === "mcq" || lower === "trac_nghiem" || lower === "single") {
    return "single_choice";
  }
  if (lower === "multiple" || lower === "multi" || lower === "multiple_choice") {
    return "multi_choice";
  }
  if (lower === "tf" || lower === "dung_sai" || lower === "true/false") {
    return "true_false";
  }
  if (lower === "essay" || lower === "tu_luan" || lower === "short_answer") {
    return "open_ended";
  }
  return lower;
}

export interface CsvParseError {
  row: number;
  message: string;
}

export type ParseQuestionsCsvResult =
  | { ok: true; questions: QuizImportQuestion[] }
  | { ok: false; errors: CsvParseError[] };

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Generates an Excel-friendly UTF-8 BOM CSV template matching StudyOS Question
 * Bank columns with Vietnamese Nursing sample rows (including open_ended).
 */
export function generateQuestionCsvTemplate(): string {
  const sampleRows: string[][] = [
    [
      "Chương 1: Truyền dịch",
      "single_choice",
      "medium",
      "Bệnh nhân được chỉ định truyền tĩnh mạch $500\\text{ mL}$ NaCl $0.9\\%$ trong $4$ giờ bằng dây truyền thường ($20$ giọt/mL). Tốc độ truyền đúng là:",
      "21 giọt/phút",
      "42 giọt/phút",
      "60 giọt/phút",
      "84 giọt/phút",
      "B",
      "Áp dụng công thức $\\text{Tốc độ truyền} = \\frac{V \\times 20}{t \\times 60} = \\frac{500 \\times 20}{4 \\times 60} \\approx 42$ giọt/phút.",
      "Trang 18",
    ],
    [
      "Chương 2: Thực hiện thuốc",
      "multi_choice",
      "hard",
      'Chọn các nguyên tắc "5 đúng" khi thực hiện thuốc cho người bệnh (chú ý dấu "," trong câu):',
      "Đúng người bệnh",
      "Đúng thuốc",
      "Đúng liều dùng & đường dùng",
      "Đúng thời gian (không cần kiểm tra hạn dùng)",
      "A,B,C",
      "Nguyên tắc 5 đúng gồm: Đúng người bệnh, Đúng thuốc, Đúng liều, Đúng đường dùng, Đúng thời gian (luôn kiểm tra hạn dùng và chất lượng thuốc).",
      "Trang 24",
    ],
    [
      "Chương 3: Xử trí lâm sàng",
      "open_ended",
      "hard",
      "Tình huống lâm sàng: Bệnh nhân nam 60 tuổi sốt $39.2^\\circ\\text{C}$, mạch $112$ lần/phút, HA $95/60\\text{ mmHg}$, SpO2 $93\\%$. Hãy nêu các nhận định điều dưỡng ưu tiên và can thiệp ban đầu.",
      "",
      "",
      "",
      "",
      "",
      "Barêm đáp án: (1) Nhận định nguy cơ sốc nhiễm khuẩn/thiếu dịch và suy hô hấp nhẹ; (2) Cho nằm đầu cao $30^\\circ$, thở oxy theo y lệnh nếu SpO2 < 94%, theo dõi sinh hiệu 15-30 phút/lần; (3) Báo bác sĩ xin y lệnh cấy máu, truyền dịch và dùng hạ sốt/kháng sinh sớm.",
      "Trang 32",
    ],
  ];

  const lines = [
    CSV_HEADERS.join(","),
    ...sampleRows.map((row) => row.map(escapeCsvCell).join(",")),
  ];

  return `${CSV_BOM}${lines.join("\r\n")}\r\n`;
}

interface ParsedCsvRecord {
  rowNumber: number;
  cells: string[];
}

/**
 * RFC-4180 compliant CSV tokenizer supporting quoted fields, escaped quotes
 * (`""`), commas inside quotes, and embedded `\r\n` / `\n` newlines.
 */
function parseRfc4180Csv(text: string): {
  records: ParsedCsvRecord[];
  syntaxErrors: CsvParseError[];
} {
  const cleanText = text.startsWith(CSV_BOM) ? text.slice(1) : text;
  const records: ParsedCsvRecord[] = [];
  const syntaxErrors: CsvParseError[] = [];

  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;
  let fieldStart = true;
  let currentLine = 1;
  let recordStartRow = 1;
  let i = 0;

  while (i < cleanText.length) {
    const ch = cleanText[i];

    if (inQuotes) {
      if (ch === '"') {
        if (cleanText[i + 1] === '"') {
          currentCell += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }

      if (ch === "\r") {
        currentCell += cleanText[i + 1] === "\n" ? "\n" : "\n";
        currentLine += 1;
        i += cleanText[i + 1] === "\n" ? 2 : 1;
        continue;
      }

      if (ch === "\n") {
        currentCell += "\n";
        currentLine += 1;
        i += 1;
        continue;
      }

      currentCell += ch;
      i += 1;
      continue;
    }

    // Outside quotes
    if (fieldStart && ch === '"') {
      inQuotes = true;
      fieldStart = false;
      i += 1;
      continue;
    }

    if (ch === ",") {
      currentRow.push(currentCell);
      currentCell = "";
      fieldStart = true;
      i += 1;
      continue;
    }

    if (ch === "\r" || ch === "\n") {
      currentRow.push(currentCell);
      const isBlankRow =
        currentRow.length === 1 && currentRow[0].trim().length === 0;
      if (!isBlankRow) {
        records.push({ rowNumber: recordStartRow, cells: currentRow });
      }
      currentRow = [];
      currentCell = "";
      fieldStart = true;
      currentLine += 1;
      recordStartRow = currentLine;
      i += ch === "\r" && cleanText[i + 1] === "\n" ? 2 : 1;
      continue;
    }

    currentCell += ch;
    fieldStart = false;
    i += 1;
  }

  if (inQuotes) {
    syntaxErrors.push({
      row: recordStartRow,
      message: "Dấu ngoặc kép (\") không được đóng đúng quy chuẩn CSV RFC-4180.",
    });
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    const isBlankRow =
      currentRow.length === 1 && currentRow[0].trim().length === 0;
    if (!isBlankRow) {
      records.push({ rowNumber: recordStartRow, cells: currentRow });
    }
  }

  return { records, syntaxErrors };
}

/**
 * Parses and validates CSV text into `QuizImportQuestion[]` using
 * `QuizImportQuestionSchema`.
 */
export function parseQuestionsCsv(csvText: string): ParseQuestionsCsvResult {
  if (typeof csvText !== "string" || csvText.trim().length === 0) {
    return {
      ok: false,
      errors: [{ row: 1, message: "Nội dung CSV trống." }],
    };
  }

  const cleaned = stripMarkdownCodeFences(csvText);
  const { records, syntaxErrors } = parseRfc4180Csv(cleaned);
  if (syntaxErrors.length > 0) {
    return { ok: false, errors: syntaxErrors };
  }

  if (records.length === 0) {
    return {
      ok: false,
      errors: [{ row: 1, message: "Không tìm thấy dòng tiêu đề CSV." }],
    };
  }

  const headerRecord = records[0];
  const headerIndex = new Map<string, number>();
  headerRecord.cells.forEach((rawHeader, idx) => {
    const normalized = rawHeader.trim().toLowerCase();
    if (normalized) {
      headerIndex.set(normalized, idx);
    }
  });

  const missingHeaders = REQUIRED_CSV_HEADERS.filter(
    (col) => !headerIndex.has(col)
  );
  if (missingHeaders.length > 0) {
    return {
      ok: false,
      errors: [
        {
          row: headerRecord.rowNumber,
          message: `Thiếu cột bắt buộc trong tiêu đề CSV: ${missingHeaders.join(", ")}`,
        },
      ],
    };
  }

  const dataRecords = records.slice(1);
  if (dataRecords.length === 0) {
    return {
      ok: false,
      errors: [
        {
          row: 1,
          message: "File CSV chưa có dòng dữ liệu câu hỏi nào.",
        },
      ],
    };
  }

  const getCell = (cells: string[], col: string): string => {
    const idx = headerIndex.get(col);
    if (idx === undefined) return "";
    return (cells[idx] ?? "").trim();
  };

  const questions: QuizImportQuestion[] = [];
  const errors: CsvParseError[] = [];

  for (const record of dataRecords) {
    const chapterTitleRaw =
      getCell(record.cells, "chapter_title") ||
      getCell(record.cells, "topic") ||
      getCell(record.cells, "chuong") ||
      getCell(record.cells, "chương");
    const questionType = normalizeQuestionTypeAlias(
      getCell(record.cells, "question_type")
    );
    const difficulty = (getCell(record.cells, "difficulty") || "medium").toLowerCase();
    const promptMd = getCell(record.cells, "prompt_md");
    const optionA = getCell(record.cells, "option_a");
    const optionB = getCell(record.cells, "option_b");
    const optionC = getCell(record.cells, "option_c");
    const optionD = getCell(record.cells, "option_d");
    const optionE = getCell(record.cells, "option_e");
    const optionF = getCell(record.cells, "option_f");
    const correctRaw = getCell(record.cells, "correct_option_ids");
    const explanationRaw = getCell(record.cells, "explanation_md");
    const sourcePageRaw = getCell(record.cells, "source_page");

    const isOpenEnded = questionType === "open_ended";
    const options: Array<{ id: string; text_md: string }> = [];
    if (!isOpenEnded) {
      if (optionA) options.push({ id: "A", text_md: optionA });
      if (optionB) options.push({ id: "B", text_md: optionB });
      if (optionC) options.push({ id: "C", text_md: optionC });
      if (optionD) options.push({ id: "D", text_md: optionD });
      if (optionE) options.push({ id: "E", text_md: optionE });
      if (optionF) options.push({ id: "F", text_md: optionF });
    }

    const correctOptionIds = isOpenEnded
      ? []
      : correctRaw
          .split(/[,;|]+/)
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean);

    const candidate = {
      chapter_title: chapterTitleRaw.length > 0 ? chapterTitleRaw : null,
      question_type: questionType,
      difficulty,
      prompt_md: promptMd,
      options,
      correct_option_ids: correctOptionIds,
      explanation_md: explanationRaw.length > 0 ? explanationRaw : null,
      source_page: sourcePageRaw.length > 0 ? sourcePageRaw : null,
    };

    const validated = QuizImportQuestionSchema.safeParse(candidate);
    if (!validated.success) {
      for (const issue of validated.error.issues) {
        const pathLabel =
          issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
        errors.push({
          row: record.rowNumber,
          message: `${pathLabel}${issue.message}`,
        });
      }
      continue;
    }

    questions.push(validated.data);
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, questions };
}

export type ParseFlexibleQuestionsResult =
  | {
      ok: true;
      format: "json" | "csv";
      questions: QuizImportQuestion[];
      repairedLatex?: boolean;
    }
  | {
      ok: false;
      errorSummary: string;
      issues: Array<{ path: string; message: string }>;
    };

/**
 * Auto-detects JSON or CSV (including ```json / ```csv Markdown code fences)
 * and parses into validated `QuizImportQuestion[]`.
 */
export function parseFlexibleQuestionsInput(
  rawText: string
): ParseFlexibleQuestionsResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      ok: false,
      errorSummary: "Nội dung dán vào đang trống.",
      issues: [{ path: "input", message: "Hãy dán kết quả JSON hoặc CSV từ AI." }],
    };
  }

  const stripped = stripMarkdownCodeFences(trimmed);
  const looksLikeJson =
    stripped.startsWith("{") ||
    stripped.startsWith("[") ||
    /^```json/i.test(trimmed);

  if (looksLikeJson) {
    const jsonCandidate =
      stripped.startsWith("[")
        ? `{"version":"1.0","type":"quiz_batch","questions":${stripped}}`
        : stripped;
    const parsedJson = sanitizeAndParseAiJson(jsonCandidate, "quiz_batch");
    if (parsedJson.ok && parsedJson.data.type === "quiz_batch") {
      return {
        ok: true,
        format: "json",
        questions: parsedJson.data.questions,
        repairedLatex: parsedJson.repairedLatex,
      };
    }
    if (!parsedJson.ok) {
      return {
        ok: false,
        errorSummary: parsedJson.errorSummary,
        issues: parsedJson.issues,
      };
    }
  }

  const parsedCsv = parseQuestionsCsv(stripped);
  if (parsedCsv.ok) {
    return {
      ok: true,
      format: "csv",
      questions: parsedCsv.questions,
    };
  }

  return {
    ok: false,
    errorSummary: `CSV chưa hợp lệ (${parsedCsv.errors.length} lỗi).`,
    issues: parsedCsv.errors.slice(0, 20).map((err) => ({
      path: `Dòng ${err.row}`,
      message: err.message,
    })),
  };
}
