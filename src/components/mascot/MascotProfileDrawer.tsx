"use client";

import React from "react";
import { Flame, HelpCircle, Shield, Sparkles, Trophy } from "lucide-react";
import { useTheme } from "@/components/providers";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import {
  ACTION_LABELS_VI,
  computeLevelAndStage,
  GAMIFICATION_RULES,
  getMascotAssetForTheme,
  getNextEvolutionTarget,
  getStageMeta,
  getStreakMultiplier,
  getUnlockedStages,
  type MascotSnapshot,
} from "@/lib/gamification";
import { cn } from "@/lib/utils";

interface MascotProfileDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  snapshot: MascotSnapshot;
}

export function MascotProfileDrawer({
  open,
  onOpenChange,
  snapshot,
}: MascotProfileDrawerProps) {
  const { seasonalTheme } = useTheme();
  const { profile, todayBaseXp, todayAwardedXp, checkedInToday, todayTransactions } =
    snapshot;

  const calc = computeLevelAndStage(profile.total_xp);
  const currentMeta = getStageMeta(profile.current_stage);
  const currentMascotAsset = getMascotAssetForTheme(currentMeta, seasonalTheme);
  const unlockedStages = getUnlockedStages(profile.current_stage);
  const nextEvolution = getNextEvolutionTarget(
    profile.current_stage,
    profile.total_xp,
    profile.current_streak
  );
  const multiplier = getStreakMultiplier(Math.max(1, profile.current_streak));
  const dailyCapPct = Math.min(
    100,
    Math.round((todayBaseXp / GAMIFICATION_RULES.dailyBaseXpCap) * 100)
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-heading text-xl">
            <Sparkles className="h-5 w-5 text-primary" />
            Hồ sơ Linh vật
          </DialogTitle>
          <DialogDescription>
            Theo dõi quá trình trưởng thành của Mèo đồng hành và nhật ký học thật trong ngày.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {/* Current Mascot Summary */}
          <div className="flex flex-col gap-4 rounded-2xl border border-border bg-secondary/35 p-4 sm:flex-row sm:items-center">
            <div className="flex h-24 w-24 shrink-0 items-center justify-center self-center rounded-2xl border border-border/70 bg-card p-2 shadow-sm">
              <img
                src={currentMascotAsset}
                alt={currentMeta.name}
                width={84}
                height={84}
                className="h-20 w-20 object-contain"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-heading text-lg font-extrabold text-foreground">
                  {currentMeta.name}
                </span>
                <Badge variant="default" className="font-mono font-bold">
                  Lv. {calc.level}
                </Badge>
              </div>
              <p className="text-xs font-medium text-muted-foreground">
                {currentMeta.subtitle} · Tổng tích lũy {profile.total_xp.toLocaleString("vi-VN")} XP
              </p>

              <div className="space-y-1">
                <Progress value={calc.progressPercent} className="h-2.5" />
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    {calc.xpIntoLevel} / {calc.xpRequiredForLevel} XP
                  </span>
                  <span>Còn {calc.xpToNext} XP lên Lv. {calc.level + 1}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full border border-[#FFD166]/60 bg-[#FFD166]/20 px-2.5 py-0.5 font-semibold text-amber-950 dark:text-amber-100">
                  <Flame className="h-3.5 w-3.5 text-primary" />
                  Chuỗi {profile.current_streak} ngày · x{multiplier.toFixed(1)}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 font-medium text-muted-foreground">
                  <Trophy className="h-3.5 w-3.5 text-[#FFD166]" />
                  Kỷ lục: {profile.longest_streak} ngày
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 font-medium text-muted-foreground">
                  <Shield className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  Lá chắn: {profile.streak_freezes}/2
                </span>
              </div>
            </div>
          </div>

          {/* Unlocked Stages + Single Mystery Next Card (STRICT NO-SPOILER) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-sm font-bold text-foreground">
                Các giai đoạn đã mở khóa
              </h3>
              <span className="text-xs text-muted-foreground">
                Đã mở {unlockedStages.length} giai đoạn
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {unlockedStages.map((stageItem) => {
                const isCurrent = stageItem.stage === profile.current_stage;
                return (
                  <div
                    key={stageItem.stage}
                    className={cn(
                      "flex items-center gap-3 rounded-2xl border p-3 transition-colors",
                      isCurrent
                        ? "border-primary/50 bg-primary/8 dark:bg-primary/15"
                        : "border-border bg-card"
                    )}
                  >
                    <img
                      src={getMascotAssetForTheme(stageItem, seasonalTheme)}
                      alt={stageItem.name}
                      width={52}
                      height={52}
                      className="h-13 w-13 shrink-0 object-contain"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-bold text-foreground">
                          {stageItem.name}
                        </p>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {stageItem.subtitle}
                      </p>
                      <span className="mt-1 inline-block rounded-md bg-secondary px-1.5 py-0.5 text-xs font-semibold text-secondary-foreground">
                        Mở từ Lv. {stageItem.minLevel}
                        {isCurrent ? " · Hiện tại" : ""}
                      </span>
                    </div>
                  </div>
                );
              })}

              {nextEvolution && (
                <div className="flex items-center gap-3 rounded-2xl border border-dashed border-primary/40 bg-secondary/25 p-3">
                  <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-primary">
                    <HelpCircle className="h-7 w-7" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-foreground">
                      Giai đoạn tiếp theo · Bí ẩn
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Mở khóa khi đạt Lv. {nextEvolution.nextLevel}
                    </p>
                    <span className="mt-1 inline-block rounded-md bg-[#FFD166]/25 px-1.5 py-0.5 text-xs font-semibold text-amber-950 dark:text-amber-100">
                      Còn {nextEvolution.xpRemaining.toLocaleString("vi-VN")} XP
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Today's EXP Activity & Daily Cap */}
          <div className="space-y-2.5 rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-heading text-sm font-bold text-foreground">
                  Nhật ký EXP hôm nay ({snapshot.studyDate})
                </h3>
                <p className="text-xs text-muted-foreground">
                  {checkedInToday
                    ? `Đã điểm danh học thật ✓ · Thực nhận ${todayAwardedXp} XP hôm nay`
                    : `Cần thêm ${Math.max(0, GAMIFICATION_RULES.proofOfStudyCheckinBaseXp - todayBaseXp)} Base XP để điểm danh hôm nay`}
                </p>
              </div>
              <Badge variant="outline" className="font-mono text-xs">
                {todayBaseXp} / {GAMIFICATION_RULES.dailyBaseXpCap} Base XP
              </Badge>
            </div>

            <Progress value={dailyCapPct} className="h-2" />

            {todayTransactions.length === 0 ? (
              <p className="py-3 text-center text-xs text-muted-foreground">
                Chưa có hoạt động cộng EXP nào trong ngày học hôm nay (biên ngày tính từ 03:00 sáng).
              </p>
            ) : (
              <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                {todayTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/70 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">
                        {ACTION_LABELS_VI[tx.action_type] ?? tx.action_type}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {tx.base_xp} Base × {Number(tx.multiplier).toFixed(1)} Streak
                      </p>
                    </div>
                    <span className="shrink-0 font-mono font-bold text-primary">
                      +{tx.awarded_xp} XP
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="border-t border-border/70 pt-2.5 text-xs leading-relaxed text-muted-foreground">
              <strong>Cách kiếm EXP học thật:</strong> Nộp bài Phòng thi (+40 Base, ≥ 8.0 thêm +15),
              Ôn luyện (+20), Sổ tay câu sai (+15), Ôn lại Ebbinghaus (+20), Giải đáp Thắc mắc (+20),
              Chuẩn bị bài trước giờ học (+10). Đạt 15 Base XP/ngày tự động điểm danh (+5 Base).
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
