"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  FileUp,
  Globe,
  Link2,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { resolveClientRepository } from "@/lib/data/repository";
import {
  extractYouTubeVideoId,
  getDocumentExtensionBadge,
  getDomainLabel,
  getFaviconUrl,
  getFolderPathLabel,
  isValidExternalHttpUrl,
} from "@/lib/documents";
import { DOCUMENT_FILE_INPUT_ACCEPT, validateUploadFile } from "@/lib/drive/client";
import { uploadStudyDocumentBatch } from "@/lib/drive/upload-client";
import { cn, formatBytes } from "@/lib/utils";
import type { Chapter, DocumentFolder, StudyDocument } from "@/types/database";

export interface AddMaterialModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseId: string;
  chapters: Chapter[];
  folders: DocumentFolder[];
  existingDocuments: StudyDocument[];
  defaultFolderId?: string | null;
  onCompleted: () => void;
}

export function AddMaterialModal({
  open,
  onOpenChange,
  courseId,
  chapters,
  folders,
  existingDocuments,
  defaultFolderId = null,
  onCompleted,
}: AddMaterialModalProps) {
  const formId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<"file" | "link">("file");
  const [selectedFolderId, setSelectedFolderId] = useState<string>(defaultFolderId ?? "");
  const [selectedChapterId, setSelectedChapterId] = useState<string>("");

  // Tab: Upload Files
  const [pickedFiles, setPickedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Tab: Web Link
  const [linkUrl, setLinkUrl] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [savingLink, setSavingLink] = useState(false);
  const [faviconFailed, setFaviconFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab("file");
    setSelectedFolderId(defaultFolderId ?? "");
    setSelectedChapterId("");
    setPickedFiles([]);
    setUploading(false);
    setUploadProgress(0);
    setLinkUrl("");
    setLinkTitle("");
    setSavingLink(false);
    setFaviconFailed(false);
  }, [open, defaultFolderId]);

  const folderOptions = useMemo(() => {
    const opts = [{ value: "", label: "Thư mục gốc" }];
    for (const f of folders) {
      opts.push({
        value: f.id,
        label: getFolderPathLabel(folders, f.id),
      });
    }
    return opts;
  }, [folders]);

  const chapterOptions = useMemo(
    () => [
      { value: "", label: "Dùng chung cả môn" },
      ...chapters.map((ch, idx) => ({
        value: ch.id,
        label: `Chương ${idx + 1}: ${ch.title}`,
      })),
    ],
    [chapters]
  );

  const linkFavicon = useMemo(() => {
    if (!isValidExternalHttpUrl(linkUrl)) return null;
    return getFaviconUrl(linkUrl);
  }, [linkUrl]);

  const handleFilesChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const incoming = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (incoming.length === 0) return;

    const invalid = incoming.find((f) => !validateUploadFile(f.name, f.type).ok);
    if (invalid) {
      const res = validateUploadFile(invalid.name, invalid.type);
      toast.error(!res.ok ? `${invalid.name}: ${res.error}` : "Định dạng chưa hỗ trợ.");
      return;
    }

    setPickedFiles((prev) => [...prev, ...incoming]);
  };

  const handleRemovePickedFile = (index: number) => {
    setPickedFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleUploadFiles = async () => {
    if (pickedFiles.length === 0 || uploading) return;
    setUploading(true);
    setUploadProgress(10);

    try {
      const { uploaded, pairedCount } = await uploadStudyDocumentBatch({
        files: pickedFiles,
        courseId,
        chapterId: selectedChapterId || null,
        folderId: selectedFolderId || null,
        existingDocuments,
        onProgress: setUploadProgress,
      });

      onCompleted();
      onOpenChange(false);

      if (uploaded.length === 1) {
        toast.success(
          pairedCount > 0
            ? `Đã tải "${uploaded[0].title}" và gộp với bản tương ứng.`
            : `Đã thêm "${uploaded[0].title}".`
        );
      } else {
        toast.success(
          pairedCount > 0
            ? `Đã thêm ${uploaded.length} tài liệu và gộp ${pairedCount} cặp bản.`
            : `Đã thêm ${uploaded.length} tài liệu.`
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Tải lên tài liệu thất bại.");
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const handleSaveLink = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanUrl = linkUrl.trim();
    if (!isValidExternalHttpUrl(cleanUrl)) {
      toast.error("Đường dẫn web phải bắt đầu bằng http:// hoặc https://");
      return;
    }

    const domain = getDomainLabel(cleanUrl);
    const ytId = extractYouTubeVideoId(cleanUrl);
    const cleanTitle =
      linkTitle.trim() || (ytId ? `Video YouTube (${domain})` : `Link (${domain})`);

    setSavingLink(true);
    try {
      const repo = await resolveClientRepository();
      await repo.createDocument({
        course_id: courseId,
        chapter_id: selectedChapterId || null,
        folder_id: selectedFolderId || null,
        title: cleanTitle,
        file_type: "link",
        mime_type: "text/uri-list",
        drive_file_id: `link-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        file_size_bytes: 0,
        last_read_page: 1,
        is_snapshot: false,
        external_url: cleanUrl,
      });

      onCompleted();
      onOpenChange(false);
      toast.success(`Đã thêm link "${cleanTitle}".`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu link.");
    } finally {
      setSavingLink(false);
    }
  };

  const busy = uploading || savingLink;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!busy) onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Thêm tài liệu</DialogTitle>
          <DialogDescription className="sr-only">
            Tải tệp hoặc gắn link trang web vào môn học
          </DialogDescription>
        </DialogHeader>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={DOCUMENT_FILE_INPUT_ACCEPT}
          onChange={handleFilesChosen}
          className="hidden"
          aria-hidden="true"
        />

        <div className="mt-3 space-y-4">
          {/* Shared Destination: Folder & Chapter */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor={`${formId}-folder`}
                className="text-xs font-semibold text-muted-foreground"
              >
                Thư mục
              </label>
              <Select
                id={`${formId}-folder`}
                value={selectedFolderId}
                onValueChange={setSelectedFolderId}
                options={folderOptions}
                disabled={busy}
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor={`${formId}-chapter`}
                className="text-xs font-semibold text-muted-foreground"
              >
                Chương học
              </label>
              <Select
                id={`${formId}-chapter`}
                value={selectedChapterId}
                onValueChange={setSelectedChapterId}
                options={chapterOptions}
                disabled={busy}
              />
            </div>
          </div>

          <Tabs value={tab} onValueChange={(v) => setTab(v as "file" | "link")}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="file" disabled={busy}>
                <Upload className="mr-1.5 h-4 w-4" />
                Tải tệp
              </TabsTrigger>
              <TabsTrigger value="link" disabled={busy}>
                <Link2 className="mr-1.5 h-4 w-4" />
                Gắn link
              </TabsTrigger>
            </TabsList>

            <TabsContent value="file" className="mt-3 space-y-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-border bg-secondary/25 px-4 py-6 text-center transition-colors hover:border-primary/50 hover:bg-secondary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <FileUp className="h-7 w-7 text-primary" />
                <span className="text-sm font-semibold text-foreground">
                  Chọn tệp từ thiết bị
                </span>
                <span className="text-xs text-muted-foreground">
                  PDF, Word, PPT, Excel, Ảnh, Video, Audio, TXT, MD, ZIP
                </span>
              </button>

              {pickedFiles.length > 0 && (
                <ul className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                  {pickedFiles.map((file, idx) => {
                    const check = validateUploadFile(file.name, file.type);
                    const extBadge = check.ok
                      ? getDocumentExtensionBadge({
                          title: file.name,
                          file_type: check.fileType,
                          mime_type: check.normalizedMime,
                        })
                      : { label: "FILE", badgeClass: "" };
                    return (
                      <li
                        key={`${file.name}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background/70 px-3 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <Badge
                            variant="outline"
                            className={cn("shrink-0 font-mono text-[12px]", extBadge.badgeClass)}
                          >
                            {extBadge.label}
                          </Badge>
                          <span className="truncate text-xs font-medium text-foreground">
                            {file.name}
                          </span>
                          <span className="shrink-0 font-mono text-xs text-muted-foreground">
                            {formatBytes(file.size)}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRemovePickedFile(idx)}
                          aria-label={`Bỏ tệp ${file.name}`}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {uploading && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Đang tải tài liệu...</span>
                    <span className="font-mono">{uploadProgress}%</span>
                  </div>
                  <Progress value={uploadProgress} />
                </div>
              )}

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => onOpenChange(false)}
                >
                  Hủy
                </Button>
                <Button
                  type="button"
                  disabled={busy || pickedFiles.length === 0}
                  onClick={() => void handleUploadFiles()}
                >
                  {uploading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {uploading ? "Đang tải..." : `Tải lên${pickedFiles.length > 0 ? ` (${pickedFiles.length})` : ""}`}
                </Button>
              </DialogFooter>
            </TabsContent>

            <TabsContent value="link" className="mt-3">
              <form onSubmit={handleSaveLink} className="space-y-3">
                <div className="space-y-1.5">
                  <label htmlFor={`${formId}-url`} className="text-xs font-semibold text-foreground">
                    Đường dẫn URL <span className="text-destructive">*</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/40">
                      {linkFavicon && !faviconFailed ? (
                        <img
                          src={linkFavicon}
                          alt=""
                          width={20}
                          height={20}
                          onError={() => setFaviconFailed(true)}
                          className="h-5 w-5 rounded object-contain"
                        />
                      ) : (
                        <Globe className="h-4 w-4 text-muted-foreground" />
                      )}
                    </span>
                    <Input
                      id={`${formId}-url`}
                      type="url"
                      required
                      placeholder="https://www.youtube.com/watch?v=... hoặc link bài viết"
                      value={linkUrl}
                      onChange={(e) => {
                        setLinkUrl(e.target.value);
                        setFaviconFailed(false);
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor={`${formId}-link-title`}
                    className="text-xs font-semibold text-foreground"
                  >
                    Tiêu đề hiển thị (tùy chọn)
                  </label>
                  <Input
                    id={`${formId}-link-title`}
                    placeholder="Tự lấy tên trang nếu để trống"
                    value={linkTitle}
                    onChange={(e) => setLinkTitle(e.target.value)}
                  />
                </div>

                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => onOpenChange(false)}
                  >
                    Hủy
                  </Button>
                  <Button type="submit" disabled={busy || !linkUrl.trim()}>
                    {savingLink && <Loader2 className="h-4 w-4 animate-spin" />}
                    Lưu link
                  </Button>
                </DialogFooter>
              </form>
            </TabsContent>
          </Tabs>
        </div>
      </DialogContent>
    </Dialog>
  );
}
