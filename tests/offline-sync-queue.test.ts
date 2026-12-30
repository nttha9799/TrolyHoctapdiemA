import { describe, expect, it } from "vitest";
import {
  stripDataUrlsFromScene,
  hydrateSceneFiles,
} from "@/lib/canvas-utils";

describe("offline canvas scene sync integrity", () => {
  it("strips embedded data URLs while preserving fileMap pointers for offline & Drive sync", () => {
    const scene = {
      elements: [
        { id: "img-1", type: "image", fileId: "file-abc", isDeleted: false },
      ],
      appState: {
        viewBackgroundColor: "#ffffff",
        scrollX: -120,
        scrollY: 45,
      },
      files: {
        "file-abc": {
          id: "file-abc",
          mimeType: "image/webp",
          dataURL: "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=",
          driveFileId: "drive-file-1",
          localBlobKey: "snap-1",
        },
      },
      fileMap: {
        "file-abc": {
          mimeType: "image/webp",
          driveFileId: "drive-file-1",
          localBlobKey: "snap-1",
        },
      },
    };

    const { cleanedScene, extractedFiles } = stripDataUrlsFromScene(scene);

    expect(extractedFiles).toHaveLength(1);
    expect(extractedFiles[0].fileId).toBe("file-abc");
    const strippedEntry = (
      cleanedScene as {
        files?: Record<string, { dataURL?: string; driveFileId?: string; localBlobKey?: string }>;
      }
    ).files?.["file-abc"];
    expect(strippedEntry?.dataURL).toBeUndefined();
    expect(strippedEntry).toMatchObject({
      driveFileId: "drive-file-1",
      localBlobKey: "snap-1",
    });
    expect(
      (cleanedScene as { fileMap?: Record<string, { driveFileId?: string; localBlobKey?: string }> })
        .fileMap?.["file-abc"]
    ).toMatchObject({
      driveFileId: "drive-file-1",
      localBlobKey: "snap-1",
    });
    expect(
      (cleanedScene as { appState?: { scrollX?: number; scrollY?: number } }).appState
    ).toMatchObject({
      scrollX: -120,
      scrollY: 45,
    });
  });

  it("rehydrates image blobs from local Dexie cache before attempting Drive fetch", async () => {
    let driveCalls = 0;
    const localBlob = new Blob(["cached-image"], { type: "image/webp" });

    const hydrated = await hydrateSceneFiles(
      {
        fileMap: {
          "file-local": {
            mimeType: "image/webp",
            localBlobKey: "snap-local",
            driveFileId: "drive-fallback",
          },
        },
      },
      {
        resolveLocalBlob: async (key) => (key === "snap-local" ? localBlob : null),
        fetchDriveFile: async () => {
          driveCalls += 1;
          return null;
        },
      }
    );

    expect(driveCalls).toBe(0);
    const files = hydrated.files as Record<string, { dataURL?: string }>;
    expect(files["file-local"]?.dataURL).toMatch(/^data:image\/webp;base64,/);
  });
});
