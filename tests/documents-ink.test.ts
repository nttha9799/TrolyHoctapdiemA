import { beforeEach, describe, expect, it } from "vitest";
import { createDemoRepository, resetDemoData } from "@/lib/data/demo-repository";
import { groupCourseDocuments, normalizeDocumentStem } from "@/lib/documents";
import type { PdfInkLayerPosition, StudyDocument } from "@/types/database";

function makeDoc(overrides: Partial<StudyDocument>): StudyDocument {
  return {
    id: overrides.id ?? "doc-1",
    user_id: "user-1",
    course_id: overrides.course_id ?? "course-1",
    chapter_id: overrides.chapter_id ?? "chap-1",
    title: overrides.title ?? "Bai giang",
    file_type: overrides.file_type ?? "pdf",
    mime_type: overrides.mime_type ?? "application/pdf",
    drive_file_id: overrides.drive_file_id ?? "demo-1",
    file_size_bytes: overrides.file_size_bytes ?? 1024,
    page_count: null,
    last_read_page: 1,
    is_snapshot: false,
    linked_document_id: overrides.linked_document_id ?? null,
    created_at: overrides.created_at ?? "2026-12-09T10:00:00.000Z",
    updated_at: overrides.updated_at ?? "2026-12-09T10:00:00.000Z",
  };
}

describe("Document Grouping & Direct PDF Ink Persistence", () => {
  beforeEach(async () => {
    await resetDemoData();
  });

  it("normalizes document stems across PDF and Office extensions", () => {
    expect(normalizeDocumentStem("  Chuong 1 - Giai Phau.pptx ")).toBe("chuong 1 - giai phau");
    expect(normalizeDocumentStem("Chuong 1 - Giai Phau.PDF")).toBe("chuong 1 - giai phau");
    expect(normalizeDocumentStem("De Cuong On Tap.docx")).toBe("de cuong on tap");
    expect(normalizeDocumentStem("Bang_Diem.xlsx")).toBe("bang_diem");
  });

  it("auto-groups same-stem PDF + PPTX into 1 card with PDF as primary", () => {
    const ppt = makeDoc({
      id: "ppt-1",
      title: "Bai giang Chuong 1",
      file_type: "powerpoint",
      mime_type:
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      created_at: "2026-12-09T10:05:00.000Z",
    });
    const pdf = makeDoc({
      id: "pdf-1",
      title: "Bai giang Chuong 1",
      file_type: "pdf",
      mime_type: "application/pdf",
      created_at: "2026-12-09T10:06:00.000Z",
    });
    const standaloneWord = makeDoc({
      id: "doc-word",
      title: "Huong dan thuc hanh",
      file_type: "word",
      mime_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      created_at: "2026-12-09T10:01:00.000Z",
    });

    const grouped = groupCourseDocuments([ppt, pdf, standaloneWord]);
    expect(grouped).toHaveLength(2);
    expect(grouped[0].primary.id).toBe("pdf-1");
    expect(grouped[0].companions.map((c) => c.id)).toEqual(["ppt-1"]);
    expect(grouped[1].primary.id).toBe("doc-word");
    expect(grouped[1].companions).toHaveLength(0);
  });

  it("groups differently named documents paired by explicit linked_document_id", () => {
    const word = makeDoc({
      id: "w-1",
      title: "Slide goc giang vien",
      file_type: "word",
      mime_type: "application/msword",
    });
    const pdf = makeDoc({
      id: "p-1",
      title: "Ban xuat PDF de doc",
      file_type: "pdf",
      linked_document_id: "w-1",
    });

    const grouped = groupCourseDocuments([word, pdf]);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].primary.id).toBe("p-1");
    expect(grouped[0].companions.map((c) => c.id)).toEqual(["w-1"]);
  });

  it("persists, updates, and cleans up PDF ink_layer annotations & document deletion", async () => {
    const repo = createDemoRepository();
    const courses = await repo.listCourses();
    const courseId = courses[0].course.id;

    const doc = await repo.createDocument({
      course_id: courseId,
      chapter_id: null,
      title: "Slide Co xuong khop",
      file_type: "pdf",
      mime_type: "application/pdf",
      drive_file_id: "/sample-textbook.pdf",
      file_size_bytes: 2048,
    });

    const initialInk: PdfInkLayerPosition = {
      kind: "ink_layer",
      version: 1,
      strokes: [
        {
          id: "stk-1",
          tool: "pen",
          color: "#BC3461",
          size: 3.2,
          points: [
            { x_pct: 12.5, y_pct: 22.0, p: 0.6 },
            { x_pct: 34.2, y_pct: 25.4, p: 0.7 },
          ],
        },
      ],
    };

    const createdAnn = await repo.createPdfAnnotation({
      document_id: doc.id,
      page_number: 1,
      annotation_type: "highlight",
      color: "#ink",
      note_content: "ink_layer",
      position_data: initialInk,
    });

    const updatedInk: PdfInkLayerPosition = {
      kind: "ink_layer",
      version: 1,
      strokes: [
        ...initialInk.strokes,
        {
          id: "stk-2",
          tool: "highlighter",
          color: "#FACC15",
          size: 16,
          points: [
            { x_pct: 20, y_pct: 40 },
            { x_pct: 60, y_pct: 40 },
          ],
        },
      ],
    };

    const updatedAnn = await repo.updatePdfAnnotation(createdAnn.id, {
      position_data: updatedInk,
    });
    expect((updatedAnn.position_data as PdfInkLayerPosition).strokes).toHaveLength(2);

    const listed = await repo.listPdfAnnotations(doc.id);
    expect(listed).toHaveLength(1);

    await repo.deleteDocument(doc.id);
    expect(await repo.getDocument(doc.id)).toBeNull();
    expect(await repo.listPdfAnnotations(doc.id)).toHaveLength(0);
  });
});
