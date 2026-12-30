"use client";

import React, { useMemo } from "react";
import { usePathname } from "next/navigation";
import {
  usePreferences,
  useTheme,
  type SeasonalTheme,
} from "@/components/providers";

interface FlakeConfig {
  left: string;
  size: number;
  duration: number;
  delay: number;
  opacity: number;
  driftX: number;
}

const SNOWFLAKES: FlakeConfig[] = [
  { left: "4%", size: 5, duration: 14, delay: -2, opacity: 0.72, driftX: 18 },
  { left: "10%", size: 3.5, duration: 19, delay: -11, opacity: 0.52, driftX: -14 },
  { left: "16%", size: 6, duration: 16, delay: -5, opacity: 0.68, driftX: 22 },
  { left: "22%", size: 4, duration: 21, delay: -14, opacity: 0.55, driftX: -18 },
  { left: "28%", size: 3, duration: 17, delay: -7, opacity: 0.48, driftX: 12 },
  { left: "34%", size: 5.5, duration: 15, delay: -1, opacity: 0.65, driftX: -20 },
  { left: "40%", size: 4, duration: 22, delay: -9, opacity: 0.58, driftX: 16 },
  { left: "46%", size: 3, duration: 18, delay: -15, opacity: 0.46, driftX: -10 },
  { left: "52%", size: 6, duration: 15.5, delay: -4, opacity: 0.7, driftX: 20 },
  { left: "58%", size: 3.5, duration: 20, delay: -12, opacity: 0.5, driftX: -15 },
  { left: "64%", size: 5, duration: 16.5, delay: -6, opacity: 0.64, driftX: 14 },
  { left: "70%", size: 3, duration: 23, delay: -17, opacity: 0.45, driftX: -12 },
  { left: "76%", size: 5.5, duration: 14.5, delay: -3, opacity: 0.66, driftX: 18 },
  { left: "82%", size: 4, duration: 19.5, delay: -8, opacity: 0.56, driftX: -16 },
  { left: "88%", size: 3.5, duration: 17.5, delay: -13, opacity: 0.5, driftX: 12 },
  { left: "93%", size: 5, duration: 15, delay: -10, opacity: 0.62, driftX: -18 },
  { left: "19%", size: 2.5, duration: 24, delay: -18, opacity: 0.42, driftX: 10 },
  { left: "73%", size: 2.5, duration: 22, delay: -16, opacity: 0.42, driftX: -10 },
];

export function shouldShowNoelSnowfall(
  pathname: string | null | undefined,
  seasonalTheme: SeasonalTheme,
  reduceMotion: boolean
): boolean {
  if (seasonalTheme !== "noel" || reduceMotion) {
    return false;
  }
  const safePath = pathname ?? "";
  if (safePath.includes("/workspace/") || safePath.startsWith("/exams/session/")) {
    return false;
  }
  return true;
}

export function NoelSnowfall() {
  const pathname = usePathname();
  const { seasonalTheme } = useTheme();
  const { reduceMotion } = usePreferences();

  const visible = useMemo(
    () => shouldShowNoelSnowfall(pathname, seasonalTheme, reduceMotion),
    [pathname, seasonalTheme, reduceMotion]
  );

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="noel-snowfall"
      className="tha-snowfall-layer pointer-events-none fixed inset-0 z-30 overflow-hidden"
    >
      {SNOWFLAKES.map((flake, idx) => (
        <span
          key={idx}
          className="tha-snowflake"
          style={
            {
              left: flake.left,
              width: `${flake.size}px`,
              height: `${flake.size}px`,
              opacity: flake.opacity,
              animationDuration: `${flake.duration}s`,
              animationDelay: `${flake.delay}s`,
              "--tha-snow-drift": `${flake.driftX}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
