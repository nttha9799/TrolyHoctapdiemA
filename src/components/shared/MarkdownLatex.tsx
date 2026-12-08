"use client";

import React, { useMemo, useState } from "react";
import katex from "katex";
import { common, createLowlight } from "lowlight";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

const lowlight = createLowlight(common);

type HastNode = {
  type: string;
  value?: string;
  tagName?: string;
  properties?: {
    className?: string[] | string;
  };
  children?: HastNode[];
};

const HLJS_CLASS_MAP: Record<string, string> = {
  "hljs-comment": "text-zinc-400 italic",
  "hljs-quote": "text-zinc-400 italic",
  "hljs-keyword": "text-violet-300 font-medium",
  "hljs-selector-tag": "text-violet-300 font-medium",
  "hljs-subst": "text-zinc-200",
  "hljs-number": "text-amber-300",
  "hljs-literal": "text-amber-300",
  "hljs-variable": "text-rose-300",
  "hljs-template-variable": "text-rose-300",
  "hljs-tag": "text-sky-300",
  "hljs-attr": "text-sky-300",
  "hljs-string": "text-emerald-300",
  "hljs-doctag": "text-emerald-300",
  "hljs-title": "text-sky-300 font-medium",
  "hljs-section": "text-sky-300 font-semibold",
  "hljs-type": "text-amber-200",
  "hljs-built_in": "text-cyan-300",
  "hljs-builtin-name": "text-cyan-300",
  "hljs-params": "text-orange-200",
  "hljs-meta": "text-zinc-400",
  "hljs-symbol": "text-pink-300",
  "hljs-bullet": "text-pink-300",
  "hljs-addition": "text-emerald-300 bg-emerald-950/50",
  "hljs-deletion": "text-rose-300 bg-rose-950/50",
};

function mapHljsClasses(classNameProp?: string[] | string): string {
  if (!classNameProp) return "";
  const list = Array.isArray(classNameProp)
    ? classNameProp
    : String(classNameProp).split(/\s+/);
  return list
    .map((cls) => HLJS_CLASS_MAP[cls] ?? "")
    .filter(Boolean)
    .join(" ");
}

function renderHastNodes(nodes: HastNode[] | undefined, keyPrefix = "h"): React.ReactNode {
  if (!nodes || nodes.length === 0) return null;
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    if (node.type === "text") {
      return <React.Fragment key={key}>{node.value ?? ""}</React.Fragment>;
    }
    if (node.type === "element") {
      const mappedClass = mapHljsClasses(node.properties?.className);
      return (
        <span key={key} className={mappedClass || undefined}>
          {renderHastNodes(node.children, key)}
        </span>
      );
    }
    return null;
  });
}

function renderKatexSafe(latex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(latex.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return latex;
  }
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback for non-HTTPS LAN contexts
  }

  if (typeof document === "undefined") return false;
  const previousFocus = document.activeElement as HTMLElement | null;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.cssText = "position:fixed;inset-block-start:0;opacity:0;pointer-events:none;";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea.remove();
    previousFocus?.focus?.({ preventScroll: true });
  }
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const highlighted = useMemo(() => {
    const lang = language.trim().toLowerCase();
    try {
      const tree =
        lang && lowlight.listLanguages().includes(lang)
          ? lowlight.highlight(lang, code)
          : lang
            ? lowlight.highlightAuto(code)
            : lowlight.highlightAuto(code);
      return renderHastNodes(tree.children as unknown as HastNode[], "cb");
    } catch {
      return code;
    }
  }, [language, code]);

  const handleCopy = async () => {
    const ok = await copyTextWithFallback(code);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="group relative my-2.5 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-100 shadow-sm">
      <div className="flex items-center justify-between border-b border-zinc-800/90 bg-zinc-900/90 px-3 py-1.5 text-[11px] text-zinc-400">
        <span className="font-mono uppercase tracking-wide">
          {language.trim() || "code"}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Sao chép đoạn mã"
          className="inline-flex min-h-[28px] min-w-[28px] items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span>Đã chép</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Chép</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed sm:text-[13px]">
        <code>{highlighted}</code>
      </pre>
    </div>
  );
}

type InlineSegment =
  | { type: "block-math"; value: string }
  | { type: "inline-math"; value: string }
  | { type: "code"; value: string }
  | { type: "bold"; value: string }
  | { type: "italic"; value: string }
  | { type: "text"; value: string };

const INLINE_PATTERN =
  /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|`[^`\n]+?`|\*\*[^*\n]+?\*\*|\*[^*\n]+?\*)/g;

function tokenizeInline(input: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  let lastIndex = 0;

  for (const match of input.matchAll(INLINE_PATTERN)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      segments.push({ type: "text", value: input.slice(lastIndex, idx) });
    }

    const raw = match[0];
    if (raw.startsWith("$$") && raw.endsWith("$$") && raw.length > 4) {
      segments.push({ type: "block-math", value: raw.slice(2, -2) });
    } else if (raw.startsWith("$") && raw.endsWith("$") && raw.length > 2) {
      segments.push({ type: "inline-math", value: raw.slice(1, -1) });
    } else if (raw.startsWith("`") && raw.endsWith("`") && raw.length > 2) {
      segments.push({ type: "code", value: raw.slice(1, -1) });
    } else if (raw.startsWith("**") && raw.endsWith("**") && raw.length > 4) {
      segments.push({ type: "bold", value: raw.slice(2, -2) });
    } else if (raw.startsWith("*") && raw.endsWith("*") && raw.length > 2) {
      segments.push({ type: "italic", value: raw.slice(1, -1) });
    } else {
      segments.push({ type: "text", value: raw });
    }

    lastIndex = idx + raw.length;
  }

  if (lastIndex < input.length) {
    segments.push({ type: "text", value: input.slice(lastIndex) });
  }

  return segments;
}

function renderInlineSegments(text: string, keyPrefix: string): React.ReactNode {
  const segments = tokenizeInline(text);
  return segments.map((seg, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (seg.type === "block-math") {
      return (
        <span
          key={key}
          className="my-1.5 block overflow-x-auto overflow-y-hidden py-1 text-center"
          dangerouslySetInnerHTML={{ __html: renderKatexSafe(seg.value, true) }}
        />
      );
    }
    if (seg.type === "inline-math") {
      return (
        <span
          key={key}
          className="inline-block max-w-full overflow-x-auto overflow-y-hidden py-0.5 align-middle"
          dangerouslySetInnerHTML={{ __html: renderKatexSafe(seg.value, false) }}
        />
      );
    }
    if (seg.type === "code") {
      return (
        <code
          key={key}
          className="rounded-md border border-border/80 bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground"
        >
          {seg.value}
        </code>
      );
    }
    if (seg.type === "bold") {
      return (
        <strong key={key} className="font-semibold text-foreground">
          {seg.value}
        </strong>
      );
    }
    if (seg.type === "italic") {
      return (
        <em key={key} className="italic">
          {seg.value}
        </em>
      );
    }
    return <React.Fragment key={key}>{seg.value}</React.Fragment>;
  });
}

type BlockNode =
  | { type: "code-block"; language: string; code: string }
  | { type: "math-block"; latex: string }
  | { type: "heading"; level: 1 | 2 | 3 | 4; text: string }
  | { type: "blockquote"; lines: string[] }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "paragraph"; lines: string[] };

function parseBlocks(markdown: string): BlockNode[] {
  const normalized = markdown.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  const blocks: BlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block ```lang
    if (trimmed.startsWith("```")) {
      const language = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? "").trim().startsWith("```")) {
        codeLines.push(lines[i] ?? "");
        i += 1;
      }
      if (i < lines.length && (lines[i] ?? "").trim().startsWith("```")) {
        i += 1;
      }
      blocks.push({ type: "code-block", language, code: codeLines.join("\n") });
      continue;
    }

    // Multi-line or standalone $$...$$ math block
    if (trimmed.startsWith("$$")) {
      if (trimmed.length > 4 && trimmed.endsWith("$$")) {
        blocks.push({ type: "math-block", latex: trimmed.slice(2, -2) });
        i += 1;
        continue;
      }
      const mathLines: string[] = [trimmed.slice(2)];
      i += 1;
      while (i < lines.length) {
        const curr = lines[i] ?? "";
        const endIdx = curr.indexOf("$$");
        if (endIdx !== -1) {
          mathLines.push(curr.slice(0, endIdx));
          i += 1;
          break;
        }
        mathLines.push(curr);
        i += 1;
      }
      blocks.push({ type: "math-block", latex: mathLines.join("\n") });
      continue;
    }

    // Headings #..####
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = Math.min(4, headingMatch[1].length) as 1 | 2 | 3 | 4;
      blocks.push({ type: "heading", level, text: headingMatch[2] });
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith(">")) {
        quoteLines.push((lines[i] ?? "").trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({ type: "blockquote", lines: quoteLines });
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test((lines[i] ?? "").trim())) {
        items.push((lines[i] ?? "").trim().replace(/^[-*+]\s+/, ""));
        i += 1;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test((lines[i] ?? "").trim())) {
        items.push((lines[i] ?? "").trim().replace(/^\d+[.)]\s+/, ""));
        i += 1;
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    // Paragraph (collect contiguous lines until blank or special block start)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i] ?? "";
      const curTrim = cur.trim();
      if (
        !curTrim ||
        curTrim.startsWith("```") ||
        curTrim.startsWith("$$") ||
        /^(#{1,4})\s+/.test(curTrim) ||
        curTrim.startsWith(">") ||
        /^[-*+]\s+/.test(curTrim) ||
        /^\d+[.)]\s+/.test(curTrim)
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    blocks.push({ type: "paragraph", lines: paraLines });
  }

  return blocks;
}

export interface MarkdownLatexProps {
  content?: string | null;
  text?: string | null;
  className?: string;
  inline?: boolean;
}

/**
 * Clean, safe Markdown + KaTeX ($...$ / $$...$$) + lowlight syntax-highlighted Code Block renderer.
 */
export function MarkdownLatex({
  content,
  text,
  className,
  inline = false,
}: MarkdownLatexProps) {
  const source = content ?? text ?? "";

  const blocks = useMemo(() => {
    if (!source || inline) return [];
    return parseBlocks(source);
  }, [source, inline]);

  if (!source) return null;

  if (inline) {
    return (
      <span className={cn("break-words", className)}>
        {renderInlineSegments(source, "inl")}
      </span>
    );
  }

  return (
    <div className={cn("space-y-2 break-words text-sm leading-relaxed", className)}>
      {blocks.map((block, idx) => {
        const key = `blk-${idx}`;
        if (block.type === "code-block") {
          return <CodeBlock key={key} language={block.language} code={block.code} />;
        }
        if (block.type === "math-block") {
          return (
            <div
              key={key}
              className="my-2 overflow-x-auto rounded-xl bg-muted/40 px-3 py-2 text-center"
              dangerouslySetInnerHTML={{ __html: renderKatexSafe(block.latex, true) }}
            />
          );
        }
        if (block.type === "heading") {
          const sizeClass =
            block.level === 1
              ? "text-base font-bold"
              : block.level === 2
                ? "text-sm font-bold"
                : "text-sm font-semibold";
          return (
            <p key={key} className={cn("font-heading text-foreground", sizeClass)}>
              {renderInlineSegments(block.text, key)}
            </p>
          );
        }
        if (block.type === "blockquote") {
          return (
            <blockquote
              key={key}
              className="border-l-2 border-primary/50 pl-3 text-muted-foreground"
            >
              {block.lines.map((line, lIdx) => (
                <p key={`${key}-${lIdx}`}>{renderInlineSegments(line, `${key}-${lIdx}`)}</p>
              ))}
            </blockquote>
          );
        }
        if (block.type === "ul") {
          return (
            <ul key={key} className="list-disc space-y-1 pl-5">
              {block.items.map((item, iIdx) => (
                <li key={`${key}-${iIdx}`}>{renderInlineSegments(item, `${key}-${iIdx}`)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === "ol") {
          return (
            <ol key={key} className="list-decimal space-y-1 pl-5">
              {block.items.map((item, iIdx) => (
                <li key={`${key}-${iIdx}`}>{renderInlineSegments(item, `${key}-${iIdx}`)}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={key} className="whitespace-pre-wrap">
            {renderInlineSegments(block.lines.join("\n"), key)}
          </p>
        );
      })}
    </div>
  );
}
