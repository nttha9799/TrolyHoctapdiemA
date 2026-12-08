import { describe, expect, it } from "vitest";
import {
  calculateLruEviction,
  DEFAULT_PDF_CACHE_MAX_BYTES,
  type LruEntry,
} from "@/lib/db/dexie";

describe("dexie LRU cache budget helper", () => {
  it("defaults PDF cache budget to 300 MB", () => {
    expect(DEFAULT_PDF_CACHE_MAX_BYTES).toBe(300 * 1024 * 1024);
  });

  it("does not evict when incoming item fits within budget", () => {
    const entries: LruEntry[] = [
      { key: "doc-1", sizeBytes: 100, lastAccessedAt: 1000 },
      { key: "doc-2", sizeBytes: 150, lastAccessedAt: 2000 },
    ];

    const plan = calculateLruEviction(entries, 50, "doc-3", 300);

    expect(plan).toEqual({
      canStore: true,
      evictKeys: [],
      projectedTotalBytes: 300,
    });
  });

  it("evicts oldest lastAccessedAt entries until incoming item fits", () => {
    const entries: LruEntry[] = [
      { key: "doc-mid", sizeBytes: 120, lastAccessedAt: 2000 },
      { key: "doc-oldest", sizeBytes: 100, lastAccessedAt: 1000 },
      { key: "doc-newest", sizeBytes: 110, lastAccessedAt: 3000 },
    ];

    // Current total = 330, max = 300, incoming = 150 -> need other <= 150
    // Evict doc-oldest (remaining 230), then evict doc-mid (remaining 110 <= 150)
    const plan = calculateLruEviction(entries, 150, "doc-4", 300);

    expect(plan.canStore).toBe(true);
    expect(plan.evictKeys).toEqual(["doc-oldest", "doc-mid"]);
    expect(plan.projectedTotalBytes).toBe(260);
  });

  it("replaces an existing key without counting its previous size twice", () => {
    const entries: LruEntry[] = [
      { key: "doc-1", sizeBytes: 200, lastAccessedAt: 1000 },
      { key: "doc-2", sizeBytes: 100, lastAccessedAt: 2000 },
    ];

    // Updating doc-1 from 200 -> 180 with maxBytes = 300 keeps doc-2 intact
    const plan = calculateLruEviction(entries, 180, "doc-1", 300);

    expect(plan).toEqual({
      canStore: true,
      evictKeys: [],
      projectedTotalBytes: 280,
    });
  });

  it("refuses to store and preserves cache when single item exceeds maxBytes", () => {
    const entries: LruEntry[] = [
      { key: "doc-1", sizeBytes: 120, lastAccessedAt: 1000 },
    ];

    const plan = calculateLruEviction(entries, 400, "doc-huge", 300);

    expect(plan).toEqual({
      canStore: false,
      evictKeys: [],
      projectedTotalBytes: 120,
    });
  });

  it("handles zero or negative maxBytes gracefully", () => {
    const entries: LruEntry[] = [
      { key: "doc-1", sizeBytes: 50, lastAccessedAt: 1000 },
    ];

    const plan = calculateLruEviction(entries, 10, "doc-2", 0);

    expect(plan.canStore).toBe(false);
    expect(plan.evictKeys).toEqual([]);
  });
});
