"use client";

import React, { useId } from "react";
import { useTheme } from "@/components/providers";
import { cn } from "@/lib/utils";

interface NoelOrnamentProps {
  className?: string;
  hideOnTet?: boolean;
}

function useActiveSeasonal(): "default" | "noel" | "tet" {
  const { seasonalTheme } = useTheme();
  return seasonalTheme;
}

function TetBlossomCluster({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      data-tet-ornament="blossom-cluster"
      viewBox="0 0 44 40"
      fill="none"
      className={cn(
        "pointer-events-none select-none drop-shadow-xs",
        className
      )}
    >
      {/* Delicate dark twig */}
      <path
        d="M5 31C14 25 24 19 36 12"
        stroke="#6b3e26"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      {/* Peach blossom (hoa đào) */}
      <g transform="translate(15 17)">
        <ellipse cx="0" cy="-6" rx="3.4" ry="4.5" fill="#f472b6" />
        <ellipse cx="5.7" cy="-1.8" rx="3.4" ry="4.5" fill="#f472b6" transform="rotate(72 5.7 -1.8)" />
        <ellipse cx="3.5" cy="4.8" rx="3.4" ry="4.5" fill="#f472b6" transform="rotate(144 3.5 4.8)" />
        <ellipse cx="-3.5" cy="4.8" rx="3.4" ry="4.5" fill="#f472b6" transform="rotate(-144 -3.5 4.8)" />
        <ellipse cx="-5.7" cy="-1.8" rx="3.4" ry="4.5" fill="#f472b6" transform="rotate(-72 -5.7 -1.8)" />
        <circle cx="0" cy="0" r="2.8" fill="#fce7f3" />
        <circle cx="0" cy="0" r="1.4" fill="#d97706" />
      </g>
      {/* Apricot blossom (hoa mai) */}
      <g transform="translate(29 12) scale(0.84)">
        <ellipse cx="0" cy="-6" rx="3.3" ry="4.4" fill="#f59e0b" />
        <ellipse cx="5.7" cy="-1.8" rx="3.3" ry="4.4" fill="#f59e0b" transform="rotate(72 5.7 -1.8)" />
        <ellipse cx="3.5" cy="4.8" rx="3.3" ry="4.4" fill="#f59e0b" transform="rotate(144 3.5 4.8)" />
        <ellipse cx="-3.5" cy="4.8" rx="3.3" ry="4.4" fill="#f59e0b" transform="rotate(-144 -3.5 4.8)" />
        <ellipse cx="-5.7" cy="-1.8" rx="3.3" ry="4.4" fill="#f59e0b" transform="rotate(-72 -5.7 -1.8)" />
        <circle cx="0" cy="0" r="2.8" fill="#fef3c7" />
        <circle cx="0" cy="0" r="1.35" fill="#b45309" />
      </g>
      {/* Tiny bud */}
      <circle cx="24" cy="24" r="2.6" fill="#fb7185" />
    </svg>
  );
}

export function NoelSantaHat({ className, hideOnTet = false }: NoelOrnamentProps) {
  const seasonal = useActiveSeasonal();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const bodyGradId = `santa-body-${uid}`;
  const tailGradId = `santa-tail-${uid}`;
  const furGradId = `santa-fur-${uid}`;
  const pomGradId = `santa-pom-${uid}`;

  if (seasonal === "default") return null;
  if (seasonal === "tet") {
    return hideOnTet ? null : <TetBlossomCluster className={className} />;
  }

  return (
    <svg
      aria-hidden="true"
      data-noel-ornament="santa-hat"
      viewBox="0 0 64 56"
      fill="none"
      className={cn(
        "pointer-events-none select-none drop-shadow-[0_2px_4px_rgba(15,23,42,0.22)]",
        className
      )}
    >
      <defs>
        <linearGradient id={bodyGradId} x1="12" y1="8" x2="39" y2="41" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ef4444" />
          <stop offset="52%" stopColor="#dc2626" />
          <stop offset="100%" stopColor="#991b1b" />
        </linearGradient>
        <linearGradient id={tailGradId} x1="34" y1="12" x2="53" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#dc2626" />
          <stop offset="100%" stopColor="#9f1239" />
        </linearGradient>
        <linearGradient id={furGradId} x1="25" y1="33" x2="25" y2="51" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="60%" stopColor="#f8fafc" />
          <stop offset="100%" stopColor="#e2e8f0" />
        </linearGradient>
        <radialGradient id={pomGradId} cx="38%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="68%" stopColor="#f8fafc" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </radialGradient>
      </defs>

      <path
        d="M31 11.5C39.5 8.2 48.5 11.5 52.8 20.2C54.6 23.9 55.2 28.4 53.6 32.8L46.4 33.4C46.5 29.8 45.2 26.8 42.5 24.4C39.4 21.6 35.8 21.1 32 22.8L31 11.5Z"
        fill={`url(#${tailGradId})`}
      />
      <path
        d="M9.5 40.2C10.8 24.2 20.4 10.6 34.4 9.5C38.6 9.2 42.3 11.2 44.2 14.5C40.1 14.7 36.7 16.5 34.5 20.3C36.8 22.8 39.2 26.7 41.2 38.6C31.2 35.8 20.2 36.3 9.5 40.2Z"
        fill={`url(#${bodyGradId})`}
      />
      <path
        d="M34.2 20.4C31.8 24.2 30.8 29.4 32 36.4"
        stroke="#7f1d1d"
        strokeWidth="2.1"
        strokeLinecap="round"
        opacity="0.34"
      />
      <path
        d="M39.5 12.2C44.8 14.6 48.8 19.8 50.2 26.8"
        stroke="#7f1d1d"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.28"
      />
      <path
        d="M14.2 34.2C16 23.2 22.6 15.2 31.6 13.4"
        stroke="#fca5a5"
        strokeWidth="2.8"
        strokeLinecap="round"
        opacity="0.48"
      />
      <path
        d="M15.8 28.5C17.4 22.6 21.4 17.6 26.8 15.4"
        stroke="#ffffff"
        strokeWidth="1.25"
        strokeLinecap="round"
        opacity="0.42"
      />
      <path
        d="M9.8 38.5C19.6 35.1 31.4 34.9 40.8 37.9"
        stroke="#7f1d1d"
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity="0.32"
      />
      <path
        d="M49.5 30.6C51.4 29.6 54.1 30.2 55.2 32.1C57.3 32.4 58.6 34.6 57.9 36.6C58.8 38.6 57.6 41.1 55.5 41.8C54.6 43.7 52.1 44.5 50.1 43.5C48.1 44.4 45.6 43.4 44.9 41.4C42.9 40.5 42.1 38 43.2 36C42.8 33.8 44.4 31.8 46.6 31.7C47.3 30.7 48.4 30.4 49.5 30.6Z"
        fill={`url(#${pomGradId})`}
        stroke="#cbd5e1"
        strokeWidth="0.95"
      />
      <circle cx="48.5" cy="34.8" r="2.2" fill="#ffffff" opacity="0.85" />
      <path
        d="M6.4 40.8C5.4 38.2 7.5 35.4 10.6 35.4C12.2 33.1 15.8 32.3 18.7 33.5C21.5 31.4 26.2 31.1 29.5 32.8C32.7 31.4 36.8 32 39.2 34.3C42.3 34.2 44.8 36.6 44.3 39.6C45.3 42.1 43.4 45.1 40.3 45.4C38.6 47.4 35.3 47.8 32.9 46.4C30.1 47.9 25.8 47.8 23 46.1C19.8 47.9 15.5 47.8 12.6 46C9.2 46.5 5.9 44.1 6.4 40.8Z"
        fill={`url(#${furGradId})`}
        stroke="#cbd5e1"
        strokeWidth="1.05"
      />
      <path
        d="M11.6 38.1C15.8 35.8 21.8 34.7 28.4 35.1C33.1 35.4 37.3 36.5 40.6 38.1"
        stroke="#ffffff"
        strokeWidth="1.9"
        strokeLinecap="round"
        opacity="0.92"
      />
    </svg>
  );
}

export function NoelSnowCap({ className }: NoelOrnamentProps) {
  const seasonal = useActiveSeasonal();
  if (seasonal === "default") return null;

  if (seasonal === "tet") {
    return (
      <svg
        aria-hidden="true"
        data-tet-ornament="tet-garland"
        viewBox="0 0 400 18"
        preserveAspectRatio="none"
        fill="none"
        className={cn(
          "pointer-events-none select-none h-[12px] w-full",
          className
        )}
      >
        <rect x="0" y="0" width="400" height="4" fill="#c41e2e" opacity="0.9" />
        <path
          d="M0 4Q25 14 50 4T100 4T150 4T200 4T250 4T300 4T350 4T400 4"
          stroke="#d4941e"
          strokeWidth="1.8"
          fill="none"
        />
        <g fill="#f5c451">
          <circle cx="25" cy="9" r="2.2" />
          <circle cx="75" cy="9" r="2.2" />
          <circle cx="125" cy="9" r="2.2" />
          <circle cx="175" cy="9" r="2.2" />
          <circle cx="225" cy="9" r="2.2" />
          <circle cx="275" cy="9" r="2.2" />
          <circle cx="325" cy="9" r="2.2" />
          <circle cx="375" cy="9" r="2.2" />
        </g>
        <g fill="#f472b6" opacity="0.85">
          <circle cx="50" cy="6.2" r="1.5" />
          <circle cx="150" cy="6.2" r="1.5" />
          <circle cx="250" cy="6.2" r="1.5" />
          <circle cx="350" cy="6.2" r="1.5" />
        </g>
      </svg>
    );
  }

  return (
    <svg
      aria-hidden="true"
      data-noel-ornament="snow-cap"
      viewBox="0 0 400 22"
      preserveAspectRatio="none"
      fill="none"
      className={cn(
        "pointer-events-none select-none h-[14px] w-full",
        className
      )}
    >
      <path
        d="M0 0H400V8C388 8 383 14 372 13C360 12 355 6 342 8C329 10 326 17 312 15C298 13 292 6 278 8C264 10 258 18 242 16C226 14 222 7 206 8C190 9 183 18 168 15C153 12 146 6 132 8C118 10 112 16 96 14C80 12 73 7 58 9C43 11 36 16 22 14C10 12 6 8 0 8V0Z"
        fill="rgba(241, 248, 255, 0.92)"
        className="dark:fill-[#e2f2ff]/85"
      />
      <path
        d="M0 8C6 8 10 12 22 14C36 16 43 11 58 9C73 7 80 12 96 14C112 16 118 10 132 8C146 6 153 12 168 15C183 18 190 9 206 8C222 7 226 14 242 16C258 18 264 10 278 8C292 6 298 13 312 15C326 17 329 10 342 8C355 6 360 12 372 13C383 14 388 8 400 8"
        stroke="rgba(165, 205, 232, 0.65)"
        strokeWidth="1.2"
        className="dark:stroke-sky-200/45"
      />
    </svg>
  );
}

export function NoelWreath({ className }: NoelOrnamentProps) {
  const seasonal = useActiveSeasonal();
  if (seasonal === "default") return null;

  if (seasonal === "tet") {
    return (
      <svg
        aria-hidden="true"
        data-tet-ornament="lantern"
        viewBox="0 0 36 46"
        fill="none"
        className={cn(
          "pointer-events-none select-none drop-shadow-xs",
          className
        )}
      >
        {/* Hanging cord */}
        <path d="M18 1V6" stroke="#d4941e" strokeWidth="1.8" strokeLinecap="round" />
        {/* Top cap */}
        <rect x="12.5" y="6" width="11" height="3.2" rx="1.2" fill="#d4941e" />
        {/* Lantern body */}
        <ellipse cx="18" cy="20" rx="11.5" ry="11" fill="#c41e2e" />
        <ellipse cx="18" cy="20" rx="6.5" ry="10.8" stroke="#f5c451" strokeWidth="1.15" opacity="0.6" />
        <path d="M6.8 20H29.2" stroke="#991b1b" strokeWidth="0.9" opacity="0.35" />
        {/* Gold diamond seal */}
        <rect
          x="14.6"
          y="16.6"
          width="6.8"
          height="6.8"
          rx="0.8"
          transform="rotate(45 18 20)"
          fill="#f5c451"
        />
        <circle cx="18" cy="20" r="1.4" fill="#c41e2e" />
        {/* Bottom cap & gold tassel */}
        <rect x="13" y="30.2" width="10" height="3" rx="1" fill="#d4941e" />
        <path
          d="M18 33.2V43M15.5 33.2L14 41.5M20.5 33.2L22 41.5"
          stroke="#f59e0b"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <circle cx="18" cy="34.5" r="1.6" fill="#c41e2e" />
      </svg>
    );
  }

  return (
    <svg
      aria-hidden="true"
      data-noel-ornament="wreath"
      viewBox="0 0 40 40"
      fill="none"
      className={cn(
        "pointer-events-none select-none drop-shadow-xs",
        className
      )}
    >
      <circle cx="20" cy="20" r="12" stroke="#166534" strokeWidth="6.5" />
      <circle
        cx="20"
        cy="20"
        r="12"
        stroke="#22864a"
        strokeWidth="3"
        strokeDasharray="4 4"
        strokeLinecap="round"
      />
      <path d="M13 10.5L20 13L27 10.5L24.5 6L20 9.5L15.5 6L13 10.5Z" fill="#c81e3a" />
      <path d="M18.5 11.5L15 16.5M21.5 11.5L25 16.5" stroke="#a41634" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="11" cy="20" r="1.8" fill="#d92646" />
      <circle cx="29" cy="19" r="1.8" fill="#eab308" />
      <circle cx="20" cy="31.5" r="1.8" fill="#d92646" />
      <circle cx="14" cy="28" r="1.4" fill="#eab308" />
      <circle cx="26" cy="27.5" r="1.4" fill="#d92646" />
    </svg>
  );
}

export function NoelStocking({ className }: NoelOrnamentProps) {
  const seasonal = useActiveSeasonal();
  if (seasonal === "default") return null;

  if (seasonal === "tet") {
    return (
      <svg
        aria-hidden="true"
        data-tet-ornament="lucky-envelope"
        viewBox="0 0 36 42"
        fill="none"
        className={cn(
          "pointer-events-none select-none drop-shadow-xs",
          className
        )}
      >
        <rect
          x="6"
          y="4"
          width="24"
          height="34"
          rx="4"
          fill="#c41e2e"
          stroke="#f5c451"
          strokeWidth="1.4"
        />
        {/* Envelope flap */}
        <path
          d="M6 10L18 19L30 10"
          stroke="#f5c451"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Gold coin seal */}
        <circle cx="18" cy="19" r="5" fill="#f5c451" stroke="#b45309" strokeWidth="0.9" />
        <rect x="16.2" y="17.2" width="3.6" height="3.6" rx="0.5" fill="#c41e2e" />
        {/* Corner accents */}
        <path d="M9.5 32.5L13 32.5M23 32.5L26.5 32.5" stroke="#f5c451" strokeWidth="1.3" strokeLinecap="round" opacity="0.8" />
      </svg>
    );
  }

  return (
    <svg
      aria-hidden="true"
      data-noel-ornament="stocking"
      viewBox="0 0 36 42"
      fill="none"
      className={cn(
        "pointer-events-none select-none drop-shadow-xs",
        className
      )}
    >
      <path d="M13 6C13 3.5 15.5 2 18 2" stroke="#166534" strokeWidth="2" strokeLinecap="round" />
      <path
        d="M14 11H27V27C27 31 24 34 20 36L13 39C9.5 40.5 6 38.5 6 35C6 31.8 8.2 29.8 11 28.6L14 27.3V11Z"
        fill="#c81e3a"
      />
      <path
        d="M14 27.3L11 28.6C8.2 29.8 6 31.8 6 35C6 37 7.1 38.5 8.8 39.2L14 27.3Z"
        fill="#fffaf5"
        opacity="0.28"
      />
      <path
        d="M20 36C23.5 34.4 26 31.8 26.8 28.5L22.5 28.5C21.8 30.8 20.5 32.8 18.8 34L20 36Z"
        fill="#fffaf5"
        opacity="0.2"
      />
      <rect x="11.5" y="7" width="18" height="7" rx="3.2" fill="#fffaf5" stroke="#e2d9d0" strokeWidth="1" />
      <circle cx="22.5" cy="21" r="1.5" fill="#fde68a" opacity="0.9" />
      <circle cx="18" cy="25" r="1.2" fill="#fde68a" opacity="0.75" />
    </svg>
  );
}

export function NoelMiniTree({ className }: NoelOrnamentProps) {
  const seasonal = useActiveSeasonal();
  if (seasonal === "default") return null;

  if (seasonal === "tet") {
    return (
      <svg
        aria-hidden="true"
        data-tet-ornament="blossom-pot"
        viewBox="0 0 38 44"
        fill="none"
        className={cn(
          "pointer-events-none select-none drop-shadow-xs",
          className
        )}
      >
        {/* Branches */}
        <path
          d="M19 30C18 22 14 16 8 11M19 25C22 18 26 12 31 8M18 19C16 12 18 7 21 4"
          stroke="#6b3e26"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        {/* Hoa đào & Hoa mai */}
        <circle cx="9.5" cy="11.5" r="4" fill="#f472b6" />
        <circle cx="9.5" cy="11.5" r="1.4" fill="#f59e0b" />
        <circle cx="21" cy="5.5" r="4.1" fill="#f59e0b" />
        <circle cx="21" cy="5.5" r="1.4" fill="#b45309" />
        <circle cx="29.5" cy="10" r="3.8" fill="#f472b6" />
        <circle cx="29.5" cy="10" r="1.3" fill="#f59e0b" />
        <circle cx="15" cy="17.5" r="3.3" fill="#f59e0b" />
        <circle cx="15" cy="17.5" r="1.1" fill="#b45309" />
        <circle cx="25" cy="17.5" r="3.1" fill="#fb7185" />
        <circle cx="25" cy="17.5" r="1" fill="#fde68a" />
        {/* Ceramic festive vase */}
        <path
          d="M13 29H25L27 38C27 40 24.5 41 19 41C13.5 41 11 40 11 38L13 29Z"
          fill="#c41e2e"
          stroke="#f5c451"
          strokeWidth="1.2"
        />
        <rect x="11.5" y="27.5" width="15" height="3" rx="1.5" fill="#d4941e" />
        <circle cx="19" cy="35" r="2.2" fill="#f5c451" />
      </svg>
    );
  }

  return (
    <svg
      aria-hidden="true"
      data-noel-ornament="mini-tree"
      viewBox="0 0 36 42"
      fill="none"
      className={cn(
        "pointer-events-none select-none drop-shadow-xs",
        className
      )}
    >
      <rect x="15" y="34" width="6" height="6" rx="1.2" fill="#7c4a2d" />
      <path d="M18 14L4 34H32L18 14Z" fill="#14532d" />
      <path d="M18 9L7 25.5H29L18 9Z" fill="#166534" />
      <path d="M18 5.5L10.5 17.5H25.5L18 5.5Z" fill="#1d7d42" />
      <path
        d="M18 1.5L19.1 4.1L22 4.3L19.8 6.1L20.5 8.9L18 7.3L15.5 8.9L16.2 6.1L14 4.3L16.9 4.1L18 1.5Z"
        fill="#facc15"
      />
      <circle cx="15" cy="20" r="1.6" fill="#ef4444" />
      <circle cx="21.5" cy="24" r="1.5" fill="#fde047" />
      <circle cx="13" cy="29.5" r="1.6" fill="#fde047" />
      <circle cx="23.5" cy="30.5" r="1.6" fill="#ef4444" />
      <circle cx="18" cy="28" r="1.3" fill="#fffaf5" />
    </svg>
  );
}
