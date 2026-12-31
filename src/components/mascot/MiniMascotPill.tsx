"use client";

import React from "react";
import { Flame } from "lucide-react";
import { useMascot } from "@/components/mascot/MascotContext";
import { useTheme } from "@/components/providers";
import {
  computeLevelAndStage,
  getMascotAssetForTheme,
  getStageMeta,
} from "@/lib/gamification";
import { cn } from "@/lib/utils";

interface MiniMascotPillProps {
  variant: "sidebar" | "topbar";
  collapsed?: boolean;
}

export function MiniMascotPill({
  variant,
  collapsed = false,
}: MiniMascotPillProps) {
  const { snapshot, setDrawerOpen } = useMascot();
  const { seasonalTheme } = useTheme();
  const { profile, checkedInToday } = snapshot;
  const calc = computeLevelAndStage(profile.total_xp);
  const stageMeta = getStageMeta(profile.current_stage);
  const mascotAsset = getMascotAssetForTheme(stageMeta, seasonalTheme);

  // SVG progress ring geometry (40x40 viewBox)
  const radius = 17;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    circumference - (Math.min(100, Math.max(0, calc.progressPercent)) / 100) * circumference;

  const avatarRing = (
    <div className="relative h-10 w-10 shrink-0">
      <svg
        viewBox="0 0 40 40"
        aria-hidden="true"
        className="h-10 w-10 -rotate-90"
      >
        <circle
          cx="20"
          cy="20"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          className="text-border"
        />
        <circle
          cx="20"
          cy="20"
          r={radius}
          fill="none"
          stroke={calc.progressPercent >= 75 ? "#FFD166" : "#BC3461"}
          strokeWidth="2.75"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
        />
      </svg>
      <div className="absolute inset-[4px] flex items-center justify-center overflow-hidden rounded-full bg-background">
        <img
          src={mascotAsset}
          alt={stageMeta.name}
          width={30}
          height={30}
          className="h-7 w-7 object-contain"
        />
      </div>
      <span
        aria-label={checkedInToday ? "Đã điểm danh hôm nay" : "Chưa điểm danh hôm nay"}
        className={cn(
          "absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-card",
          checkedInToday ? "bg-emerald-500" : "bg-amber-400"
        )}
      />
    </div>
  );

  if (variant === "topbar") {
    return (
      <button
        type="button"
        onClick={() => setDrawerOpen(true)}
        aria-label={`Hồ sơ Linh vật · Lv. ${calc.level}`}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-1.5 py-1 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {avatarRing}
        <span className="hidden rounded-full bg-primary/12 px-2 py-0.5 font-mono text-xs font-bold text-primary dark:bg-primary/20 sm:inline-block">
          Lv.{calc.level}
        </span>
      </button>
    );
  }

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setDrawerOpen(true)}
        aria-label={`Hồ sơ Linh vật · Lv. ${calc.level}`}
        title={`${stageMeta.name} · Lv. ${calc.level}`}
        className="flex min-h-[44px] w-full items-center justify-center rounded-xl py-1 transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {avatarRing}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setDrawerOpen(true)}
      aria-label={`Mở Hồ sơ Linh vật · ${stageMeta.name} Lv. ${calc.level}`}
      className="flex w-full items-center gap-2.5 rounded-xl border border-border bg-background/80 px-2.5 py-2 text-left transition-colors hover:border-primary/40 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {avatarRing}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-1">
          <span className="truncate text-[13px] font-bold text-foreground">
            {stageMeta.name}
          </span>
          <span className="shrink-0 rounded-md bg-primary/12 px-1.5 py-0.5 font-mono text-xs font-bold text-primary">
            Lv.{calc.level}
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Flame className="h-3 w-3 shrink-0 text-primary" />
          <span className="truncate">
            {profile.current_streak} ngày ·{" "}
            {checkedInToday ? "Đã điểm danh ✓" : "Chưa điểm danh"}
          </span>
        </div>
      </div>
    </button>
  );
}
