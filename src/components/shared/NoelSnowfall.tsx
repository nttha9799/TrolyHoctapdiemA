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
  { left: "4%", size: 15, duration: 20, delay: -3, opacity: 0.46, driftX: 16, spinDeg: 360, variant: "crystal" },
  { left: "11%", size: 11, duration: 26, delay: -14, opacity: 0.36, driftX: -12, spinDeg: -360, variant: "star" },
  { left: "19%", size: 13, duration: 23, delay: -8, opacity: 0.4, driftX: 14, spinDeg: 360, variant: "crystal" },
  { left: "34%", size: 11, duration: 28, delay: -19, opacity: 0.3, driftX: -10, spinDeg: -360, variant: "star" },
  { left: "66%", size: 12, duration: 27, delay: -11, opacity: 0.32, driftX: 11, spinDeg: 360, variant: "star" },
  { left: "81%", size: 14, duration: 22, delay: -5, opacity: 0.42, driftX: -15, spinDeg: -360, variant: "crystal" },
  { left: "89%", size: 11, duration: 25, delay: -16, opacity: 0.38, driftX: 12, spinDeg: 360, variant: "star" },
  { left: "95%", size: 16, duration: 19, delay: -9, opacity: 0.48, driftX: -14, spinDeg: -360, variant: "crystal" },
];

export const NOEL_SNOWFLAKE_COUNT = SNOWFLAKES.length;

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
