"use client";

import React, { useMemo } from "react";
import katex from "katex";
import { cn } from "@/lib/utils";

type Segment =
  | { type: "block-math"; value: string }
  | { type: "inline-math"; value: string }
  | { type: "code"; value: string }
  | { type: "bold"; value: string }
  | { type: "text"; value: string };

const TOKEN_PATTERN =
  /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|`[^`\n]+?`|\*\*[^*\n]+?\*\*)/g;

function tokenizeMarkdownKatex(input: string): Segment[] {
  const segments: Segment[] = [];
  let lastIndex = 0;

  for (const match of input.matchAll(TOKEN_PATTERN)) {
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

export interface MarkdownKatexTextProps {
  text?: string | null;
  className?: string;
  inline?: boolean;
}

/**
 * Safely renders mixed plain text, inline code (`...`), bold (**...**),
 * inline KaTeX ($...$), and block KaTeX ($$...$$) without raw HTML injection.
 */
export function MarkdownKatexText({
  text,
  className,
  inline = false,
}: MarkdownKatexTextProps) {
  const segments = useMemo(() => {
    if (!text) return [];
    return tokenizeMarkdownKatex(text);
  }, [text]);

  if (!text) return null;

  const Wrapper = inline ? "span" : "div";

  return (
    <Wrapper className={cn(!inline && "whitespace-pre-wrap", "break-words", className)}>
      {segments.map((seg, idx) => {
        if (seg.type === "block-math") {
          const html = renderKatexSafe(seg.value, true);
          return (
            <span
              key={idx}
              className="my-1.5 block overflow-x-auto py-1 text-center"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }
        if (seg.type === "inline-math") {
          const html = renderKatexSafe(seg.value, false);
          return (
            <span
              key={idx}
              className="inline-block align-middle"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }
        if (seg.type === "code") {
          return (
            <code
              key={idx}
              className="rounded-md border border-border/80 bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground"
            >
              {seg.value}
            </code>
          );
        }
        if (seg.type === "bold") {
          return (
            <strong key={idx} className="font-semibold text-foreground">
              {seg.value}
            </strong>
          );
        }
        return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
      })}
    </Wrapper>
  );
}
