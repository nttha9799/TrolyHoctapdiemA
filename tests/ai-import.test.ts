import { beforeEach, describe, expect, it } from "vitest";
import {
  generateQuestionCsvTemplate,
  parseQuestionsCsv,
} from "@/lib/csv-questions";
import {
  createDemoRepository,
  resetDemoData,
} from "@/lib/data/demo-repository";
import {
  buildSmartPrompt,
  QuizImportPayloadSchema,
  sanitizeAndParseAiJson,
  StudyGuideImportPayloadSchema,
} from "@/lib/schemas/ai-import";

describe("Phase 5: AI Import Schemas, LaTeX Repair & Smart Prompt", () => {
  it("validates a valid QuizImportPayload matching SRS 5.1", () => {
    const raw = JSON.stringify({
      version: "1.0",
      type: "quiz_batch",
      questions: [
        {
          question_type: "single_choice",
          difficulty: "medium",
          prompt_md: "Tính giới hạn $\\lim_{x \\to 0} \\frac{\\sin x}{x}$:",
          options: [
            { id: "A", text_md: "$0$" },
            { id: "B", text_md: "$1$" },
            { id: "C", text_md: "$\\infty$" },
            { id: "D", text_md: "Không tồn tại" },
          ],
          correct_option_ids: ["B"],
          explanation_md:
            "Áp dụng quy tắc L'Hôpital: $\\lim_{x \\to 0} \\frac{\\cos x}{1} = 1$.",
          source_page: "Trang 18",
        },
        {
          question_type: "multi_choice",
          difficulty: "hard",
          prompt_md: "Chọn các khẳng định đúng về $e^x$:",
          options: [
            { id: "A", text_md: "$(e^x)' = e^x$" },
            { id: "B", text_md: "$e^0 = 1$" },
            { id: "C", text_md: "$e^x < 0$" },
          ],
          correct_option_ids: ["A", "B"],
        },
      ],
    });

    const result = sanitizeAndParseAiJson(raw, "quiz_batch");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.repairedLatex).toBe(false);
      expect(result.data.type).toBe("quiz_batch");
      if (result.data.type === "quiz_batch") {
        expect(result.data.questions).toHaveLength(2);
        expect(result.data.questions[0].correct_option_ids).toEqual(["B"]);
      }
    }
    expect(QuizImportPayloadSchema.safeParse(JSON.parse(raw)).success).toBe(true);
  });

  it("validates a valid StudyGuideImportPayload matching SRS 5.2", () => {
    const raw = JSON.stringify({
      version: "1.0",
      type: "study_guide",
      title: "Đề cương Chương 2: Đạo hàm và Vi phân",
      topics: [
        {
          topic: "Quy tắc tính đạo hàm hàm hợp",
          summary_md:
            "Nếu $y = f(u)$ và $u = g(x)$ khả vi thì $(f(g(x)))' = f'(g(x)) \\cdot g'(x)$.",
          key_formulas: [
            "$(u^n)' = n \\cdot u^{n-1} \\cdot u'$",
            "$(e^u)' = e^u \\cdot u'$",
          ],
          common_traps: "Hay quên nhân thêm $u'$ ở cuối khi đạo hàm hàm hợp.",
        },
      ],
    });

    const result = sanitizeAndParseAiJson(raw, "study_guide");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.repairedLatex).toBe(false);
      expect(result.data.type).toBe("study_guide");
      if (result.data.type === "study_guide") {
        expect(result.data.topics).toHaveLength(1);
      }
    }
    expect(StudyGuideImportPayloadSchema.safeParse(JSON.parse(raw)).success).toBe(
      true
    );
  });

  it("strips markdown fences and surrounding prose, even with inner code blocks", () => {
    const wrapped = [
      "Dưới đây là 1 câu hỏi trắc nghiệm bám sát giáo trình của bạn:",
      "```json",
      JSON.stringify({
        version: "1.0",
        type: "quiz_batch",
        questions: [
          {
            question_type: "true_false",
            difficulty: "easy",
            prompt_md:
              "Đoạn code sau có hợp lệ?\n```c\nint x = 10;\nprintf(\"%d\", x);\n```",
            options: [
              { id: "A", text_md: "Đúng" },
              { id: "B", text_md: "Sai" },
            ],
            correct_option_ids: ["A"],
            explanation_md: "Biến `x` được khai báo hợp lệ.",
            source_page: "Trang 5",
          },
        ],
      }),
      "```",
      "Chúc bạn ôn thi thật tốt!",
    ].join("\n");

    const result = sanitizeAndParseAiJson(wrapped, "quiz_batch");
    expect(result.ok).toBe(true);
    if (result.ok && result.data.type === "quiz_batch") {
      expect(result.data.questions[0].prompt_md).toContain("```c");
      expect(result.data.questions[0].correct_option_ids).toEqual(["A"]);
    }
  });

  it("repairs unescaped LaTeX backslashes including colliding JSON escapes without breaking valid escapes", () => {
    // Deliberately contains unescaped \lim, \int, \sum, \sqrt, \alpha, \infty (invalid JSON)
    // AND colliding \frac, \text, \begin, \end, \theta, \times, \to, \beta, \right, \nabla, \neq
    // alongside valid \\frac, \", and real \n newline.
    const rawWithSingleBackslashes = String.raw`\`\`\`json
{
  "version": "1.0",
  "type": "quiz_batch",
  "questions": [
    {
      "question_type": "single_choice",
      "difficulty": "hard",
      "prompt_md": "Tính \lim_{x \to 0} \frac{\sin x}{x} + \int_0^1 \sqrt{\alpha} dx\nBiết \theta \neq 0, \beta \times \nabla f \to \infty và \text{\"hệ số\"} \begin{cases} x \end{cases} \right|",
      "options": [
        { "id": "A", "text_md": "$\\frac{1}{2} + \sum_{i=1}^n i$" },
        { "id": "B", "text_md": "$0$" }
      ],
      "correct_option_ids": ["A"],
      "explanation_md": "Dùng \frac và \lim chuẩn.",
      "source_page": "Trang 10"
    }
  ]
}
\`\`\``.replace(/\\`\\`\\`/g, "```");

    const result = sanitizeAndParseAiJson(rawWithSingleBackslashes, "quiz_batch");
    expect(result.ok).toBe(true);
    if (result.ok && result.data.type === "quiz_batch") {
      expect(result.repairedLatex).toBe(true);
      const q = result.data.questions[0];
      expect(q.prompt_md).toContain("\\lim_{x \\to 0}");
      expect(q.prompt_md).toContain("\\frac{\\sin x}{x}");
      expect(q.prompt_md).toContain("\\int_0^1");
      expect(q.prompt_md).toContain("\\sqrt{\\alpha}");
      expect(q.prompt_md).toContain("\\theta \\neq 0");
      expect(q.prompt_md).toContain("\\beta \\times \\nabla");
      expect(q.prompt_md).toContain('\\text{"hệ số"}');
      expect(q.prompt_md).toContain("\\begin{cases}");
      expect(q.prompt_md).toContain("\\end{cases}");
      expect(q.prompt_md).toContain("\\right|");
      // Real \n followed by "Biết" must remain a newline, not become \\nBiết
      expect(q.prompt_md).toContain("\nBiết");
      // Already double-escaped \\frac in option A must NOT become \\\\frac
      expect(q.options[0].text_md).toBe("$\\frac{1}{2} + \\sum_{i=1}^n i$");
    }
  });

  it("repairs colliding LaTeX escapes even when JSON.parse would silently swallow \\f, \\t, \\b, \\r, \\n", () => {
    const silentlyCorrupted = `{
  "version": "1.0",
  "type": "study_guide",
  "title": "Đề cương Vật lý",
  "topics": [
    {
      "topic": "Góc \\theta và phân số \\frac{a}{b}",
      "summary_md": "Công thức \\text{F} = m \\times a với \\beta \\neq 0",
      "key_formulas": ["$v \\to \\right.$"]
    }
  ]
}`;
    const result = sanitizeAndParseAiJson(silentlyCorrupted, "study_guide");
    expect(result.ok).toBe(true);
    if (result.ok && result.data.type === "study_guide") {
      expect(result.repairedLatex).toBe(true);
      expect(result.data.topics[0].topic).toBe("Góc \\theta và phân số \\frac{a}{b}");
      expect(result.data.topics[0].summary_md).toBe(
        "Công thức \\text{F} = m \\times a với \\beta \\neq 0"
      );
    }
  });

  it("reports exact Zod field error paths when schema rules fail", () => {
    const invalidQuiz = JSON.stringify({
      version: "1.0",
      type: "quiz_batch",
      questions: [
        {
          question_type: "single_choice",
          difficulty: "medium",
          prompt_md: "Câu 1",
          options: [
            { id: "A", text_md: "1" },
            { id: "B", text_md: "2" },
          ],
          correct_option_ids: ["A", "Z"],
        },
      ],
    });

    const result = sanitizeAndParseAiJson(invalidQuiz, "quiz_batch");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const paths = result.issues.map((i) => i.path);
      expect(paths).toContain("questions.0.correct_option_ids.1");
      expect(paths).toContain("questions.0.correct_option_ids");
    }

    const invalidGuide = JSON.stringify({
      version: "2.0",
      type: "study_guide",
      title: "Đề cương",
      topics: [{ topic: "Chủ đề 1", summary_md: "" }],
    });
    const guideResult = sanitizeAndParseAiJson(invalidGuide, "study_guide");
    expect(guideResult.ok).toBe(false);
    if (!guideResult.ok) {
      const paths = guideResult.issues.map((i) => i.path);
      expect(paths).toContain("version");
      expect(paths).toContain("topics.0.summary_md");
    }
  });

  it("builds Vietnamese Master Prompts for both quiz_batch and study_guide", () => {
    const quizPrompt = buildSmartPrompt({
      courseName: "Điều dưỡng cơ bản",
      chapterTitle: "Chương 2: Truyền dịch",
      outputType: "quiz_batch",
      count: 10,
      difficulty: "medium",
      extraNotes: "Tập trung tính tốc độ truyền và xử trí phản vệ",
    });

    expect(quizPrompt).toContain("Giảng viên Điều dưỡng / Y khoa Việt Nam");
    expect(quizPrompt).toContain("Điều dưỡng cơ bản");
    expect(quizPrompt).toContain("Chương 2: Truyền dịch");
    expect(quizPrompt).toContain("10 câu hỏi");
    expect(quizPrompt).toContain("open_ended");
    expect(quizPrompt).toContain("LaTeX");
    expect(quizPrompt).toContain('"type": "quiz_batch"');
    expect(quizPrompt).toContain("Tập trung tính tốc độ truyền và xử trí phản vệ");

    const guidePrompt = buildSmartPrompt({
      courseName: "Giải phẫu học",
      outputType: "study_guide",
      count: 6,
    });
    expect(guidePrompt).toContain("Giải phẫu học");
    expect(guidePrompt).toContain('"type": "study_guide"');
    expect(guidePrompt).toContain("key_formulas");

    const openEndedOnly = buildSmartPrompt({
      courseName: "Giải phẫu học",
      outputType: "quiz_batch",
      count: 5,
      questionFormat: "open_ended_only",
    });
    expect(openEndedOnly).toContain("TỰ LUẬN");
    expect(openEndedOnly).toContain('"question_type": "open_ended"');
    expect(openEndedOnly).not.toContain('"question_type": "single_choice"');
  });
});

describe("Phase 5: CSV Template & RFC-4180 Parser", () => {
  it("generates UTF-8 BOM template and roundtrips cleanly through parseQuestionsCsv", () => {
    const csv = generateQuestionCsvTemplate();
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(
      "question_type,difficulty,prompt_md,option_a,option_b,option_c,option_d,correct_option_ids,explanation_md,source_page"
    );

    const parsed = parseQuestionsCsv(csv);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.questions).toHaveLength(3);
      expect(parsed.questions[0].question_type).toBe("single_choice");
      expect(parsed.questions[0].correct_option_ids).toEqual(["B"]);
      expect(parsed.questions[1].question_type).toBe("multi_choice");
      expect(parsed.questions[1].correct_option_ids).toEqual(["A", "B", "C"]);
      expect(parsed.questions[1].prompt_md).toContain('","');
      expect(parsed.questions[2].question_type).toBe("open_ended");
      expect(parsed.questions[2].options).toEqual([]);
      expect(parsed.questions[2].correct_option_ids).toEqual([]);
      expect(parsed.questions[2].explanation_md).toContain("Barêm đáp án");
    }
  });

  it("handles multiline quoted fields, escaped quotes, and reports row-level errors", () => {
    const validMultilineCsv = [
      "question_type,difficulty,prompt_md,option_a,option_b,option_c,option_d,correct_option_ids,explanation_md,source_page",
      '"true_false","easy","Dòng 1\n""Trích dẫn""","Đúng","Sai","","","A","Giải thích","Trang 2"',
    ].join("\r\n");

    const okResult = parseQuestionsCsv(validMultilineCsv);
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.questions[0].prompt_md).toBe('Dòng 1\n"Trích dẫn"');
      expect(okResult.questions[0].options).toHaveLength(2);
    }

    const invalidCsv = [
      "question_type,difficulty,prompt_md,option_a,option_b,option_c,option_d,correct_option_ids,explanation_md,source_page",
      "single_choice,easy,Câu hợp lệ,A1,B1,,,A,,",
      "single_choice,medium,Câu sai đáp án,A2,B2,,,C,,",
    ].join("\n");

    const errResult = parseQuestionsCsv(invalidCsv);
    expect(errResult.ok).toBe(false);
    if (!errResult.ok) {
      expect(errResult.errors[0].row).toBe(3);
      expect(errResult.errors[0].message).toContain("correct_option_ids");
    }
  });
});

describe("Phase 5: DemoRepository Study Guides, Questions & Mistakes CRUD", () => {
  beforeEach(async () => {
    await resetDemoData();
  });

  it("performs StudyGuide CRUD and normalizes topics", async () => {
    const repo = createDemoRepository();
    const courses = await repo.listCourses();
    const nursingEntry = courses.find(
      (c) => c.course.name === "Điều dưỡng cơ bản"
    )!;
    const calcCourse = nursingEntry.course;
    const calcChapter = nursingEntry.chapters[0];

    const initialGuides = await repo.listStudyGuides(calcCourse.id);
    expect(initialGuides.length).toBeGreaterThanOrEqual(1);

    const created = await repo.createStudyGuide({
      course_id: calcCourse.id,
      chapter_id: calcChapter.id,
      title: "Đề cương AI mới",
      source: "ai_bridge",
      outline_json: [
        {
          topic: "Giới hạn dãy số",
          summary_md: "Định nghĩa $\\lim_{n \\to \\infty} u_n = L$.",
          key_formulas: ["$\\lim \\frac{1}{n} = 0$"],
          common_traps: "Nhầm dạng $1^\\infty$",
        },
      ],
    });

    expect(created.outline_json[0].id).toBeTruthy();
    expect(created.outline_json[0].mastered).toBe(false);

    const updated = await repo.updateStudyGuide(created.id, {
      title: "Đề cương AI đã sửa",
      outline_json: [
        {
          ...created.outline_json[0],
          mastered: true,
        },
      ],
    });
    expect(updated.title).toBe("Đề cương AI đã sửa");
    expect(updated.outline_json[0].mastered).toBe(true);

    await repo.deleteStudyGuide(created.id);
    const afterDelete = await repo.listStudyGuides(calcCourse.id);
    expect(afterDelete.some((g) => g.id === created.id)).toBe(false);
  });

  it("performs Question Bank CRUD, batch import, and mistakesOnly filtering", async () => {
    const repo = createDemoRepository();
    const courses = await repo.listCourses();
    const calcCourse = courses[0].course;
    const calcChapter = courses[0].chapters[0];

    const mistakes = await repo.listQuestions({ mistakesOnly: true });
    expect(mistakes.length).toBeGreaterThanOrEqual(1);
    for (const m of mistakes) {
      expect(m.wrong_count).toBeGreaterThan(0);
      expect(m.consecutive_correct).toBeLessThan(2);
    }

    const batch = await repo.createQuestionsBatch([
      {
        course_id: calcCourse.id,
        chapter_id: calcChapter.id,
        question_type: "single_choice",
        difficulty: "easy",
        prompt_md: "Câu batch 1: $1+1=$?",
        options: [
          { id: "A", text_md: "2" },
          { id: "B", text_md: "3" },
        ],
        correct_option_ids: ["A"],
        source_page: "Trang 1",
      },
      {
        course_id: calcCourse.id,
        chapter_id: calcChapter.id,
        question_type: "true_false",
        difficulty: "hard",
        prompt_md: "Câu batch 2: $\\pi > 3$",
        options: [
          { id: "A", text_md: "Đúng" },
          { id: "B", text_md: "Sai" },
        ],
        correct_option_ids: ["A"],
      },
    ]);

    expect(batch).toHaveLength(2);

    // Mark batch[0] wrong -> appears in mistakesOnly
    const markedWrong = await repo.updateQuestion(batch[0].id, {
      wrong_count: 1,
      consecutive_correct: 0,
    });
    expect(markedWrong.wrong_count).toBe(1);

    const mistakesAfterWrong = await repo.listQuestions({
      courseId: calcCourse.id,
      mistakesOnly: true,
    });
    expect(mistakesAfterWrong.some((q) => q.id === batch[0].id)).toBe(true);

    // Master batch[0] with 2 consecutive correct answers -> removed from mistakesOnly
    await repo.updateQuestion(batch[0].id, { consecutive_correct: 2 });
    const mistakesAfterMastered = await repo.listQuestions({
      courseId: calcCourse.id,
      mistakesOnly: true,
    });
    expect(mistakesAfterMastered.some((q) => q.id === batch[0].id)).toBe(false);

    // Filter by difficulty & questionType
    const hardTrueFalse = await repo.listQuestions({
      courseId: calcCourse.id,
      difficulty: "hard",
      questionType: "true_false",
    });
    expect(hardTrueFalse.some((q) => q.id === batch[1].id)).toBe(true);

    await repo.deleteQuestion(batch[0].id);
    await repo.deleteQuestion(batch[1].id);

    const examSessions = await repo.listExamSessions(calcCourse.id);
    expect(Array.isArray(examSessions)).toBe(true);
  });
});
