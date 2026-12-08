"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Loader2, PenTool, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useMobileBackDismiss } from "@/hooks/useMobileBackDismiss";
import { cn } from "@/lib/utils";
import type { CanvasBoard, CanvasSceneJson } from "@/types/database";

const ExcalidrawWrapper = dynamic(
  () => import("@/components/canvas/ExcalidrawWrapper").then((m) => m.ExcalidrawWrapper),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full min-h-[360px] items-center justify-center rounded-2xl border border-border bg-card">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-primary" />
        <span className="text-[15px] text-muted-foreground">
          Đang mở giấy nháp viết tay...
        </span>
      </div>
    ),
  }
);

export interface ScratchpadDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessionId: string;
  courseId: string;
}

const STORAGE_PREFIX = "studyos_exam_scratchpad_";

function readStoredScene(storageKey: string): CanvasSceneJson {
  if (typeof window === "undefined") {
    return { elements: [], appState: {} };
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { elements: [], appState: {} };
    const parsed = JSON.parse(raw) as Partial<CanvasSceneJson>;
    return {
      elements: Array.isArray(parsed.elements) ? parsed.elements : [],
      appState:
        parsed.appState && typeof parsed.appState === "object"
          ? parsed.appState
          : {},
    };
  } catch {
    return { elements: [], appState: {} };
  }
}

export function ScratchpadDrawer({
  open,
  onOpenChange,
  sessionId,
  courseId,
}: ScratchpadDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const storageKey = `${STORAGE_PREFIX}${sessionId}`;

  const [hasOpenedOnce, setHasOpenedOnce] = useState(false);
  const [resetEpoch, setResetEpoch] = useState(0);

  useMobileBackDismiss(open, () => onOpenChange(false));

  useEffect(() => {
    if (open) {
      setHasOpenedOnce(true);
    }
  }, [open]);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open) {
      if (!el.open) {
        try {
          el.showModal();
        } catch {
          // Ignore invalid state if already open
        }
      }
    } else if (el.open) {
      el.close();
    }
  }, [open]);

  const scratchCanvas: CanvasBoard = useMemo(() => {
    const stored = hasOpenedOnce
      ? readStoredScene(storageKey)
      : { elements: [], appState: {} };
    const now = new Date().toISOString();
    return {
      id: `scratchpad-${sessionId}-${resetEpoch}`,
      user_id: "scratchpad",
      course_id: courseId,
      chapter_id: null,
      title: "Bảng nháp Phòng thi",
      scene_json: stored,
      created_at: now,
      updated_at: now,
    };
  }, [hasOpenedOnce, storageKey, sessionId, courseId, resetEpoch]);

  const handleSaveScratchpad = useCallback(
    (payload: { title?: string; scene_json: Record<string, unknown> }) => {
      if (typeof window === "undefined") return;
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(payload.scene_json));
      } catch {
        // Ignore quota errors on ephemeral scratchpad
      }
    },
    [storageKey]
  );

  const handleClearScratchpad = () => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        // Ignore
      }
    }
    setResetEpoch((prev) => prev + 1);
    toast.success("Đã làm mới bảng nháp.");
  };

  const handleCancel = (e: React.SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    onOpenChange(false);
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target === dialogRef.current) {
      onOpenChange(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      data-allow-canvas-touch="true"
      onCancel={handleCancel}
      onClick={handleBackdropClick}
      className={cn(
        "fixed inset-0 m-0 h-dvh max-h-dvh w-full max-w-none overflow-hidden overscroll-none rounded-none border-0 bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-[2px] lg:left-auto lg:right-0 lg:max-w-2xl lg:rounded-l-2xl lg:border-l lg:border-border",
        !open && "hidden"
      )}
    >
      <div className="flex h-full flex-col overflow-hidden">
        {/* Drawer Header */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <PenTool className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2
                id={titleId}
                className="truncate font-heading text-[18px] font-bold text-foreground"
              >
                Giấy nháp viết tay
              </h2>
              <p className="truncate text-[13px] text-muted-foreground">
                Viết nháp, phác thảo sơ đồ hoặc tính liều thuốc ngay trong phòng thi.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleClearScratchpad}
              className="min-h-[40px] text-xs"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Xóa nháp
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onOpenChange(false)}
              className="min-h-[40px] text-xs"
              aria-label="Đóng bảng nháp"
            >
              <X className="h-4 w-4" />
              Đóng
            </Button>
          </div>
        </header>

        {/* Excalidraw Canvas Surface */}
        <div className="min-h-0 flex-1 bg-background p-2 sm:p-3">
          {hasOpenedOnce && (
            <ExcalidrawWrapper
              key={`${sessionId}-${resetEpoch}`}
              canvas={scratchCanvas}
              syncState="demo"
              onSave={handleSaveScratchpad}
              className="h-full"
            />
          )}
        </div>
      </div>
    </dialog>
  );
}
