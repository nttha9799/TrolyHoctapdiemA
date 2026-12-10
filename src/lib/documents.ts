import type { DocumentFileType, StudyDocument } from "@/types/database";

export const OFFICE_FILE_TYPES = new Set<DocumentFileType>([
  "word",
  "powerpoint",
  "excel",
]);

export function isPreviewableDocument(
  doc: Pick<StudyDocument, "file_type"> | null | undefined
): boolean {
  if (!doc) return false;
  return doc.file_type === "pdf" || doc.file_type === "image";
}

export function isMediaDocument(
  doc: Pick<StudyDocument, "file_type"> | null | undefined
): boolean {
  if (!doc) return false;
  return doc.file_type === "video" || doc.file_type === "audio";
}

export function isOfficeDocument(
  doc: Pick<StudyDocument, "file_type"> | null | undefined
): boolean {
  if (!doc) return false;
  return OFFICE_FILE_TYPES.has(doc.file_type);
}

const KNOWN_EXT_REGEX =
  /\.(pdf|docx?|pptx?|xlsx?|png|jpe?g|webp|mp4|mov|webm|m4v|mp3|m4a|wav|txt|md|csv|zip|rar)$/i;

/**
 * Strips known document/image extensions and collapses spaces so paired files
 * (e.g. "Chuong 1.pptx" and "Chuong 1.pdf") share the exact same stem key.
 */
export function normalizeDocumentStem(rawTitle: string): string {
  const withoutExt = rawTitle.trim().replace(KNOWN_EXT_REGEX, "");
  return withoutExt.trim().replace(/\s+/g, " ").toLowerCase().normalize("NFC");
}

export interface DocumentTypeMeta {
  label: string;
  shortLabel: string;
  extHint: string;
  badgeClass: string;
}

export function getDocumentTypeMeta(fileType: DocumentFileType): DocumentTypeMeta {
  switch (fileType) {
    case "pdf":
      return {
        label: "PDF",
        shortLabel: "PDF",
        extHint: ".pdf",
        badgeClass:
          "border-rose-300/80 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200",
      };
    case "image":
      return {
        label: "Ảnh",
        shortLabel: "Ảnh",
        extHint: ".png/.jpg",
        badgeClass:
          "border-purple-300/80 bg-purple-50 text-purple-800 dark:border-purple-900 dark:bg-purple-950/50 dark:text-purple-200",
      };
    case "word":
      return {
        label: "Word",
        shortLabel: "DOCX",
        extHint: ".docx",
        badgeClass:
          "border-sky-300/80 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-200",
      };
    case "powerpoint":
      return {
        label: "PowerPoint",
        shortLabel: "PPTX",
        extHint: ".pptx",
        badgeClass:
          "border-orange-300/80 bg-orange-50 text-orange-800 dark:border-orange-900 dark:bg-orange-950/50 dark:text-orange-200",
      };
    case "excel":
      return {
        label: "Excel",
        shortLabel: "XLSX",
        extHint: ".xlsx",
        badgeClass:
          "border-emerald-300/80 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200",
      };
    case "video":
      return {
        label: "Video",
        shortLabel: "VIDEO",
        extHint: ".mp4",
        badgeClass:
          "border-indigo-300/80 bg-indigo-50 text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200",
      };
    case "audio":
      return {
        label: "Audio",
        shortLabel: "AUDIO",
        extHint: ".mp3",
        badgeClass:
          "border-amber-300/80 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200",
      };
    case "text":
      return {
        label: "Văn bản",
        shortLabel: "TXT",
        extHint: ".txt",
        badgeClass:
          "border-slate-300/80 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-200",
      };
    case "archive":
      return {
        label: "Tệp nén",
        shortLabel: "ZIP",
        extHint: ".zip",
        badgeClass:
          "border-zinc-300/80 bg-zinc-50 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900/50 dark:text-zinc-200",
      };
  }
}

export interface GroupedCourseDocument {
  key: string;
  primary: StudyDocument;
  companions: StudyDocument[];
}

function getTypePriority(fileType: DocumentFileType): number {
  switch (fileType) {
    case "pdf":
      return 0;
    case "image":
      return 1;
    case "powerpoint":
      return 2;
    case "word":
      return 3;
    case "excel":
      return 4;
    case "video":
      return 5;
    case "audio":
      return 6;
    case "text":
      return 7;
    case "archive":
      return 8;
  }
}

/**
 * Groups paired previewable (PDF/Image) and Office (Word/PPT/Excel) documents
 * by explicit `linked_document_id` OR matching normalized stem so each pair
 * shows as a single clean entry in the Course library & Workspace switcher.
 */
export function groupCourseDocuments(
  docs: StudyDocument[]
): GroupedCourseDocument[] {
  if (docs.length === 0) return [];

  const byId = new Map<string, StudyDocument>();
  for (const doc of docs) {
    byId.set(doc.id, doc);
  }

  // Build union-find / connected components via explicit linked_document_id and matching stems
  const parent = new Map<string, string>();
  for (const doc of docs) {
    parent.set(doc.id, doc.id);
  }

  const find = (id: string): string => {
    let curr = id;
    while (parent.get(curr) !== curr) {
      curr = parent.get(curr) ?? curr;
    }
    let node = id;
    while (node !== curr) {
      const next = parent.get(node) ?? curr;
      parent.set(node, curr);
      node = next;
    }
    return curr;
  };

  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      parent.set(rb, ra);
    }
  };

  // 1. Explicit links
  for (const doc of docs) {
    if (doc.linked_document_id && byId.has(doc.linked_document_id)) {
      union(doc.id, doc.linked_document_id);
    }
  }

  // 2. Automatic stem matching across previewable <-> office (including within same course/chapter)
  const stemPreviewAnchor = new Map<string, string>();
  const stemOfficeAnchor = new Map<string, string>();

  for (const doc of docs) {
    const stem = normalizeDocumentStem(doc.title);
    if (!stem) continue;
    const scopeKey = `${doc.course_id}::${doc.chapter_id ?? "course"}::${stem}`;

    if (isPreviewableDocument(doc)) {
      if (!stemPreviewAnchor.has(scopeKey)) {
        stemPreviewAnchor.set(scopeKey, doc.id);
      }
      const officeId = stemOfficeAnchor.get(scopeKey);
      if (officeId) {
        union(doc.id, officeId);
      }
    } else if (isOfficeDocument(doc)) {
      if (!stemOfficeAnchor.has(scopeKey)) {
        stemOfficeAnchor.set(scopeKey, doc.id);
      }
      const previewId = stemPreviewAnchor.get(scopeKey);
      if (previewId) {
        union(previewId, doc.id);
      }
    }
  }

  // Fallback cross-chapter stem match when one file was uploaded from Course Hub and its pair inside Chapter Workspace
  const courseStemPreview = new Map<string, string>();
  const courseStemOffice = new Map<string, string>();
  for (const doc of docs) {
    const stem = normalizeDocumentStem(doc.title);
    if (!stem) continue;
    const scopeKey = `${doc.course_id}::${stem}`;
    if (isPreviewableDocument(doc)) {
      if (!courseStemPreview.has(scopeKey)) courseStemPreview.set(scopeKey, doc.id);
      const oid = courseStemOffice.get(scopeKey);
      if (oid) union(doc.id, oid);
    } else if (isOfficeDocument(doc)) {
      if (!courseStemOffice.has(scopeKey)) courseStemOffice.set(scopeKey, doc.id);
      const pid = courseStemPreview.get(scopeKey);
      if (pid) union(pid, doc.id);
    }
  }

  const buckets = new Map<string, StudyDocument[]>();
  for (const doc of docs) {
    const root = find(doc.id);
    const list = buckets.get(root) ?? [];
    list.push(doc);
    buckets.set(root, list);
  }

  const groups: GroupedCourseDocument[] = [];
  for (const [rootKey, list] of buckets.entries()) {
    const sorted = list.slice().sort((a, b) => {
      const pDiff = getTypePriority(a.file_type) - getTypePriority(b.file_type);
      if (pDiff !== 0) return pDiff;
      return b.created_at.localeCompare(a.created_at);
    });
    const [primary, ...companions] = sorted;
    groups.push({
      key: primary.id || rootKey,
      primary,
      companions,
    });
  }

  // Keep newest primary/companion group first based on original order
  const orderMap = new Map(docs.map((d, idx) => [d.id, idx]));
  groups.sort(
    (a, b) =>
      Math.min(orderMap.get(a.primary.id) ?? 999, ...a.companions.map((c) => orderMap.get(c.id) ?? 999)) -
      Math.min(orderMap.get(b.primary.id) ?? 999, ...b.companions.map((c) => orderMap.get(c.id) ?? 999))
  );

  return groups;
}

export function getGoogleDriveViewUrl(driveFileId: string): string | null {
  if (!driveFileId || driveFileId.startsWith("/") || driveFileId.startsWith("demo-")) {
    return null;
  }
  return `https://drive.google.com/file/d/${encodeURIComponent(driveFileId)}/view`;
}

export function getDocumentDownloadUrl(doc: StudyDocument): string {
  if (doc.drive_file_id.startsWith("/")) {
    return doc.drive_file_id;
  }
  if (doc.drive_file_id.startsWith("demo-")) {
    return "/sample-textbook.pdf";
  }
  const meta = getDocumentTypeMeta(doc.file_type);
  const safeName = doc.title.toLowerCase().endsWith(meta.extHint)
    ? doc.title
    : `${doc.title}${meta.extHint}`;
  return `/api/drive/file/${encodeURIComponent(doc.drive_file_id)}?download=1&name=${encodeURIComponent(safeName)}`;
}
