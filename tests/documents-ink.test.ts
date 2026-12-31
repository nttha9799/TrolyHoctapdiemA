import { beforeEach, describe, expect, it } from "vitest";
import { resolvePdfInkShortcut } from "@/components/pdf/PdfInkOverlay";
import { hydrateSceneFiles } from "@/lib/canvas-utils";
import { createDemoRepository, resetDemoData } from "@/lib/data/demo-repository";
import {
  DEFAULT_COURSE_DOCUMENT_FOLDERS,
  extractYouTubeVideoId,
  getDocumentExtensionBadge,
  getDocumentTypeMeta,
  getDomainLabel,
  getFaviconUrl,
  getFolderPathLabel,
  groupCourseDocuments,
  isFolderDescendant,
  isLinkDocument,
  isMediaDocument,
  isValidExternalHttpUrl,
  matchesDocumentFilter,
  normalizeDocumentStem,
} from "@/lib/documents";
import { validateUploadFile } from "@/lib/drive/client";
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
    external_url: overrides.external_url ?? null,
    folder_id: overrides.folder_id ?? null,
    link_tag: overrides.link_tag ?? null,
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

  it("validates video, audio, text, and archive upload formats and type metadata", () => {
    const mp4 = validateUploadFile("Bai giang 1.mp4", "");
    expect(mp4).toEqual({
      ok: true,
      fileType: "video",
      normalizedMime: "video/mp4",
    });

    const mov = validateUploadFile("Clip.MOV", "video/quicktime");
    expect(mov).toEqual({
      ok: true,
      fileType: "video",
      normalizedMime: "video/quicktime",
    });

    const mp3 = validateUploadFile("Ghi am.mp3", "audio/mpeg");
    expect(mp3).toEqual({
      ok: true,
      fileType: "audio",
      normalizedMime: "audio/mpeg",
    });

    const md = validateUploadFile("Tom tat.md", "application/octet-stream");
    expect(md).toEqual({
      ok: true,
      fileType: "text",
      normalizedMime: "text/markdown",
    });

    const zip = validateUploadFile("Bo de.zip", "application/x-zip-compressed");
    expect(zip).toEqual({
      ok: true,
      fileType: "archive",
      normalizedMime: "application/x-zip-compressed",
    });

    expect(isMediaDocument({ file_type: "video" })).toBe(true);
    expect(isMediaDocument({ file_type: "audio" })).toBe(true);
    expect(isMediaDocument({ file_type: "pdf" })).toBe(false);

    expect(getDocumentTypeMeta("video").label).toBe("Video");
    expect(getDocumentTypeMeta("audio").label).toBe("Audio");
    expect(getDocumentTypeMeta("text").label).toBe("Văn bản");
    expect(getDocumentTypeMeta("archive").label).toBe("Tệp nén");
  });

  it("hydrates QuickCapture image blobs via localBlobKey when Excalidraw opens", async () => {
    const blobKey = "snapshot-123";
    const imgEl = {
      id: "img-1",
      type: "image",
      x: 40,
      y: 40,
      width: 320,
      height: 240,
      fileId: blobKey,
    };
    const scene = {
      elements: [imgEl],
      files: {
        [blobKey]: {
          id: blobKey,
          mimeType: "image/webp",
          localBlobKey: blobKey,
        },
      },
      fileMap: {
        [blobKey]: {
          mimeType: "image/webp",
          localBlobKey: blobKey,
        },
      },
    };

    const hydrated = await hydrateSceneFiles(scene, {
      resolveLocalBlob: async (key) =>
        key === blobKey ? new Blob(["fake-webp"], { type: "image/webp" }) : null,
      blobToDataUrl: async (_blob, mimeType) => `data:${mimeType};base64,ZmFrZQ==`,
    });

    const files = hydrated.files as Record<string, { dataURL?: string; mimeType?: string }>;
    expect(files[blobKey]?.dataURL).toBe("data:image/webp;base64,ZmFrZQ==");
    expect(files[blobKey]?.mimeType).toBe("image/webp");
  });

  it("omits unresolvable file stubs (no undefined dataURL) and falls back to resolveLocalBlob(driveFileId)", async () => {
    const missingKey = "capture-missing-1";
    const driveFallbackKey = "capture-drive-cached";
    const cachedDriveId = "drive-id-999";

    const scene = {
      elements: [
        { id: "img-missing", type: "image", fileId: missingKey },
        { id: "img-cached-drive", type: "image", fileId: driveFallbackKey },
      ],
      files: {
        [missingKey]: {
          id: missingKey,
          mimeType: "image/webp",
          localBlobKey: missingKey,
        },
        [driveFallbackKey]: {
          id: driveFallbackKey,
          mimeType: "image/webp",
          localBlobKey: driveFallbackKey,
          driveFileId: cachedDriveId,
        },
      },
      fileMap: {
        [missingKey]: {
          mimeType: "image/webp",
          localBlobKey: missingKey,
        },
        [driveFallbackKey]: {
          mimeType: "image/webp",
          localBlobKey: driveFallbackKey,
          driveFileId: cachedDriveId,
        },
      },
    };

    const hydrated = await hydrateSceneFiles(scene, {
      resolveLocalBlob: async (key) =>
        key === cachedDriveId ? new Blob(["cached-via-drive-id"], { type: "image/webp" }) : null,
      fetchDriveFile: async () => null,
      blobToDataUrl: async (_blob, mimeType) => `data:${mimeType};base64,Y2FjaGVk`,
    });

    const files = hydrated.files as Record<string, { dataURL?: string }>;
    expect(files[missingKey]).toBeUndefined();
    expect(files[driveFallbackKey]?.dataURL).toBe("data:image/webp;base64,Y2FjaGVk");
  });

  it("validates web links, extracts YouTube video IDs, and resolves general workspace + chapter documents", async () => {
    expect(isValidExternalHttpUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(true);
    expect(isValidExternalHttpUrl("javascript:alert(1)")).toBe(false);
    expect(extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://www.youtube.com/watch?v=abcDEF12345&t=10")).toBe(
      "abcDEF12345"
    );
    expect(extractYouTubeVideoId("https://www.youtube.com/shorts/xyz987_ABC")).toBe(
      "xyz987_ABC"
    );
    expect(extractYouTubeVideoId("https://notion.so/my-notes")).toBeNull();
    expect(getDomainLabel("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("youtube.com");
    expect(isLinkDocument({ file_type: "link" })).toBe(true);
    expect(getDocumentTypeMeta("link").shortLabel).toBe("LINK");

    const repo = createDemoRepository();
    const hub = await repo.getTimetableData();
    const courseId = hub.courses[0].id;

    const createdLink = await repo.createDocument({
      course_id: courseId,
      chapter_id: null,
      title: "Bài giảng YouTube Giải phẫu",
      file_type: "link",
      mime_type: "text/uri-list",
      drive_file_id: "link-test-1",
      file_size_bytes: 0,
      external_url: "https://youtu.be/dQw4w9WgXcQ",
      link_tag: "Video bài giảng",
    });
    expect(createdLink.external_url).toBe("https://youtu.be/dQw4w9WgXcQ");

    const generalWs = await repo.getChapterWorkspaceData(courseId, "general");
    expect(generalWs).not.toBeNull();
    expect(generalWs?.chapter.id).toBe("general");
    expect(generalWs?.notes.length).toBeGreaterThanOrEqual(1);
    expect(generalWs?.canvasBoards.length).toBeGreaterThanOrEqual(1);
    expect(generalWs?.documents.some((d) => d.id === createdLink.id)).toBe(true);
  });

  it("resolves exact file extension badges, favicons, filters, and unlimited-depth safe folders", async () => {
    expect(
      getDocumentExtensionBadge(
        makeDoc({
          title: "Giao trinh Noi khoa",
          file_type: "word",
          mime_type:
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        })
      ).label
    ).toBe("DOCX");
    expect(
      getDocumentExtensionBadge(
        makeDoc({
          title: "Slide buoi 1.pptx",
          file_type: "powerpoint",
          mime_type: "application/octet-stream",
        })
      ).label
    ).toBe("PPTX");
    expect(
      getDocumentExtensionBadge(
        makeDoc({
          title: "Tom tat",
          file_type: "text",
          mime_type: "text/markdown",
        })
      ).label
    ).toBe("MD");
    expect(
      getDocumentExtensionBadge(
        makeDoc({
          title: "Video bai giang",
          file_type: "video",
          mime_type: "video/mp4",
        })
      ).label
    ).toBe("MP4");
    expect(
      getDocumentExtensionBadge(
        makeDoc({
          title: "Video YouTube",
          file_type: "link",
          mime_type: "text/uri-list",
          external_url: "https://youtu.be/dQw4w9WgXcQ",
        })
      ).label
    ).toBe("Link");

    expect(getFaviconUrl("https://www.youtube.com/watch?v=123")).toContain(
      "domain=www.youtube.com"
    );
    expect(getFaviconUrl("not-a-url")).toBeNull();

    const pdfGroup = {
      key: "g1",
      primary: makeDoc({
        id: "g1",
        title: "Giai phau tim",
        file_type: "pdf",
        mime_type: "application/pdf",
      }),
      companions: [
        makeDoc({
          id: "g1-c",
          title: "Giai phau tim",
          file_type: "word",
          mime_type:
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }),
      ],
    };
    const linkGroup = {
      key: "g2",
      primary: makeDoc({
        id: "g2",
        title: "Bai giang online",
        file_type: "link",
        mime_type: "text/uri-list",
        external_url: "https://notion.so/anatomy",
      }),
      companions: [],
    };
    expect(matchesDocumentFilter(pdfGroup, "pdf", "tim")).toBe(true);
    expect(matchesDocumentFilter(pdfGroup, "office", "docx")).toBe(true);
    expect(matchesDocumentFilter(pdfGroup, "link", "")).toBe(false);
    expect(matchesDocumentFilter(linkGroup, "link", "notion.so")).toBe(true);

    // Demo repository: 3-level nested folders, cycle guard, and safe deletion
    const repo = createDemoRepository();
    const courses = await repo.listCourses();
    const courseId = courses[0].course.id;

    const rootFolder = await repo.createDocumentFolder({
      course_id: courseId,
      name: "Tai lieu on thi",
    });
    const level2 = await repo.createDocumentFolder({
      course_id: courseId,
      parent_folder_id: rootFolder.id,
      name: "De cuong",
    });
    const level3 = await repo.createDocumentFolder({
      course_id: courseId,
      parent_folder_id: level2.id,
      name: "Noi khoa",
    });

    const listed = await repo.listDocumentFolders(courseId);
    expect(isFolderDescendant(listed, level3.id, rootFolder.id)).toBe(true);
    expect(isFolderDescendant(listed, rootFolder.id, level3.id)).toBe(false);
    expect(getFolderPathLabel(listed, level3.id)).toBe(
      "Tai lieu on thi / De cuong / Noi khoa"
    );

    await expect(
      repo.updateDocumentFolder(rootFolder.id, { parent_folder_id: level3.id })
    ).rejects.toThrow();

    const fileInLevel2 = await repo.createDocument({
      course_id: courseId,
      folder_id: level2.id,
      title: "De cuong tim mach",
      file_type: "pdf",
      mime_type: "application/pdf",
      drive_file_id: "/sample-textbook.pdf",
      file_size_bytes: 512,
    });

    // Safe delete level2 -> level3 & fileInLevel2 reparented to rootFolder (no files lost!)
    await repo.deleteDocumentFolder(level2.id);
    const foldersAfter = await repo.listDocumentFolders(courseId);
    const reparentedLevel3 = foldersAfter.find((f) => f.id === level3.id);
    expect(reparentedLevel3?.parent_folder_id).toBe(rootFolder.id);

    const movedDoc = await repo.getDocument(fileInLevel2.id);
    expect(movedDoc?.folder_id).toBe(rootFolder.id);
  });

  it("deletes extra notes and canvas boards cleanly in Workspace", async () => {
    const repo = createDemoRepository();
    const courses = await repo.listCourses();
    const courseId = courses[0].course.id;

    const note = await repo.createNote({
      course_id: courseId,
      chapter_id: null,
      title: "Ghi chu nhap tam",
    });
    const board = await repo.createCanvasBoard({
      course_id: courseId,
      chapter_id: null,
      title: "Bang ve nhap tam",
    });

    await repo.deleteNote(note.id);
    await repo.deleteCanvasBoard(board.id);

    const ws = await repo.getChapterWorkspaceData(courseId, "general");
    expect(ws?.notes.some((n) => n.id === note.id)).toBe(false);
    expect(ws?.canvasBoards.some((c) => c.id === board.id)).toBe(false);
  });

  it("seeds the 4 default folders once for existing and newly created courses", async () => {
    const repo = createDemoRepository();
    const semesters = await repo.listSemesters();
    const courses = await repo.listCourses();
    const existingCourseId = courses[1]?.course.id ?? courses[0].course.id;

    const seededExisting = await repo.listDocumentFolders(existingCourseId);
    expect(seededExisting.map((f) => f.name)).toEqual([
      ...DEFAULT_COURSE_DOCUMENT_FOLDERS,
    ]);

    // Deleting all folders must not cause them to respawn on next load
    for (const folder of seededExisting) {
      await repo.deleteDocumentFolder(folder.id);
    }
    const afterDeleteAll = await repo.listDocumentFolders(existingCourseId);
    expect(afterDeleteAll).toEqual([]);

    // Creating a new course automatically creates all 4 default folders
    const createdCourse = await repo.createCourse({
      semester_id: semesters[0].id,
      name: "Dược lý lâm sàng",
      category: "major",
    });
    const newCourseFolders = await repo.listDocumentFolders(createdCourse.id);
    expect(newCourseFolders.map((f) => f.name)).toEqual([
      ...DEFAULT_COURSE_DOCUMENT_FOLDERS,
    ]);
  });

  it("soft-deletes documents into Trash, restores them with annotations, and deletes permanently", async () => {
    const repo = createDemoRepository();
    const courses = await repo.listCourses();
    const courseId = courses[0].course.id;
    const folders = await repo.listDocumentFolders(courseId);
    const folderId = folders[0]?.id ?? null;

    const created = await repo.createDocument({
      course_id: courseId,
      folder_id: folderId,
      title: "Bai giang Tiet nieu",
      file_type: "pdf",
      mime_type: "application/pdf",
      drive_file_id: "/sample-textbook.pdf",
      file_size_bytes: 2048,
    });

    const ann = await repo.createPdfAnnotation({
      document_id: created.id,
      page_number: 1,
      annotation_type: "pin",
      color: "#4F46E5",
      selected_text: null,
      note_content: "Ghi chu quan trong",
      position_data: { x_pct: 50, y_pct: 50 },
    });

    // Soft-delete moves to Trash and hides from active lists without wiping annotations
    const trashed = await repo.softDeleteDocument(created.id);
    expect(trashed.deleted_at).toBeTruthy();

    const activeDocs = await repo.listDocuments(courseId);
    expect(activeDocs.some((d) => d.id === created.id)).toBe(false);

    const trashedDocs = await repo.listTrashedDocuments(courseId);
    expect(trashedDocs.some((d) => d.id === created.id)).toBe(true);

    const hubDuringTrash = await repo.getCourseHubData(courseId);
    expect(hubDuringTrash?.documents.some((d) => d.id === created.id)).toBe(false);
    expect(hubDuringTrash?.trashedDocuments.some((d) => d.id === created.id)).toBe(true);

    // Restore brings it back to original folder & preserves PDF annotations
    const restored = await repo.restoreDocument(created.id);
    expect(restored.deleted_at).toBeNull();
    expect(restored.folder_id).toBe(folderId);

    const restoredActive = await repo.listDocuments(courseId);
    expect(restoredActive.some((d) => d.id === created.id)).toBe(true);
    const restoredAnns = await repo.listPdfAnnotations(created.id);
    expect(restoredAnns.some((a) => a.id === ann.id)).toBe(true);

    // Soft-delete again -> permanent delete removes doc & annotations completely
    await repo.softDeleteDocument(created.id);
    await repo.deleteDocument(created.id);
    expect(await repo.getDocument(created.id)).toBeNull();
    expect((await repo.listTrashedDocuments(courseId)).some((d) => d.id === created.id)).toBe(
      false
    );
    expect((await repo.listPdfAnnotations(created.id)).length).toBe(0);
  });

  it("maps Ctrl/Cmd+Z and Ctrl/Cmd+Y / Ctrl+Shift+Z shortcuts for PDF ink undo/redo", () => {
    expect(
      resolvePdfInkShortcut({ key: "z", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false })
    ).toBe("undo");
    expect(
      resolvePdfInkShortcut({ key: "Z", ctrlKey: false, metaKey: true, altKey: false, shiftKey: false })
    ).toBe("undo");
    expect(
      resolvePdfInkShortcut({ key: "y", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false })
    ).toBe("redo");
    expect(
      resolvePdfInkShortcut({ key: "Y", ctrlKey: false, metaKey: true, altKey: false, shiftKey: false })
    ).toBe("redo");
    expect(
      resolvePdfInkShortcut({ key: "z", ctrlKey: true, metaKey: false, altKey: false, shiftKey: true })
    ).toBe("redo");
    expect(
      resolvePdfInkShortcut({ key: "z", ctrlKey: false, metaKey: true, altKey: false, shiftKey: true })
    ).toBe("redo");
    expect(
      resolvePdfInkShortcut({ key: "z", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false })
    ).toBeNull();
    expect(
      resolvePdfInkShortcut({ key: "z", ctrlKey: true, metaKey: false, altKey: true, shiftKey: false })
    ).toBeNull();
    expect(
      resolvePdfInkShortcut({ key: "s", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false })
    ).toBeNull();
  });

  it("reassigns note chapter cleanly and deduplicates concurrent workspace loads", async () => {
    const repo = createDemoRepository();
    const semesters = await repo.listSemesters();
    const course = await repo.createCourse({
      semester_id: semesters[0].id,
      name: "Nội khoa test note",
      category: "major",
    });
    const chapter = await repo.createChapter({
      course_id: course.id,
      title: "Hô hấp cơ bản",
    });

    // Concurrent calls for the same brand-new chapter must only create 1 default note & 1 canvas
    const [ws1, ws2] = await Promise.all([
      repo.getChapterWorkspaceData(course.id, chapter.id),
      repo.getChapterWorkspaceData(course.id, chapter.id),
    ]);
    expect(ws1?.notes).toHaveLength(1);
    expect(ws2?.notes).toHaveLength(1);
    expect(ws1?.canvasBoards).toHaveLength(1);

    // Create a note in "general" (chapter_id = null), then move it into the chapter
    const orphanNote = await repo.createNote({
      course_id: course.id,
      chapter_id: null,
      title: "Ghi chú lạc chương",
    });
    const moved = await repo.updateNoteChapter(orphanNote.id, chapter.id);
    expect(moved.chapter_id).toBe(chapter.id);

    const chapterWsAfter = await repo.getChapterWorkspaceData(course.id, chapter.id);
    expect(chapterWsAfter?.notes.some((n) => n.id === orphanNote.id)).toBe(true);
    const generalWsAfter = await repo.getChapterWorkspaceData(course.id, "general");
    expect(generalWsAfter?.notes.some((n) => n.id === orphanNote.id)).toBe(false);
  });
});
