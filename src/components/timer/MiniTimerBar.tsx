"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BellRing, Coffee, Pause, Play, Square, Timer } from "lucide-react";
import { useStudyTimer } from "@/components/timer/StudyTimerContext";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function formatMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function MiniTimerBar() {
  const pathname = usePathname();
  const {
    state,
    pauseTimer,
    resumeTimer,
    startBreakPhase,
    startNextFocusPhase,
    dismissAwaitingAction,
  } = useStudyTimer();

  const isOnTimerPage = pathname === "/timer";
  const showFloatingPill =
    !isOnTimerPage && (state.status === "running" || state.status === "paused");

  const displaySeconds =
    state.mode === "stopwatch" ? state.elapsedSeconds : state.remainingSeconds;
  const phaseLabel =
    state.phase === "short_break"
      ? "Nghỉ ngắn"
      : state.phase === "long_break"
        ? "Nghỉ dài"
        : state.courseName || "Đang học";

  const finishedFocus = state.phase === "focus";
  const suggestedLongBreak =
    state.pomodoroCycleCount > 0 && state.pomodoroCycleCount % 4 === 0;

  return (
    <>
      {/* Floating Mini-Timer Pill when navigating to PDF / Workspace / Courses */}
      {showFloatingPill && (
        <div
          role="region"
          aria-label="Đồng hồ học đang chạy"
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] right-3 z-30 flex items-center gap-2 rounded-full border border-primary/35 bg-card/95 py-1.5 pl-3 pr-2 shadow-lg backdrop-blur-md lg:bottom-5 lg:right-6"
        >
          <Link
            href="/timer"
            className="flex items-center gap-2 text-xs font-semibold text-foreground hover:text-primary"
          >
            <Timer className="h-4 w-4 text-primary" />
            <span className="max-w-[110px] truncate">{phaseLabel}</span>
            <span className="font-mono text-sm font-extrabold tabular-nums text-primary">
              {formatMmSs(displaySeconds)}
            </span>
          </Link>

          {state.status === "running" ? (
            <button
              type="button"
              onClick={pauseTimer}
              aria-label="Tạm dừng đồng hồ"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-secondary text-foreground hover:bg-accent"
            >
              <Pause className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={resumeTimer}
              aria-label="Tiếp tục đồng hồ"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <Play className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Global Bell Alert Dialog (Waits for User Click per Requirement #4) */}
      <Dialog
        open={state.status === "awaiting_action"}
        onOpenChange={(open) => {
          if (!open) dismissAwaitingAction();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary">
                {finishedFocus ? (
                  <Coffee className="h-5 w-5" />
                ) : (
                  <BellRing className="h-5 w-5" />
                )}
              </span>
              {finishedFocus
                ? "Hết giờ học — Đến giờ nghỉ giải lao!"
                : "Hết giờ nghỉ — Sẵn sàng vào phiên mới!"}
            </DialogTitle>
            <DialogDescription>
              {finishedFocus
                ? `Bạn vừa hoàn thành phiên học${state.courseName ? ` môn ${state.courseName}` : ""}. Đồng hồ đang chờ bạn bấm nút để chuyển tiếp.`
                : "Thời gian nghỉ giải lao đã hết. Bấm nút bên dưới khi bạn sẵn sàng học tiếp nhé."}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="mt-4 flex flex-col gap-2 sm:flex-col sm:space-x-0">
            {finishedFocus ? (
              <>
                <Button
                  type="button"
                  onClick={() => startBreakPhase(suggestedLongBreak)}
                  className="w-full"
                >
                  <Coffee className="h-4 w-4" />
                  Bắt đầu nghỉ (
                  {suggestedLongBreak
                    ? `${state.pomodoroLongBreakMin}p`
                    : `${state.pomodoroShortBreakMin}p`}
                  )
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={startNextFocusPhase}
                  className="w-full"
                >
                  <Play className="h-4 w-4" />
                  Bỏ qua nghỉ, học tiếp
                </Button>
              </>
            ) : (
              <Button
                type="button"
                onClick={startNextFocusPhase}
                className="w-full"
              >
                <Play className="h-4 w-4" />
                Vào phiên học mới ({state.pomodoroFocusMin}p)
              </Button>
            )}

            <Button
              type="button"
              variant="ghost"
              onClick={dismissAwaitingAction}
              className="w-full text-muted-foreground"
            >
              <Square className="h-4 w-4" />
              Kết thúc
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
