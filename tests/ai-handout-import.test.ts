import { describe, expect, it } from "vitest";
import {
  parseFlexibleQuestionsInput,
  parseQuestionsCsv,
} from "@/lib/csv-questions";
import {
  extractCsvFromXlsxArrayBuffer,
  extractTextFromDocxArrayBuffer,
} from "@/lib/document-text-extract";
import {
  buildSmartPrompt,
  deduplicateQuizQuestions,
  matchExistingChapterByTitle,
  normalizeChapterMatchKey,
} from "@/lib/schemas/ai-import";

/** Builds a minimal uncompressed (method 0) ZIP archive in memory for testing DOCX/XLSX extraction. */
function buildStoredZip(files: Record<string, string>): ArrayBuffer {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const dataBytes = encoder.encode(content);

    const local = new Uint8Array(30 + nameBytes.length + dataBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true); // stored
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(dataBytes, 30 + nameBytes.length);
    localParts.push(local);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    cdParts.push(cd);

    offset += local.length;
  }

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, cdParts.length, true);
  ev.setUint16(10, cdParts.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of [...localParts, ...cdParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out.buffer;
}

describe("flexible AI handout digitization, CSV/JSON auto-parser & dedup", () => {
  it("parses fenced CSV with chapter_title, option_e, and friendly question_type aliases", () => {
    const fenced = [
      "```csv",
      "chapter_title,question_type,difficulty,prompt_md,option_a,option_b,option_c,option_d,option_e,correct_option_ids,explanation_md,source_page",
      '"Chương 1: Đại cương",mcq,easy,"Chọn ý đúng về giải phẫu?",A1,B1,C1,D1,E1,E,"Giải thích E",Trang 3',
      '"Chương 2: Tự luận",tu_luan,hard,"Nêu 2 dấu hiệu sốc?",,,,,, ,"Barêm: Mạch nhanh, HA tụt",Trang 9',
      "```",
    ].join("\n");

    const res = parseQuestionsCsv(fenced);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.questions).toHaveLength(2);
    expect(res.questions[0].chapter_title).toBe("Chương 1: Đại cương");
    expect(res.questions[0].question_type).toBe("single_choice");
    expect(res.questions[0].options).toHaveLength(5);
    expect(res.questions[0].correct_option_ids).toEqual(["E"]);
    expect(res.questions[1].question_type).toBe("open_ended");
    expect(res.questions[1].chapter_title).toBe("Chương 2: Tự luận");
  });

  it("auto-detects both JSON and CSV inputs via parseFlexibleQuestionsInput", () => {
    const jsonRes = parseFlexibleQuestionsInput(
      '```json\n[{"question_type":"true_false","difficulty":"easy","prompt_md":"Tim có 4 buồng.","options":[{"id":"A","text_md":"Đúng"},{"id":"B","text_md":"Sai"}],"correct_option_ids":["A"]}]\n```'
    );
    expect(jsonRes.ok).toBe(true);
    if (jsonRes.ok) {
      expect(jsonRes.format).toBe("json");
      expect(jsonRes.questions).toHaveLength(1);
    }

    const csvRes = parseFlexibleQuestionsInput(
      "question_type,difficulty,prompt_md,option_a,option_b,correct_option_ids\ntrue_false,easy,Phổi nằm trong lồng ngực.,Đúng,Sai,A"
    );
    expect(csvRes.ok).toBe(true);
    if (csvRes.ok) {
      expect(csvRes.format).toBe("csv");
      expect(csvRes.questions).toHaveLength(1);
    }
  });

  it("deduplicates questions by normalized prompt stem across multiple batches", () => {
    const q1 = {
      question_type: "single_choice" as const,
      difficulty: "easy" as const,
      prompt_md: "Câu 1: Tim có mấy buồng?",
      options: [
        { id: "A", text_md: "2" },
        { id: "B", text_md: "4" },
      ],
      correct_option_ids: ["B"],
    };
    const q1Dup = {
      ...q1,
      prompt_md: "câu 1 tim có mấy buồng",
    };
    const q2 = {
      ...q1,
      prompt_md: "Phổi phải có mấy thùy?",
    };

    const res = deduplicateQuizQuestions([q1], [q1Dup, q2]);
    expect(res.addedCount).toBe(1);
    expect(res.skippedCount).toBe(1);
    expect(res.merged).toHaveLength(2);
  });

  it("builds flexible prompts for handout OCR (solve_missing / has_answers) and CSV output", () => {
    const solvePrompt = buildSmartPrompt({
      courseName: "Giải phẫu",
      outputType: "quiz_batch",
      workflow: "digitize_handout",
      answerMode: "solve_missing",
      extractAll: true,
      autoSplitChapters: true,
      exportFormat: "csv",
      avoidPrompts: ["Tim có mấy buồng?"],
    });
    expect(solvePrompt).toContain("OCR & GIẢI ĐÁP ÁN ĐỀ CƯƠNG");
    expect(solvePrompt).toContain("TOÀN BỘ câu hỏi");
    expect(solvePrompt).toContain("```csv");
    expect(solvePrompt).toContain("chapter_title,question_type,difficulty");
    expect(solvePrompt).toContain("Tim có mấy buồng?");

    const keepPrompt = buildSmartPrompt({
      courseName: "Sinh lý",
      outputType: "quiz_batch",
      workflow: "digitize_handout",
      answerMode: "has_answers",
      exportFormat: "json",
    });
    expect(keepPrompt).toContain("CÓ ĐÁP ÁN");
    expect(keepPrompt).toContain("```json");
  });

  it("extracts readable text from DOCX and CSV from XLSX archives without external deps", async () => {
    const docxZip = buildStoredZip({
      "word/document.xml":
        '<w:document><w:body><w:p><w:r><w:t>Chương 1: &amp; Đại cương</w:t></w:r></w:p><w:p><w:r><w:t>Câu 1: Tim có 4 buồng.</w:t></w:r></w:p></w:body></w:document>',
    });
    const docxText = await extractTextFromDocxArrayBuffer(docxZip);
    expect(docxText).toContain("Chương 1: & Đại cương");
    expect(docxText).toContain("Câu 1: Tim có 4 buồng.");

    const xlsxZip = buildStoredZip({
      "xl/sharedStrings.xml":
        '<sst><si><t>prompt_md</t></si><si><t>Đáp án</t></si><si><t>Tim có 4 buồng?</t></si></sst>',
      "xl/worksheets/sheet1.xml":
        '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="inlineStr"><is><t>Đúng</t></is></c></row></sheetData></worksheet>',
    });
    const csvOut = await extractCsvFromXlsxArrayBuffer(xlsxZip);
    expect(csvOut).toBe("prompt_md,Đáp án\nTim có 4 buồng?,Đúng");
  });

  it("matches existing chapters fuzzily across diacritics and prefixes", () => {
    const existing = [
      { id: "c1", title: "Đại cương Giải phẫu" },
      { id: "c2", title: "Hệ Tuần hoàn" },
    ];
    expect(normalizeChapterMatchKey("Chương 1: Đại cương Giải phẫu")).toBe("dai cuong giai phau");
    expect(normalizeChapterMatchKey("Ghi chú: Hệ Tuần hoàn")).toBe("he tuan hoan");
    expect(matchExistingChapterByTitle("CHƯƠNG 1 - Dai cuong giai phau", existing)?.id).toBe("c1");
    expect(matchExistingChapterByTitle("Bài 2: hệ tuần hoàn", existing)?.id).toBe("c2");
    expect(matchExistingChapterByTitle("Mục lạ chưa từng có", existing)).toBeNull();
    expect(matchExistingChapterByTitle("   ", existing)).toBeNull();
  });
});
