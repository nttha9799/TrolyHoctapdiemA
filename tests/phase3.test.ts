import { beforeEach, describe, expect, it } from "vitest";
import {
  hydrateSceneFiles,
  stripDataUrlsFromScene,
} from "@/lib/canvas-utils";
import {
  createDemoRepository,
  resetDemoData,
} from "@/lib/data/demo-repository";
import {
  ALLOWED_UPLOAD_MIMES,
  validateUploadFile,
} from "@/lib/drive/client";

describe("Phase 3: Drive Upload Validation", () => {
  it("exposes the expected allowed MIME set (PDF, Images, Office, Media, Text, Archive)", () => {
    expect(Array.from(ALLOWED_UPLOAD_MIMES).sort()).toEqual([
      "application/msword",
      "application/pdf",
      "application/vnd.ms-excel",
      "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.rar",
      "application/x-rar-compressed",
      "application/x-zip-compressed",
      "application/zip",
      "audio/mp4",
      "audio/mpeg",
      "audio/wav",
      "audio/x-m4a",
      "audio/x-wav",
      "image/jpeg",
      "image/png",
      "image/webp",
      "text/csv",
      "text/markdown",
      "text/plain",
      "video/mp4",
      "video/quicktime",
      "video/webm",
      "video/x-m4v",
    ]);
  });

  it("accepts Word, PowerPoint, and Excel by extension or MIME", () => {
    expect(validateUploadFile("BaiGiang_Chuong1.pptx", "")).toEqual({
      ok: true,
      fileType: "powerpoint",
      normalizedMime:
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    });
    expect(
      validateUploadFile(
        "slide.pptx",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation"
      )
    ).toEqual({
      ok: true,
      fileType: "powerpoint",
      normalizedMime:
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    });
    expect(
      validateUploadFile("old-slide.ppt", "application/vnd.ms-powerpoint")
    ).toEqual({
      ok: true,
      fileType: "powerpoint",
      normalizedMime: "application/vnd.ms-powerpoint",
    });
    expect(
      validateUploadFile(
        "DeCuong.docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      )
    ).toEqual({
      ok: true,
      fileType: "word",
      normalizedMime:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    expect(validateUploadFile("DeCuong.doc", "application/msword")).toEqual({
      ok: true,
      fileType: "word",
      normalizedMime: "application/msword",
    });
    expect(
      validateUploadFile(
        "BangDiem.xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      )
    ).toEqual({
      ok: true,
      fileType: "excel",
      normalizedMime:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    expect(validateUploadFile("BangDiem.xls", "")).toEqual({
      ok: true,
      fileType: "excel",
      normalizedMime: "application/vnd.ms-excel",
    });
  });

  it("rejects other unsupported file formats clearly", () => {
    const exeRes = validateUploadFile("installer.exe", "application/x-msdownload");
    expect(exeRes.ok).toBe(false);
    if (!exeRes.ok) {
      expect(exeRes.error).toContain("PDF");
    }

    const dmgRes = validateUploadFile("app.dmg", "application/x-apple-diskimage");
    expect(dmgRes.ok).toBe(false);
  });

  it("accepts .pdf, .png, .jpg/.jpeg, and .webp", () => {
    expect(validateUploadFile("giao-trinh.pdf", "application/pdf")).toEqual({
      ok: true,
      fileType: "pdf",
      normalizedMime: "application/pdf",
    });
    expect(validateUploadFile("diagram.png", "image/png")).toEqual({
      ok: true,
      fileType: "image",
      normalizedMime: "image/png",
    });
    expect(validateUploadFile("photo.jpg", "image/jpeg")).toEqual({
      ok: true,
      fileType: "image",
      normalizedMime: "image/jpeg",
    });
    expect(validateUploadFile("photo.jpeg", "image/jpeg")).toEqual({
      ok: true,
      fileType: "image",
      normalizedMime: "image/jpeg",
    });
    expect(validateUploadFile("snapshot.webp", "image/webp")).toEqual({
      ok: true,
      fileType: "image",
      normalizedMime: "image/webp",
    });
  });
});

describe("Phase 3: Excalidraw Scene Strip & Hydrate", () => {
  it("strips base64 dataURL from scene.files while preserving lightweight fileMap", () => {
    const sampleDataUrl =
      "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=";
    const scene = {
      elements: [{ id: "el-1", type: "image", fileId: "file-snap-1" }],
      appState: { viewBackgroundColor: "#ffffff" },
      files: {
        "file-snap-1": {
          id: "file-snap-1",
          mimeType: "image/webp",
          dataURL: sampleDataUrl,
          created: 1700000000000,
          driveFileId: "drive-abc-123",
        },
        "file-snap-2": {
          id: "file-snap-2",
          mimeType: "image/png",
          dataURL: "data:image/png;base64,iVBORw0KGgo=",
          localBlobKey: "snap-local-2",
        },
      },
    };

    const { cleanedScene, extractedFiles } = stripDataUrlsFromScene(scene);

    expect(extractedFiles).toEqual([
      {
        fileId: "file-snap-1",
        dataURL: sampleDataUrl,
        mimeType: "image/webp",
      },
      {
        fileId: "file-snap-2",
        dataURL: "data:image/png;base64,iVBORw0KGgo=",
        mimeType: "image/png",
      },
    ]);

    const serializedFiles = JSON.stringify(cleanedScene.files);
    expect(serializedFiles).not.toContain("data:");
    expect(serializedFiles).not.toContain("dataURL");

    const fileMap = cleanedScene.fileMap as Record<
      string,
      { driveFileId?: string; localBlobKey?: string; mimeType: string }
    >;
    expect(fileMap["file-snap-1"]).toEqual({
      driveFileId: "drive-abc-123",
      localBlobKey: "file-snap-1",
      mimeType: "image/webp",
    });
    expect(fileMap["file-snap-2"]).toEqual({
      localBlobKey: "snap-local-2",
      mimeType: "image/png",
    });
  });

  it("hydrates stripped scene files from local blob or Drive resolver", async () => {
    const stripped = stripDataUrlsFromScene({
      elements: [],
      appState: {},
      files: {
        "f-local": {
          id: "f-local",
          mimeType: "image/webp",
          dataURL: "data:image/webp;base64,AAAA",
          localBlobKey: "local-key-1",
        },
        "f-drive": {
          id: "f-drive",
          mimeType: "image/png",
          dataURL: "data:image/png;base64,BBBB",
          driveFileId: "drive-file-99",
        },
      },
    });

    const hydrated = await hydrateSceneFiles(stripped.cleanedScene, {
      resolveLocalBlob: async (key) =>
        key === "local-key-1"
          ? new Blob(["local-bytes"], { type: "image/webp" })
          : null,
      fetchDriveFile: async (driveId) =>
        driveId === "drive-file-99"
          ? new Blob(["drive-bytes"], { type: "image/png" })
          : null,
    });

    const files = hydrated.files as Record<string, { dataURL?: string }>;
    expect(files["f-local"]?.dataURL).toMatch(/^data:image\/webp;base64,/);
    expect(files["f-drive"]?.dataURL).toMatch(/^data:image\/png;base64,/);
  });
});

describe("Phase 3: DemoRepository Workspace & Annotations", () => {
  beforeEach(async () => {
    await resetDemoData();
  });

  it("auto-creates primary Note and CanvasBoard when chapter has none, without duplicating on reload", async () => {
    const repo = createDemoRepository();
    const courses = await repo.listCourses();
    const anatCourse = courses.find((c) => c.course.name === "Giải phẫu học");
    expect(anatCourse).toBeDefined();

    // Chapter 1 of Giải phẫu học starts with 0 notes and 0 canvas boards in demo-seed
    const chapter1 = anatCourse!.chapters[0];
    expect(chapter1).toBeDefined();

    const firstLoad = await repo.getChapterWorkspaceData(
      anatCourse!.course.id,
      chapter1.id
    );
    expect(firstLoad).not.toBeNull();
    expect(firstLoad!.notes.length).toBe(1);
    expect(firstLoad!.canvasBoards.length).toBe(1);
    expect(firstLoad!.notes[0].title).toContain(chapter1.title);
    expect(firstLoad!.canvasBoards[0].title).toContain(chapter1.title);

    const secondLoad = await repo.getChapterWorkspaceData(
      anatCourse!.course.id,
      chapter1.id
    );
    expect(secondLoad!.notes.length).toBe(1);
    expect(secondLoad!.canvasBoards.length).toBe(1);
    expect(secondLoad!.notes[0].id).toBe(firstLoad!.notes[0].id);
    expect(secondLoad!.canvasBoards[0].id).toBe(firstLoad!.canvasBoards[0].id);
  });

  it("saves notes and canvas boards cleanly while stripping canvas dataURLs", async () => {
    const repo = createDemoRepository();
    const courses = await repo.listCourses();
    const calcCourse = courses[0];
    const chapter1 = calcCourse.chapters[0];

    const workspace = await repo.getChapterWorkspaceData(
      calcCourse.course.id,
      chapter1.id
    );
    const note = workspace!.notes[0];
    const canvas = workspace!.canvasBoards[0];

    const noteSaved = await repo.saveNote(note.id, {
      title: "Ghi chú Chương 1 đã sửa",
      content_json: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "$$\\int_0^1 x^2 dx$$" }] }],
      },
      content_text: "$$\\int_0^1 x^2 dx$$",
    });
    expect(noteSaved.syncState).toBe("demo");
    expect(noteSaved.note.title).toBe("Ghi chú Chương 1 đã sửa");

    const canvasSaved = await repo.saveCanvasBoard(canvas.id, {
      scene_json: {
        elements: [{ id: "rect-1", type: "rectangle" }],
        appState: { zoom: { value: 1 } },
        files: {
          "snap-1": {
            id: "snap-1",
            mimeType: "image/webp",
            dataURL: "data:image/webp;base64,AAAA",
            driveFileId: "drive-xyz",
          },
        },
      },
    });
    expect(canvasSaved.syncState).toBe("demo");
    expect(JSON.stringify(canvasSaved.canvas.scene_json.files)).not.toContain(
      "data:"
    );
  });

  it("supports full PDF annotation CRUD and clarify item creation", async () => {
    const repo = createDemoRepository();
    const docs = await repo.listDocuments();
    expect(docs.length).toBeGreaterThan(0);
    const doc = docs[0];

    const initialAnnotations = await repo.listPdfAnnotations(doc.id);
    const createdHighlight = await repo.createPdfAnnotation({
      document_id: doc.id,
      page_number: 3,
      annotation_type: "highlight",
      color: "pink",
      selected_text: "Định lý giá trị trung bình Cauchy",
      note_content: "Chưa rõ bước giả thiết g'(x) != 0",
      position_data: {
        rects: [{ x_pct: 10, y_pct: 20, w_pct: 50, h_pct: 4 }],
      },
    });

    expect(createdHighlight.page_number).toBe(3);
    expect(createdHighlight.annotation_type).toBe("highlight");

    const afterCreate = await repo.listPdfAnnotations(doc.id);
    expect(afterCreate.length).toBe(initialAnnotations.length + 1);

    const updated = await repo.updatePdfAnnotation(createdHighlight.id, {
      note_content: "Đã ghi chú bổ sung",
      color: "yellow",
    });
    expect(updated.note_content).toBe("Đã ghi chú bổ sung");
    expect(updated.color).toBe("yellow");

    const clarify = await repo.createClarifyItem({
      course_id: doc.course_id,
      chapter_id: doc.chapter_id,
      document_id: doc.id,
      page_number: 3,
      title: "Làm rõ định lý Cauchy trang 3",
      detail_markdown: "> Định lý giá trị trung bình Cauchy",
      priority: "urgent",
    });
    expect(clarify.status).toBe("open");
    expect(clarify.priority).toBe("urgent");

    await repo.deletePdfAnnotation(createdHighlight.id);
    const afterDelete = await repo.listPdfAnnotations(doc.id);
    expect(afterDelete.length).toBe(initialAnnotations.length);
  });

  it("manages document CRUD and filters snapshots by default", async () => {
    const repo = createDemoRepository();
    const courses = await repo.listCourses();
    const courseId = courses[0].course.id;

    const nonSnapshotDoc = await repo.createDocument({
      course_id: courseId,
      title: "Bài tập chương 3.pdf",
      file_type: "pdf",
      mime_type: "application/pdf",
      drive_file_id: "drive-doc-3",
      file_size_bytes: 102400,
      page_count: 12,
    });

    const snapshotDoc = await repo.createDocument({
      course_id: courseId,
      title: "Snapshot trang 4.webp",
      file_type: "image",
      mime_type: "image/webp",
      drive_file_id: "drive-snap-4",
      file_size_bytes: 18400,
      is_snapshot: true,
    });

    const visibleDocs = await repo.listDocuments(courseId);
    expect(visibleDocs.some((d) => d.id === nonSnapshotDoc.id)).toBe(true);
    expect(visibleDocs.some((d) => d.id === snapshotDoc.id)).toBe(false);

    const allDocs = await repo.listDocuments(courseId, true);
    expect(allDocs.some((d) => d.id === snapshotDoc.id)).toBe(true);

    const updatedDoc = await repo.updateDocument(nonSnapshotDoc.id, {
      last_read_page: 5,
    });
    expect(updatedDoc.last_read_page).toBe(5);

    const fetched = await repo.getDocument(nonSnapshotDoc.id);
    expect(fetched?.last_read_page).toBe(5);

    await repo.deleteDocument(nonSnapshotDoc.id);
    const afterDel = await repo.getDocument(nonSnapshotDoc.id);
    expect(afterDel).toBeNull();
  });
});
