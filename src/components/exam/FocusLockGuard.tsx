"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Maximize2, Minimize2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface FocusLockGuardProps {
  enabled: boolean;
  tabSwitchCount: number;
  onTabSwitchDetected: (nextCount: number) => void;
  className?: string;
}

type FullscreenDoc = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenEl = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

function getFullscreenElement(): Element | null {
  if (typeof document === "undefined") return null;
  const doc = document as FullscreenDoc;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function isFullscreenSupported(): boolean {
  if (typeof document === "undefined") return false;
  const el = document.documentElement as FullscreenEl;
  return (
    typeof el.requestFullscreen === "function" ||
    typeof el.webkitRequestFullscreen === "function"
  );
}

export function FocusLockGuard({
  enabled,
  tabSwitchCount,
  onTabSwitchDetected,
  className,
}: FocusLockGuardProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenSupported, setFullscreenSupported] = useState(true);

  const countRef = useRef(tabSwitchCount);
  const callbackRef = useRef(onTabSwitchDetected);
  const lastTriggerAtRef = useRef<number>(0);

  useEffect(() => {
    countRef.current = tabSwitchCount;
  }, [tabSwitchCount]);

  useEffect(() => {
    callbackRef.current = onTabSwitchDetected;
  }, [onTabSwitchDetected]);

  // Track fullscreen status across vendor prefixes
  useEffect(() => {
    setFullscreenSupported(isFullscreenSupported());
    setIsFullscreen(Boolean(getFullscreenElement()));

    const syncFullscreen = () => {
      setIsFullscreen(Boolean(getFullscreenElement()));
    };

    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      document.removeEventListener("webkitfullscreenchange", syncFullscreen);
    };
  }, []);

  // Listen for tab switches & window blur (debounced 1.5s to avoid dual-event double counting)
  useEffect(() => {
    if (!enabled) return;

    const recordLeave = () => {
      const now = Date.now();
      if (now - lastTriggerAtRef.current < 1500) {
        return;
      }
      lastTriggerAtRef.current = now;
      const nextCount = countRef.current + 1;
      countRef.current = nextCount;
      callbackRef.current(nextCount);
      toast.warning(`Phát hiện rời màn hình thi lần thứ ${nextCount}`);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        recordLeave();
      }
    };

    const handleWindowBlur = () => {
      recordLeave();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, [enabled]);

  const handleToggleFullscreen = useCallback(async () => {
    if (typeof document === "undefined") return;
    const doc = document as FullscreenDoc;
    const root = document.documentElement as FullscreenEl;

    try {
      if (getFullscreenElement()) {
        if (typeof doc.exitFullscreen === "function") {
          await doc.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === "function") {
          await doc.webkitExitFullscreen();
        }
        return;
      }

      if (!isFullscreenSupported()) {
        toast.info(
          "Trình duyệt trên thiết bị này không hỗ trợ Toàn màn hình tự động. Chế độ tập trung thi vẫn đang theo dõi chuyển tab."
        );
        return;
      }

      if (typeof root.requestFullscreen === "function") {
        await root.requestFullscreen();
      } else if (typeof root.webkitRequestFullscreen === "function") {
        await root.webkitRequestFullscreen();
      }
    } catch {
      toast.info(
        "Không thể bật Toàn màn hình lúc này. Chế độ tập trung thi vẫn đang hoạt động."
      );
    }
  }, []);

  if (!enabled) return null;

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-accent/50 px-3 py-2 text-[14px]",
        className
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-accent-foreground">
          <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
          Chế độ tập trung thi
        </span>

        <Badge
          variant={tabSwitchCount > 0 ? "warning" : "outline"}
          className="gap-1 font-mono tabular-nums"
        >
          {tabSwitchCount > 0 && <AlertTriangle className="h-3.5 w-3.5" />}
          Rời màn hình: {tabSwitchCount}
        </Badge>
      </div>

      <Button
        type="button"
        size="sm"
        variant={isFullscreen ? "secondary" : "outline"}
        onClick={handleToggleFullscreen}
        className="min-h-[38px]"
        aria-label={
          isFullscreen
            ? "Thoát chế độ toàn màn hình"
            : "Bật Toàn màn hình"
        }
      >
        {isFullscreen ? (
          <>
            <Minimize2 className="h-4 w-4" />
            Thoát Toàn màn hình
          </>
        ) : (
          <>
            <Maximize2 className="h-4 w-4" />
            {fullscreenSupported
              ? "Bật Toàn màn hình"
              : "Toàn màn hình (Không hỗ trợ)"}
          </>
        )}
      </Button>
    </div>
  );
}
