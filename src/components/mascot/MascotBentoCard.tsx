"use client";

import React, { useState } from "react";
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
import { usePreferences } from "@/components/providers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  computeLevelAndStage,
  GAMIFICATION_RULES,
  getNextEvolutionTarget,
  getStageMeta,
  getStreakMultiplier,
  type MascotIdleAnimation,
} from "@/lib/gamification";
import { cn } from "@/lib/utils";

interface MascotBentoCardProps {
  hasDueReviews?: boolean;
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

export function MascotBentoCard({ hasDueReviews = false }: MascotBentoCardProps) {
  const {
    snapshot,
    isDemoMode,
    setDrawerOpen,
    demoTestGrantXp,
    demoTestEvolveNext,
    demoTestReset,
  } = useMascot();
  const { reduceMotion } = usePreferences();

  const [dialogueIdx, setDialogueIdx] = useState(0);
  const [demoToolsOpen, setDemoToolsOpen] = useState(false);

  const { profile, todayBaseXp, checkedInToday } = snapshot;
  const calc = computeLevelAndStage(profile.total_xp);
  const stageMeta = getStageMeta(profile.current_stage);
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

  const handleCycleDialogue = () => {
    setDialogueIdx((prev) => prev + 1);
  };

  const handleQuickReviewScroll = () => {
    if (typeof document === "undefined") return;
    const el = document.getElementById("ebbinghaus-section");
    if (el) {
      el.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    }
  };

  return (
    <section
      aria-label="Linh vật đồng hành học tập"
      className="rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-row items-center gap-4 lg:gap-6">
        {/* Mascot Artwork + Speech Bubble */}
        <div className="flex shrink-0 flex-col items-center">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label={`Xem hồ sơ ${stageMeta.name}`}
            className="group relative flex h-24 w-24 items-center justify-center rounded-2xl border border-border/70 bg-background/70 p-1.5 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-[136px] lg:w-[136px]"
          >
            <img
              src={stageMeta.asset}
              alt={stageMeta.name}
              width={128}
              height={128}
              className={cn(
                "h-full w-full object-contain transition-transform group-hover:scale-[1.03]",
                getAnimationClass(stageMeta.idleAnimation, reduceMotion)
              )}
            />
          </button>

          {currentDialogue && (
            <button
              type="button"
              onClick={handleCycleDialogue}
              title="Bấm để mèo nói câu khác"
              className="mt-2 hidden max-w-[168px] rounded-xl border border-border/80 bg-secondary/45 px-2.5 py-1 text-center text-[11px] font-medium leading-snug text-muted-foreground transition-colors hover:bg-secondary/80 lg:block"
            >
              “{currentDialogue}”
            </button>
          )}
        </div>

        {/* Mascot Stats & Progress */}
        <div className="min-w-0 flex-1 space-y-2.5">
          {/* Line 1: Stage Name + Lv Badge + Streak + Freeze */}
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
              <span className="inline-flex items-center gap-1 rounded-full border border-[#FFD166]/70 bg-[#FFD166]/20 px-2.5 py-0.5 font-semibold text-amber-950 dark:text-amber-100">
                <Flame className="h-3.5 w-3.5 text-primary" />
                {profile.current_streak} ngày · x{multiplier.toFixed(1)}
              </span>
              <span
                title="Lá chắn bảo hiểm chuỗi học (tự kích hoạt khi lỡ nghỉ 1–2 ngày)"
                className="inline-flex items-center gap-1 rounded-full border border-border bg-background/80 px-2 py-0.5 font-medium text-muted-foreground"
              >
                <Shield className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                {profile.streak_freezes}/2
              </span>
            </div>
          </div>

          {/* Line 2: Level XP Progress Bar */}
          <div className="space-y-1">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#BC3461] to-[#FFD166] transition-[width] duration-300"
                style={{ width: `${calc.progressPercent}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground">
              <span className="font-medium text-foreground/90">
                {calc.xpIntoLevel} / {calc.xpRequiredForLevel} XP{" "}
                <span className="text-muted-foreground">
                  (Còn {calc.xpToNext} XP nữa lên Lv. {calc.level + 1})
                </span>
              </span>
              <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                Hôm nay: {todayBaseXp}/{GAMIFICATION_RULES.dailyBaseXpCap} Base XP
              </span>
            </div>
          </div>

          {/* Line 3: NO-SPOILER Next Evolution ETA */}
          <p className="text-xs font-medium text-muted-foreground sm:text-[13px]">
            {nextTarget ? (
              <>
                Còn{" "}
                <strong className="font-bold text-foreground">
                  {nextTarget.xpRemaining.toLocaleString("vi-VN")} XP
                </strong>{" "}
                để tiến hóa sang giai đoạn tiếp theo (Lv. {nextTarget.nextLevel}){" "}
                <span className="hidden sm:inline">
                  ≈ {nextTarget.estimatedDays} ngày giữ Streak
                </span>
              </>
            ) : (
              <span className="inline-flex items-center gap-1 font-semibold text-primary">
                <Sparkles className="h-3.5 w-3.5 text-[#FFD166]" />
                Đã đạt cảnh giới tiến hóa tối thượng ✨
              </span>
            )}
          </p>

          {/* Line 4: Proof-of-Study Check-in + Quick Study CTA */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            {checkedInToday ? (
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Đã điểm danh hôm nay ✓
                </span>
                {reachedDailyCap && (
                  <span className="rounded-full bg-[#FFD166]/20 px-2 py-0.5 text-[11px] font-medium text-amber-900 dark:text-amber-200">
                    Mèo đã no kiến thức (150/150 Base XP), giữ sức mai học tiếp nhé!
                  </span>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium text-muted-foreground">
                  Còn{" "}
                  <strong className="font-bold text-primary">
                    {dailyCheckinRemaining}/{GAMIFICATION_RULES.proofOfStudyCheckinBaseXp} Base XP
                  </strong>{" "}
                  để điểm danh hôm nay
                </span>
                {hasDueReviews ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleQuickReviewScroll}
                    className="h-7 rounded-full px-2.5 text-xs"
                  >
                    Ôn bài ngay
                  </Button>
                ) : (
                  <Link href="/exams">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 rounded-full px-2.5 text-xs"
                    >
                      Vào luyện tập
                    </Button>
                  </Link>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="text-xs font-semibold text-primary hover:underline"
            >
              Xem hồ sơ & Nhật ký XP →
            </button>
          </div>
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
