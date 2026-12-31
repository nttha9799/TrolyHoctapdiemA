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
  spinDeg: number;
  variant: "crystal" | "star";
}

const SNOWFLAKES: FlakeConfig[] = [
  { left: "3%", size: 16, duration: 13, delay: -2, opacity: 0.78, driftX: 22, spinDeg: 360, variant: "crystal" },
  { left: "8%", size: 11, duration: 18, delay: -11, opacity: 0.56, driftX: -16, spinDeg: -360, variant: "star" },
  { left: "13%", size: 19, duration: 15, delay: -5, opacity: 0.72, driftX: 26, spinDeg: 360, variant: "crystal" },
  { left: "18%", size: 12, duration: 20, delay: -14, opacity: 0.58, driftX: -20, spinDeg: -360, variant: "star" },
  { left: "23%", size: 14, duration: 16, delay: -7, opacity: 0.64, driftX: 16, spinDeg: 360, variant: "star" },
  { left: "29%", size: 18, duration: 14, delay: -1, opacity: 0.74, driftX: -24, spinDeg: -360, variant: "crystal" },
  { left: "34%", size: 11, duration: 21, delay: -9, opacity: 0.52, driftX: 18, spinDeg: 360, variant: "star" },
  { left: "40%", size: 15, duration: 17, delay: -15, opacity: 0.62, driftX: -15, spinDeg: -360, variant: "crystal" },
  { left: "46%", size: 20, duration: 13.5, delay: -4, opacity: 0.76, driftX: 24, spinDeg: 360, variant: "crystal" },
  { left: "51%", size: 12, duration: 19, delay: -12, opacity: 0.55, driftX: -18, spinDeg: -360, variant: "star" },
  { left: "57%", size: 16, duration: 15.5, delay: -6, opacity: 0.7, driftX: 20, spinDeg: 360, variant: "crystal" },
  { left: "62%", size: 10, duration: 22, delay: -17, opacity: 0.48, driftX: -14, spinDeg: -360, variant: "star" },
  { left: "68%", size: 18, duration: 12.5, delay: -3, opacity: 0.74, driftX: 22, spinDeg: 360, variant: "crystal" },
  { left: "73%", size: 13, duration: 18.5, delay: -8, opacity: 0.6, driftX: -19, spinDeg: -360, variant: "star" },
  { left: "79%", size: 15, duration: 16.5, delay: -13, opacity: 0.66, driftX: 16, spinDeg: 360, variant: "crystal" },
  { left: "84%", size: 11, duration: 19.5, delay: -10, opacity: 0.54, driftX: -18, spinDeg: -360, variant: "star" },
  { left: "89%", size: 17, duration: 14.5, delay: -16, opacity: 0.72, driftX: 20, spinDeg: 360, variant: "crystal" },
  { left: "94%", size: 12, duration: 20.5, delay: -18, opacity: 0.56, driftX: -15, spinDeg: -360, variant: "star" },
  { left: "26%", size: 10, duration: 21.5, delay: -19, opacity: 0.46, driftX: 14, spinDeg: 360, variant: "star" },
  { left: "76%", size: 11, duration: 19, delay: -15, opacity: 0.5, driftX: -14, spinDeg: -360, variant: "star" },
];

function SnowflakeCrystalSvg({ variant }: { variant: "crystal" | "star" }) {
  if (variant === "star") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-full w-full"
      >
        <path d="M12 2.5v19M3.77 7.25l16.46 9.5M20.23 7.25l-16.46 9.5" />
        <path d="M12 7.5 10.2 5.7M12 7.5l1.8-1.8" />
        <path d="M12 16.5l-1.8 1.8M12 16.5l1.8 1.8" />
        <path d="M8.1 9.75 7.5 7.3M8.1 9.75l-2.45.55" />
        <path d="M15.9 14.25l.6 2.45M15.9 14.25l2.45-.55" />
        <path d="M15.9 9.75l2.45.55M15.9 9.75l.6-2.45" />
        <path d="M8.1 14.25l-2.45-.55M8.1 14.25l-.6 2.45" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-full w-full"
    >
      <path d="M12 2v20M3.34 7l17.32 10M20.66 7L3.34 17" />
      <path d="M12 5.4 9.7 3.7M12 5.4l2.3-1.7" />
      <path d="M12 18.6l-2.3 1.7M12 18.6l2.3 1.7" />
      <path d="M6.3 8.7 5.6 5.9M6.3 8.7l-2.8.8" />
      <path d="M17.7 15.3l.7 2.8M17.7 15.3l2.8-.8" />
      <path d="M17.7 8.7l2.8.8M17.7 8.7l.7-2.8" />
      <path d="M6.3 15.3l-2.8-.8M6.3 15.3l-.7 2.8" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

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
              "--tha-snow-spin": `${flake.spinDeg}deg`,
            } as React.CSSProperties
          }
        >
          <SnowflakeCrystalSvg variant={flake.variant} />
        </span>
      ))}
    </div>
  );
}
