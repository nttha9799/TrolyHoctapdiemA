"use client";

import React, { useEffect } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { usePreferences, useTheme } from "@/components/providers";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getMascotAssetForTheme, getStageMeta } from "@/lib/gamification";

interface EvolutionCelebrationModalProps {
  event: {
    previousStage: number;
    newStage: number;
    newLevel: number;
  } | null;
  onClose: () => void;
}

export function EvolutionCelebrationModal({
  event,
  onClose,
}: EvolutionCelebrationModalProps) {
  const { reduceMotion } = usePreferences();
  const { seasonalTheme } = useTheme();

  useEffect(() => {
    if (!event || reduceMotion || typeof window === "undefined") return;
    let cancelled = false;

    void import("canvas-confetti")
      .then((mod) => {
        if (cancelled) return;
        const confetti = mod.default;
        confetti({
          particleCount: 70,
          spread: 68,
          origin: { y: 0.55 },
          colors: ["#BC3461", "#FFD166", "#FFF8FA"],
        });
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [event, reduceMotion]);

  const prevMeta = event ? getStageMeta(event.previousStage) : null;
  const nextMeta = event ? getStageMeta(event.newStage) : null;

  return (
    <Dialog open={Boolean(event)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        {event && prevMeta && nextMeta && (
          <>
            <DialogHeader className="text-center sm:text-center">
              <div className="mx-auto mb-1 inline-flex items-center gap-1.5 rounded-full bg-[#FFD166]/30 px-3 py-1 text-xs font-bold text-amber-950 dark:text-amber-100">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                Tiến hóa thành công!
              </div>
              <DialogTitle className="font-heading text-2xl font-extrabold text-foreground">
                {nextMeta.name}
              </DialogTitle>
              <DialogDescription>
                Chúc mừng bạn chạm mốc Lv. {event.newLevel} — {nextMeta.subtitle}
              </DialogDescription>
            </DialogHeader>

            <div className="flex items-center justify-center gap-4 rounded-2xl border border-border bg-secondary/40 p-5">
              <div className="flex flex-col items-center gap-1.5 opacity-75">
                <img
                  src={getMascotAssetForTheme(prevMeta, seasonalTheme)}
                  alt={prevMeta.name}
                  width={76}
                  height={76}
                  className="h-[76px] w-[76px] object-contain"
                />
                <span className="max-w-[110px] truncate text-center text-xs font-medium text-muted-foreground">
                  {prevMeta.name}
                </span>
              </div>

              <ArrowRight className="h-6 w-6 shrink-0 text-primary" />

              <div className="mb-2 flex flex-col items-center gap-1.5">
                <div className="relative rounded-2xl border-2 border-[#FFD166] bg-card p-2.5 pb-4 shadow-sm">
                  <img
                    src={getMascotAssetForTheme(nextMeta, seasonalTheme)}
                    alt={nextMeta.name}
                    width={104}
                    height={104}
                    className="h-[104px] w-[104px] object-contain"
                  />
                  <span className="absolute -bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-card bg-primary px-3 py-0.5 font-mono text-xs font-bold text-primary-foreground shadow-sm">
                    Lv. {event.newLevel}
                  </span>
                </div>
              </div>
            </div>

            <p className="rounded-xl border border-border/70 bg-background/70 px-3.5 py-2.5 text-center text-sm italic text-muted-foreground">
              “{nextMeta.dialogues[0] ?? "Tiếp tục giữ phong độ nhé!"}”
            </p>

            <DialogFooter className="sm:justify-center">
              <Button type="button" onClick={onClose} className="min-w-[160px]">
                Tiếp tục học nào!
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
