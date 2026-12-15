"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import katex from "katex";
import { InputRule, mergeAttributes, Node } from "@tiptap/core";
import Placeholder from "@tiptap/extension-placeholder";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { TaskItem } from "@tiptap/extension-task-item";
import { TaskList } from "@tiptap/extension-task-list";
import {
  EditorContent,
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type NodeViewProps,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  AlertTriangle,
  Bold,
  CheckSquare,
  ClipboardList,
  Cloud,
  CloudOff,
  Heading2,
  Heading3,
  ImageOff,
  ImagePlus,
  Info,
  Italic,
  Lightbulb,
  List,
  ListOrdered,
  Loader2,
  Redo2,
  Sigma,
  Sparkles,
  Table as TableIcon,
  Trash2,
  Undo2,
  ZoomIn,
} from "lucide-react";
import { toast } from "sonner";
import type { SnapshotInsertPayload } from "@/components/pdf/PDFViewerWorkspace";
import { VisualMathModal } from "@/components/shared/VisualMathModal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { getSnapshotBlob, putSnapshotBlob } from "@/lib/db/dexie";
import { uploadSnapshotBlobToDrive } from "@/lib/drive/background-snapshot-sync";
import { cn } from "@/lib/utils";
import type { Note } from "@/types/database";

export type EditorSyncBadgeState = "saved" | "saving" | "offline" | "demo" | "dirty" | "error";

export interface TipTapMathEditorProps {
  note: Note;
  syncState?: EditorSyncBadgeState;
  driveConnected?: boolean;
  pendingImageInsert?: SnapshotInsertPayload | null;
  onImageInserted?: () => void;
  onSave: (payload: {
    noteId?: string;
    title: string;
    content_json: Record<string, unknown>;
    content_text: string;
  }) => Promise<void> | void;
  className?: string;
}

const MAX_NOTE_IMAGE_BATCH = 5;

async function compressNoteImage(file: File): Promise<{
  blob: Blob;
  mimeType: string;
}> {
  if (!file || file.size <= 0) {
    throw new Error("Tệp ảnh trống hoặc không hợp lệ.");
  }

  let objectUrl: string | null = null;
  let bitmap: ImageBitmap | null = null;
  let imgEl: HTMLImageElement | null = null;
  let canvas: HTMLCanvasElement | null = null;

  try {
    let srcW = 0;
    let srcH = 0;

    if (typeof createImageBitmap === "function") {
      try {
        bitmap = await createImageBitmap(file);
        srcW = bitmap.width;
        srcH = bitmap.height;
      } catch {
        bitmap = null;
      }
    }

    if (!bitmap) {
      objectUrl = URL.createObjectURL(file);
      imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Không thể đọc tệp ảnh đã chọn."));
        el.src = objectUrl!;
      });
      srcW = imgEl.naturalWidth;
      srcH = imgEl.naturalHeight;
    }

    if (srcW <= 0 || srcH <= 0) {
      throw new Error("Kích thước ảnh không hợp lệ.");
    }

    const maxDim = 1400;
    const largestDim = Math.max(srcW, srcH);
    const scale = largestDim > maxDim ? maxDim / largestDim : 1;
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Trình duyệt không hỗ trợ xử lý ảnh.");
    }

    if (bitmap) {
      ctx.drawImage(bitmap, 0, 0, width, height);
    } else if (imgEl) {
      ctx.drawImage(imgEl, 0, 0, width, height);
    }

    const targetCanvas = canvas;
    const tryEncode = (mime: string, quality: number) =>
      new Promise<Blob | null>((resolve) => {
        targetCanvas.toBlob((res) => resolve(res), mime, quality);
      });

    let mimeType = "image/webp";
    let blob = await tryEncode("image/webp", 0.82);
    if (!blob || blob.size <= 0 || blob.type !== "image/webp") {
      mimeType = "image/jpeg";
      blob = await tryEncode("image/jpeg", 0.84);
    }
    if (!blob || blob.size <= 0) {
      throw new Error("Không thể nén ảnh để chèn vào ghi chú.");
    }

    return { blob, mimeType };
  } finally {
    if (bitmap) {
      try {
        bitmap.close();
      } catch {
        // ignore
      }
    }
    if (imgEl) {
      imgEl.onload = null;
      imgEl.onerror = null;
      imgEl.src = "";
    }
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

function renderKatexHtml(latex: string, displayMode: boolean): string {
  const safe = latex.trim() || (displayMode ? "\\text{Nhập công thức...}" : "x");
  try {
    return katex.renderToString(safe, {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return safe;
  }
}

// ============================================================================
// Custom TipTap NodeViews & Nodes
// ============================================================================

function MathInlineNodeView({ node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const [editing, setEditing] = useState(false);
  const formula = String(node.attrs.latex ?? "");
  const html = useMemo(() => renderKatexHtml(formula, false), [formula]);

  return (
    <NodeViewWrapper as="span" className="relative inline-flex items-center align-baseline">
      <button
        type="button"
        onClick={() => setEditing(true)}
        title="Nhấn để sửa công thức"
        className={cn(
          "inline-flex cursor-pointer items-center rounded-md px-1.5 py-0.5 transition-colors hover:bg-primary/10",
          selected && "bg-primary/15 ring-1 ring-primary"
        )}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <VisualMathModal
        open={editing}
        onOpenChange={setEditing}
        initialLatex={formula}
        title="Sửa công thức"
        confirmLabel="Cập nhật"
        onConfirm={(next) => updateAttributes({ latex: next })}
        onDelete={deleteNode}
      />
    </NodeViewWrapper>
  );
}

function MathBlockNodeView({ node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const [editing, setEditing] = useState(false);
  const formula = String(node.attrs.latex ?? "");
  const html = useMemo(() => renderKatexHtml(formula, true), [formula]);

  return (
    <NodeViewWrapper
      className={cn(
        "my-3 rounded-xl border border-border bg-muted/40 p-3 transition-colors",
        selected && "border-primary ring-1 ring-primary"
      )}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => setEditing(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setEditing(true);
          }
        }}
        title="Nhấn để chỉnh sửa công thức"
        className="cursor-pointer overflow-x-auto py-1 text-center"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <VisualMathModal
        open={editing}
        onOpenChange={setEditing}
        initialLatex={formula}
        title="Sửa công thức"
        confirmLabel="Cập nhật"
        onConfirm={(next) => updateAttributes({ latex: next })}
        onDelete={deleteNode}
      />
    </NodeViewWrapper>
  );
}

const MathInline = Node.create({
  name: "mathInline",
  group: "inline",
  inline: true,
  atom: true,

  addAttributes() {
    return {
      latex: { default: "" },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="math-inline"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { "data-type": "math-inline" })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathInlineNodeView);
  },

  addInputRules() {
    return [
      new InputRule({
        find: /\$([^$\n]+)\$$/,
        handler: ({ state, range, match }) => {
          const latex = match[1]?.trim();
          if (!latex) return null;
          const { tr } = state;
          tr.replaceWith(range.from, range.to, this.type.create({ latex }));
        },
      }),
    ];
  },
});

const MathBlock = Node.create({
  name: "mathBlock",
  group: "block",
  atom: true,

  addAttributes() {
    return {
      latex: { default: "\\int_0^1 x^2 dx" },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="math-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-type": "math-block" })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathBlockNodeView);
  },

  addInputRules() {
    return [
      new InputRule({
        find: /^\$\$([^$\n]+)\$\$$/,
        handler: ({ state, range, match }) => {
          const latex = match[1]?.trim() || "\\int_0^1 x^2 dx";
          const { tr } = state;
          tr.replaceWith(range.from, range.to, this.type.create({ latex }));
        },
      }),
      new InputRule({
        find: /^\/math\s$/,
        handler: ({ state, range }) => {
          const { tr } = state;
          tr.replaceWith(
            range.from,
            range.to,
            this.type.create({ latex: "\\int_0^1 x^2 dx" })
          );
        },
      }),
    ];
  },
});

type CalloutVariant = "info" | "tip" | "warning";

const CALLOUT_STYLES: Record<
  CalloutVariant,
  { label: string; wrapper: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  info: {
    label: "Ghi nhớ",
    wrapper:
      "border-sky-300 bg-sky-50/80 text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100",
    Icon: Info,
  },
  tip: {
    label: "Mẹo giải nhanh",
    wrapper:
      "border-emerald-300 bg-emerald-50/80 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100",
    Icon: Lightbulb,
  },
  warning: {
    label: "Bẫy hay sai",
    wrapper:
      "border-amber-300 bg-amber-50/80 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100",
    Icon: AlertTriangle,
  },
};

function CalloutNodeView({ node, updateAttributes }: NodeViewProps) {
  const variant = ((node.attrs.variant as CalloutVariant) || "info") as CalloutVariant;
  const cfg = CALLOUT_STYLES[variant] ?? CALLOUT_STYLES.info;
  const Icon = cfg.Icon;

  const cycleVariant = () => {
    const order: CalloutVariant[] = ["info", "tip", "warning"];
    const next = order[(order.indexOf(variant) + 1) % order.length];
    updateAttributes({ variant: next });
  };

  return (
    <NodeViewWrapper
      className={cn("my-3 rounded-xl border-l-4 border p-3.5", cfg.wrapper)}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2" contentEditable={false}>
        <button
          type="button"
          onClick={cycleVariant}
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide hover:underline"
          title="Nhấn để đổi loại Callout"
        >
          <Icon className="h-4 w-4" />
          {cfg.label}
        </button>
      </div>
      <NodeViewContent className="prose-sm max-w-none [&>p]:my-1" />
    </NodeViewWrapper>
  );
}

const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",

  addAttributes() {
    return {
      variant: { default: "info" },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-type": "callout" }), 0];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutNodeView);
  },
});

function SnapshotImageNodeView({ node, deleteNode, selected }: NodeViewProps) {
  const srcAttr = String(node.attrs.src ?? "");
  const localBlobKey = node.attrs.localBlobKey ? String(node.attrs.localBlobKey) : "";
  const driveFileId = node.attrs.driveFileId ? String(node.attrs.driveFileId) : "";
  const caption = node.attrs.caption ? String(node.attrs.caption) : "";
  const alt = node.attrs.alt ? String(node.attrs.alt) : caption || "Ảnh đính kèm ghi chú";

  const [resolvedSrc, setResolvedSrc] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    setLoading(true);
    setFailed(false);
    setResolvedSrc("");

    async function hydrate() {
      try {
        if (localBlobKey) {
          const cached = await getSnapshotBlob(localBlobKey);
          if (!active) return;
          if (cached && cached.blob.size > 0) {
            objectUrl = URL.createObjectURL(cached.blob);
            setResolvedSrc(objectUrl);
            setLoading(false);
            return;
          }
        }
        if (driveFileId) {
          const cachedDrive = await getSnapshotBlob(driveFileId);
          if (!active) return;
          if (cachedDrive && cachedDrive.blob.size > 0) {
            objectUrl = URL.createObjectURL(cachedDrive.blob);
            setResolvedSrc(objectUrl);
            setLoading(false);
            return;
          }
          setResolvedSrc(`/api/drive/file/${encodeURIComponent(driveFileId)}`);
          setLoading(false);
          return;
        }
      } catch {
        // Ignore Dexie failures and fall back to URL below
      }

      if (!active) return;
      if (srcAttr && !srcAttr.startsWith("dexie://")) {
        setResolvedSrc(srcAttr);
        setLoading(false);
      } else {
        setFailed(true);
        setLoading(false);
      }
    }

    void hydrate();

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [srcAttr, localBlobKey, driveFileId]);

  return (
    <NodeViewWrapper className="my-3">
      <figure
        className={cn(
          "overflow-hidden rounded-xl border border-border bg-muted/30 p-2",
          selected && "border-primary ring-2 ring-primary"
        )}
      >
        {loading ? (
          <div className="flex h-32 items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            Đang tải ảnh đính kèm...
          </div>
        ) : failed || !resolvedSrc ? (
          <div className="flex h-28 items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-background/50 px-3 text-xs text-muted-foreground">
            <ImageOff className="h-4 w-4 shrink-0" />
            <span>Không thể tải ảnh từ bộ nhớ / Drive</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            aria-label={`Phóng to ${alt}`}
            className="group relative mx-auto flex justify-center overflow-hidden rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <img
              src={resolvedSrc}
              alt={alt}
              onError={() => {
                setFailed(true);
                setLightboxOpen(false);
              }}
              className="mx-auto max-h-[380px] w-auto max-w-full rounded-lg object-contain"
            />
            <span className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-black/65 px-2 py-1 text-xs font-medium text-white opacity-85 transition-opacity group-hover:opacity-100">
              <ZoomIn className="h-3.5 w-3.5" />
              Phóng to
            </span>
          </button>
        )}

        <div className="mt-2 flex items-center justify-between gap-2 px-1">
          <div className="flex min-w-0 items-center gap-1.5">
            {driveFileId && (
              <Badge variant="outline" className="shrink-0 gap-1 px-1.5 py-0 text-[11px]">
                <Cloud className="h-3 w-3 text-primary" />
                Drive
              </Badge>
            )}
            {caption && (
              <figcaption className="truncate text-xs font-medium text-muted-foreground">
                {caption}
              </figcaption>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={deleteNode}
            aria-label="Xóa ảnh khỏi ghi chú"
            className="h-8 shrink-0 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </figure>

      {resolvedSrc && !failed && (
        <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>{alt}</DialogTitle>
            </DialogHeader>
            <div className="mt-3 flex justify-center overflow-hidden rounded-xl border border-border bg-muted/30 p-2">
              <img
                src={resolvedSrc}
                alt={alt}
                onError={() => {
                  setFailed(true);
                  setLightboxOpen(false);
                }}
                className="max-h-[70dvh] w-auto max-w-full rounded-lg object-contain"
              />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </NodeViewWrapper>
  );
}

const SnapshotImage = Node.create({
  name: "image",
  group: "block",
  atom: true,

  addAttributes() {
    return {
      src: { default: "" },
      alt: { default: "" },
      caption: { default: "" },
      localBlobKey: { default: "" },
      driveFileId: { default: "" },
    };
  },

  parseHTML() {
    return [{ tag: 'figure[data-type="snapshot-image"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["figure", mergeAttributes(HTMLAttributes, { "data-type": "snapshot-image" })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SnapshotImageNodeView);
  },
});

/**
 * Normalizes seeded TipTap JSON paragraphs containing raw `$...$` or `$$...$$`
 * into interactive `mathInline` / `mathBlock` nodes so KaTeX renders immediately.
 */
function hydrateMathInContentJson(
  rawJson: Record<string, unknown> | null | undefined
): Record<string, unknown> {
  if (!rawJson || typeof rawJson !== "object" || rawJson.type !== "doc") {
    return { type: "doc", content: [{ type: "paragraph" }] };
  }

  const content = Array.isArray(rawJson.content) ? rawJson.content : [];
  const nextBlocks: unknown[] = [];

  for (const block of content) {
    if (
      block &&
      typeof block === "object" &&
      (block as { type?: string }).type === "paragraph" &&
      Array.isArray((block as { content?: unknown[] }).content)
    ) {
      const inlineNodes = (block as { content: Array<Record<string, unknown>> }).content;
      const expanded: Array<Record<string, unknown>> = [];
      let hasBlockMath = false;

      for (const item of inlineNodes) {
        if (item.type === "text" && typeof item.text === "string") {
          const text = item.text;
          const regex = /(\$\$[^$]+\$\$|\$[^$\n]+\$)/g;
          let lastIdx = 0;
          let match: RegExpExecArray | null;
          while ((match = regex.exec(text)) !== null) {
            if (match.index > lastIdx) {
              expanded.push({ type: "text", text: text.slice(lastIdx, match.index) });
            }
            const token = match[0];
            if (token.startsWith("$$")) {
              hasBlockMath = true;
              expanded.push({
                type: "mathBlock",
                attrs: { latex: token.slice(2, -2).trim() },
              });
            } else {
              expanded.push({
                type: "mathInline",
                attrs: { latex: token.slice(1, -1).trim() },
              });
            }
            lastIdx = regex.lastIndex;
          }
          if (lastIdx < text.length) {
            expanded.push({ type: "text", text: text.slice(lastIdx) });
          }
        } else {
          expanded.push(item);
        }
      }

      if (!hasBlockMath) {
        nextBlocks.push({ ...block, content: expanded });
      } else {
        // Split inline nodes around mathBlock so ProseMirror block/inline schema stays valid
        let buffer: Array<Record<string, unknown>> = [];
        for (const node of expanded) {
          if (node.type === "mathBlock") {
            if (buffer.length > 0) {
              nextBlocks.push({ type: "paragraph", content: buffer });
              buffer = [];
            }
            nextBlocks.push(node);
          } else {
            buffer.push(node);
          }
        }
        if (buffer.length > 0) {
          nextBlocks.push({ type: "paragraph", content: buffer });
        }
      }
    } else {
      nextBlocks.push(block);
    }
  }

  return {
    ...rawJson,
    content: nextBlocks.length > 0 ? nextBlocks : [{ type: "paragraph" }],
  };
}

export function TipTapMathEditor({
  note,
  syncState = "saved",
  driveConnected = false,
  pendingImageInsert,
  onImageInserted,
  onSave,
  className,
}: TipTapMathEditorProps) {
  const [title, setTitle] = useState(note.title);
  const [localDirty, setLocalDirty] = useState(false);
  const [mathModalOpen, setMathModalOpen] = useState(false);
  const [insertingImage, setInsertingImage] = useState(false);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const pendingSavePayloadRef = useRef<{
    noteId: string;
    title: string;
    content_json: Record<string, unknown>;
    content_text: string;
  } | null>(null);
  const latestNoteIdRef = useRef<string>(note.id);
  const titleRef = useRef<string>(note.title);
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  const initialContent = useMemo(
    () => hydrateMathInContentJson(note.content_json),
    // Only recompute when note.id changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [note.id]
  );

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const payload = pendingSavePayloadRef.current;
    if (!payload) return;
    pendingSavePayloadRef.current = null;
    try {
      await onSaveRef.current(payload);
      setLocalDirty(false);
    } catch {
      // Parent handles offline / error state
    }
  }, []);

  const scheduleAutosave = useCallback(
    (nextTitle: string, nextJson: Record<string, unknown>, nextText: string) => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      const payload = {
        noteId: latestNoteIdRef.current,
        title: nextTitle.trim() || "Ghi chú không tiêu đề",
        content_json: nextJson,
        content_text: nextText,
      };
      pendingSavePayloadRef.current = payload;
      setLocalDirty(true);
      saveTimerRef.current = window.setTimeout(() => {
        void flushPendingSave();
      }, 1500);
    },
    [flushPendingSave]
  );

  const handleInsertImageFilesRef = useRef<(files: File[]) => Promise<void>>(
    async () => undefined
  );

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        codeBlock: false,
        code: false,
      }),
      Placeholder.configure({
        placeholder:
          "Ghi chép bài học, chèn ảnh minh họa hoặc bấm 'fx Công thức' để chèn ký hiệu y khoa...",
      }),
      Table.configure({
        resizable: true,
      }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({
        nested: true,
      }),
      MathInline,
      MathBlock,
      Callout,
      SnapshotImage,
    ],
    content: initialContent,
    editorProps: {
      attributes: {
        class:
          "prose prose-base dark:prose-invert max-w-none min-h-[340px] px-4 py-4 text-[16px] leading-relaxed focus:outline-none [&_table]:border-collapse [&_td]:border [&_td]:border-border [&_td]:p-2 [&_th]:border [&_th]:border-border [&_th]:bg-muted [&_th]:p-2 [&_ul[data-type='taskList']]:list-none [&_ul[data-type='taskList']]:pl-1 [&_li[data-type='taskItem']]:flex [&_li[data-type='taskItem']]:items-start [&_li[data-type='taskItem']]:gap-2",
      },
      handlePaste: (_view, event) => {
        const directFiles = Array.from(event.clipboardData?.files ?? []).filter((f) =>
          f.type.startsWith("image/")
        );
        const itemFiles = Array.from(event.clipboardData?.items ?? [])
          .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
          .map((item) => item.getAsFile())
          .filter((f): f is File => f !== null);
        const clipboardFiles = directFiles.length > 0 ? directFiles : itemFiles;
        if (clipboardFiles.length === 0) return false;
        event.preventDefault();
        void handleInsertImageFilesRef.current(clipboardFiles);
        return true;
      },
      handleDrop: (_view, event) => {
        const droppedFiles = Array.from(event.dataTransfer?.files ?? []).filter((f) =>
          f.type.startsWith("image/")
        );
        if (droppedFiles.length === 0) return false;
        event.preventDefault();
        void handleInsertImageFilesRef.current(droppedFiles);
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const json = ed.getJSON() as Record<string, unknown>;
      const text = ed.getText({ blockSeparator: "\n" });
      scheduleAutosave(titleRef.current, json, text);
    },
  });

  // Sync editor when switching to another note in the chapter
  useEffect(() => {
    if (latestNoteIdRef.current !== note.id) {
      void flushPendingSave();
      latestNoteIdRef.current = note.id;
      setTitle(note.title);
      titleRef.current = note.title;
      setLocalDirty(false);
      if (editor) {
        editor.commands.setContent(hydrateMathInContentJson(note.content_json));
      }
    }
  }, [note.id, note.title, note.content_json, editor, flushPendingSave]);

  // Flush pending autosave on unmount so inserted images aren't lost on quick navigation/reload
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const pending = pendingSavePayloadRef.current;
      if (pending) {
        pendingSavePayloadRef.current = null;
        void onSaveRef.current(pending);
      }
    };
  }, []);

  const handleInsertImageFiles = useCallback(
    async (rawFiles: File[]) => {
      if (!editor) return;
      const imageFiles = rawFiles
        .filter((f) => f.type.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(f.name))
        .slice(0, MAX_NOTE_IMAGE_BATCH);
      if (imageFiles.length === 0) {
        toast.warning("Vui lòng chọn tệp ảnh hợp lệ (JPG, PNG, WebP).");
        return;
      }
      if (rawFiles.length > MAX_NOTE_IMAGE_BATCH) {
        toast.info(`Đã giới hạn chèn ${MAX_NOTE_IMAGE_BATCH} ảnh mỗi lượt.`);
      }

      setInsertingImage(true);
      let uploadedDriveCount = 0;
      let insertedCount = 0;
      const nodesToInsert: Array<Record<string, unknown>> = [];

      try {
        for (let idx = 0; idx < imageFiles.length; idx += 1) {
          const file = imageFiles[idx];
          const { blob, mimeType } = await compressNoteImage(file);
          const localBlobKey = `note-img-${Date.now()}-${idx}-${Math.random()
            .toString(36)
            .slice(2, 7)}`;

          await putSnapshotBlob(localBlobKey, blob, mimeType);

          const rawName = file.name.replace(/\.[^/.]+$/, "").trim();
          const caption = rawName || "Ảnh ghi chú";

          let driveFileId: string | null = null;
          if (driveConnected && typeof navigator !== "undefined" && navigator.onLine) {
            driveFileId = await uploadSnapshotBlobToDrive({
              blob,
              mimeType,
              localBlobKey,
              courseId: note.course_id,
              chapterId: note.chapter_id,
              title: `${note.title || "Ghi chú"} - ${caption}`,
              timeoutMs: 15000,
            });
            if (driveFileId) {
              uploadedDriveCount += 1;
            }
          }

          const src = driveFileId
            ? `/api/drive/file/${encodeURIComponent(driveFileId)}`
            : `dexie://${localBlobKey}`;

          nodesToInsert.push({
            type: "image",
            attrs: {
              src,
              alt: caption,
              caption,
              localBlobKey,
              driveFileId: driveFileId ?? "",
            },
          });
          insertedCount += 1;
        }

        if (nodesToInsert.length > 0) {
          editor
            .chain()
            .focus()
            .insertContent([...nodesToInsert, { type: "paragraph" }])
            .run();

          if (uploadedDriveCount === insertedCount) {
            toast.success(
              insertedCount === 1
                ? "Đã chèn ảnh và lưu lên Google Drive!"
                : `Đã chèn ${insertedCount} ảnh và lưu lên Google Drive!`
            );
          } else if (driveConnected) {
            toast.success("Đã chèn ảnh (lưu tạm trên máy do chưa đồng bộ được Drive).");
          } else {
            toast.success(
              insertedCount === 1
                ? "Đã chèn ảnh vào ghi chú!"
                : `Đã chèn ${insertedCount} ảnh vào ghi chú!`
            );
          }
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Không thể chèn ảnh lúc này.");
      } finally {
        setInsertingImage(false);
      }
    },
    [editor, driveConnected, note.course_id, note.chapter_id, note.title]
  );

  handleInsertImageFilesRef.current = handleInsertImageFiles;

  const handleImageFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (picked.length > 0) {
      void handleInsertImageFiles(picked);
    }
  };

  // Insert snapshot image from PDF RegionCropper
  useEffect(() => {
    if (!pendingImageInsert || !editor) return;
    const src = pendingImageInsert.driveFileId
      ? `/api/drive/file/${encodeURIComponent(pendingImageInsert.driveFileId)}`
      : `dexie://${pendingImageInsert.localBlobKey}`;

    editor
      .chain()
      .focus()
      .insertContent([
        {
          type: "image",
          attrs: {
            src,
            alt: pendingImageInsert.sourceLabel,
            caption: pendingImageInsert.sourceLabel,
            localBlobKey: pendingImageInsert.localBlobKey,
            driveFileId: pendingImageInsert.driveFileId ?? "",
          },
        },
        { type: "paragraph" },
      ])
      .run();

    onImageInserted?.();
  }, [pendingImageInsert, editor, onImageInserted]);

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    titleRef.current = nextTitle;
    if (editor) {
      scheduleAutosave(
        nextTitle,
        editor.getJSON() as Record<string, unknown>,
        editor.getText({ blockSeparator: "\n" })
      );
    }
  };

  const handleInsertMathFromModal = (formula: string) => {
    if (!editor) return;
    const clean = formula.trim();
    if (!clean) return;
    const isEmptyBlock = editor.state.selection.$from.parent.textContent.trim().length === 0;
    if (isEmptyBlock) {
      editor
        .chain()
        .focus()
        .insertContent([
          { type: "mathBlock", attrs: { latex: clean } },
          { type: "paragraph" },
        ])
        .run();
    } else {
      editor
        .chain()
        .focus()
        .insertContent({ type: "mathInline", attrs: { latex: clean } })
        .run();
    }
  };

  const handleInsertOsceChecklist = () => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .insertContent([
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Bảng kiểm quy trình thực hành" }],
        },
        {
          type: "heading",
          attrs: { level: 3 },
          content: [{ type: "text", text: "1. Dụng cụ cần chuẩn bị" }],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "Khay vô khuẩn, găng tay, bông cồn..." }] }],
            },
          ],
        },
        {
          type: "heading",
          attrs: { level: 3 },
          content: [{ type: "text", text: "2. Các bước thực hiện" }],
        },
        {
          type: "taskList",
          content: [
            {
              type: "taskItem",
              attrs: { checked: false },
              content: [{ type: "paragraph", content: [{ type: "text", text: "Rửa tay, mang găng, đối chiếu đúng người bệnh" }] }],
            },
            {
              type: "taskItem",
              attrs: { checked: false },
              content: [{ type: "paragraph", content: [{ type: "text", text: "Thực hiện kỹ thuật đúng quy trình vô khuẩn" }] }],
            },
            {
              type: "taskItem",
              attrs: { checked: false },
              content: [{ type: "paragraph", content: [{ type: "text", text: "Thu dọn dụng cụ và ghi hồ sơ theo dõi" }] }],
            },
          ],
        },
        {
          type: "heading",
          attrs: { level: 3 },
          content: [{ type: "text", text: "3. Lưu ý an toàn & Chống chỉ định" }],
        },
        {
          type: "callout",
          attrs: { variant: "tip" },
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Kiểm tra sinh hiệu và tiền sử dị ứng trước khi thực hiện." }] },
          ],
        },
        {
          type: "heading",
          attrs: { level: 3 },
          content: [{ type: "text", text: "4. Tai biến & Xử trí" }],
        },
        {
          type: "callout",
          attrs: { variant: "warning" },
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Nếu có dấu hiệu bất thường, ngưng thao tác ngay và báo bác sĩ." }] },
          ],
        },
        { type: "paragraph" },
      ])
      .run();
  };

  const effectiveStatus: EditorSyncBadgeState =
    syncState === "saving"
      ? "saving"
      : localDirty
        ? "dirty"
        : syncState;

  return (
    <section
      aria-label="Trình soạn thảo ghi chú Rich-Text"
      className={cn(
        "flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm",
        className
      )}
    >
      {/* Note Title & Live Sync Status */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2.5 sm:px-4">
        <Input
          aria-label="Tiêu đề ghi chú"
          value={title}
          onChange={(e) => handleTitleChange(e.target.value)}
          placeholder="Tiêu đề ghi chú chương..."
          className="h-9 min-h-0 flex-1 border-0 bg-transparent px-1 font-heading text-base font-bold shadow-none focus-visible:ring-1"
        />

        <div className="shrink-0" role="status" aria-live="polite">
          {effectiveStatus === "saving" && (
            <Badge variant="outline" className="gap-1">
              <Loader2 className="h-3 w-3 animate-spin" />
              Đang lưu...
            </Badge>
          )}
          {effectiveStatus === "dirty" && (
            <Badge variant="outline" className="gap-1 text-muted-foreground">
              Chưa lưu...
            </Badge>
          )}
          {effectiveStatus === "saved" && (
            <Badge variant="success" className="gap-1">
              <Cloud className="h-3.5 w-3.5" />
              Đã lưu Cloud
            </Badge>
          )}
          {effectiveStatus === "offline" && (
            <Badge variant="warning" className="gap-1">
              <CloudOff className="h-3.5 w-3.5" />
              Đã lưu trên máy
            </Badge>
          )}
          {effectiveStatus === "demo" && (
            <Badge variant="secondary" className="gap-1">
              <Sparkles className="h-3.5 w-3.5" />
              Chế độ dùng thử
            </Badge>
          )}
          {effectiveStatus === "error" && (
            <Badge variant="destructive" className="gap-1">
              Lỗi đồng bộ
            </Badge>
          )}
        </div>
      </div>

      {/* Compact Icon-Only Formatting Toolbar */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleImageFilePicked}
        className="hidden"
        aria-label="Chọn ảnh chèn vào ghi chú"
      />
      <div
        role="toolbar"
        aria-label="Thanh công cụ định dạng ghi chú"
        className="flex flex-wrap items-center gap-1 border-b border-border bg-muted/30 px-2.5 py-1.5"
      >
        <Button
          type="button"
          size="icon"
          variant={editor?.isActive("heading", { level: 2 }) ? "default" : "ghost"}
          aria-pressed={editor?.isActive("heading", { level: 2 }) ?? false}
          aria-label="Tiêu đề lớn (H2)"
          title="Tiêu đề lớn (H2)"
          className="h-9 w-9 min-h-[36px] min-w-[36px]"
          onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 className="h-4 w-4" />
        </Button>

        <Button
          type="button"
          size="icon"
          variant={editor?.isActive("heading", { level: 3 }) ? "default" : "ghost"}
          aria-pressed={editor?.isActive("heading", { level: 3 }) ?? false}
          aria-label="Tiêu đề vừa (H3)"
          title="Tiêu đề vừa (H3)"
          className="h-9 w-9 min-h-[36px] min-w-[36px]"
          onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          <Heading3 className="h-4 w-4" />
        </Button>

        <Button
          type="button"
          size="icon"
          variant={editor?.isActive("bold") ? "default" : "ghost"}
          aria-pressed={editor?.isActive("bold") ?? false}
          aria-label="In đậm"
          title="In đậm"
          className="h-9 w-9 min-h-[36px] min-w-[36px]"
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <Bold className="h-4 w-4" />
        </Button>

        <Button
          type="button"
          size="icon"
          variant={editor?.isActive("italic") ? "default" : "ghost"}
          aria-pressed={editor?.isActive("italic") ?? false}
          aria-label="In nghiêng"
          title="In nghiêng"
          className="h-9 w-9 min-h-[36px] min-w-[36px]"
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <Italic className="h-4 w-4" />
        </Button>

        <span role="separator" aria-orientation="vertical" className="mx-0.5 h-5 w-px bg-border" />

        <Button
          type="button"
          size="icon"
          variant={editor?.isActive("bulletList") ? "default" : "ghost"}
          aria-pressed={editor?.isActive("bulletList") ?? false}
          aria-label="Danh sách gạch đầu dòng"
          title="Danh sách gạch đầu dòng"
          className="h-9 w-9 min-h-[36px] min-w-[36px]"
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          <List className="h-4 w-4" />
        </Button>

        <Button
          type="button"
          size="icon"
          variant={editor?.isActive("orderedList") ? "default" : "ghost"}
          aria-pressed={editor?.isActive("orderedList") ?? false}
          aria-label="Danh sách đánh số"
          title="Danh sách đánh số"
          className="h-9 w-9 min-h-[36px] min-w-[36px]"
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered className="h-4 w-4" />
        </Button>

        <Button
          type="button"
          size="icon"
          variant={editor?.isActive("taskList") ? "default" : "ghost"}
          aria-pressed={editor?.isActive("taskList") ?? false}
          aria-label="Checklist"
          title="Checklist"
          className="h-9 w-9 min-h-[36px] min-w-[36px]"
          onClick={() => editor?.chain().focus().toggleTaskList().run()}
        >
          <CheckSquare className="h-4 w-4" />
        </Button>

        <span role="separator" aria-orientation="vertical" className="mx-0.5 h-5 w-px bg-border" />

        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Chèn bảng 3x3"
          title="Chèn bảng 3x3"
          className="h-9 w-9 min-h-[36px] min-w-[36px]"
          onClick={() =>
            editor
              ?.chain()
              .focus()
              .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
              .run()
          }
        >
          <TableIcon className="h-4 w-4" />
        </Button>

        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Chèn khung ghi nhớ"
          title="Chèn khung ghi nhớ"
          className="h-9 w-9 min-h-[36px] min-w-[36px]"
          onClick={() =>
            editor
              ?.chain()
              .focus()
              .insertContent({
                type: "callout",
                attrs: { variant: "info" },
                content: [{ type: "paragraph", content: [{ type: "text", text: "Điểm cần lưu ý..." }] }],
              })
              .run()
          }
        >
          <Lightbulb className="h-4 w-4" />
        </Button>

        <Button
          type="button"
          size="icon"
          variant="secondary"
          aria-label="Chèn bảng kiểm quy trình"
          title="Chèn bảng kiểm quy trình"
          className="h-9 w-9 min-h-[36px] min-w-[36px]"
          onClick={handleInsertOsceChecklist}
        >
          <ClipboardList className="h-4 w-4" />
        </Button>

        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Chèn ảnh vào ghi chú"
          title={
            driveConnected
              ? "Chèn ảnh (tự động lưu lên Google Drive)"
              : "Chèn ảnh vào ghi chú"
          }
          disabled={insertingImage}
          className="h-9 w-9 min-h-[36px] min-w-[36px]"
          onClick={() => imageInputRef.current?.click()}
        >
          {insertingImage ? (
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
          ) : (
            <ImagePlus className="h-4 w-4" />
          )}
        </Button>

        <Button
          type="button"
          size="icon"
          variant="secondary"
          aria-label="Chèn công thức toán và y khoa"
          title="Chèn công thức (fx)"
          className="h-9 w-9 min-h-[36px] min-w-[36px] bg-accent text-accent-foreground hover:bg-accent/80"
          onClick={() => setMathModalOpen(true)}
        >
          <Sigma className="h-4 w-4" />
        </Button>

        <span role="separator" aria-orientation="vertical" className="mx-0.5 h-5 w-px bg-border" />

        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Hoàn tác"
          title="Hoàn tác"
          disabled={!editor?.can().undo()}
          className="h-9 w-9 min-h-[36px] min-w-[36px]"
          onClick={() => editor?.chain().focus().undo().run()}
        >
          <Undo2 className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Làm lại"
          title="Làm lại"
          disabled={!editor?.can().redo()}
          className="h-9 w-9 min-h-[36px] min-w-[36px]"
          onClick={() => editor?.chain().focus().redo().run()}
        >
          <Redo2 className="h-4 w-4" />
        </Button>
      </div>

      {/* Editor Surface */}
      <div className="flex-1 overflow-y-auto bg-card">
        <EditorContent editor={editor} />
      </div>

      {/* Visual MathLive Modal */}
      <VisualMathModal
        open={mathModalOpen}
        onOpenChange={setMathModalOpen}
        initialLatex=""
        onConfirm={handleInsertMathFromModal}
      />
    </section>
  );
}
