export interface LastWorkspaceEntry {
  courseId: string;
  courseName: string;
  courseEmoji: string;
  chapterId: string;
  chapterTitle: string;
  docId?: string;
  docTitle?: string;
  page?: number;
  updatedAt: string;
}

const STORAGE_KEY = "tha:last-workspace";

export function saveLastWorkspace(entry: LastWorkspaceEntry): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function readLastWorkspace(): LastWorkspaceEntry | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastWorkspaceEntry>;
    if (
      !parsed ||
      typeof parsed.courseId !== "string" ||
      typeof parsed.chapterId !== "string" ||
      typeof parsed.courseName !== "string" ||
      typeof parsed.chapterTitle !== "string"
    ) {
      return null;
    }
    return {
      courseId: parsed.courseId,
      courseName: parsed.courseName,
      courseEmoji: typeof parsed.courseEmoji === "string" ? parsed.courseEmoji : "📚",
      chapterId: parsed.chapterId,
      chapterTitle: parsed.chapterTitle,
      docId: typeof parsed.docId === "string" ? parsed.docId : undefined,
      docTitle: typeof parsed.docTitle === "string" ? parsed.docTitle : undefined,
      page:
        typeof parsed.page === "number" && Number.isFinite(parsed.page) && parsed.page >= 1
          ? Math.round(parsed.page)
          : undefined,
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function buildLastWorkspaceHref(entry: LastWorkspaceEntry): string {
  const base = `/courses/${encodeURIComponent(entry.courseId)}/workspace/${encodeURIComponent(
    entry.chapterId
  )}`;
  if (!entry.docId) return base;
  const params = new URLSearchParams();
  params.set("doc", entry.docId);
  if (entry.page && entry.page >= 1) {
    params.set("page", String(entry.page));
  }
  return `${base}?${params.toString()}`;
}

export function clearLastWorkspace(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
