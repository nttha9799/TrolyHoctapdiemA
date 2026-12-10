import type { DocumentFileType, DocumentFolder, StudyDocument } from "@/types/database";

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

export function isLinkDocument(
  doc: Pick<StudyDocument, "file_type"> | null | undefined
): boolean {
  if (!doc) return false;
  return doc.file_type === "link";
}

export function isValidExternalHttpUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const url = new URL(rawUrl.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function extractYouTubeVideoId(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || !isValidExternalHttpUrl(rawUrl)) return null;
  try {
    const url = new URL(rawUrl.trim());
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : null;
    }
    if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
      if (url.pathname === "/watch") {
        const id = url.searchParams.get("v");
        return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : null;
      }
      const parts = url.pathname.split("/").filter(Boolean);
      if ((parts[0] === "embed" || parts[0] === "shorts" || parts[0] === "live") && parts[1]) {
        return /^[A-Za-z0-9_-]{6,20}$/.test(parts[1]) ? parts[1] : null;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function getDomainLabel(rawUrl: string | null | undefined): string {
  if (!rawUrl) return "web";
  try {
    const url = new URL(rawUrl.trim());
    return url.hostname.replace(/^www\./, "");
  } catch {
    return "web";
  }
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
          "border-rose-400/80 bg-rose-100 text-rose-900 dark:border-rose-500/70 dark:bg-rose-900/90 dark:text-rose-50",
      };
    case "image":
      return {
        label: "Ảnh",
        shortLabel: "Ảnh",
        extHint: ".png/.jpg",
        badgeClass:
          "border-purple-400/80 bg-purple-100 text-purple-900 dark:border-purple-500/70 dark:bg-purple-900/90 dark:text-purple-50",
      };
    case "word":
      return {
        label: "Word",
        shortLabel: "DOCX",
        extHint: ".docx",
        badgeClass:
          "border-sky-400/80 bg-sky-100 text-sky-900 dark:border-sky-500/70 dark:bg-sky-900/90 dark:text-sky-50",
      };
    case "powerpoint":
      return {
        label: "PowerPoint",
        shortLabel: "PPTX",
        extHint: ".pptx",
        badgeClass:
          "border-orange-400/80 bg-orange-100 text-orange-900 dark:border-orange-500/70 dark:bg-orange-900/90 dark:text-orange-50",
      };
    case "excel":
      return {
        label: "Excel",
        shortLabel: "XLSX",
        extHint: ".xlsx",
        badgeClass:
          "border-emerald-400/80 bg-emerald-100 text-emerald-900 dark:border-emerald-500/70 dark:bg-emerald-900/90 dark:text-emerald-50",
      };
    case "video":
      return {
        label: "Video",
        shortLabel: "VIDEO",
        extHint: ".mp4",
        badgeClass:
          "border-indigo-400/80 bg-indigo-100 text-indigo-900 dark:border-indigo-500/70 dark:bg-indigo-900/90 dark:text-indigo-50",
      };
    case "audio":
      return {
        label: "Audio",
        shortLabel: "AUDIO",
        extHint: ".mp3",
        badgeClass:
          "border-amber-400/80 bg-amber-100 text-amber-900 dark:border-amber-500/70 dark:bg-amber-900/90 dark:text-amber-50",
      };
    case "text":
      return {
        label: "Văn bản",
        shortLabel: "TXT",
        extHint: ".txt",
        badgeClass:
          "border-slate-400/80 bg-slate-100 text-slate-900 dark:border-slate-500/70 dark:bg-slate-800 dark:text-slate-100",
      };
    case "archive":
      return {
        label: "Tệp nén",
        shortLabel: "ZIP",
        extHint: ".zip",
        badgeClass:
          "border-zinc-400/80 bg-zinc-100 text-zinc-900 dark:border-zinc-500/70 dark:bg-zinc-800 dark:text-zinc-100",
      };
    case "link":
      return {
        label: "Link web",
        shortLabel: "LINK",
        extHint: "URL",
        badgeClass:
          "border-fuchsia-400/80 bg-fuchsia-100 text-fuchsia-900 dark:border-fuchsia-500/70 dark:bg-fuchsia-900/90 dark:text-fuchsia-50",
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
    case "link":
      return 9;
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

export function getFaviconUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || !isValidExternalHttpUrl(rawUrl)) return null;
  try {
    const url = new URL(rawUrl.trim());
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(url.hostname)}&sz=64`;
  } catch {
    return null;
  }
}

const MIME_TO_EXT_LABEL: Record<string, string> = {
  "application/pdf": "PDF",
  "image/png": "PNG",
  "image/jpeg": "JPG",
  "image/jpg": "JPG",
  "image/webp": "WEBP",
  "image/gif": "GIF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
  "application/msword": "DOC",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PPTX",
  "application/vnd.ms-powerpoint": "PPT",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "XLSX",
  "application/vnd.ms-excel": "XLS",
  "video/mp4": "MP4",
  "video/quicktime": "MOV",
  "video/webm": "WEBM",
  "video/x-m4v": "M4V",
  "audio/mpeg": "MP3",
  "audio/mp3": "MP3",
  "audio/mp4": "M4A",
  "audio/x-m4a": "M4A",
  "audio/wav": "WAV",
  "audio/x-wav": "WAV",
  "text/markdown": "MD",
  "text/x-markdown": "MD",
  "text/plain": "TXT",
  "text/csv": "CSV",
  "application/zip": "ZIP",
  "application/x-zip-compressed": "ZIP",
  "application/vnd.rar": "RAR",
  "application/x-rar-compressed": "RAR",
};

export function getDocumentExtensionBadge(
  doc: Pick<StudyDocument, "title" | "file_type" | "mime_type" | "external_url">
): { label: string; badgeClass: string } {
  const typeMeta = getDocumentTypeMeta(doc.file_type);
  if (doc.file_type === "link") {
    return {
      label: "Link",
      badgeClass: typeMeta.badgeClass,
    };
  }

  const normalizedMime = (doc.mime_type ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (normalizedMime && MIME_TO_EXT_LABEL[normalizedMime]) {
    return {
      label: MIME_TO_EXT_LABEL[normalizedMime],
      badgeClass: typeMeta.badgeClass,
    };
  }

  const extMatch = doc.title.trim().match(/\.([a-zA-Z0-9]{1,8})$/);
  if (extMatch && extMatch[1]) {
    return {
      label: extMatch[1].toUpperCase(),
      badgeClass: typeMeta.badgeClass,
    };
  }

  return {
    label: typeMeta.shortLabel,
    badgeClass: typeMeta.badgeClass,
  };
}

export type DocumentFilterGroup = "all" | "pdf" | "office" | "media" | "link";

function matchesFilterGroup(fileType: DocumentFileType, group: DocumentFilterGroup): boolean {
  if (group === "all") return true;
  if (group === "pdf") return fileType === "pdf";
  if (group === "office") {
    return (
      fileType === "word" ||
      fileType === "powerpoint" ||
      fileType === "excel" ||
      fileType === "text" ||
      fileType === "archive"
    );
  }
  if (group === "media") {
    return fileType === "image" || fileType === "video" || fileType === "audio";
  }
  return fileType === "link";
}

export function matchesDocumentFilter(
  group: GroupedCourseDocument,
  filterGroup: DocumentFilterGroup,
  query: string
): boolean {
  const matchesType =
    filterGroup === "all" ||
    matchesFilterGroup(group.primary.file_type, filterGroup) ||
    group.companions.some((c) => matchesFilterGroup(c.file_type, filterGroup));

  if (!matchesType) return false;

  const q = query.trim().toLowerCase();
  if (!q) return true;

  const haystack: string[] = [
    group.primary.title,
    getDocumentExtensionBadge(group.primary).label,
    getDomainLabel(group.primary.external_url),
    ...group.companions.flatMap((c) => [c.title, getDocumentExtensionBadge(c).label]),
  ];

  return haystack.some((entry) => entry.toLowerCase().includes(q));
}

export function isFolderDescendant(
  folders: Pick<DocumentFolder, "id" | "parent_folder_id">[],
  candidateId: string,
  ancestorId: string
): boolean {
  if (candidateId === ancestorId) return true;
  const parentMap = new Map(folders.map((f) => [f.id, f.parent_folder_id]));
  const visited = new Set<string>();
  let current: string | null | undefined = candidateId;

  while (current) {
    if (current === ancestorId) return true;
    if (visited.has(current)) return true;
    visited.add(current);
    current = parentMap.get(current) ?? null;
  }
  return false;
}

export function getFolderPathLabel(
  folders: Pick<DocumentFolder, "id" | "name" | "parent_folder_id">[],
  folderId: string | null | undefined
): string {
  if (!folderId) return "Thư mục gốc";
  const byId = new Map(folders.map((f) => [f.id, f]));
  const parts: string[] = [];
  const visited = new Set<string>();
  let curr: string | null | undefined = folderId;

  while (curr && !visited.has(curr)) {
    visited.add(curr);
    const folder = byId.get(curr);
    if (!folder) break;
    parts.unshift(folder.name);
    curr = folder.parent_folder_id;
  }

  return parts.length > 0 ? parts.join(" / ") : "Thư mục gốc";
}

export const DEFAULT_COURSE_DOCUMENT_FOLDERS = [
  "Giáo trình",
  "Bài tập",
  "Ôn thi",
  "Tham khảo",
] as const;

const seededDefaultFolderMemory = new Set<string>();

export function wasDefaultFoldersSeeded(courseId: string): boolean {
  if (!courseId) return true;
  if (seededDefaultFolderMemory.has(courseId)) return true;
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(`tha:default-folders-seeded:${courseId}`) === "1";
  } catch {
    return false;
  }
}

export function markDefaultFoldersSeeded(courseId: string): void {
  if (!courseId) return;
  seededDefaultFolderMemory.add(courseId);
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`tha:default-folders-seeded:${courseId}`, "1");
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
}

export function getDocumentDownloadUrl(doc: StudyDocument): string {
  if (doc.file_type === "link" && doc.external_url && isValidExternalHttpUrl(doc.external_url)) {
    return doc.external_url;
  }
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
