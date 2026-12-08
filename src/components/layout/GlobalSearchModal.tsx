"use client";

import React, { useEffect, useState } from "react";
import {
  BookOpenText,
  FileText,
  GraduationCap,
  HelpCircle,
  Highlighter,
  Loader2,
  Search,
  X,
} from "lucide-react";
import { useExamGuard } from "@/components/providers";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { suppressNextOverlayHistoryBack } from "@/hooks/useMobileBackDismiss";
import { resolveClientRepository } from "@/lib/data/repository";
import type { GlobalSearchCategory, GlobalSearchHit } from "@/types/database";

export interface GlobalSearchModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const CATEGORY_ORDER: GlobalSearchCategory[] = [
  "note",
  "highlight",
  "clarify",
  "study_guide",
  "question",
];

const CATEGORY_META: Record<
  GlobalSearchCategory,
  { label: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  note: { label: "Ghi chú", Icon: FileText },
  highlight: { label: "Đoạn đánh dấu PDF", Icon: Highlighter },
  clarify: { label: "Cần hỏi lại", Icon: HelpCircle },
  study_guide: { label: "Đề cương", Icon: BookOpenText },
  question: { label: "Câu hỏi ôn tập", Icon: GraduationCap },
};

export function GlobalSearchModal({ open, onOpenChange }: GlobalSearchModalProps) {
  const { guardedNavigate } = useExamGuard();
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [hits, setHits] = useState<GlobalSearchHit[]>([]);
  const [searchedQuery, setSearchedQuery] = useState("");

  useEffect(() => {
    if (!open) {
      return;
    }
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setHits([]);
      setSearchedQuery("");
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const repo = await resolveClientRepository();
        const result = await repo.searchAll(trimmed);
        if (!cancelled) {
          setHits(result.hits);
          setSearchedQuery(trimmed);
        }
      } catch {
        if (!cancelled) {
          setHits([]);
          setSearchedQuery(trimmed);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const grouped = React.useMemo(() => {
    const map = new Map<GlobalSearchCategory, GlobalSearchHit[]>();
    for (const cat of CATEGORY_ORDER) {
      map.set(cat, []);
    }
    for (const hit of hits) {
      const bucket = map.get(hit.category);
      if (bucket) bucket.push(hit);
    }
    return CATEGORY_ORDER.map((cat) => ({
      category: cat,
      meta: CATEGORY_META[cat],
      items: map.get(cat) ?? [],
    })).filter((group) => group.items.length > 0);
  }, [hits]);

  const handleSelectHit = (hit: GlobalSearchHit) => {
    suppressNextOverlayHistoryBack();
    onOpenChange(false);
    guardedNavigate(hit.href);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl p-0 overflow-hidden">
        <DialogHeader className="border-b border-border px-5 pt-5 pb-3 pr-14">
          <DialogTitle className="flex items-center gap-2">
            <Search className="h-5 w-5 text-primary" />
            Tìm kiếm toàn bộ bài học
          </DialogTitle>
          <DialogDescription>
            Tìm nhanh trong ghi chú, đoạn đánh dấu PDF, mục cần hỏi lại, đề cương và câu hỏi ôn tập.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 p-4 sm:p-5">
          <div className="relative shrink-0">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  onOpenChange(false);
                }
              }}
              placeholder="Gõ từ khóa bệnh lý, thuốc, chỉ số (vd: tiêm bắp, SpO2, hạ sốt)..."
              aria-label="Từ khóa tìm kiếm toàn bộ"
              className="pl-10 pr-10"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto pr-1 space-y-4">
            {query.trim().length < 2 && (
              <div className="rounded-2xl border border-dashed border-border bg-muted/30 px-4 py-8 text-center">
                <p className="text-[15px] font-medium text-foreground">
                  Nhập ít nhất 2 ký tự để bắt đầu tìm
                </p>
                <p className="mt-1 text-[14px] text-muted-foreground">
                  Mẹo: trên máy tính hoặc bàn phím iPad có thể nhấn{" "}
                  <kbd className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[13px]">
                    Ctrl/⌘ + K
                  </kbd>{" "}
                  để mở nhanh.
                </p>
              </div>
            )}

            {loading && query.trim().length >= 2 && (
              <div className="flex items-center justify-center gap-2 py-8 text-[15px] text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                Đang tìm trong tất cả môn học...
              </div>
            )}

            {!loading && searchedQuery && hits.length === 0 && (
              <div className="rounded-2xl border border-border bg-muted/20 px-4 py-8 text-center">
                <p className="text-[15px] font-semibold text-foreground">
                  Không tìm thấy kết quả cho &ldquo;{searchedQuery}&rdquo;
                </p>
                <p className="mt-1 text-[14px] text-muted-foreground">
                  Thử tìm bằng từ khóa ngắn hơn hoặc tên triệu chứng, tên thuốc.
                </p>
              </div>
            )}

            {!loading &&
              grouped.map((group) => {
                const Icon = group.meta.Icon;
                return (
                  <section key={group.category} aria-label={group.meta.label} className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <h3 className="flex items-center gap-1.5 text-[14px] font-bold text-primary">
                        <Icon className="h-4 w-4" />
                        {group.meta.label}
                      </h3>
                      <span className="text-[13px] font-medium text-muted-foreground">
                        {group.items.length} kết quả
                      </span>
                    </div>
                    <ul className="space-y-1.5">
                      {group.items.map((hit) => (
                        <li key={`${hit.category}-${hit.id}`}>
                          <button
                            type="button"
                            onClick={() => handleSelectHit(hit)}
                            className="w-full rounded-xl border border-border bg-card px-3.5 py-3 text-left transition-colors hover:border-primary/40 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-heading text-[15px] font-bold text-foreground">
                                {hit.title}
                              </span>
                              {hit.course_name && (
                                <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[13px] font-medium text-secondary-foreground">
                                  {hit.course_name}
                                </span>
                              )}
                            </div>
                            {hit.snippet && (
                              <p className="mt-1 line-clamp-2 text-[14px] text-muted-foreground">
                                {hit.snippet}
                              </p>
                            )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
