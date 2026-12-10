"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  FileArchive,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Film,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  FolderTree,
  Globe,
  Image as ImageIcon,
  Link2,
  List,
  Loader2,
  MoreHorizontal,
  Music,
  Pencil,
  Plus,
  Presentation,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  permanentlyDeleteStudyDocuments,
  restoreStudyDocuments,
  type DeleteDocumentScope,
} from "@/components/pdf/DeleteDocumentDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { resolveClientRepository } from "@/lib/data/repository";
import {
  extractYouTubeVideoId,
  getDocumentDownloadUrl,
  getDocumentExtensionBadge,
  getDomainLabel,
  getFaviconUrl,
  getFolderPathLabel,
  getGoogleDriveViewUrl,
  isFolderDescendant,
  isLinkDocument,
  isPreviewableDocument,
  isValidExternalHttpUrl,
  matchesDocumentFilter,
  type DocumentFilterGroup,
  type GroupedCourseDocument,
} from "@/lib/documents";
import { cn, formatBytes } from "@/lib/utils";
import type {
  Chapter,
  DocumentFolder,
  StudyDocument,
} from "@/types/database";

const FILTER_OPTIONS: Array<{ value: DocumentFilterGroup; label: string }> = [
  { value: "all", label: "Tất cả" },
  { value: "pdf", label: "PDF" },
  { value: "office", label: "Office" },
  { value: "media", label: "Media" },
  { value: "link", label: "Link" },
];

function MaterialIcon({ doc }: { doc: StudyDocument }) {
  const [faviconError, setFaviconError] = useState(false);

  if (doc.file_type === "link") {
    const ytId = extractYouTubeVideoId(doc.external_url);
    const favicon = getFaviconUrl(doc.external_url);
    if (favicon && !faviconError) {
      return (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background p-1">
          <img
            src={favicon}
            alt=""
            width={18}
            height={18}
            loading="lazy"
            onError={() => setFaviconError(true)}
            className="h-4.5 w-4.5 rounded-xs object-contain"
          />
        </span>
      );
    }
    return (
      <span
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
          ytId
            ? "border-red-300 bg-red-50 text-red-600 dark:border-red-800/80 dark:bg-red-950/60 dark:text-red-300"
            : "border-indigo-300 bg-indigo-50 text-indigo-600 dark:border-indigo-800/80 dark:bg-indigo-950/60 dark:text-indigo-300"
        )}
      >
        {ytId ? <Video className="h-4 w-4" /> : <Globe className="h-4 w-4" />}
      </span>
    );
  }

  const iconMap: Record<
    StudyDocument["file_type"],
    { icon: React.ReactNode; wrapClass: string }
  > = {
    pdf: {
      icon: <FileText className="h-4 w-4" />,
      wrapClass:
        "border-rose-300 bg-rose-50 text-rose-600 dark:border-rose-800/80 dark:bg-rose-950/60 dark:text-rose-300",
    },
    word: {
      icon: <FileText className="h-4 w-4" />,
      wrapClass:
        "border-blue-300 bg-blue-50 text-blue-600 dark:border-blue-800/80 dark:bg-blue-950/60 dark:text-blue-300",
    },
    powerpoint: {
      icon: <Presentation className="h-4 w-4" />,
      wrapClass:
        "border-orange-300 bg-orange-50 text-orange-600 dark:border-orange-800/80 dark:bg-orange-950/60 dark:text-orange-300",
    },
    excel: {
      icon: <FileSpreadsheet className="h-4 w-4" />,
      wrapClass:
        "border-emerald-300 bg-emerald-50 text-emerald-600 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300",
    },
    image: {
      icon: <ImageIcon className="h-4 w-4" />,
      wrapClass:
        "border-purple-300 bg-purple-50 text-purple-600 dark:border-purple-800/80 dark:bg-purple-950/60 dark:text-purple-300",
    },
    video: {
      icon: <Film className="h-4 w-4" />,
      wrapClass:
        "border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-300",
    },
    audio: {
      icon: <Music className="h-4 w-4" />,
      wrapClass:
        "border-cyan-300 bg-cyan-50 text-cyan-600 dark:border-cyan-800/80 dark:bg-cyan-950/60 dark:text-cyan-300",
    },
    text: {
      icon: <FileCode2 className="h-4 w-4" />,
      wrapClass:
        "border-teal-300 bg-teal-50 text-teal-600 dark:border-teal-800/80 dark:bg-teal-950/60 dark:text-teal-300",
    },
    archive: {
      icon: <FileArchive className="h-4 w-4" />,
      wrapClass:
        "border-slate-300 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300",
    },
    link: {
      icon: <Globe className="h-4 w-4" />,
      wrapClass:
        "border-indigo-300 bg-indigo-50 text-indigo-600 dark:border-indigo-800/80 dark:bg-indigo-950/60 dark:text-indigo-300",
    },
  };

  const entry = iconMap[doc.file_type];
  return (
    <span
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
        entry.wrapClass
      )}
    >
      {entry.icon}
    </span>
  );
}

export interface CourseMaterialsExplorerProps {
  courseId: string;
  folders: DocumentFolder[];
  groupedDocuments: GroupedCourseDocument[];
  trashedDocuments?: StudyDocument[];
  isCloudMode?: boolean;
  chapters: Chapter[];
  fallbackWorkspaceChapterId: string;
  uploadingDoc: boolean;
  uploadDocProgress: number;
  onOpenAddMaterial: (defaultFolderId?: string | null) => void;
  onAttachCompanion: (docId: string, replaceCompanions: StudyDocument[]) => void;
  onDeleteGroup: (group: GroupedCourseDocument, scope: DeleteDocumentScope) => void;
  onMutated: () => void;
}

export function CourseMaterialsExplorer({
  courseId,
  folders,
  groupedDocuments,
  trashedDocuments = [],
  isCloudMode = false,
  chapters,
  fallbackWorkspaceChapterId,
  uploadingDoc,
  uploadDocProgress,
  onOpenAddMaterial,
  onAttachCompanion,
  onDeleteGroup,
  onMutated,
}: CourseMaterialsExplorerProps) {
  const [viewMode, setViewMode] = useState<"list" | "tree">("tree");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterGroup, setFilterGroup] = useState<DocumentFilterGroup>("all");
  const [selectedFolderFilter, setSelectedFolderFilter] = useState<string>("all");
  const [expandedFolderIds, setExpandedFolderIds] = useState<Record<string, boolean>>({});
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);

  // Folder Create / Rename modal
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<DocumentFolder | null>(null);
  const [folderNameInput, setFolderNameInput] = useState("");
  const [folderParentInput, setFolderParentInput] = useState<string>("");
  const [savingFolder, setSavingFolder] = useState(false);

  // Move Document / Folder modal
  const [moveDocGroup, setMoveDocGroup] = useState<GroupedCourseDocument | null>(null);
  const [moveFolderTarget, setMoveFolderTarget] = useState<DocumentFolder | null>(null);
  const [moveDestFolderId, setMoveDestFolderId] = useState<string>("");
  const [movingItem, setMovingItem] = useState(false);

  // Safe Delete Folder modal
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<DocumentFolder | null>(null);
  const [deletingFolder, setDeletingFolder] = useState(false);

  // Reassign Chapter modal
  const [reassignChapterGroup, setReassignChapterGroup] =
    useState<GroupedCourseDocument | null>(null);
  const [reassignChapterId, setReassignChapterId] = useState<string>("");
  const [savingChapterReassign, setSavingChapterReassign] = useState(false);

  // Soft-Delete Trash modal
  const [trashOpen, setTrashOpen] = useState(false);
  const [trashBusyId, setTrashBusyId] = useState<string | null>(null);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [emptyingTrash, setEmptyingTrash] = useState(false);

  // Close `⋯` dropdown on outside click or Escape
  useEffect(() => {
    if (!openMenuKey) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest("[data-material-menu]")) return;
      setOpenMenuKey(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenuKey(null);
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenuKey]);

  const chapterMap = useMemo(
    () => new Map(chapters.map((c, idx) => [c.id, `Chương ${idx + 1}`])),
    [chapters]
  );

  const filteredGroups = useMemo(() => {
    return groupedDocuments.filter((group) => {
      if (!matchesDocumentFilter(group, filterGroup, searchQuery)) {
        return false;
      }
      if (viewMode === "list" && selectedFolderFilter !== "all") {
        const folderId = group.primary.folder_id ?? null;
        if (selectedFolderFilter === "root") return folderId === null;
        return folderId === selectedFolderFilter;
      }
      return true;
    });
  }, [groupedDocuments, filterGroup, searchQuery, viewMode, selectedFolderFilter]);

  const foldersByParent = useMemo(() => {
    const map = new Map<string, DocumentFolder[]>();
    for (const folder of folders) {
      const parentKey = folder.parent_folder_id ?? "root";
      const list = map.get(parentKey) ?? [];
      list.push(folder);
      map.set(parentKey, list);
    }
    return map;
  }, [folders]);

  const groupsByFolder = useMemo(() => {
    const map = new Map<string, GroupedCourseDocument[]>();
    for (const group of filteredGroups) {
      const fKey = group.primary.folder_id ?? "root";
      const list = map.get(fKey) ?? [];
      list.push(group);
      map.set(fKey, list);
    }
    return map;
  }, [filteredGroups]);

  const hasActiveSearchOrTypeFilter =
    searchQuery.trim().length > 0 || filterGroup !== "all";

  const subtreeDocCounts = useMemo(() => {
    const counts = new Map<string, number>();
    const visit = (folderId: string): number => {
      let total = (groupsByFolder.get(folderId) ?? []).length;
      for (const child of foldersByParent.get(folderId) ?? []) {
        total += visit(child.id);
      }
      counts.set(folderId, total);
      return total;
    };
    for (const folder of folders) {
      if (!counts.has(folder.id)) {
        visit(folder.id);
      }
    }
    return counts;
  }, [folders, foldersByParent, groupsByFolder]);

  const openCreateFolderModal = (parentFolderId: string | null = null) => {
    setEditingFolder(null);
    setFolderNameInput("");
    setFolderParentInput(parentFolderId ?? "");
    setFolderModalOpen(true);
    setOpenMenuKey(null);
  };

  const openRenameFolderModal = (folder: DocumentFolder) => {
    setEditingFolder(folder);
    setFolderNameInput(folder.name);
    setFolderParentInput(folder.parent_folder_id ?? "");
    setFolderModalOpen(true);
    setOpenMenuKey(null);
  };

  const handleSaveFolder = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanName = folderNameInput.trim();
    if (!cleanName || savingFolder) return;

    setSavingFolder(true);
    try {
      const repo = await resolveClientRepository();
      if (editingFolder) {
        await repo.updateDocumentFolder(editingFolder.id, {
          name: cleanName,
          parent_folder_id: folderParentInput || null,
        });
        toast.success(`Đã cập nhật thư mục "${cleanName}".`);
      } else {
        const created = await repo.createDocumentFolder({
          course_id: courseId,
          parent_folder_id: folderParentInput || null,
          name: cleanName,
        });
        if (created.parent_folder_id) {
          setExpandedFolderIds((prev) => ({
            ...prev,
            [created.parent_folder_id!]: true,
          }));
        }
        toast.success(`Đã tạo thư mục "${cleanName}".`);
      }
      setFolderModalOpen(false);
      onMutated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu thư mục.");
    } finally {
      setSavingFolder(false);
    }
  };

  const handleConfirmMove = async () => {
    if (movingItem) return;
    setMovingItem(true);
    try {
      const repo = await resolveClientRepository();
      const targetParent = moveDestFolderId || null;

      if (moveDocGroup) {
        const allDocs = [moveDocGroup.primary, ...moveDocGroup.companions];
        for (const doc of allDocs) {
          await repo.updateDocument(doc.id, { folder_id: targetParent });
        }
        toast.success(`Đã chuyển "${moveDocGroup.primary.title}".`);
        setMoveDocGroup(null);
      } else if (moveFolderTarget) {
        await repo.updateDocumentFolder(moveFolderTarget.id, {
          parent_folder_id: targetParent,
        });
        toast.success(`Đã chuyển thư mục "${moveFolderTarget.name}".`);
        setMoveFolderTarget(null);
      }
      if (targetParent) {
        setExpandedFolderIds((prev) => ({ ...prev, [targetParent]: true }));
      }
      onMutated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể di chuyển.");
    } finally {
      setMovingItem(false);
    }
  };

  const handleConfirmDeleteFolder = async () => {
    if (!deleteFolderTarget || deletingFolder) return;
    setDeletingFolder(true);
    try {
      const repo = await resolveClientRepository();
      await repo.deleteDocumentFolder(deleteFolderTarget.id);
      if (selectedFolderFilter === deleteFolderTarget.id) {
        setSelectedFolderFilter("all");
      }
      toast.success(`Đã xóa thư mục "${deleteFolderTarget.name}" (tệp đã được chuyển ra ngoài).`);
      setDeleteFolderTarget(null);
      onMutated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể xóa thư mục.");
    } finally {
      setDeletingFolder(false);
    }
  };

  const handleConfirmReassignChapter = async () => {
    if (!reassignChapterGroup || savingChapterReassign) return;
    setSavingChapterReassign(true);
    try {
      const repo = await resolveClientRepository();
      const targetChapterId = reassignChapterId || null;
      const allDocs = [reassignChapterGroup.primary, ...reassignChapterGroup.companions];
      for (const doc of allDocs) {
        await repo.updateDocument(doc.id, { chapter_id: targetChapterId });
      }
      toast.success("Đã cập nhật chương học cho tài liệu.");
      setReassignChapterGroup(null);
      onMutated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể đổi chương cho tài liệu.");
    } finally {
      setSavingChapterReassign(false);
    }
  };

  const handleRestoreTrashedDoc = async (doc: StudyDocument) => {
    if (trashBusyId || emptyingTrash) return;
    setTrashBusyId(doc.id);
    try {
      await restoreStudyDocuments([doc]);
      toast.success(`Đã khôi phục "${doc.title}".`);
      onMutated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể khôi phục tài liệu.");
    } finally {
      setTrashBusyId(null);
    }
  };

  const handlePermanentDeleteTrashedDoc = async (doc: StudyDocument) => {
    if (trashBusyId || emptyingTrash) return;
    setTrashBusyId(doc.id);
    try {
      await permanentlyDeleteStudyDocuments([doc]);
      toast.success(`Đã xóa vĩnh viễn "${doc.title}" khỏi THA.`);
      onMutated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể xóa vĩnh viễn tài liệu.");
    } finally {
      setTrashBusyId(null);
    }
  };

  const handleEmptyTrash = async () => {
    if (trashedDocuments.length === 0 || emptyingTrash || trashBusyId) return;
    setEmptyingTrash(true);
    try {
      await permanentlyDeleteStudyDocuments(trashedDocuments);
      toast.success(`Đã dọn sạch ${trashedDocuments.length} tài liệu khỏi thùng rác THA.`);
      setConfirmEmptyTrash(false);
      onMutated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể dọn sạch thùng rác.");
    } finally {
      setEmptyingTrash(false);
    }
  };

  const parentSelectOptionsForFolderModal = useMemo(() => {
    const opts = [{ value: "", label: "Thư mục gốc" }];
    for (const f of folders) {
      if (editingFolder && isFolderDescendant(folders, f.id, editingFolder.id)) {
        continue;
      }
      opts.push({
        value: f.id,
        label: getFolderPathLabel(folders, f.id),
      });
    }
    return opts;
  }, [folders, editingFolder]);

  const moveDestOptions = useMemo(() => {
    const opts = [{ value: "", label: "Thư mục gốc" }];
    for (const f of folders) {
      if (moveFolderTarget && isFolderDescendant(folders, f.id, moveFolderTarget.id)) {
        continue;
      }
      opts.push({
        value: f.id,
        label: getFolderPathLabel(folders, f.id),
      });
    }
    return opts;
  }, [folders, moveFolderTarget]);

  const renderDocumentRow = (group: GroupedCourseDocument, showFolderBadge: boolean) => {
    const doc = group.primary;
    const isLink = isLinkDocument(doc);
    const ytId = isLink ? extractYouTubeVideoId(doc.external_url) : null;
    const previewable = isPreviewableDocument(doc);
    const targetChapterId = doc.chapter_id ?? fallbackWorkspaceChapterId;
    const workspaceHref = `/courses/${courseId}/workspace/${targetChapterId}?doc=${doc.id}`;
    const extBadge = getDocumentExtensionBadge(doc);
    const primaryDriveUrl = getGoogleDriveViewUrl(doc.drive_file_id);
    const menuId = `doc:${group.key}`;
    const menuOpen = openMenuKey === menuId;
    const chapterLabel = doc.chapter_id ? chapterMap.get(doc.chapter_id) : null;
    const folderLabel =
      showFolderBadge && doc.folder_id
        ? folders.find((f) => f.id === doc.folder_id)?.name ?? null
        : null;

    const mainHref =
      isLink && !ytId && doc.external_url && isValidExternalHttpUrl(doc.external_url)
        ? doc.external_url
        : workspaceHref;
    const opensExternal = isLink && !ytId;

    return (
      <div
        key={group.key}
        className={cn(
          "relative flex items-center gap-2.5 rounded-xl border border-border/85 bg-background/60 px-2.5 py-2 transition-colors hover:border-primary/40 hover:bg-card",
          menuOpen && "z-20 border-primary/50 bg-card"
        )}
      >
        <MaterialIcon doc={doc} />

        {/* Main clickable title & compact metadata */}
        {opensExternal ? (
          <a
            href={mainHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-w-0 flex-1 space-y-0.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex items-center gap-1.5">
              <p className="truncate text-sm font-semibold text-foreground hover:text-primary">
                {doc.title}
              </p>
              <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <Badge
                variant="outline"
                className={cn("h-4 px-1.5 py-0 font-mono text-[12px]", extBadge.badgeClass)}
              >
                {extBadge.label}
              </Badge>
              <span className="truncate font-mono">{getDomainLabel(doc.external_url)}</span>
              {chapterLabel && (
                <span className="rounded bg-muted px-1.5 py-0 text-[12px] font-medium">
                  {chapterLabel}
                </span>
              )}
              {folderLabel && (
                <span className="inline-flex items-center gap-0.5 rounded bg-secondary/70 px-1.5 py-0 text-[12px] font-medium text-foreground">
                  <Folder className="h-2.5 w-2.5 text-primary" />
                  {folderLabel}
                </span>
              )}
            </div>
          </a>
        ) : (
          <Link
            href={mainHref}
            className="min-w-0 flex-1 space-y-0.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <p className="truncate text-sm font-semibold text-foreground hover:text-primary">
              {doc.title}
            </p>
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <Badge
                variant="outline"
                className={cn("h-5 px-1.5 py-0 font-mono text-[12px]", extBadge.badgeClass)}
              >
                {extBadge.label}
              </Badge>
              {group.companions.map((comp) => {
                const cBadge = getDocumentExtensionBadge(comp);
                return (
                  <span
                    key={comp.id}
                    className={cn(
                      "inline-flex h-5 items-center gap-0.5 rounded-full border px-1.5 font-mono text-[12px] font-semibold",
                      cBadge.badgeClass
                    )}
                  >
                    +{cBadge.label}
                  </span>
                );
              })}
              {!isLink && (
                <span className="font-mono">
                  {formatBytes(doc.file_size_bytes)}
                  {previewable && doc.page_count
                    ? ` · ${doc.last_read_page}/${doc.page_count}p`
                    : ""}
                </span>
              )}
              {isLink && ytId && (
                <span className="font-mono">{getDomainLabel(doc.external_url)}</span>
              )}
              {chapterLabel && (
                <span className="rounded bg-muted px-1.5 py-0 text-[12px] font-medium">
                  {chapterLabel}
                </span>
              )}
              {folderLabel && (
                <span className="inline-flex items-center gap-0.5 rounded bg-secondary/70 px-1.5 py-0 text-[12px] font-medium text-foreground">
                  <Folder className="h-2.5 w-2.5 text-primary" />
                  {folderLabel}
                </span>
              )}
            </div>
          </Link>
        )}

        {/* Quick companion remove button when present + single ⋯ menu */}
        <div className="flex shrink-0 items-center gap-1" data-material-menu>
          <button
            type="button"
            aria-label={`Thao tác cho ${doc.title}`}
            aria-expanded={menuOpen}
            onClick={() => setOpenMenuKey(menuOpen ? null : menuId)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-9 lg:w-9"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-2 top-full z-30 mt-1 w-52 rounded-xl border border-border bg-popover p-1.5 text-xs shadow-lg"
            >
              {opensExternal ? (
                <a
                  href={mainHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpenMenuKey(null)}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-foreground hover:bg-muted"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-primary" />
                  Mở trang web
                </a>
              ) : (
                <Link
                  href={workspaceHref}
                  onClick={() => setOpenMenuKey(null)}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-foreground hover:bg-muted"
                >
                  <FileText className="h-3.5 w-3.5 text-primary" />
                  Mở học
                </Link>
              )}

              {!isLink && (
                <a
                  href={getDocumentDownloadUrl(doc)}
                  download
                  onClick={() => setOpenMenuKey(null)}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-foreground hover:bg-muted"
                >
                  <Download className="h-3.5 w-3.5" />
                  Tải về ({extBadge.label})
                </a>
              )}

              {group.companions.map((comp) => (
                <a
                  key={comp.id}
                  href={getDocumentDownloadUrl(comp)}
                  download
                  onClick={() => setOpenMenuKey(null)}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-foreground hover:bg-muted"
                >
                  <Download className="h-3.5 w-3.5" />
                  Tải bản gốc ({getDocumentExtensionBadge(comp).label})
                </a>
              ))}

              {!isLink && primaryDriveUrl && (
                <a
                  href={primaryDriveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpenMenuKey(null)}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-foreground hover:bg-muted"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Mở trên Drive
                </a>
              )}

              {!isLink && (!previewable || group.companions.length === 0) && (
                <button
                  type="button"
                  disabled={uploadingDoc}
                  onClick={() => {
                    setOpenMenuKey(null);
                    onAttachCompanion(doc.id, []);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-foreground hover:bg-muted"
                >
                  <Link2 className="h-3.5 w-3.5 text-primary" />
                  {previewable ? "Gắn bản gốc" : "Gắn bản PDF"}
                </button>
              )}

              {!isLink && previewable && group.companions.length > 0 && (
                <>
                  <button
                    type="button"
                    disabled={uploadingDoc}
                    onClick={() => {
                      setOpenMenuKey(null);
                      onAttachCompanion(doc.id, group.companions);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-foreground hover:bg-muted"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-primary" />
                    Đổi bản gốc
                  </button>
                  <button
                    type="button"
                    disabled={uploadingDoc}
                    onClick={() => {
                      setOpenMenuKey(null);
                      onDeleteGroup(group, "companions");
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-destructive hover:bg-destructive/10"
                  >
                    <X className="h-3.5 w-3.5" />
                    Gỡ bản gốc
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setOpenMenuKey(null);
                  setMoveFolderTarget(null);
                  setMoveDestFolderId(doc.folder_id ?? "");
                  setMoveDocGroup(group);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-foreground hover:bg-muted"
              >
                <FolderInput className="h-3.5 w-3.5" />
                Di chuyển thư mục
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenMenuKey(null);
                  setReassignChapterId(doc.chapter_id ?? "");
                  setReassignChapterGroup(group);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-foreground hover:bg-muted"
              >
                <BookOpen className="h-3.5 w-3.5" />
                Đổi chương học
              </button>

              <div className="my-1 border-t border-border" />

              <button
                type="button"
                onClick={() => {
                  setOpenMenuKey(null);
                  onDeleteGroup(group, "all");
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-semibold text-destructive hover:bg-destructive/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa tài liệu
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderFolderTreeNode = (folder: DocumentFolder, depth: number): React.ReactNode => {
    const childFolders = foldersByParent.get(folder.id) ?? [];
    const childDocs = groupsByFolder.get(folder.id) ?? [];
    const totalInSubtree = subtreeDocCounts.get(folder.id) ?? 0;

    if (hasActiveSearchOrTypeFilter && totalInSubtree === 0) {
      return null;
    }

    const isExpanded =
      hasActiveSearchOrTypeFilter || (expandedFolderIds[folder.id] ?? depth === 0);
    const folderMenuId = `folder:${folder.id}`;
    const menuOpen = openMenuKey === folderMenuId;

    return (
      <div key={folder.id} className="space-y-1.5">
        <div
          className={cn(
            "relative flex items-center gap-2 rounded-xl border border-border/80 bg-secondary/30 px-2.5 py-2 transition-colors hover:border-primary/40 hover:bg-secondary/50",
            menuOpen && "z-20 border-primary/50"
          )}
        >
          <button
            type="button"
            onClick={() =>
              setExpandedFolderIds((prev) => ({
                ...prev,
                [folder.id]: !isExpanded,
              }))
            }
            aria-expanded={isExpanded}
            className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isExpanded ? (
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            )}
            {isExpanded ? (
              <FolderOpen className="h-4 w-4 shrink-0 text-primary" />
            ) : (
              <Folder className="h-4 w-4 shrink-0 text-primary" />
            )}
            <span className="truncate text-sm font-bold text-foreground">
              {folder.name}
            </span>
            <Badge variant="secondary" className="shrink-0 font-mono text-[12px]">
              {totalInSubtree}
            </Badge>
          </button>

          <div className="flex shrink-0 items-center gap-1" data-material-menu>
            <button
              type="button"
              aria-label={`Thao tác thư mục ${folder.name}`}
              aria-expanded={menuOpen}
              onClick={() => setOpenMenuKey(menuOpen ? null : folderMenuId)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:h-8 lg:w-8"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-2 top-full z-30 mt-1 w-48 rounded-xl border border-border bg-popover p-1.5 text-xs shadow-lg"
              >
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenuKey(null);
                    onOpenAddMaterial(folder.id);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-foreground hover:bg-muted"
                >
                  <Plus className="h-3.5 w-3.5 text-primary" />
                  Thêm tài liệu vào đây
                </button>
                <button
                  type="button"
                  onClick={() => openCreateFolderModal(folder.id)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-foreground hover:bg-muted"
                >
                  <FolderPlus className="h-3.5 w-3.5 text-primary" />
                  Tạo thư mục con
                </button>
                <button
                  type="button"
                  onClick={() => openRenameFolderModal(folder)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-foreground hover:bg-muted"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Đổi tên
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenuKey(null);
                    setMoveDocGroup(null);
                    setMoveDestFolderId(folder.parent_folder_id ?? "");
                    setMoveFolderTarget(folder);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-foreground hover:bg-muted"
                >
                  <FolderInput className="h-3.5 w-3.5" />
                  Di chuyển thư mục
                </button>
                <div className="my-1 border-t border-border" />
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenuKey(null);
                    setDeleteFolderTarget(folder);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-semibold text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Xóa thư mục
                </button>
              </div>
            )}
          </div>
        </div>

        {isExpanded && (
          <div
            className={cn(
              "space-y-1.5 border-l-2 border-border/70 pl-3 sm:pl-4",
              depth >= 3 && "pl-2 sm:pl-3"
            )}
          >
            {childFolders.map((child) => renderFolderTreeNode(child, depth + 1))}
            {childDocs.map((group) => renderDocumentRow(group, false))}
            {childFolders.length === 0 && childDocs.length === 0 && (
              <p className="py-1.5 pl-1 text-xs text-muted-foreground">Thư mục trống.</p>
            )}
          </div>
        )}
      </div>
    );
  };

  const rootFolders = foldersByParent.get("root") ?? [];
  const rootDocuments = groupsByFolder.get("root") ?? [];

  return (
    <div>
      <Card>
        <CardHeader className="space-y-3 pb-3">
          {/* Row 1: Title + Single Add Material & New Folder */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <FileText className="h-5 w-5 text-primary" />
              Tài liệu ({groupedDocuments.length})
            </CardTitle>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setConfirmEmptyTrash(false);
                  setTrashOpen(true);
                }}
                aria-label={`Thùng rác (${trashedDocuments.length})`}
                className="min-h-[40px] gap-1.5"
              >
                <Trash2 className="h-4 w-4 text-muted-foreground" />
                <span>Thùng rác</span>
                {trashedDocuments.length > 0 && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive/15 px-1.5 font-mono text-[12px] font-bold text-destructive tabular-nums">
                    {trashedDocuments.length}
                  </span>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-[40px]"
                onClick={() => openCreateFolderModal(null)}
              >
                <FolderPlus className="h-4 w-4" />
                Thư mục
              </Button>
              <Button
                type="button"
                size="sm"
                className="min-h-[40px]"
                onClick={() =>
                  onOpenAddMaterial(
                    viewMode === "list" &&
                      selectedFolderFilter !== "all" &&
                      selectedFolderFilter !== "root"
                      ? selectedFolderFilter
                      : null
                  )
                }
              >
                <Plus className="h-4 w-4" />
                Thêm tài liệu
              </Button>
            </div>
          </div>

          {/* Row 2: Search + Filter Segmented Bar + Single View Toggle */}
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên tệp, đuôi file (docx, mp4...), link..."
                aria-label="Tìm kiếm tài liệu"
                className="h-9 rounded-[10px] pl-9 pr-8 text-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Xóa từ khóa"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
              <div
                role="group"
                aria-label="Lọc theo định dạng tài liệu"
                className="inline-flex flex-wrap items-center gap-0.5 rounded-[10px] border border-border bg-muted/45 p-1"
              >
                {FILTER_OPTIONS.map((opt) => {
                  const active = filterGroup === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setFilterGroup(opt.value)}
                      aria-pressed={active}
                      className={cn(
                        "inline-flex h-9 items-center rounded-[7px] px-2.5 text-xs font-semibold transition-colors lg:h-7",
                        active
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "text-muted-foreground hover:bg-background/80 hover:text-foreground"
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <span
                aria-hidden="true"
                className="hidden h-5 w-px bg-border sm:inline-block"
              />

              <button
                type="button"
                onClick={() =>
                  setViewMode((prev) => (prev === "tree" ? "list" : "tree"))
                }
                aria-label={
                  viewMode === "tree"
                    ? "Đang xem dạng cây thư mục (bấm để đổi sang danh sách)"
                    : "Đang xem dạng danh sách (bấm để đổi sang cây thư mục)"
                }
                title={
                  viewMode === "tree"
                    ? "Cây thư mục · Bấm để chuyển sang danh sách"
                    : "Danh sách · Bấm để chuyển sang cây thư mục"
                }
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-border bg-background text-foreground transition-colors hover:border-primary/45 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {viewMode === "tree" ? (
                  <FolderTree className="h-4 w-4 text-primary" />
                ) : (
                  <List className="h-4 w-4 text-primary" />
                )}
              </button>
            </div>
          </div>

          {/* Optional Folder Filter Bar in List Mode */}
          {viewMode === "list" && folders.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => setSelectedFolderFilter("all")}
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors",
                  selectedFolderFilter === "all"
                    ? "border-primary/50 bg-primary/10 text-primary font-semibold"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                )}
              >
                Tất cả thư mục
              </button>
              <button
                type="button"
                onClick={() => setSelectedFolderFilter("root")}
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors",
                  selectedFolderFilter === "root"
                    ? "border-primary/50 bg-primary/10 text-primary font-semibold"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                )}
              >
                Thư mục gốc
              </button>
              {folders.map((folder) => (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => setSelectedFolderFilter(folder.id)}
                  className={cn(
                    "inline-flex h-7 max-w-[200px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors",
                    selectedFolderFilter === folder.id
                      ? "border-primary/50 bg-primary/10 text-primary font-semibold"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Folder className="h-3 w-3 shrink-0 text-primary" />
                  <span className="truncate">{folder.name}</span>
                </button>
              ))}
            </div>
          )}

          {uploadingDoc && (
            <div className="space-y-1 rounded-xl border border-border bg-background/70 p-2.5">
              <div className="flex items-center justify-between text-xs font-medium">
                <span>Đang tải tài liệu...</span>
                <span className="font-mono tabular-nums">{uploadDocProgress}%</span>
              </div>
              <Progress value={uploadDocProgress} />
            </div>
          )}
        </CardHeader>

        <CardContent className="space-y-2">
          {groupedDocuments.length === 0 && folders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-secondary/25 p-6 text-center space-y-2">
              <p className="text-sm font-medium text-foreground">
                Chưa có tài liệu nào trong môn học này.
              </p>
              <Button
                type="button"
                size="sm"
                onClick={() => onOpenAddMaterial(null)}
              >
                <Plus className="h-4 w-4" />
                Thêm tài liệu đầu tiên
              </Button>
            </div>
          ) : viewMode === "list" ? (
            filteredGroups.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                Không tìm thấy tài liệu phù hợp.
              </p>
            ) : (
              <div className="space-y-1.5">
                {filteredGroups.map((group) => renderDocumentRow(group, true))}
              </div>
            )
          ) : (
            <div className="space-y-2">
              {rootFolders.map((folder) => renderFolderTreeNode(folder, 0))}
              {rootDocuments.map((group) => renderDocumentRow(group, false))}
              {filteredGroups.length === 0 && hasActiveSearchOrTypeFilter && (
                <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  Không tìm thấy tài liệu phù hợp trong cây thư mục.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dialog: Create / Rename Folder */}
      <Dialog
        open={folderModalOpen}
        onOpenChange={(nextOpen) => {
          if (!savingFolder) setFolderModalOpen(nextOpen);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FolderPlus className="h-5 w-5 text-primary" />
              {editingFolder ? "Đổi tên thư mục" : "Tạo thư mục mới"}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Quản lý tên và vị trí thư mục tài liệu
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveFolder} className="mt-3 space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="folder-name-input" className="text-xs font-semibold text-foreground">
                Tên thư mục <span className="text-destructive">*</span>
              </label>
              <Input
                id="folder-name-input"
                autoFocus
                required
                placeholder="VD: Giáo trình, Slide bài giảng, Đề thi cũ..."
                value={folderNameInput}
                onChange={(e) => setFolderNameInput(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="folder-parent-select" className="text-xs font-semibold text-foreground">
                Nằm trong
              </label>
              <Select
                id="folder-parent-select"
                value={folderParentInput}
                onValueChange={setFolderParentInput}
                options={parentSelectOptionsForFolderModal}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={savingFolder}
                onClick={() => setFolderModalOpen(false)}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={savingFolder || !folderNameInput.trim()}>
                {savingFolder && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingFolder ? "Lưu" : "Tạo thư mục"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Move Document or Folder */}
      <Dialog
        open={Boolean(moveDocGroup || moveFolderTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !movingItem) {
            setMoveDocGroup(null);
            setMoveFolderTarget(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FolderInput className="h-5 w-5 text-primary" />
              Di chuyển vào thư mục
            </DialogTitle>
            <DialogDescription>
              {moveDocGroup
                ? `Chọn thư mục mới cho "${moveDocGroup.primary.title}".`
                : moveFolderTarget
                  ? `Chọn thư mục cha mới cho "${moveFolderTarget.name}".`
                  : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="mt-3 space-y-1.5">
            <label htmlFor="move-dest-select" className="text-xs font-semibold text-foreground">
              Thư mục đích
            </label>
            <Select
              id="move-dest-select"
              value={moveDestFolderId}
              onValueChange={setMoveDestFolderId}
              options={moveDestOptions}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={movingItem}
              onClick={() => {
                setMoveDocGroup(null);
                setMoveFolderTarget(null);
              }}
            >
              Hủy
            </Button>
            <Button type="button" disabled={movingItem} onClick={() => void handleConfirmMove()}>
              {movingItem && <Loader2 className="h-4 w-4 animate-spin" />}
              Chuyển
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Reassign Document Chapter */}
      <Dialog
        open={Boolean(reassignChapterGroup)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !savingChapterReassign) {
            setReassignChapterGroup(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-primary" />
              Đổi chương học
            </DialogTitle>
            <DialogDescription>
              Chọn chương gắn với tài liệu{" "}
              <strong className="text-foreground">
                {reassignChapterGroup?.primary.title}
              </strong>
              .
            </DialogDescription>
          </DialogHeader>

          <div className="mt-3 space-y-1.5">
            <label
              htmlFor="reassign-chapter-select"
              className="text-xs font-semibold text-foreground"
            >
              Chương học áp dụng
            </label>
            <Select
              id="reassign-chapter-select"
              value={reassignChapterId}
              onValueChange={setReassignChapterId}
              options={[
                { value: "", label: "Dùng chung cả môn" },
                ...chapters.map((ch, idx) => ({
                  value: ch.id,
                  label: `Chương ${idx + 1}: ${ch.title}`,
                })),
              ]}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={savingChapterReassign}
              onClick={() => setReassignChapterGroup(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              disabled={savingChapterReassign}
              onClick={() => void handleConfirmReassignChapter()}
            >
              {savingChapterReassign && <Loader2 className="h-4 w-4 animate-spin" />}
              Lưu thay đổi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Safe Delete Folder */}
      <Dialog
        open={Boolean(deleteFolderTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !deletingFolder) setDeleteFolderTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-5 w-5" />
              Xóa thư mục?
            </DialogTitle>
            <DialogDescription>
              Bạn sắp xóa thư mục <strong className="text-foreground">{deleteFolderTarget?.name}</strong>.{" "}
              Các thư mục con và tài liệu bên trong sẽ được chuyển lên thư mục cha / thư mục gốc, không bị xóa mất.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deletingFolder}
              onClick={() => setDeleteFolderTarget(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deletingFolder}
              onClick={() => void handleConfirmDeleteFolder()}
            >
              {deletingFolder && <Loader2 className="h-4 w-4 animate-spin" />}
              Xác nhận xóa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Course Documents Trash */}
      <Dialog
        open={trashOpen}
        onOpenChange={(nextOpen) => {
          if (!trashBusyId && !emptyingTrash) {
            setTrashOpen(nextOpen);
            if (!nextOpen) setConfirmEmptyTrash(false);
          }
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 className="h-5 w-5 text-destructive" />
              Thùng rác tài liệu ({trashedDocuments.length})
            </DialogTitle>
            <DialogDescription>
              {isCloudMode
                ? "Khôi phục sẽ tự động lấy lại tệp từ Thùng rác Google Drive về thư mục cũ. Xóa vĩnh viễn chỉ gỡ khỏi THA (file trên Google Drive vẫn giữ ở Thùng rác Drive 30 ngày)."
                : "Tài liệu đã xóa tạm thời vẫn giữ nguyên thư mục và chương học để bạn khôi phục bất cứ lúc nào."}
            </DialogDescription>
          </DialogHeader>

          <div className="mt-3 max-h-[55vh] space-y-2 overflow-y-auto pr-1">
            {trashedDocuments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                Thùng rác trống. Các tài liệu bạn xóa sẽ tạm nằm ở đây để tránh xóa nhầm.
              </div>
            ) : (
              trashedDocuments.map((doc) => {
                const extBadge = getDocumentExtensionBadge(doc);
                const chapterLabel = doc.chapter_id ? chapterMap.get(doc.chapter_id) : null;
                const folderLabel = doc.folder_id
                  ? getFolderPathLabel(folders, doc.folder_id)
                  : null;
                const isBusy = trashBusyId === doc.id || emptyingTrash;
                const deletedLabel = doc.deleted_at
                  ? new Date(doc.deleted_at).toLocaleDateString("vi-VN")
                  : null;

                return (
                  <div
                    key={doc.id}
                    className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <MaterialIcon doc={doc} />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {doc.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          <Badge
                            variant="outline"
                            className={cn("h-5 px-1.5 py-0 font-mono text-[12px]", extBadge.badgeClass)}
                          >
                            {extBadge.label}
                          </Badge>
                          {doc.file_type !== "link" && (
                            <span className="font-mono">{formatBytes(doc.file_size_bytes)}</span>
                          )}
                          {chapterLabel && (
                            <span className="rounded bg-muted px-1.5 py-0 text-[12px] font-medium">
                              {chapterLabel}
                            </span>
                          )}
                          {folderLabel && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-secondary/70 px-1.5 py-0 text-[12px] font-medium text-foreground">
                              <Folder className="h-2.5 w-2.5 text-primary" />
                              {folderLabel}
                            </span>
                          )}
                          {deletedLabel && <span>· Xóa {deletedLabel}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center justify-end gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => void handleRestoreTrashedDoc(doc)}
                        className="min-h-[38px]"
                      >
                        {trashBusyId === doc.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5 text-primary" />
                        )}
                        Khôi phục
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={isBusy}
                        onClick={() => void handlePermanentDeleteTrashedDoc(doc)}
                        aria-label={`Xóa vĩnh viễn ${doc.title}`}
                        className="min-h-[38px] text-destructive hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Xóa hẳn
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <DialogFooter className="flex flex-wrap items-center justify-between gap-2 sm:justify-between">
            {trashedDocuments.length > 0 ? (
              confirmEmptyTrash ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-destructive">
                    Xóa hẳn {trashedDocuments.length} mục khỏi THA?
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={emptyingTrash}
                    onClick={() => void handleEmptyTrash()}
                  >
                    {emptyingTrash && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Xác nhận dọn sạch
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={emptyingTrash}
                    onClick={() => setConfirmEmptyTrash(false)}
                  >
                    Thôi
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={Boolean(trashBusyId) || emptyingTrash}
                  onClick={() => setConfirmEmptyTrash(true)}
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Dọn sạch thùng rác
                </Button>
              )
            ) : (
              <span />
            )}

            <Button
              type="button"
              variant="outline"
              disabled={Boolean(trashBusyId) || emptyingTrash}
              onClick={() => setTrashOpen(false)}
            >
              Đóng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
