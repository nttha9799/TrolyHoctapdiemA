import Dexie, { type Table } from "dexie";

export const DEFAULT_PDF_CACHE_MAX_BYTES = 300 * 1024 * 1024; // 300 MB (iPadOS safe cap)
export const DEFAULT_SNAPSHOT_CACHE_MAX_BYTES = 50 * 1024 * 1024; // 50 MB

export interface PdfCacheRecord {
  documentId: string;
  updatedAt: string;
  sizeBytes: number;
  lastAccessedAt: number;
  blob: Blob;
  title?: string;
}

export interface SnapshotCacheRecord {
  key: string;
  sizeBytes: number;
  lastAccessedAt: number;
  blob: Blob;
  mimeType: string;
}

export type PendingSyncEntityType = "note" | "canvas";

export interface PendingSyncRecord {
  id: string;
  entityType: PendingSyncEntityType;
  entityId: string;
  updatedAt: string;
  payload: unknown;
}

export interface DemoStoreRecord {
  key: string;
  data: unknown;
}

export interface LruEntry {
  key: string;
  sizeBytes: number;
  lastAccessedAt: number;
}

export interface LruEvictionPlan {
  canStore: boolean;
  evictKeys: string[];
  projectedTotalBytes: number;
}

/**
 * Pure LRU eviction planner.
 * Computes which existing entries (oldest `lastAccessedAt` first) must be evicted
 * so that adding/updating `incomingKey` with `incomingSizeBytes` fits within `maxBytes`.
 */
export function calculateLruEviction(
  entries: readonly LruEntry[],
  incomingSizeBytes: number,
  incomingKey: string,
  maxBytes: number = DEFAULT_PDF_CACHE_MAX_BYTES
): LruEvictionPlan {
  const safeIncomingSize = Math.max(0, incomingSizeBytes);
  if (maxBytes <= 0 || safeIncomingSize > maxBytes) {
    const existingTotal = entries.reduce((sum, item) => sum + Math.max(0, item.sizeBytes), 0);
    return {
      canStore: false,
      evictKeys: [],
      projectedTotalBytes: existingTotal,
    };
  }

  const others = entries
    .filter((entry) => entry.key !== incomingKey)
    .slice()
    .sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);

  let currentOtherBytes = others.reduce(
    (sum, entry) => sum + Math.max(0, entry.sizeBytes),
    0
  );

  const evictKeys: string[] = [];
  for (const candidate of others) {
    if (currentOtherBytes + safeIncomingSize <= maxBytes) {
      break;
    }
    evictKeys.push(candidate.key);
    currentOtherBytes -= Math.max(0, candidate.sizeBytes);
  }

  return {
    canStore: currentOtherBytes + safeIncomingSize <= maxBytes,
    evictKeys,
    projectedTotalBytes: currentOtherBytes + safeIncomingSize,
  };
}

export class StudyOSDB extends Dexie {
  pdfCache!: Table<PdfCacheRecord, string>;
  snapshotCache!: Table<SnapshotCacheRecord, string>;
  pendingSync!: Table<PendingSyncRecord, string>;
  demoStore!: Table<DemoStoreRecord, string>;

  constructor() {
    super("StudyOSDB");
    this.version(1).stores({
      pdfCache: "documentId, updatedAt, sizeBytes, lastAccessedAt",
      snapshotCache: "key, sizeBytes, lastAccessedAt",
      pendingSync: "id, entityType, entityId, updatedAt",
      demoStore: "key",
    });
  }
}

let dbInstance: StudyOSDB | null = null;

export function hasIndexedDb(): boolean {
  return typeof indexedDB !== "undefined";
}

export function getStudyOSDb(): StudyOSDB | null {
  if (!hasIndexedDb()) {
    return null;
  }
  if (!dbInstance) {
    dbInstance = new StudyOSDB();
  }
  return dbInstance;
}

export interface PdfCacheStats {
  count: number;
  totalBytes: number;
  maxBytes: number;
  entries: Array<{
    documentId: string;
    title?: string;
    sizeBytes: number;
    lastAccessedAt: number;
    updatedAt: string;
  }>;
}

export async function getCachedPdf(
  documentId: string,
  updatedAt: string
): Promise<Blob | null> {
  const db = getStudyOSDb();
  if (!db) return null;

  const record = await db.pdfCache.get(documentId);
  if (!record) return null;

  if (record.updatedAt !== updatedAt) {
    await db.pdfCache.delete(documentId);
    return null;
  }

  await db.pdfCache.update(documentId, { lastAccessedAt: Date.now() });
  return record.blob;
}

export async function putCachedPdf(
  documentId: string,
  updatedAt: string,
  blob: Blob,
  title?: string,
  maxBytes: number = DEFAULT_PDF_CACHE_MAX_BYTES
): Promise<boolean> {
  const db = getStudyOSDb();
  if (!db) return false;

  const sizeBytes = blob.size;
  let stored = false;

  await db.transaction("rw", db.pdfCache, async () => {
    const existing = await db.pdfCache.toArray();
    const plan = calculateLruEviction(
      existing.map((item) => ({
        key: item.documentId,
        sizeBytes: item.sizeBytes,
        lastAccessedAt: item.lastAccessedAt,
      })),
      sizeBytes,
      documentId,
      maxBytes
    );

    if (!plan.canStore) {
      stored = false;
      return;
    }

    if (plan.evictKeys.length > 0) {
      await db.pdfCache.bulkDelete(plan.evictKeys);
    }

    await db.pdfCache.put({
      documentId,
      updatedAt,
      sizeBytes,
      lastAccessedAt: Date.now(),
      blob,
      title,
    });
    stored = true;
  });

  return stored;
}

export async function getPdfCacheStats(
  maxBytes: number = DEFAULT_PDF_CACHE_MAX_BYTES
): Promise<PdfCacheStats> {
  const db = getStudyOSDb();
  if (!db) {
    return { count: 0, totalBytes: 0, maxBytes, entries: [] };
  }

  const items = await db.pdfCache.toArray();
  const totalBytes = items.reduce((sum, item) => sum + item.sizeBytes, 0);

  return {
    count: items.length,
    totalBytes,
    maxBytes,
    entries: items
      .slice()
      .sort((a, b) => b.lastAccessedAt - a.lastAccessedAt)
      .map((item) => ({
        documentId: item.documentId,
        title: item.title,
        sizeBytes: item.sizeBytes,
        lastAccessedAt: item.lastAccessedAt,
        updatedAt: item.updatedAt,
      })),
  };
}

export async function deleteCachedPdf(documentId: string): Promise<void> {
  const db = getStudyOSDb();
  if (!db) return;
  try {
    await db.pdfCache.delete(documentId);
  } catch {
    // Ignore cache delete errors
  }
}

export async function clearPdfCache(): Promise<void> {
  const db = getStudyOSDb();
  if (!db) return;
  await db.pdfCache.clear();
}

export async function putSnapshotBlob(
  key: string,
  blob: Blob,
  mimeType: string,
  maxBytes: number = DEFAULT_SNAPSHOT_CACHE_MAX_BYTES
): Promise<boolean> {
  const db = getStudyOSDb();
  if (!db) return false;

  const sizeBytes = blob.size;
  let stored = false;

  await db.transaction("rw", db.snapshotCache, async () => {
    const existing = await db.snapshotCache.toArray();
    const plan = calculateLruEviction(
      existing.map((item) => ({
        key: item.key,
        sizeBytes: item.sizeBytes,
        lastAccessedAt: item.lastAccessedAt,
      })),
      sizeBytes,
      key,
      maxBytes
    );

    if (!plan.canStore) {
      stored = false;
      return;
    }

    if (plan.evictKeys.length > 0) {
      await db.snapshotCache.bulkDelete(plan.evictKeys);
    }

    await db.snapshotCache.put({
      key,
      sizeBytes,
      lastAccessedAt: Date.now(),
      blob,
      mimeType,
    });
    stored = true;
  });

  return stored;
}

export async function getSnapshotBlob(
  key: string
): Promise<{ blob: Blob; mimeType: string } | null> {
  const db = getStudyOSDb();
  if (!db) return null;

  const record = await db.snapshotCache.get(key);
  if (!record) return null;

  await db.snapshotCache.update(key, { lastAccessedAt: Date.now() });
  return { blob: record.blob, mimeType: record.mimeType };
}

export async function queuePendingSync(
  item: Omit<PendingSyncRecord, "id"> & { id?: string }
): Promise<string | null> {
  const db = getStudyOSDb();
  if (!db) return null;

  const id = item.id ?? `${item.entityType}:${item.entityId}`;
  await db.pendingSync.put({
    id,
    entityType: item.entityType,
    entityId: item.entityId,
    updatedAt: item.updatedAt,
    payload: item.payload,
  });
  return id;
}

export async function getPendingSyncItems(): Promise<PendingSyncRecord[]> {
  const db = getStudyOSDb();
  if (!db) return [];
  return db.pendingSync.orderBy("updatedAt").toArray();
}

export async function removePendingSyncItem(id: string): Promise<void> {
  const db = getStudyOSDb();
  if (!db) return;
  await db.pendingSync.delete(id);
}
