"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Sparkles, X } from "lucide-react";
import { usePreferences, useTheme } from "@/components/providers";
import { getVnDateString } from "@/lib/timetable";

export const NEW_YEAR_FIREWORKS_STORAGE_KEY = "tha:newyear-fireworks-v1";
export const NEW_YEAR_GREETING_TEXT =
  "Năm mới bắt đầu, nhịp học đều tay, qua môn nhẹ nhàng, GPA thăng hạng!";

/**
 * Returns true during the solar New Year celebration window (Dec 30 – Jan 2 in Asia/Ho_Chi_Minh).
 */
export function isNewYearFireworksWindow(now = new Date()): boolean {
  const vnDate = getVnDateString(0, now);
  const parts = vnDate.split("-");
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isFinite(month) || !Number.isFinite(day)) return false;
  return (month === 12 && day >= 30) || (month === 1 && day <= 2);
}

export function NewYearFireworks() {
  const pathname = usePathname();
  const { seasonalTheme } = useTheme();
  const { reduceMotion } = usePreferences();
  const [bannerVisible, setBannerVisible] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (pathname !== "/" || seasonalTheme !== "tet" || reduceMotion) {
      return;
    }
    if (!isNewYearFireworksWindow(new Date())) {
      return;
    }

    try {
      if (window.sessionStorage.getItem(NEW_YEAR_FIREWORKS_STORAGE_KEY) === "1") {
        return;
      }
      window.sessionStorage.setItem(NEW_YEAR_FIREWORKS_STORAGE_KEY, "1");
    } catch {
      return;
    }

    setBannerVisible(true);
    let cancelled = false;
    const timers: number[] = [];

    void import("canvas-confetti")
      .then((mod) => {
        if (cancelled) return;
        const confetti = mod.default;
        const colors = ["#c41e2e", "#f5c451", "#f472b6", "#fff7ed"];

        const fireBurst = (originX: number, originY: number, count: number) => {
          confetti({
            particleCount: count,
            spread: 76,
            startVelocity: 38,
            origin: { x: originX, y: originY },
            colors,
            ticks: 180,
            scalar: 0.95,
          });
        };

        fireBurst(0.28, 0.36, 52);
        timers.push(window.setTimeout(() => fireBurst(0.72, 0.34, 52), 700));
        timers.push(window.setTimeout(() => fireBurst(0.5, 0.28, 70), 1450));
      })
      .catch(() => undefined);

    timers.push(
      window.setTimeout(() => {
        if (!cancelled) setBannerVisible(false);
      }, 7500)
    );

    return () => {
      cancelled = true;
      for (const id of timers) {
        window.clearTimeout(id);
      }
    };
  }, [pathname, seasonalTheme, reduceMotion]);

  if (!bannerVisible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="newyear-greeting-banner"
      className="pointer-events-none fixed inset-x-0 top-16 z-50 flex justify-center px-3 sm:top-5 lg:px-6"
    >
      <div className="pointer-events-auto flex w-full max-w-lg items-start gap-3 rounded-2xl border border-amber-400/70 bg-gradient-to-r from-[#fff8eb] via-white to-[#fff1f2] p-3.5 text-left shadow-xl ring-1 ring-primary/15 dark:border-amber-500/45 dark:from-[#2c191b] dark:via-[#241719] dark:to-[#2b1a14]">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
          <Sparkles className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="font-heading text-sm font-extrabold tracking-tight text-primary">
            Chúc Mừng Năm Mới!
          </p>
          <p className="text-xs leading-relaxed text-foreground sm:text-[13px]">
            {NEW_YEAR_GREETING_TEXT}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setBannerVisible(false)}
          aria-label="Đóng lời chúc năm mới"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
