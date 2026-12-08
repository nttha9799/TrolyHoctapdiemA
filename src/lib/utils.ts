import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Merge Tailwind CSS class names safely without style conflicts.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export type CourseColorToken =
  | "lavender"
  | "mint"
  | "peach"
  | "sky"
  | "rose"
  | "butter"
  | "sage"
  | "slate";

export interface CourseColorTokenConfig {
  label: string;
  bg: string;
  text: string;
  border: string;
  badge: string;
  dot: string;
}

/**
 * 8 SRS pastel course color tokens tuned for the Soft Blossom Rose palette
 * with WCAG AA contrast in both Light and Dark modes.
 */
export const COURSE_COLOR_TOKENS: Record<CourseColorToken, CourseColorTokenConfig> = {
  lavender: {
    label: "Tím hoa cà",
    bg: "bg-[#F3E8FF] dark:bg-purple-900/35",
    text: "text-[#6B21A8] dark:text-purple-100",
    border: "border-[#E9D5FF] dark:border-purple-700/75",
    badge:
      "bg-[#F3E8FF] text-[#6B21A8] border-[#E9D5FF] dark:bg-purple-900/45 dark:text-purple-100 dark:border-purple-700/80",
    dot: "bg-[#7E22CE] dark:bg-purple-300",
  },
  mint: {
    label: "Xanh ngọc dịu",
    bg: "bg-[#D5F5EB] dark:bg-emerald-900/35",
    text: "text-[#065F46] dark:text-emerald-100",
    border: "border-[#A7EBD6] dark:border-emerald-700/75",
    badge:
      "bg-[#D5F5EB] text-[#065F46] border-[#A7EBD6] dark:bg-emerald-900/45 dark:text-emerald-100 dark:border-emerald-700/80",
    dot: "bg-[#047857] dark:bg-emerald-300",
  },
  peach: {
    label: "Hồng đào ấm",
    bg: "bg-[#FFE8DC] dark:bg-orange-900/35",
    text: "text-[#9A3412] dark:text-orange-100",
    border: "border-[#FCD2BD] dark:border-orange-700/75",
    badge:
      "bg-[#FFE8DC] text-[#9A3412] border-[#FCD2BD] dark:bg-orange-900/45 dark:text-orange-100 dark:border-orange-700/80",
    dot: "bg-[#C2410C] dark:bg-orange-300",
  },
  sky: {
    label: "Xanh da trời",
    bg: "bg-[#E2F1FF] dark:bg-sky-900/35",
    text: "text-[#075985] dark:text-sky-100",
    border: "border-[#BDDFFF] dark:border-sky-700/75",
    badge:
      "bg-[#E2F1FF] text-[#075985] border-[#BDDFFF] dark:bg-sky-900/45 dark:text-sky-100 dark:border-sky-700/80",
    dot: "bg-[#0369A1] dark:bg-sky-300",
  },
  rose: {
    label: "Hồng hoa đào",
    bg: "bg-[#FDE2EC] dark:bg-rose-900/35",
    text: "text-[#9D174D] dark:text-rose-100",
    border: "border-[#FBC5D8] dark:border-rose-700/75",
    badge:
      "bg-[#FDE2EC] text-[#9D174D] border-[#FBC5D8] dark:bg-rose-900/45 dark:text-rose-100 dark:border-rose-700/80",
    dot: "bg-[#BE3463] dark:bg-rose-300",
  },
  butter: {
    label: "Vàng kem ấm",
    bg: "bg-[#FEF2D6] dark:bg-amber-900/35",
    text: "text-[#854D0E] dark:text-amber-100",
    border: "border-[#FDE2A6] dark:border-amber-700/75",
    badge:
      "bg-[#FEF2D6] text-[#854D0E] border-[#FDE2A6] dark:bg-amber-900/45 dark:text-amber-100 dark:border-amber-700/80",
    dot: "bg-[#B45309] dark:bg-amber-300",
  },
  sage: {
    label: "Xanh lá non",
    bg: "bg-[#EAF7DC] dark:bg-lime-900/35",
    text: "text-[#3F6212] dark:text-lime-100",
    border: "border-[#CFEBB0] dark:border-lime-700/75",
    badge:
      "bg-[#EAF7DC] text-[#3F6212] border-[#CFEBB0] dark:bg-lime-900/45 dark:text-lime-100 dark:border-lime-700/80",
    dot: "bg-[#4D7C0F] dark:bg-lime-300",
  },
  slate: {
    label: "Xám đá dịu",
    bg: "bg-[#F5EFEF] dark:bg-slate-800/75",
    text: "text-[#4A3B40] dark:text-slate-100",
    border: "border-[#E3D3D8] dark:border-slate-600/85",
    badge:
      "bg-[#F5EFEF] text-[#4A3B40] border-[#E3D3D8] dark:bg-slate-800/85 dark:text-slate-100 dark:border-slate-600/85",
    dot: "bg-[#6E525E] dark:bg-slate-300",
  },
};

/**
 * Safely resolve a course color token with `rose` as fallback.
 */
export function getCourseColorToken(token?: string | null): CourseColorTokenConfig {
  if (token && token in COURSE_COLOR_TOKENS) {
    return COURSE_COLOR_TOKENS[token as CourseColorToken];
  }
  return COURSE_COLOR_TOKENS.rose;
}

export type CourseCategory = "general" | "foundation" | "major" | "elective" | "other";

export const COURSE_CATEGORY_LABELS: Record<CourseCategory, string> = {
  general: "Đại cương",
  foundation: "Cơ sở ngành",
  major: "Chuyên ngành",
  elective: "Tự chọn",
  other: "Kỹ năng/Khác",
};

/**
 * Format byte sizes into human-readable MB/KB labels.
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Format a date in Vietnam timezone (UTC+7 / Asia/Ho_Chi_Minh).
 */
export function formatVietnamDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

/**
 * Get the current hour in Vietnam timezone (0-23).
 */
export function getVietnamHour(date: Date = new Date()): number {
  const hourStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    hour12: false,
  }).format(date);
  return Number.parseInt(hourStr, 10) || 0;
}
