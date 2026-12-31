"use client";

import React, { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import {
  usePreferences,
  useTheme,
  type SeasonalTheme,
} from "@/components/providers";
import { cn } from "@/lib/utils";

export const AMBIENT_AUTO_STOP_MS = 180_000; // 3 minutes (matches daily check-in window)

interface ParticleConfig {
  left: string;
  size: number;
  duration: number;
  delay: number;
  opacity: number;
  driftX: number;
  spinDeg: number;
  variant: "crystal" | "star";
  blossomKind: "peach" | "apricot";
}

const AMBIENT_PARTICLES: ParticleConfig[] = [
  { left: "4%", size: 15, duration: 20, delay: -3, opacity: 0.46, driftX: 16, spinDeg: 360, variant: "crystal", blossomKind: "peach" },
  { left: "11%", size: 13, duration: 26, delay: -14, opacity: 0.38, driftX: -12, spinDeg: -360, variant: "star", blossomKind: "apricot" },
  { left: "19%", size: 14, duration: 23, delay: -8, opacity: 0.42, driftX: 14, spinDeg: 360, variant: "crystal", blossomKind: "peach" },
  { left: "34%", size: 12, duration: 28, delay: -19, opacity: 0.32, driftX: -10, spinDeg: -360, variant: "star", blossomKind: "apricot" },
  { left: "66%", size: 12, duration: 27, delay: -11, opacity: 0.34, driftX: 11, spinDeg: 360, variant: "star", blossomKind: "peach" },
  { left: "81%", size: 15, duration: 22, delay: -5, opacity: 0.44, driftX: -15, spinDeg: -360, variant: "crystal", blossomKind: "apricot" },
  { left: "89%", size: 13, duration: 25, delay: -16, opacity: 0.38, driftX: 12, spinDeg: 360, variant: "star", blossomKind: "peach" },
  { left: "95%", size: 16, duration: 19, delay: -9, opacity: 0.48, driftX: -14, spinDeg: -360, variant: "crystal", blossomKind: "apricot" },
];

export const NOEL_SNOWFLAKE_COUNT = AMBIENT_PARTICLES.length;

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

function TetBlossomSvg({ kind }: { kind: "peach" | "apricot" }) {
  const petalFill = kind === "peach" ? "#f472b6" : "#f59e0b";
  const innerFill = kind === "peach" ? "#fbcfe8" : "#fde68a";
  const centerFill = kind === "peach" ? "#f59e0b" : "#b45309";

  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-full w-full">
      <g fill={petalFill}>
        <ellipse cx="12" cy="6.2" rx="3.3" ry="4.4" />
        <ellipse cx="17.5" cy="10.2" rx="3.3" ry="4.4" transform="rotate(72 17.5 10.2)" />
        <ellipse cx="15.4" cy="16.7" rx="3.3" ry="4.4" transform="rotate(144 15.4 16.7)" />
        <ellipse cx="8.6" cy="16.7" rx="3.3" ry="4.4" transform="rotate(-144 8.6 16.7)" />
        <ellipse cx="6.5" cy="10.2" rx="3.3" ry="4.4" transform="rotate(-72 6.5 10.2)" />
      </g>
      <circle cx="12" cy="12" r="3.1" fill={innerFill} />
      <circle cx="12" cy="12" r="1.45" fill={centerFill} />
    </svg>
  );
}

export function shouldShowSeasonalAmbient(
  pathname: string | null | undefined,
  seasonalTheme: SeasonalTheme,
  reduceMotion: boolean
): boolean {
  if (seasonalTheme === "default" || reduceMotion) {
    return false;
  }
  const safePath = pathname ?? "";
  if (safePath.includes("/workspace/") || safePath.startsWith("/exams/session/")) {
    return false;
  }
  return true;
}

export function shouldShowNoelSnowfall(
  pathname: string | null | undefined,
  seasonalTheme: SeasonalTheme,
  reduceMotion: boolean
): boolean {
  if (seasonalTheme !== "noel") return false;
  return shouldShowSeasonalAmbient(pathname, seasonalTheme, reduceMotion);
}

export function NoelSnowfall() {
  const pathname = usePathname();
  const { seasonalTheme } = useTheme();
  const { reduceMotion } = usePreferences();

  const [fading, setFading] = useState(false);
  const [expired, setExpired] = useState(false);

  const visible = useMemo(
    () => shouldShowSeasonalAmbient(pathname, seasonalTheme, reduceMotion),
    [pathname, seasonalTheme, reduceMotion]
  );

  // Auto-fade & stop ambient falling particles after 3 minutes to avoid study distraction
  useEffect(() => {
    setFading(false);
    setExpired(false);
    if (!visible) return;

    const fadeTimer = window.setTimeout(
      () => setFading(true),
      Math.max(0, AMBIENT_AUTO_STOP_MS - 1500)
    );
    const stopTimer = window.setTimeout(() => setExpired(true), AMBIENT_AUTO_STOP_MS);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(stopTimer);
    };
  }, [visible, seasonalTheme]);

  if (!visible || expired) return null;

  const isTet = seasonalTheme === "tet";

  return (
    <div
      aria-hidden="true"
      data-testid={isTet ? "tet-blossoms" : "noel-snowfall"}
      data-ambient-theme={seasonalTheme}
      style={{ transitionDuration: "1500ms" }}
      className={cn(
        "tha-snowfall-layer pointer-events-none fixed inset-0 z-30 overflow-hidden transition-opacity",
        fading ? "opacity-0" : "opacity-100"
      )}
    >
      {AMBIENT_PARTICLES.map((particle, idx) => (
        <span
          key={idx}
          className={isTet ? "tha-snowflake tha-tet-petal" : "tha-snowflake"}
          style={
            {
              left: particle.left,
              width: `${particle.size}px`,
              height: `${particle.size}px`,
              opacity: particle.opacity,
              animationDuration: `${particle.duration}s`,
              animationDelay: `${particle.delay}s`,
              "--tha-snow-drift": `${particle.driftX}px`,
              "--tha-snow-spin": `${particle.spinDeg}deg`,
            } as React.CSSProperties
          }
        >
          {isTet ? (
            <TetBlossomSvg kind={particle.blossomKind} />
          ) : (
            <SnowflakeCrystalSvg variant={particle.variant} />
          )}
        </span>
      ))}
    </div>
  );
}
