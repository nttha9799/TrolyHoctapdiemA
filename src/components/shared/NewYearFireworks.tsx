"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Heart, Sparkles, X } from "lucide-react";
import { useMascot } from "@/components/mascot/MascotContext";
import { usePreferences, useTheme } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { resolveClientRepository } from "@/lib/data/repository";
import { getMascotAssetForTheme, getStageMeta } from "@/lib/gamification";
import { buildNewYearGreeting } from "@/lib/seasonal-theme";
import { getVnDateString } from "@/lib/timetable";

export const NEW_YEAR_FIREWORKS_STORAGE_KEY = "tha:newyear-fireworks-v2";
export const NEW_YEAR_GREETING_TEXT = buildNewYearGreeting(null, null).message;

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

function getCelebrationYear(now = new Date()): number {
  const parts = getVnDateString(0, now).split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    return now.getFullYear();
  }
  return month === 12 ? year + 1 : year;
}

function FirecrackerStringSvg({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 88 260"
      fill="none"
      className={className}
    >
      {/* Hanging loop & golden tassel */}
      <circle cx="44" cy="14" r="9" stroke="#f5c451" strokeWidth="3.5" />
      <rect x="24" y="22" width="40" height="24" rx="5" fill="#c41e2e" stroke="#f5c451" strokeWidth="2.4" />
      <circle cx="44" cy="34" r="6" fill="#f5c451" />
      <path d="M44 46V214" stroke="#f5c451" strokeWidth="4" strokeLinecap="round" />

      {/* Alternating red firecrackers with golden caps */}
      {[56, 80, 104, 128, 152, 176, 200].map((y, idx) => {
        const tilt = idx % 2 === 0 ? -18 : 18;
        const cx = idx % 2 === 0 ? 28 : 60;
        return (
          <g key={y} transform={`translate(${cx} ${y}) rotate(${tilt})`}>
            <rect x="-18" y="-8" width="36" height="16" rx="4" fill="#dc2626" stroke="#991b1b" strokeWidth="1.2" />
            <rect x="-18" y="-8" width="6" height="16" rx="2" fill="#f5c451" />
            <rect x="12" y="-8" width="6" height="16" rx="2" fill="#f5c451" />
            <rect x="-4" y="-8" width="4" height="16" fill="#fde047" opacity="0.55" />
          </g>
        );
      })}

      {/* Bottom golden spark burst */}
      <g transform="translate(44 228)">
        <path
          d="M0-14L3.2-4.2L13.5-5.5L5.8 1.5L10.5 11L0 5.6L-10.5 11L-5.8 1.5L-13.5-5.5L-3.2-4.2L0-14Z"
          fill="#fde047"
        />
        <circle cx="0" cy="0" r="4.5" fill="#fff7ed" />
      </g>
    </svg>
  );
}

function GiantLuckyEnvelopeSvg({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 260 320"
      fill="none"
      className={className}
    >
      <rect
        x="16"
        y="18"
        width="228"
        height="284"
        rx="26"
        fill="#b91c1c"
        stroke="#f5c451"
        strokeWidth="5"
      />
      <rect
        x="28"
        y="30"
        width="204"
        height="260"
        rx="18"
        stroke="#fde047"
        strokeWidth="1.8"
        strokeDasharray="6 6"
        opacity="0.6"
      />
      {/* Top scalloped flap */}
      <path
        d="M18 68C72 126 188 126 242 68V42C242 29.8 232.2 20 220 20H40C27.8 20 18 29.8 18 42V68Z"
        fill="#991b1b"
        stroke="#f5c451"
        strokeWidth="3.2"
      />
      {/* Large golden coin seal */}
      <circle cx="130" cy="112" r="28" fill="#f5c451" stroke="#b45309" strokeWidth="3" />
      <rect x="118" y="100" width="24" height="24" rx="3" fill="#b91c1c" />
      {/* Subtle lotus cloud corners */}
      <circle cx="52" cy="258" r="14" stroke="#f5c451" strokeWidth="2" opacity="0.45" />
      <circle cx="208" cy="258" r="14" stroke="#f5c451" strokeWidth="2" opacity="0.45" />
      <path d="M84 268H176" stroke="#f5c451" strokeWidth="2.5" strokeLinecap="round" opacity="0.55" />
    </svg>
  );
}

function CoupletScroll({ words }: { words: string[] }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none hidden select-none flex-col items-center md:flex"
    >
      {/* Top golden roller */}
      <div className="h-3.5 w-24 rounded-full border border-amber-200/70 bg-gradient-to-b from-amber-300 via-amber-500 to-amber-700 shadow-md" />
      {/* Crimson silk vertical scroll */}
      <div className="flex w-16 flex-col items-center justify-around gap-3 border-x-2 border-amber-400/90 bg-gradient-to-b from-[#9f1239] via-[#b91c1c] to-[#881337] px-2 py-5 shadow-2xl lg:w-[72px] lg:py-6">
        {words.map((word) => (
          <span
            key={word}
            className="font-heading text-sm font-extrabold tracking-widest text-amber-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)] lg:text-base"
          >
            {word}
          </span>
        ))}
      </div>
      {/* Bottom golden roller & tassel */}
      <div className="h-3.5 w-24 rounded-full border border-amber-200/70 bg-gradient-to-b from-amber-300 via-amber-500 to-amber-700 shadow-md" />
      <div className="h-9 w-1 rounded-b-full bg-amber-400 shadow-sm" />
      <div className="h-5 w-3 -mt-1 rounded-b-full bg-gradient-to-b from-amber-400 to-amber-600" />
    </div>
  );
}

export function NewYearFireworks() {
  const pathname = usePathname();
  const { seasonalTheme } = useTheme();
  const { reduceMotion } = usePreferences();
  const { snapshot } = useMascot();
  const [overlayVisible, setOverlayVisible] = useState(false);
  const [profileReady, setProfileReady] = useState(false);

  const stageMeta = getStageMeta(snapshot.profile.current_stage);
  const mascotSrc = getMascotAssetForTheme(stageMeta, "tet");
  const displayYear = getCelebrationYear();
  const shouldFetchProfile =
    pathname === "/" &&
    seasonalTheme === "tet" &&
    !reduceMotion &&
    isNewYearFireworksWindow();

  const { data: sessionUser, isLoading: sessionLoading } = useQuery({
    queryKey: ["session-user"],
    enabled: shouldFetchProfile,
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.getCurrentSessionUser();
    },
  });

  const { data: userSettings, isLoading: settingsLoading } = useQuery({
    queryKey: ["user-settings-profile"],
    enabled: shouldFetchProfile,
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.getUserSettings();
    },
  });

  const fullName =
    userSettings?.display_name?.trim() || sessionUser?.displayName?.trim() || null;
  const greeting = buildNewYearGreeting(fullName, sessionUser?.email ?? null);

  useEffect(() => {
    if (!shouldFetchProfile) {
      setProfileReady(false);
      return;
    }
    if (!sessionLoading && !settingsLoading) {
      setProfileReady(true);
      return;
    }
    const timer = window.setTimeout(() => setProfileReady(true), 500);
    return () => window.clearTimeout(timer);
  }, [shouldFetchProfile, sessionLoading, settingsLoading]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!shouldFetchProfile || !profileReady) {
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

    setOverlayVisible(true);
    let cancelled = false;
    const timers: number[] = [];

    void import("canvas-confetti")
      .then((mod) => {
        if (cancelled) return;
        const confetti = mod.default;
        const colors = ["#ef4444", "#f5c451", "#fde047", "#fb7185", "#fff7ed"];

        // Slower, graceful sky-burst fireworks floating above the fullscreen backdrop
        const fireSlowBurst = (originX: number, originY: number, count: number) => {
          confetti({
            particleCount: count,
            spread: 88,
            startVelocity: 30,
            gravity: 0.42,
            decay: 0.965,
            ticks: 360,
            scalar: 1.25,
            origin: { x: originX, y: originY },
            colors,
            zIndex: 80,
          });
        };

        timers.push(window.setTimeout(() => !cancelled && fireSlowBurst(0.24, 0.34, 58), 250));
        timers.push(window.setTimeout(() => !cancelled && fireSlowBurst(0.76, 0.32, 58), 1550));
        timers.push(window.setTimeout(() => !cancelled && fireSlowBurst(0.5, 0.24, 82), 2900));
        timers.push(window.setTimeout(() => !cancelled && fireSlowBurst(0.32, 0.28, 52), 4350));
        timers.push(window.setTimeout(() => !cancelled && fireSlowBurst(0.68, 0.26, 52), 5800));
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      for (const id of timers) {
        window.clearTimeout(id);
      }
    };
  }, [shouldFetchProfile, profileReady]);

  useEffect(() => {
    if (!overlayVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOverlayVisible(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [overlayVisible]);

  if (!overlayVisible) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Chúc mừng năm mới ${displayYear}`}
      data-testid="newyear-greeting-banner"
      onClick={() => setOverlayVisible(false)}
      style={{
        background:
          "radial-gradient(circle at center, rgba(96, 14, 28, 0.92) 0%, rgba(38, 6, 12, 0.95) 58%, rgba(18, 3, 6, 0.97) 100%)",
      }}
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-hidden p-4 backdrop-blur-md"
    >
      {/* Warm golden radial halo behind centerpiece */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(245,196,81,0.22)_0%,rgba(196,30,46,0.16)_38%,transparent_70%)]"
      />

      {/* Top-left & Top-right hanging red firecracker strings */}
      <FirecrackerStringSvg className="pointer-events-none absolute -top-2 left-1 h-44 w-16 opacity-90 drop-shadow-xl sm:left-4 sm:h-60 sm:w-20 lg:left-10 lg:h-72 lg:w-24" />
      <FirecrackerStringSvg className="pointer-events-none absolute -top-2 right-1 h-44 w-16 -scale-x-100 opacity-90 drop-shadow-xl sm:right-4 sm:h-60 sm:w-20 lg:right-10 lg:h-72 lg:w-24" />

      {/* Center composition: Left couplet + Greeting card (framed by giant lucky envelope) + Right couplet */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex w-full max-w-4xl items-center justify-center gap-6 lg:gap-10"
      >
        <CoupletScroll words={["HỌC", "HÀNH", "TẤN", "TỚI"]} />

        <div className="relative flex w-full max-w-lg flex-col items-center">
          {/* Oversized glowing lucky envelope peeking behind centerpiece */}
          <GiantLuckyEnvelopeSvg className="pointer-events-none absolute -bottom-10 -right-7 h-52 w-44 rotate-[12deg] opacity-85 drop-shadow-2xl sm:-bottom-12 sm:-right-14 sm:h-64 sm:w-52 sm:opacity-90" />
          <GiantLuckyEnvelopeSvg className="pointer-events-none absolute -bottom-10 -left-7 h-44 w-36 -rotate-[12deg] opacity-75 drop-shadow-2xl sm:-bottom-12 sm:-left-14 sm:h-56 sm:w-44 sm:opacity-85" />

          {/* Main Celebration Card */}
          <div
            style={{
              background:
                "linear-gradient(180deg, rgba(90, 14, 26, 0.96) 0%, rgba(56, 8, 17, 0.97) 55%, rgba(38, 5, 11, 0.98) 100%)",
            }}
            className="relative z-10 flex w-full flex-col items-center gap-4 rounded-3xl border-2 border-amber-400/85 px-5 pb-6 pt-14 text-center shadow-[0_24px_80px_rgba(0,0,0,0.7)] ring-1 ring-amber-200/40 sm:gap-5 sm:px-8 sm:pb-8 sm:pt-12"
          >
            <button
              type="button"
              onClick={() => setOverlayVisible(false)}
              aria-label="Đóng lời chúc năm mới"
              className="absolute right-3 top-3 inline-flex h-10 w-10 items-center justify-center rounded-full border border-amber-300/40 bg-black/25 text-amber-100 transition-colors hover:bg-amber-400/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              <X className="h-5 w-5" />
            </button>

            <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-400/20 px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-200 shadow-sm sm:px-4 sm:text-[13px] sm:tracking-widest">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              Chúc Mừng Năm Mới {displayYear}
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            </span>

            <div className="relative flex h-28 w-28 items-center justify-center rounded-full border-2 border-amber-300/80 bg-gradient-to-b from-amber-300/20 to-red-900/40 p-2 shadow-[0_0_40px_rgba(245,196,81,0.35)] sm:h-36 sm:w-36">
              <img
                src={mascotSrc}
                alt={stageMeta.name}
                width={136}
                height={136}
                className="h-full w-full object-contain drop-shadow-lg"
              />
            </div>

            <div className="space-y-2.5">
              <h2 className="font-heading text-2xl font-extrabold leading-tight tracking-tight text-amber-300 drop-shadow-sm sm:text-4xl">
                {greeting.title}
              </h2>
              <p className="mx-auto max-w-md text-base font-semibold leading-relaxed text-amber-50 sm:text-xl">
                {greeting.message}
                {greeting.isFemale && (
                  <Heart
                    aria-hidden="true"
                    className="ml-1.5 inline-block h-5 w-5 animate-pulse fill-rose-400 align-[-3px] text-rose-400 sm:h-6 sm:w-6"
                  />
                )}
              </p>
            </div>

            <Button
              type="button"
              size="lg"
              onClick={() => setOverlayVisible(false)}
              className="mt-1 min-h-[48px] rounded-2xl border border-amber-200/70 bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-400 px-7 text-sm font-extrabold text-[#3b0b12] shadow-lg transition-transform hover:scale-[1.02] hover:from-amber-300 hover:to-yellow-300 sm:text-base"
            >
              <Sparkles className="h-4 w-4" />
              Bắt đầu năm học mới
            </Button>
          </div>
        </div>

        <CoupletScroll words={["VẠN", "SỰ", "NHƯ", "Ý"]} />
      </div>
    </div>
  );
}
