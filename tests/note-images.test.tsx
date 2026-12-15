import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TipTapMathEditor } from "@/components/editor/TipTapMathEditor";
import type { Note } from "@/types/database";

const mockPutSnapshotBlob = vi.fn(async () => true);
const mockGetSnapshotBlob = vi.fn(async () => null);
const mockUploadSnapshotBlobToDrive = vi.fn(async () => "drive-note-img-1");

vi.mock("@/lib/db/dexie", () => ({
  putSnapshotBlob: (...args: unknown[]) => mockPutSnapshotBlob(...(args as [])),
  getSnapshotBlob: (...args: unknown[]) => mockGetSnapshotBlob(...(args as [])),
}));

vi.mock("@/lib/drive/background-snapshot-sync", () => ({
  uploadSnapshotBlobToDrive: (...args: unknown[]) =>
    mockUploadSnapshotBlobToDrive(...(args as [])),
}));

describe("TipTapMathEditor Rich-Text Image Insertion", () => {
  const sampleNote: Note = {
    id: "note-1",
    user_id: "user-1",
    course_id: "course-anat",
    chapter_id: "chap-1",
    title: "Ghi chú Giải phẫu",
    content_json: { type: "doc", content: [{ type: "paragraph" }] },
    content_text: "",
    created_at: "2026-12-15T00:00:00.000Z",
    updated_at: "2026-12-15T00:00:00.000Z",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window.navigator, "onLine", {
      value: true,
      configurable: true,
    });

    // Mock createImageBitmap + Canvas 2D context for jsdom image compression
    (globalThis as Record<string, unknown>).createImageBitmap = vi.fn(async () => ({
      width: 2400,
      height: 1200,
      close: vi.fn(),
    }));

    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
      drawImage: vi.fn(),
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext;

    HTMLCanvasElement.prototype.toBlob = vi.fn((cb: BlobCallback, mime?: string) => {
      cb(new Blob(["compressed-bytes"], { type: mime || "image/webp" }));
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders insert-image toolbar button, compresses picked image, uploads to Drive, and saves lightweight node", async () => {
    const onSave = vi.fn<
      (payload: {
        noteId?: string;
        title: string;
        content_json: Record<string, unknown>;
        content_text: string;
      }) => Promise<void>
    >(async () => undefined);

    render(
      <TipTapMathEditor
        note={sampleNote}
        driveConnected={true}
        syncState="saved"
        onSave={onSave}
      />
    );

    const toolbarBtn = screen.getByRole("button", { name: "Chèn ảnh vào ghi chú" });
    expect(toolbarBtn).toBeTruthy();

    const fileInput = screen.getByLabelText("Chọn ảnh chèn vào ghi chú") as HTMLInputElement;
    const pickedFile = new File(["raw-image"], "heart-diagram.png", {
      type: "image/png",
    });

    fireEvent.change(fileInput, { target: { files: [pickedFile] } });

    await waitFor(() => {
      expect(mockPutSnapshotBlob).toHaveBeenCalledTimes(1);
      expect(mockUploadSnapshotBlobToDrive).toHaveBeenCalledTimes(1);
    });

    expect(mockUploadSnapshotBlobToDrive).toHaveBeenCalledWith(
      expect.objectContaining({
        courseId: "course-anat",
        chapterId: "chap-1",
        title: "Ghi chú Giải phẫu - heart-diagram",
      })
    );

    await waitFor(
      () => {
        expect(onSave).toHaveBeenCalled();
      },
      { timeout: 3000 }
    );

    const savedPayload = onSave.mock.calls.at(-1)?.[0] as unknown as {
      noteId?: string;
      content_json: { content?: Array<{ type?: string; attrs?: Record<string, unknown> }> };
    };
    const imgNode = savedPayload.content_json.content?.find((b) => b.type === "image");
    expect(savedPayload.noteId).toBe("note-1");
    expect(imgNode?.attrs).toMatchObject({
      src: "/api/drive/file/drive-note-img-1",
      driveFileId: "drive-note-img-1",
      caption: "heart-diagram",
    });
  });

  it("shows fallback error UI when a dexie-only note image is missing locally instead of hanging", async () => {
    const noteWithMissingLocalImg: Note = {
      ...sampleNote,
      id: "note-missing-img",
      content_json: {
        type: "doc",
        content: [
          {
            type: "image",
            attrs: {
              src: "dexie://note-img-missing",
              localBlobKey: "note-img-missing",
              driveFileId: "",
              caption: "Sơ đồ tim",
            },
          },
        ],
      },
    };

    render(
      <TipTapMathEditor
        note={noteWithMissingLocalImg}
        driveConnected={false}
        onSave={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(
        screen.getByText("Không thể tải ảnh từ bộ nhớ / Drive")
      ).toBeTruthy();
    });
  });

  it("renders a loaded note image cleanly inside not-prose without extra caption, zoom label, or inline Drive badge", async () => {
    const noteWithDriveImg: Note = {
      ...sampleNote,
      id: "note-drive-img",
      content_json: {
        type: "doc",
        content: [
          {
            type: "image",
            attrs: {
              src: "/api/drive/file/drive-note-img-clean",
              localBlobKey: "",
              driveFileId: "drive-note-img-clean",
              caption: "Sơ đồ tuần hoàn",
              alt: "Sơ đồ tuần hoàn",
            },
          },
        ],
      },
    };

    const { container } = render(
      <TipTapMathEditor
        note={noteWithDriveImg}
        driveConnected={true}
        onSave={vi.fn()}
      />
    );

    const img = await waitFor(() => {
      const el = screen.getByRole("img", { name: "Sơ đồ tuần hoàn" });
      expect(el).toBeTruthy();
      return el;
    });

    expect(img.closest(".not-prose")).toBeTruthy();
    expect(screen.queryByText("Phóng to")).toBeNull();
    expect(screen.queryByText("Drive")).toBeNull();
    expect(container.querySelector("figcaption")).toBeNull();
    expect(screen.queryByRole("button", { name: "Xóa ảnh khỏi ghi chú" })).toBeNull();
  });
});
