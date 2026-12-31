"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Check,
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
  StickyNote,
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
  Note,
  StudyDocument,
} from "@/types/database";

type ExplorerFilterGroup = DocumentFilterGroup | "note";
type ExplorerViewMode = "tree" | "list" | "chapter";

const FILTER_OPTIONS: Array<{ value: ExplorerFilterGroup; label: string }> = [
  { value: "all", label: "Tất cả" },
  { value: "pdf", label: "PDF" },
  { value: "office", label: "Office" },
  { value: "media", label: "Media" },
  { value: "link", label: "Link" },
  { value: "note", label: "Ghi chú" },
];

const VIEW_MODE_OPTIONS: Array<{
  value: ExplorerViewMode;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: "tree", label: "Cây thư mục", Icon: FolderTree },
  { value: "list", label: "Danh sách", Icon: List },
  { value: "chapter", label: "Theo chương", Icon: BookOpen },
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
  notes?: Note[];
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
  notes = [],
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
  const [viewMode, setViewMode] = useState<ExplorerViewMode>("tree");
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const viewMenuRef = useRef<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterGroup, setFilterGroup] = useState<ExplorerFilterGroup>("all");
  const [selectedFolderFilter, setSelectedFolderFilter] = useState<string>("all");
  const [expandedFolderIds, setExpandedFolderIds] = useState<Record<string, boolean>>({});
  const [expandedChapterIds, setExpandedChapterIds] = useState<Record<string, boolean>>({});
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

  // Reassign Chapter modal (document or note)
  const [reassignChapterGroup, setReassignChapterGroup] =
    useState<GroupedCourseDocument | null>(null);
  const [reassignChapterNote, setReassignChapterNote] = useState<Note | null>(null);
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

  // Close view mode switcher popover on outside click or Escape
  useEffect(() => {
    if (!viewMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (target && viewMenuRef.current?.contains(target)) return;
      setViewMenuOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setViewMenuOpen(false);
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [viewMenuOpen]);

  const chapterMap = useMemo(
    () => new Map(chapters.map((c, idx) => [c.id, `Chương ${idx + 1}`])),
    [chapters]
  );

  const chapterFullTitleMap = useMemo(
    () =>
      new Map(
        chapters.map((c, idx) => [
          c.id,
          /^chương\s+\d+/i.test(c.title.trim()) ? c.title.trim() : `Chương ${idx + 1}: ${c.title}`,
        ])
      ),
    [chapters]
  );

  const chapterOrderMap = useMemo(
    () => new Map(chapters.map((c, idx) => [c.id, idx])),
    [chapters]
  );

  const filteredGroups = useMemo(() => {
    if (filterGroup === "note") return [];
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

  const filteredNotes = useMemo(() => {
    if (filterGroup !== "all" && filterGroup !== "note") return [];
    const q = searchQuery.trim().toLowerCase();
    return notes
      .filter((note) => {
        if (!q) return true;
        const chTitle = note.chapter_id
          ? (chapterFullTitleMap.get(note.chapter_id) ?? "").toLowerCase()
          : "goc hoc chung chung";
        return (
          note.title.toLowerCase().includes(q) ||
          (note.content_text ?? "").toLowerCase().includes(q) ||
          chTitle.includes(q)
        );
      })
      .slice()
      .sort((a, b) => {
        const orderA = a.chapter_id ? (chapterOrderMap.get(a.chapter_id) ?? 9999) : 10000;
        const orderB = b.chapter_id ? (chapterOrderMap.get(b.chapter_id) ?? 9999) : 10000;
        if (orderA !== orderB) return orderA - orderB;
        return b.updated_at.localeCompare(a.updated_at);
      });
  }, [notes, filterGroup, searchQuery, chapterFullTitleMap, chapterOrderMap]);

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
    if ((!reassignChapterGroup && !reassignChapterNote) || savingChapterReassign) return;
    setSavingChapterReassign(true);
    try {
      const repo = await resolveClientRepository();
      const targetChapterId = reassignChapterId || null;
      if (reassignChapterNote) {
        await repo.updateNoteChapter(reassignChapterNote.id, targetChapterId);
        toast.success(`Đã cập nhật chương học cho ghi chú "${reassignChapterNote.title}".`);
        setReassignChapterNote(null);
      } else if (reassignChapterGroup) {
        const allDocs = [reassignChapterGroup.primary, ...reassignChapterGroup.companions];
        for (const doc of allDocs) {
          await repo.updateDocument(doc.id, { chapter_id: targetChapterId });
        }
        toast.success("Đã cập nhật chương học cho tài liệu.");
        setReassignChapterGroup(null);
      }
      onMutated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể đổi chương học.");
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

  const renderNoteRow = (note: Note, showChapterBadge: boolean) => {
    const targetChapterId = note.chapter_id ?? "general";
    const workspaceHref = `/courses/${courseId}/workspace/${targetChapterId}?tab=note&note=${note.id}`;
    const chapterLabel = note.chapter_id
      ? (chapterMap.get(note.chapter_id) ?? "Chương")
      : "Chung";
    const preview = (note.content_text ?? "").replace(/\s+/g, " ").trim().slice(0, 72);
    const menuId = `note:${note.id}`;
    const menuOpen = openMenuKey === menuId;

    return (
      <div
        key={`note-${note.id}`}
        className={cn(
          "relative flex items-center gap-2.5 rounded-xl border border-border/85 bg-background/60 px-2.5 py-2 transition-colors hover:border-primary/40 hover:bg-card",
          menuOpen && "z-20 border-primary/50 bg-card"
        )}
      >
        <Link
          href={workspaceHref}
          className="flex min-w-0 flex-1 items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-300">
            <StickyNote className="h-4 w-4" />
          </span>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-foreground">
              {note.title}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
              <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50/80 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
                Ghi chú
              </span>
              {showChapterBadge && (
                <span className="inline-flex items-center rounded-md border border-border bg-muted/60 px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {chapterLabel}
                </span>
              )}
              {preview && <span className="truncate max-w-[240px]">{preview}</span>}
            </div>
          </div>
        </Link>

        <div className="relative shrink-0" data-material-menu>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Tùy chọn cho ghi chú ${note.title}`}
            aria-expanded={menuOpen}
            onClick={() => setOpenMenuKey((prev) => (prev === menuId ? null : menuId))}
            className="h-8 w-8 text-muted-foreground hover:text-foreground"
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full z-30 mt-1 w-48 space-y-0.5 rounded-xl border border-border bg-popover p-1 text-xs shadow-xl"
            >
              <Link
                href={workspaceHref}
                onClick={() => setOpenMenuKey(null)}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-foreground hover:bg-muted"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Mở trong Workspace
              </Link>
              <button
                type="button"
                onClick={() => {
                  setOpenMenuKey(null);
                  setReassignChapterGroup(null);
                  setReassignChapterId(note.chapter_id ?? "");
                  setReassignChapterNote(note);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-foreground hover:bg-muted"
              >
                <BookOpen className="h-3.5 w-3.5" />
                Đổi chương học
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderVirtualNotesFolder = () => {
    const isExpanded =
      filterGroup === "note" ||
      (searchQuery.trim().length > 0 && filteredNotes.length > 0) ||
      Boolean(expandedFolderIds["virtual:notes"]);

    return (
      <div key="virtual:notes" className="space-y-1.5">
        <div className="relative flex items-center gap-2 rounded-xl border border-amber-200/80 bg-amber-50/45 px-2.5 py-2 transition-colors hover:border-amber-300 dark:border-amber-900/60 dark:bg-amber-950/20">
          <button
            type="button"
            onClick={() =>
              setExpandedFolderIds((prev) => ({
                ...prev,
                "virtual:notes": !isExpanded,
              }))
            }
            aria-expanded={isExpanded}
            className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isExpanded ? (
              <ChevronDown className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            )}
            <StickyNote className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="truncate font-heading text-sm font-semibold text-foreground">
              Ghi chú của môn
            </span>
            <span className="ml-1 shrink-0 rounded-full bg-background/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-muted-foreground tabular-nums">
              {filteredNotes.length}
            </span>
          </button>
        </div>

        {isExpanded && (
          <div className="space-y-1.5 border-l-2 border-amber-200/80 pl-3 dark:border-amber-900/60 sm:pl-4">
            {filteredNotes.length === 0 ? (
              <p className="py-1.5 pl-1 text-xs text-muted-foreground">
                Chưa có ghi chú phù hợp.
              </p>
            ) : (
              filteredNotes.map((note) => renderNoteRow(note, true))
            )}
          </div>
        )}
      </div>
    );
  };

  const renderChapterView = () => {
    const groupsByChapter = new Map<string, GroupedCourseDocument[]>();
    const notesByChapter = new Map<string, Note[]>();

    for (const g of filteredGroups) {
      const key = g.primary.chapter_id ?? "unassigned";
      const list = groupsByChapter.get(key) ?? [];
      list.push(g);
      groupsByChapter.set(key, list);
    }
    for (const n of filteredNotes) {
      const key = n.chapter_id ?? "unassigned";
      const list = notesByChapter.get(key) ?? [];
      list.push(n);
      notesByChapter.set(key, list);
    }

    const sections: Array<{
      id: string;
      title: string;
      docs: GroupedCourseDocument[];
      notes: Note[];
    }> = chapters.map((ch, idx) => ({
      id: ch.id,
      title: /^chương\s+\d+/i.test(ch.title.trim())
        ? ch.title.trim()
        : `Chương ${idx + 1}: ${ch.title}`,
      docs: groupsByChapter.get(ch.id) ?? [],
      notes: notesByChapter.get(ch.id) ?? [],
    }));

    const unassignedDocs = groupsByChapter.get("unassigned") ?? [];
    const unassignedNotes = notesByChapter.get("unassigned") ?? [];
    if (unassignedDocs.length > 0 || unassignedNotes.length > 0) {
      sections.push({
        id: "unassigned",
        title: "Chung cả môn (chưa gắn chương)",
        docs: unassignedDocs,
        notes: unassignedNotes,
      });
    }

    const visibleSections = hasActiveSearchOrTypeFilter
      ? sections.filter((s) => s.docs.length > 0 || s.notes.length > 0)
      : sections;

    if (visibleSections.length === 0) {
      return (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Không có tài liệu hoặc ghi chú nào khớp bộ lọc.
        </p>
      );
    }

    return (
      <div className="space-y-2.5">
        {visibleSections.map((sec) => {
          const isExpanded = expandedChapterIds[sec.id] ?? true;
          return (
            <div key={sec.id} className="space-y-1.5">
              <button
                type="button"
                aria-expanded={isExpanded}
                onClick={() =>
                  setExpandedChapterIds((prev) => ({
                    ...prev,
                    [sec.id]: !isExpanded,
                  }))
                }
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-border/80 bg-secondary/35 px-3 py-2 text-left transition-colors hover:border-primary/40 hover:bg-secondary/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex min-w-0 items-center gap-2">
                  {isExpanded ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-primary" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  )}
                  <BookOpen className="h-4 w-4 shrink-0 text-primary" />
                  <span className="truncate font-heading text-sm font-bold text-foreground">
                    {sec.title}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                  {sec.docs.length} tài liệu · {sec.notes.length} ghi chú
                </span>
              </button>

              {isExpanded && (
                <div className="space-y-1.5 border-l-2 border-border/70 pl-3 sm:pl-4">
                  {sec.docs.length === 0 && sec.notes.length === 0 ? (
                    <p className="py-1.5 pl-1 text-xs text-muted-foreground">
                      Chương này chưa có tài liệu hoặc ghi chú nào.
                    </p>
                  ) : (
                    <>
                      {sec.docs.map((g) => renderDocumentRow(g, false))}
                      {sec.notes.map((n) => renderNoteRow(n, false))}
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const rootFolders = foldersByParent.get("root") ?? [];
  const rootDocuments = groupsByFolder.get("root") ?? [];
  const ActiveViewIcon =
    VIEW_MODE_OPTIONS.find((opt) => opt.value === viewMode)?.Icon ?? FolderTree;

  return (
    <div>
      <Card>
        <CardHeader className="space-y-3 pb-3">
          {/* Row 1: Title + Single Add Material & New Folder */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <FileText className="h-5 w-5 text-primary" />
              <span>Tài liệu ({groupedDocuments.length})</span>
              {notes.length > 0 && (
                <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                  · {notes.length} ghi chú
                </span>
              )}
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

              <div className="relative" ref={viewMenuRef}>
                <button
                  type="button"
                  onClick={() => setViewMenuOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={viewMenuOpen}
                  aria-label="Chọn chế độ xem tài liệu"
                  title="Chế độ xem"
                  className={cn(
                    "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border bg-background text-foreground transition-colors hover:border-primary/45 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    viewMenuOpen ? "border-primary bg-primary/10" : "border-border"
                  )}
                >
                  <ActiveViewIcon className="h-4 w-4 text-primary" />
                </button>

                {viewMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Chế độ xem tài liệu"
                    className="absolute right-0 top-full z-30 mt-1.5 w-48 space-y-0.5 rounded-xl border border-border bg-popover p-1 shadow-xl"
                  >
                    {VIEW_MODE_OPTIONS.map(({ value, label, Icon }) => {
                      const active = viewMode === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => {
                            setViewMode(value);
                            setViewMenuOpen(false);
                          }}
                          className={cn(
                            "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors",
                            active
                              ? "bg-primary/10 font-semibold text-primary"
                              : "text-foreground hover:bg-muted"
                          )}
                        >
                          <span className="flex items-center gap-2">
                            <Icon className="h-4 w-4 shrink-0" />
                            <span>{label}</span>
                          </span>
                          {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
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
          {groupedDocuments.length === 0 && folders.length === 0 && notes.length === 0 ? (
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
          ) : viewMode === "chapter" ? (
            renderChapterView()
          ) : viewMode === "list" ? (
            filterGroup === "note" ? (
              filteredNotes.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  Không tìm thấy ghi chú phù hợp.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {filteredNotes.map((note) => renderNoteRow(note, true))}
                </div>
              )
            ) : filteredGroups.length === 0 && filteredNotes.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                Không tìm thấy tài liệu phù hợp.
              </p>
            ) : (
              <div className="space-y-3">
                {filteredGroups.length > 0 && (
                  <div className="space-y-1.5">
                    {filteredGroups.map((group) => renderDocumentRow(group, true))}
                  </div>
                )}
                {filterGroup === "all" &&
                  selectedFolderFilter === "all" &&
                  filteredNotes.length > 0 && (
                    <div className="space-y-1.5 border-t border-border/70 pt-3">
                      <p className="px-1 text-xs font-semibold text-muted-foreground">
                        Ghi chú ({filteredNotes.length})
                      </p>
                      {filteredNotes.map((note) => renderNoteRow(note, true))}
                    </div>
                  )}
              </div>
            )
          ) : (
            <div className="space-y-2">
              {filterGroup !== "note" &&
                rootFolders.map((folder) => renderFolderTreeNode(folder, 0))}
              {filterGroup !== "note" &&
                rootDocuments.map((group) => renderDocumentRow(group, false))}
              {(filterGroup === "all" || filterGroup === "note") &&
                (notes.length > 0 || filterGroup === "note") &&
                renderVirtualNotesFolder()}
              {filteredGroups.length === 0 &&
                filteredNotes.length === 0 &&
                hasActiveSearchOrTypeFilter && (
                  <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                    Không tìm thấy tài liệu hoặc ghi chú phù hợp trong cây thư mục.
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

      {/* Dialog: Reassign Document or Note Chapter */}
      <Dialog
        open={Boolean(reassignChapterGroup || reassignChapterNote)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !savingChapterReassign) {
            setReassignChapterGroup(null);
            setReassignChapterNote(null);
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
              Chọn chương gắn với{" "}
              {reassignChapterNote ? "ghi chú" : "tài liệu"}{" "}
              <strong className="text-foreground">
                {reassignChapterNote?.title ?? reassignChapterGroup?.primary.title}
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
