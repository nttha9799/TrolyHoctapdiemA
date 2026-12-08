import type {
  ChapterStatus,
  ClarifyPriority,
  ClarifyStatus,
  CourseCategory,
  ExceptionType,
  MilestoneType,
  SessionType,
  WeekParity,
} from "@/types/database";

export const COURSE_CATEGORIES_ORDER: CourseCategory[] = [
  "general",
  "foundation",
  "major",
  "elective",
  "other",
];

export const COURSE_EMOJI_PRESETS = [
  // Y khoa / Điều dưỡng (16)
  "🩺",
  "💉",
  "💊",
  "🫀",
  "🫁",
  "🧠",
  "🦴",
  "🧬",
  "🧪",
  "🔬",
  "🩹",
  "🏥",
  "🚑",
  "🩻",
  "🩸",
  "🦠",
  // Học thuật / Khoa học (12)
  "📚",
  "📖",
  "📝",
  "📐",
  "📊",
  "💻",
  "🧮",
  "⚗️",
  "🔭",
  "🌿",
  "⚖️",
  "🌐",
  // Kỹ năng / Chung (22)
  "🎯",
  "💡",
  "📋",
  "📌",
  "🗂️",
  "⏱️",
  "🎓",
  "🏆",
  "🌟",
  "🔥",
  "✏️",
  "🎨",
  "🧩",
  "🎧",
  "🗣️",
  "🤝",
  "🛡️",
  "❤️",
  "🫶",
  "✨",
  "📓",
  "🔎",
] as const;

export const MEETING_PLATFORM_PRESETS = [
  "Google Meet",
  "Zoom",
  "Microsoft Teams",
  "Khác",
] as const;

export const TARGET_GRADE_PRESETS = ["A+", "A", "B+", "B", "C+", "C"] as const;

export const SESSION_TYPE_LABELS: Record<SessionType, string> = {
  lecture: "Lý thuyết",
  lab: "Thực hành (Tiền lâm sàng)",
  seminar: "Đi lâm sàng (Bệnh viện)",
};

export const SESSION_TYPE_BADGE_CLASS: Record<SessionType, string> = {
  lecture:
    "border-pink-200 bg-pink-50 text-pink-800 dark:border-pink-800/80 dark:bg-pink-950/60 dark:text-pink-200",
  lab: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-200",
  seminar:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-200",
};

export const MILESTONE_TYPE_LABELS: Record<MilestoneType, string> = {
  theory_exam: "Thi lý thuyết",
  practical_exam: "Thi thực hành",
  clinical_rotation: "Đi lâm sàng / Trực viện",
  assignment_deadline: "Nộp bệnh án / Bài tập",
};

export const MILESTONE_TYPE_BADGE_CLASS: Record<MilestoneType, string> = {
  theory_exam:
    "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/80 dark:bg-rose-950/60 dark:text-rose-200",
  practical_exam:
    "border-purple-200 bg-purple-50 text-purple-800 dark:border-purple-800/80 dark:bg-purple-950/60 dark:text-purple-200",
  clinical_rotation:
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-200",
  assignment_deadline:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-200",
};

export const WEEK_PARITY_LABELS: Record<WeekParity, string> = {
  all: "Mọi tuần",
  odd: "Tuần lẻ",
  even: "Tuần chẵn",
};

export const EXCEPTION_TYPE_LABELS: Record<ExceptionType, string> = {
  cancelled: "Nghỉ học",
  room_changed: "Đổi phòng",
  rescheduled: "Học bù",
  switched_online: "Chuyển học Online",
};

export const DAY_OF_WEEK_LABELS: Record<1 | 2 | 3 | 4 | 5 | 6 | 7, string> = {
  1: "Thứ 2",
  2: "Thứ 3",
  3: "Thứ 4",
  4: "Thứ 5",
  5: "Thứ 6",
  6: "Thứ 7",
  7: "Chủ nhật",
};

export const DAY_OF_WEEK_SHORT: Record<1 | 2 | 3 | 4 | 5 | 6 | 7, string> = {
  1: "T2",
  2: "T3",
  3: "T4",
  4: "T5",
  5: "T6",
  6: "T7",
  7: "CN",
};

export const CHAPTER_STATUS_LABELS: Record<ChapterStatus, string> = {
  not_started: "Chưa học",
  in_progress: "Đang học",
  completed: "Đã học xong",
};

export const CLARIFY_PRIORITY_LABELS: Record<ClarifyPriority, string> = {
  urgent: "Gấp",
  normal: "Bình thường",
};

export const CLARIFY_STATUS_LABELS: Record<ClarifyStatus, string> = {
  open: "Đang mở",
  in_progress: "Đang xử lý",
  resolved: "Đã giải quyết",
};

/**
 * Format "HH:MM:SS" or "HH:MM" into "HH:MM".
 */
export function formatTimeShort(timeStr?: string | null): string {
  if (!timeStr) return "--:--";
  return timeStr.slice(0, 5);
}

/**
 * Normalize "HH:MM" into "HH:MM:00" for DB storage.
 */
export function normalizeTimeForDb(timeStr: string): string {
  if (!timeStr) return "07:00:00";
  return timeStr.length === 5 ? `${timeStr}:00` : timeStr;
}

/**
 * Format "YYYY-MM-DD" into "DD/MM/YYYY" without timezone drift.
 */
export function formatDateVnNumeric(dateStr?: string | null): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

/**
 * Format "YYYY-MM-DD" into "DD/MM" without timezone drift.
 */
export function formatDateVnDayMonth(dateStr?: string | null): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}`;
}
