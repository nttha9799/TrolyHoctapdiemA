import {
  addDaysVn,
  expandClassesForDate,
  getCurrentVnTimeInfo,
  getVnDateString,
} from "@/lib/timetable";
import type {
  ClassSchedule,
  Course,
  CourseMilestone,
  MilestoneType,
  ScheduleException,
  Semester,
} from "@/types/database";

export const DEFAULT_REMINDER_OFFSETS_MINUTES = [1440] as const;
export const MAX_REMINDER_OFFSETS = 3;
export const MIN_REMINDER_OFFSET_MINUTES = 5;
export const MAX_REMINDER_OFFSET_MINUTES = 43200; // 30 days
export const REMINDER_TRIGGER_WINDOW_MINUTES = 15;

export type CustomReminderUnit = "minutes" | "hours" | "days";

export const REMINDER_OFFSET_PRESETS: ReadonlyArray<{
  minutes: number;
  label: string;
}> = [
  { minutes: 15, label: "15 phút" },
  { minutes: 30, label: "30 phút" },
  { minutes: 60, label: "1 giờ" },
  { minutes: 1440, label: "1 ngày" },
  { minutes: 4320, label: "3 ngày" },
];

export interface ReminderNotificationCandidate {
  dispatchKey: string;
  eventType: "class" | "milestone";
  scheduledForIso: string;
  title: string;
  body: string;
  url: string;
  tag: string;
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

const MILESTONE_TYPE_BADGE: Record<MilestoneType, string> = {
  theory_exam: "Lịch thi",
  practical_exam: "Thi thực hành",
  clinical_rotation: "Đi lâm sàng",
  assignment_deadline: "Deadline",
};

/**
 * Sanitizes a user's reminder offset array: integers in [5, 43200], deduplicated,
 * sorted descending, and capped at 3 entries.
 */
export function normalizeReminderOffsets(
  input: unknown,
  fallback: readonly number[] = DEFAULT_REMINDER_OFFSETS_MINUTES
): number[] {
  if (!Array.isArray(input)) {
    return [...fallback];
  }

  const seen = new Set<number>();
  for (const item of input) {
    if (typeof item !== "number" || !Number.isFinite(item)) continue;
    const rounded = Math.round(item);
    if (
      rounded < MIN_REMINDER_OFFSET_MINUTES ||
      rounded > MAX_REMINDER_OFFSET_MINUTES
    ) {
      continue;
    }
    seen.add(rounded);
  }

  if (seen.size === 0) {
    return [...fallback];
  }

  return Array.from(seen)
    .sort((a, b) => b - a)
    .slice(0, MAX_REMINDER_OFFSETS);
}

/**
 * Converts a user-entered custom amount and unit into minutes within [5, 43200].
 * Returns `null` when out of bounds or invalid.
 */
export function convertCustomReminderToMinutes(
  amount: number,
  unit: CustomReminderUnit
): number | null {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  const multiplier = unit === "days" ? 1440 : unit === "hours" ? 60 : 1;
  const minutes = Math.round(amount * multiplier);
  if (
    minutes < MIN_REMINDER_OFFSET_MINUTES ||
    minutes > MAX_REMINDER_OFFSET_MINUTES
  ) {
    return null;
  }
  return minutes;
}

/**
 * Formats an offset in minutes into a concise Vietnamese label (e.g. "30 phút", "1 giờ", "1 ngày").
 */
export function formatReminderOffsetLabel(minutes: number): string {
  const safe = Math.max(1, Math.round(minutes));
  const days = Math.floor(safe / 1440);
  const remAfterDays = safe % 1440;
  const hours = Math.floor(remAfterDays / 60);
  const mins = remAfterDays % 60;

  if (days > 0 && remAfterDays === 0) {
    return `${days} ngày`;
  }
  if (days > 0 && mins === 0) {
    return `${days} ngày ${hours} giờ`;
  }
  if (days === 0 && hours > 0 && mins === 0) {
    return `${hours} giờ`;
  }
  if (days === 0 && hours > 0) {
    return `${hours} giờ ${mins} phút`;
  }
  return `${safe} phút`;
}

/**
 * Parses a YYYY-MM-DD calendar date and HH:MM(:SS) wall-clock time in Asia/Ho_Chi_Minh (UTC+7).
 */
export function vnDateTimeToUtcDate(vnDate: string, hhmm: string): Date | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(vnDate.trim());
  const timeMatch = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(hhmm.trim());
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const second = timeMatch[3] ? Number(timeMatch[3]) : 0;

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return null;
  }

  const utcMs =
    Date.UTC(year, month - 1, day, hour, minute, second) - VN_OFFSET_MS;
  const parsed = new Date(utcMs);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function collectCandidateVnDates(
  nowMs: number,
  offsets: number[],
  windowMs: number
): string[] {
  const dateSet = new Set<string>();
  for (const offset of offsets) {
    const startTarget = new Date(nowMs + offset * 60_000 - windowMs);
    const endTarget = new Date(nowMs + offset * 60_000);
    const startVn = getVnDateString(0, startTarget);
    const endVn = getVnDateString(0, endTarget);

    let cursor = startVn;
    for (let step = 0; step < 3; step += 1) {
      dateSet.add(cursor);
      if (cursor >= endVn) break;
      cursor = addDaysVn(cursor, 1);
    }
  }
  return Array.from(dateSet).sort();
}

function formatDayMonthVn(vnDate: string): string {
  const [, mm, dd] = vnDate.split("-");
  return `${dd}/${mm}`;
}

/**
 * Computes Web Push notification candidates for upcoming non-cancelled class sessions
 * whose reminder trigger timestamp (`start - offset`) falls inside `[now - window, now]`.
 */
export function buildUpcomingClassReminderCandidates(params: {
  now: Date;
  activeSemester: Semester | null;
  schedules: ClassSchedule[];
  exceptions: ScheduleException[];
  courseMap: Map<string, Course>;
  offsetsMinutes: number[];
  windowMinutes?: number;
}): ReminderNotificationCandidate[] {
  const {
    now,
    activeSemester,
    schedules,
    exceptions,
    courseMap,
    offsetsMinutes,
    windowMinutes = REMINDER_TRIGGER_WINDOW_MINUTES,
  } = params;

  const offsets = normalizeReminderOffsets(offsetsMinutes);
  const nowMs = now.getTime();
  const windowMs = Math.max(1, windowMinutes) * 60_000;
  const todayVn = getVnDateString(0, now);
  const tomorrowVn = getVnDateString(1, now);
  const vnDates = collectCandidateVnDates(nowMs, offsets, windowMs);

  const candidates: ReminderNotificationCandidate[] = [];

  for (const vnDate of vnDates) {
    const daySessions = expandClassesForDate(
      vnDate,
      activeSemester,
      schedules,
      exceptions,
      courseMap
    ).filter((cls) => !cls.isCancelled);

    for (const cls of daySessions) {
      const startHHMM = cls.effectiveStartTime.slice(0, 5);
      const endHHMM = cls.effectiveEndTime.slice(0, 5);
      const eventStart = vnDateTimeToUtcDate(vnDate, startHHMM);
      if (!eventStart) continue;

      const eventStartMs = eventStart.getTime();
      if (nowMs >= eventStartMs) continue;

      for (const offset of offsets) {
        const triggerAtMs = eventStartMs - offset * 60_000;
        if (nowMs < triggerAtMs || nowMs >= triggerAtMs + windowMs) {
          continue;
        }

        const timingLabel =
          offset < 180
            ? `Sau ${formatReminderOffsetLabel(offset)}`
            : vnDate === tomorrowVn
              ? `Ngày mai ${startHHMM}`
              : vnDate === todayVn
                ? `Hôm nay ${startHHMM}`
                : `${formatDayMonthVn(vnDate)} lúc ${startHHMM}`;

        const locationPart =
          cls.effectiveDeliveryMode === "online"
            ? cls.effectiveMeetingPlatform?.trim()
              ? `Online · ${cls.effectiveMeetingPlatform.trim()}`
              : "Online · Trực tuyến"
            : cls.effectiveRoom?.trim()
              ? `Phòng ${cls.effectiveRoom.trim()}`
              : "Tại lớp";

        const isRescheduled =
          cls.exception?.exception_type === "rescheduled" ||
          Boolean(cls.exception?.new_date || cls.exception?.new_start_time);
        const rescheduledSuffix = isRescheduled ? " (Lịch đổi)" : "";

        const dispatchKey = `class:${cls.schedule.id}:${vnDate}:${startHHMM}:${offset}`;
        candidates.push({
          dispatchKey,
          eventType: "class",
          scheduledForIso: eventStart.toISOString(),
          title: `📚 ${cls.course.name} · ${timingLabel}`,
          body: `${startHHMM}–${endHHMM} · ${locationPart}${rescheduledSuffix}`,
          url: "/timetable",
          tag: `tha-${dispatchKey}`,
        });
      }
    }
  }

  return candidates;
}

/**
 * Computes Web Push notification candidates for incomplete course milestones
 * (exams, clinical rotations, assignments, presentations).
 */
export function buildUpcomingMilestoneReminderCandidates(params: {
  now: Date;
  milestones: CourseMilestone[];
  courseMap: Map<string, Course>;
  offsetsMinutes: number[];
  windowMinutes?: number;
}): ReminderNotificationCandidate[] {
  const {
    now,
    milestones,
    courseMap,
    offsetsMinutes,
    windowMinutes = REMINDER_TRIGGER_WINDOW_MINUTES,
  } = params;

  const offsets = normalizeReminderOffsets(offsetsMinutes);
  const nowMs = now.getTime();
  const windowMs = Math.max(1, windowMinutes) * 60_000;
  const candidates: ReminderNotificationCandidate[] = [];

  for (const milestone of milestones) {
    if (milestone.is_done) continue;
    const course = courseMap.get(milestone.course_id);
    if (course?.archived_at) continue;
    const eventStart = new Date(milestone.due_at);
    const eventStartMs = eventStart.getTime();
    if (Number.isNaN(eventStartMs) || nowMs >= eventStartMs) continue;

    const vnTime = getCurrentVnTimeInfo(eventStart);
    const courseName = course?.name ?? "Môn học";
    const typeLabel = MILESTONE_TYPE_BADGE[milestone.milestone_type] ?? "Lịch thi";
    const locationSuffix = milestone.location?.trim()
      ? ` · ${milestone.location.trim()}`
      : "";

    for (const offset of offsets) {
      const triggerAtMs = eventStartMs - offset * 60_000;
      if (nowMs < triggerAtMs || nowMs >= triggerAtMs + windowMs) {
        continue;
      }

      const dispatchKey = `milestone:${milestone.id}:${eventStart.toISOString()}:${offset}`;
      candidates.push({
        dispatchKey,
        eventType: "milestone",
        scheduledForIso: eventStart.toISOString(),
        title: `📝 [${typeLabel}] ${milestone.title}`,
        body: `${courseName} · ${vnTime.timeLabel} ngày ${formatDayMonthVn(vnTime.dateStr)}${locationSuffix}`,
        url: `/courses/${milestone.course_id}`,
        tag: `tha-${dispatchKey}`,
      });
    }
  }

  return candidates;
}
