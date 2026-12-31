"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flame,
  FlaskConical,
  RotateCcw,
  Shield,
  Sparkles,
  Zap,
} from "lucide-react";
import { useMascot } from "@/components/mascot/MascotContext";
import { usePreferences, useTheme } from "@/components/providers";
import { NoelSantaHat } from "@/components/shared/NoelDecorations";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  computeLevelAndStage,
  GAMIFICATION_RULES,
  getMascotAssetForTheme,
  getNextEvolutionTarget,
  getStageMeta,
  getStreakMultiplier,
  type MascotIdleAnimation,
} from "@/lib/gamification";
import { cn } from "@/lib/utils";

interface MascotBentoCardProps {
  hasDueReviews?: boolean;
  variant?: "full" | "mini";
}

function getAnimationClass(idle: MascotIdleAnimation, reduceMotion: boolean): string {
  if (reduceMotion) return "";
  switch (idle) {
    case "squish-breathe":
      return "animate-mascot-squish-breathe";
    case "subtle-sway":
      return "animate-mascot-subtle-sway";
    case "float-hover":
      return "animate-mascot-float-hover";
  }
}

export function MascotBentoCard({
  hasDueReviews = false,
  variant = "full",
}: MascotBentoCardProps) {
  const {
    snapshot,
    isDemoMode,
    setDrawerOpen,
    demoTestGrantXp,
    demoTestEvolveNext,
    demoTestReset,
  } = useMascot();
  const { reduceMotion } = usePreferences();
  const { seasonalTheme } = useTheme();

  const [dialogueIdx, setDialogueIdx] = useState(0);
  const [demoToolsOpen, setDemoToolsOpen] = useState(false);

  const { profile, todayBaseXp, checkedInToday } = snapshot;
  const calc = computeLevelAndStage(profile.total_xp);
  const stageMeta = getStageMeta(profile.current_stage);
  const mascotAsset = getMascotAssetForTheme(stageMeta, seasonalTheme);
  const nextTarget = getNextEvolutionTarget(
    profile.current_stage,
    profile.total_xp,
    profile.current_streak
  );
  const multiplier = getStreakMultiplier(Math.max(1, profile.current_streak));
  const dailyCheckinRemaining = Math.max(
    0,
    GAMIFICATION_RULES.proofOfStudyCheckinBaseXp - todayBaseXp
  );
  const reachedDailyCap = todayBaseXp >= GAMIFICATION_RULES.dailyBaseXpCap;

  const currentDialogue =
    stageMeta.dialogues.length > 0
      ? stageMeta.dialogues[dialogueIdx % stageMeta.dialogues.length]
      : "";

  useEffect(() => {
    const count = stageMeta.dialogues.length;
    if (typeof window === "undefined" || count <= 1) return;
    const storageKey = `tha:mascot-quote-idx:${profile.current_stage}`;
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      const parsed = raw !== null ? Number.parseInt(raw, 10) : Number.NaN;
      const nextIdx = Number.isFinite(parsed) && parsed >= 0 ? (parsed + 1) % count : 0;
      window.sessionStorage.setItem(storageKey, String(nextIdx));
      setDialogueIdx(nextIdx);
    } catch {
      // sessionStorage may be unavailable in restricted contexts
    }
  }, [profile.current_stage, stageMeta.dialogues.length]);

  const handleCycleDialogue = () => {
    setDialogueIdx((prev) => {
      const count = stageMeta.dialogues.length;
      const next = count > 0 ? (prev + 1) % count : prev + 1;
      if (typeof window !== "undefined") {
        try {
          window.sessionStorage.setItem(
            `tha:mascot-quote-idx:${profile.current_stage}`,
            String(next)
          );
        } catch {
          // ignore
        }
      }
      return next;
    });
  };

  const handleQuickReviewScroll = () => {
    if (typeof document === "undefined") return;
    const el = document.getElementById("ebbinghaus-section");
    if (el) {
      el.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    }
  };

  if (variant === "mini") {
    return (
      <section
        aria-label="Linh vật đồng hành học tập"
        className="rounded-2xl border border-border bg-card px-4 py-3 shadow-sm"
      >
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label={`Xem hồ sơ ${stageMeta.name}`}
            className="group relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-border/80 bg-secondary/45 p-1 transition-colors hover:border-primary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <img
              src={mascotAsset}
              alt={stageMeta.name}
              width={52}
              height={52}
              className={cn(
                "h-full w-full object-contain transition-transform group-hover:scale-105",
                getAnimationClass(stageMeta.idleAnimation, reduceMotion)
              )}
            />
            <NoelSantaHat
              hideOnTet
              className="absolute -left-2.5 -top-3 h-7 w-8 -rotate-[20deg]"
            />
          </button>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex min-w-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className="truncate font-heading text-[15px] font-extrabold text-foreground hover:text-primary"
                >
                  {stageMeta.name}
                </button>
                <Badge
                  variant="default"
                  className="bg-primary px-2 py-0.5 font-mono text-xs font-bold text-primary-foreground"
                >
                  Lv.{calc.level}
                </Badge>
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full border border-[#FFD166]/70 bg-[#FFD166]/20 px-2 py-0.5 font-semibold text-amber-950 dark:text-amber-100">
                  <Flame className="h-3 w-3 text-primary" />
                  {profile.current_streak}d
                </span>
                {checkedInToday ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />
                    Đã điểm danh
                  </span>
                ) : (
                  <span className="hidden text-xs font-medium text-muted-foreground sm:inline">
                    +{dailyCheckinRemaining} XP nữa để điểm danh
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#D95C8A] to-[#FFD166] transition-[width] duration-300"
                  style={{ width: `${calc.progressPercent}%` }}
                />
              </div>
              <span className="shrink-0 font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                {calc.xpIntoLevel}/{calc.xpRequiredForLevel} XP
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="hidden shrink-0 text-xs font-semibold text-primary hover:underline sm:inline"
              >
                Chi tiết →
              </button>
            </div>
          </div>
        </div>

        {isDemoMode && (
          <div className="mt-2.5 border-t border-border/60 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setDemoToolsOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 hover:underline dark:text-amber-300"
              >
                <FlaskConical className="h-3 w-3" />
                Test nhanh (Demo)
                {demoToolsOpen ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>

              {demoToolsOpen && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => demoTestGrantXp(25)}
                    className="h-7 rounded-lg px-2 text-xs"
                  >
                    +25 XP
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => demoTestGrantXp(150)}
                    className="h-7 rounded-lg px-2 text-xs"
                  >
                    +150 XP
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={demoTestEvolveNext}
                    className="h-7 rounded-lg px-2 text-xs"
                  >
                    <Zap className="h-3 w-3 text-primary" />
                    Tiến hóa
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={demoTestReset}
                    className="h-7 rounded-lg px-2 text-xs text-muted-foreground"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    );
  }

  return (
    <section
      aria-label="Linh vật đồng hành học tập"
      className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
        {/* Larger Mascot Artwork */}
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label={`Xem hồ sơ ${stageMeta.name}`}
          className="group relative flex h-24 w-24 shrink-0 items-center justify-center self-center rounded-2xl border border-border/80 bg-secondary/45 p-1.5 transition-colors hover:border-primary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-28 sm:w-28"
        >
          <img
            src={mascotAsset}
            alt={stageMeta.name}
            width={112}
            height={112}
            className={cn(
              "h-full w-full object-contain transition-transform group-hover:scale-105",
              getAnimationClass(stageMeta.idleAnimation, reduceMotion)
            )}
          />
          <NoelSantaHat
            hideOnTet
            className="absolute -left-3 -top-4 h-10 w-11 -rotate-[20deg] sm:-left-3.5 sm:-top-4 sm:h-11 sm:w-12"
          />
        </button>

        {/* Right Column: Header + Full Quote + Compact Short XP Bar */}
        <div className="min-w-0 flex-1 space-y-2.5">
          {/* Top Row: Stage Name + Lv + Streak + Check-in */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="text-left font-heading text-base font-extrabold tracking-tight text-foreground hover:text-primary sm:text-lg"
              >
                {stageMeta.name}
              </button>
              <Badge
                variant="default"
                className="bg-primary font-mono text-xs font-bold text-primary-foreground"
              >
                Lv. {calc.level}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1 rounded-full border border-[#FFD166]/70 bg-[#FFD166]/20 px-2 py-0.5 font-semibold text-amber-950 dark:text-amber-100">
                <Flame className="h-3.5 w-3.5 text-primary" />
                {profile.current_streak}d · x{multiplier.toFixed(1)}
              </span>
              <span
                title="Lá chắn bảo hiểm chuỗi học"
                className="inline-flex items-center gap-1 rounded-full border border-border bg-background/80 px-2 py-0.5 font-medium text-muted-foreground"
              >
                <Shield className="h-3 w-3 text-sky-600 dark:text-sky-400" />
                {profile.streak_freezes}/2
              </span>
              {checkedInToday ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Đã điểm danh
                </span>
              ) : (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                  +{dailyCheckinRemaining} XP
                </span>
              )}
            </div>
          </div>

          {/* Full Prominent Mascot Quote (always visible, never truncated) */}
          {currentDialogue && (
            <button
              type="button"
              onClick={handleCycleDialogue}
              title="Bấm để mèo nói câu khác"
              className="w-full rounded-2xl border border-primary/25 bg-secondary/50 px-3.5 py-2.5 text-left transition-colors hover:bg-secondary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <p className="text-[15px] font-bold leading-snug text-foreground sm:text-base">
                “{currentDialogue}”
              </p>
            </button>
          )}

          {/* Compact Short XP Bar + Quick Links */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="h-2 w-28 overflow-hidden rounded-full bg-secondary sm:w-40">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#D95C8A] to-[#FFD166] transition-[width] duration-300"
                  style={{ width: `${calc.progressPercent}%` }}
                />
              </div>
              <span className="font-mono text-xs font-semibold text-foreground/90 tabular-nums">
                {calc.xpIntoLevel}/{calc.xpRequiredForLevel} XP
              </span>
              {nextTarget ? (
                <span className="hidden text-xs text-muted-foreground sm:inline">
                  · Còn {nextTarget.xpRemaining.toLocaleString("vi-VN")} XP
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                  <Sparkles className="h-3 w-3 text-[#FFD166]" />
                  Tối thượng
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {!checkedInToday && (
                hasDueReviews ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleQuickReviewScroll}
                    className="h-7 rounded-full px-2.5 text-xs"
                  >
                    Ôn bài
                  </Button>
                ) : (
                  <Link
                    href="/exams"
                    className={cn(
                      buttonVariants({ size: "sm", variant: "outline" }),
                      "h-7 rounded-full px-2.5 text-xs"
                    )}
                  >
                    Luyện tập
                  </Link>
                )
              )}
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="text-xs font-semibold text-primary hover:underline"
              >
                Chi tiết →
              </button>
            </div>
          </div>

          {checkedInToday && reachedDailyCap && (
            <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
              Đã đạt giới hạn 150/150 Base XP hôm nay.
            </p>
          )}
        </div>
      </div>

      {/* Demo-only quick test strip (ONLY visible in Demo Mode for localhost testing) */}
      {isDemoMode && (
        <div className="mt-3 border-t border-border/70 pt-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setDemoToolsOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 hover:underline dark:text-amber-300"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              Test nhanh (Chỉ hiện ở Demo Mode)
              {demoToolsOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            {demoToolsOpen && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => demoTestGrantXp(25)}
                  className="h-7 rounded-lg px-2.5 text-xs"
                >
                  +25 XP
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => demoTestGrantXp(150)}
                  className="h-7 rounded-lg px-2.5 text-xs"
                >
                  +150 XP
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={demoTestEvolveNext}
                  className="h-7 rounded-lg px-2.5 text-xs"
                >
                  <Zap className="h-3.5 w-3.5 text-primary" />
                  Thử Tiến hóa kế tiếp
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={demoTestReset}
                  className="h-7 rounded-lg px-2 text-xs text-muted-foreground"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Đặt lại Lv.1
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
