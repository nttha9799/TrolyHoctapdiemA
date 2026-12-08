"use client";

import React, { useEffect, useRef, useState } from "react";
import { Loader2, Sigma, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface VisualMathModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialLatex?: string;
  title?: string;
  description?: string;
  confirmLabel?: string;
  onConfirm: (latex: string) => void;
  onDelete?: () => void;
}

interface QuickSnippet {
  label: string;
  snippet: string;
  ariaLabel: string;
}

const NURSING_QUICK_SNIPPETS: QuickSnippet[] = [
  { label: "Phân số (□/□)", snippet: "\\frac{#@}{#?}", ariaLabel: "Chèn phân số" },
  { label: "Chỉ số dưới (O₂, H₂O)", snippet: "_{#?}", ariaLabel: "Chèn chỉ số dưới" },
  { label: "Số mũ / Ion (Na⁺, Ca²⁺)", snippet: "^{#?}", ariaLabel: "Chèn số mũ hoặc ion" },
  { label: "→", snippet: "\\rightarrow ", ariaLabel: "Chèn mũi tên phản ứng" },
  { label: "°C", snippet: "^{\\circ}\\text{C}", ariaLabel: "Chèn độ C" },
  { label: "±", snippet: "\\pm ", ariaLabel: "Chèn dấu cộng trừ" },
  { label: "≤", snippet: "\\le ", ariaLabel: "Chèn dấu nhỏ hơn hoặc bằng" },
  { label: "≥", snippet: "\\ge ", ariaLabel: "Chèn dấu lớn hơn hoặc bằng" },
  { label: "μg", snippet: "\\mu\\text{g}", ariaLabel: "Chèn microgam" },
  { label: "mmol/L", snippet: "\\text{mmol/L}", ariaLabel: "Chèn đơn vị mmol trên lít" },
  { label: "mmHg", snippet: "\\text{mmHg}", ariaLabel: "Chèn đơn vị huyết áp mmHg" },
];

type MathfieldElementLike = HTMLElement & {
  value: string;
  mathVirtualKeyboardPolicy?: string;
  insert: (s: string, options?: { focus?: boolean; selectionMode?: string }) => boolean;
  focus: () => void;
};

/**
 * Visual math & medical-unit formula editor backed by MathLive.
 * Raw LaTeX stays completely invisible behind the visual formula field.
 */
export function VisualMathModal({
  open,
  onOpenChange,
  initialLatex = "",
  title = "Soạn công thức & ký hiệu y khoa",
  description = "Chạm các nút gợi ý bên dưới hoặc nhập trực tiếp trên bàn phím công thức.",
  confirmLabel = "Chèn công thức",
  onConfirm,
  onDelete,
}: VisualMathModalProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const dialogInnerRef = useRef<HTMLDivElement | null>(null);
  const mathfieldRef = useRef<MathfieldElementLike | null>(null);
  const [ready, setReady] = useState(false);
  const [hasValue, setHasValue] = useState(Boolean(initialLatex.trim()));
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      // Hide virtual keyboard and restore container when modal closes
      if (typeof window !== "undefined") {
        const vk = (window as unknown as { mathVirtualKeyboard?: { hide: () => void; container: HTMLElement | null } })
          .mathVirtualKeyboard;
        if (vk) {
          vk.hide();
          vk.container = null;
        }
      }
      return;
    }

    let cancelled = false;

    async function initMathfield() {
      try {
        setLoadError(null);
        const mod = await import("mathlive");
        if (cancelled) return;

        const MathfieldElCtor = mod.MathfieldElement;
        if (MathfieldElCtor) {
          MathfieldElCtor.fontsDirectory = "/mathlive/fonts";
          MathfieldElCtor.soundsDirectory = null;
        }

        await customElements.whenDefined("math-field");
        if (cancelled || !mountRef.current) return;

        // Route MathLive virtual keyboard inside the dialog top-layer so it stays above ::backdrop
        if (typeof window !== "undefined") {
          const vk = (window as unknown as { mathVirtualKeyboard?: { container: HTMLElement | null } })
            .mathVirtualKeyboard;
          if (vk && dialogInnerRef.current) {
            vk.container = dialogInnerRef.current;
          }
        }

        mountRef.current.innerHTML = "";
        const mf = document.createElement("math-field") as unknown as MathfieldElementLike;
        mf.setAttribute("math-virtual-keyboard-policy", "auto");
        mf.mathVirtualKeyboardPolicy = "auto";
        mf.className =
          "block w-full min-h-[72px] rounded-xl border-2 border-primary/25 bg-card px-4 py-3 text-xl text-foreground shadow-sm focus:border-primary focus:outline-none";
        mf.style.setProperty("--caret-color", "hsl(var(--primary))");
        mf.style.setProperty("--selection-background-color", "hsl(var(--primary) / 0.2)");
        mf.value = initialLatex || "";

        const handleInput = () => {
          setHasValue(Boolean(mf.value?.trim()));
        };
        mf.addEventListener("input", handleInput);

        mountRef.current.appendChild(mf);
        mathfieldRef.current = mf;
        setHasValue(Boolean(mf.value?.trim()));
        setReady(true);

        window.setTimeout(() => {
          if (!cancelled) {
            mf.focus();
          }
        }, 60);
      } catch {
        if (!cancelled) {
          setLoadError("Không thể tải khung nhập công thức. Vui lòng thử lại.");
        }
      }
    }

    void initMathfield();

    return () => {
      cancelled = true;
      if (mathfieldRef.current) {
        mathfieldRef.current.remove();
        mathfieldRef.current = null;
      }
      setReady(false);
    };
  }, [open, initialLatex]);

  const handleInsertSnippet = (snippet: string) => {
    const mf = mathfieldRef.current;
    if (!mf) return;
    mf.insert(snippet, { focus: true, selectionMode: "placeholder" });
    setHasValue(Boolean(mf.value?.trim()));
  };

  const handleSave = () => {
    const raw = mathfieldRef.current?.value?.trim() ?? "";
    if (!raw) return;
    onConfirm(raw);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl" ref={dialogInnerRef}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Sigma className="h-4 w-4" />
            </span>
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="mt-4 space-y-4">
          {/* 1-tap Nursing & Medical quick buttons */}
          <div className="space-y-2">
            <p className="text-[13px] font-semibold text-muted-foreground">
              Chèn nhanh ký hiệu Điều dưỡng & Y khoa:
            </p>
            <div className="flex flex-wrap gap-2">
              {NURSING_QUICK_SNIPPETS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  aria-label={item.ariaLabel}
                  disabled={!ready}
                  onClick={() => handleInsertSnippet(item.snippet)}
                  className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-border bg-secondary/70 px-3 py-1.5 text-[14px] font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Visual MathLive Editor */}
          <div className="space-y-2">
            <p className="text-[13px] font-semibold text-muted-foreground">
              Khung công thức trực quan:
            </p>
            {loadError ? (
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-[15px] text-destructive">
                {loadError}
              </div>
            ) : (
              <div className="relative">
                {!ready && (
                  <div className="flex min-h-[72px] items-center justify-center gap-2 rounded-xl border border-border bg-muted/40 text-[15px] text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    Đang mở bảng soạn công thức...
                  </div>
                )}
                <div ref={mountRef} className={ready ? "block" : "hidden"} />
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="mt-5 flex-wrap items-center justify-between gap-2">
          <div>
            {onDelete && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  onDelete();
                  onOpenChange(false);
                }}
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
                Xóa công thức
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Hủy
            </Button>
            <Button type="button" disabled={!ready || !hasValue} onClick={handleSave}>
              {confirmLabel}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
