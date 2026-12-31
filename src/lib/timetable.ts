import type {
  Chapter,
  ClarifyItem,
  ClassSchedule,
  Course,
  CourseMilestone,
  DeliveryMode,
  PrepChecklistItem,
  ScheduleException,
  Semester,
  SessionType,
  StudyDocument,
} from "@/types/database";

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;

export interface DashboardScheduleItem {
  schedule: ClassSchedule;
  course: Course;
  exception: ScheduleException | null;
  effectiveRoom: string | null;
  effectiveStartTime: string;
  effectiveEndTime: string;
  isCancelled: boolean;
  effectiveDeliveryMode: DeliveryMode;
  effectiveMeetingUrl: string | null;
  effectiveMeetingPlatform: string | null;
}

export interface CurrentVnTimeInfo {
  dateStr: string;
  hours: number;
  minutes: number;
  totalMinutes: number;
  timeLabel: string;
}

export interface CurrentAndNextSession {
  currentSession: DashboardScheduleItem | null;
  nextSession: DashboardScheduleItem | null;
  minutesUntilNext: number | null;
}

export interface TimetableWeekDay {
  date: string;
  dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  weekNumber: number | null;
  items: DashboardScheduleItem[];
}

function parseVnDateToUtcMs(dateStr: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date string: "${dateStr}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date: "${dateStr}"`);
  }
  return ms;
}

function formatUtcDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns a YYYY-MM-DD string in Asia/Ho_Chi_Minh (UTC+7) shifted by `offsetDays`.
 */
export function getVnDateString(offsetDays = 0, now = new Date()): string {
  const vnTime = new Date(now.getTime() + VN_OFFSET_MS + offsetDays * DAY_MS);
  return formatUtcDate(vnTime);
}

/**
 * Extracts YYYY-MM-DD date and HH:MM time in Asia/Ho_Chi_Minh (UTC+7) from an ISO timestamp.
 */
export function getVnDateAndTimeFromIso(
  isoStr?: string | null
): { date: string; time: string } | null {
  if (!isoStr) return null;
  const parsed = new Date(isoStr);
  if (Number.isNaN(parsed.getTime())) return null;
  const vnTime = new Date(parsed.getTime() + VN_OFFSET_MS);
  const hours = String(vnTime.getUTCHours()).padStart(2, "0");
  const minutes = String(vnTime.getUTCMinutes()).padStart(2, "0");
  return {
    date: formatUtcDate(vnTime),
    time: `${hours}:${minutes}`,
  };
}

/**
 * Returns ISO weekday 1 (Monday) .. 7 (Sunday) in Asia/Ho_Chi_Minh (UTC+7).
 */
export function getVnDayOfWeek(
  offsetDays = 0,
  now = new Date()
): 1 | 2 | 3 | 4 | 5 | 6 | 7 {
  const vnTime = new Date(now.getTime() + VN_OFFSET_MS + offsetDays * DAY_MS);
  const jsDay = vnTime.getUTCDay();
  return (jsDay === 0 ? 7 : jsDay) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

/**
 * Returns ISO weekday 1 (Monday) .. 7 (Sunday) for a YYYY-MM-DD date string.
 */
export function getVnDayOfWeekFromDate(
  dateStr: string
): 1 | 2 | 3 | 4 | 5 | 6 | 7 {
  const ms = parseVnDateToUtcMs(dateStr);
  const jsDay = new Date(ms).getUTCDay();
  return (jsDay === 0 ? 7 : jsDay) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

/**
 * Shifts a YYYY-MM-DD calendar date by `offsetDays` days.
 */
export function addDaysVn(dateStr: string, offsetDays: number): string {
  const ms = parseVnDateToUtcMs(dateStr);
  return formatUtcDate(new Date(ms + offsetDays * DAY_MS));
}

/**
 * Returns whole calendar day difference (`toVnDate - fromVnDate`) for YYYY-MM-DD strings.
 */
export function diffDaysVn(fromVnDate: string, toVnDate: string): number {
  const fromMs = parseVnDateToUtcMs(fromVnDate);
  const toMs = parseVnDateToUtcMs(toVnDate);
  return Math.round((toMs - fromMs) / DAY_MS);
}

/**
 * Returns 7 YYYY-MM-DD strings from Monday to Sunday of the week containing `anchorVnDate`.
 */
export function getWeekDates(anchorVnDate: string): string[] {
  const dow = getVnDayOfWeekFromDate(anchorVnDate);
  const monday = addDaysVn(anchorVnDate, -(dow - 1));
  return Array.from({ length: 7 }, (_, index) => addDaysVn(monday, index));
}

/**
 * Computes 1-based academic week number relative to `semesterStartDate`.
 * Dates before `semesterStartDate` yield 0 or negative integers.
 */
export function getAcademicWeekNumber(
  semesterStartDate: string,
  targetVnDate: string
): number {
  const startMs = parseVnDateToUtcMs(semesterStartDate);
  const targetMs = parseVnDateToUtcMs(targetVnDate);
  const diffDays = Math.floor((targetMs - startMs) / DAY_MS);
  return Math.floor(diffDays / 7) + 1;
}

/**
 * Returns "odd" for odd week numbers (1, 3, 5, ...) and "even" for even week numbers.
 */
export function getWeekParityLabel(weekNum: number): "odd" | "even" {
  return Math.abs(weekNum) % 2 === 1 ? "odd" : "even";
}

/**
 * Returns current VN date string, hour/minute, total minutes since midnight, and HH:MM label.
 */
export function getCurrentVnTimeInfo(now = new Date()): CurrentVnTimeInfo {
  const vnTime = new Date(now.getTime() + VN_OFFSET_MS);
  const dateStr = formatUtcDate(vnTime);
  const hours = vnTime.getUTCHours();
  const minutes = vnTime.getUTCMinutes();
  const totalMinutes = hours * 60 + minutes;
  const timeLabel = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  return {
    dateStr,
    hours,
    minutes,
    totalMinutes,
    timeLabel,
  };
}

/**
 * Finds the currently active session and the next upcoming non-cancelled session today.
 */
export function findCurrentAndNextSession(
  todayItems: DashboardScheduleItem[],
  nowTotalMinutes: number
): CurrentAndNextSession {
  const activeItems = todayItems
    .filter((item) => !item.isCancelled)
    .slice()
    .sort((a, b) => a.effectiveStartTime.localeCompare(b.effectiveStartTime));

  let currentSession: DashboardScheduleItem | null = null;
  let nextSession: DashboardScheduleItem | null = null;

  for (const item of activeItems) {
    const startMin = parseTimeToMinutes(item.effectiveStartTime);
    const endMin = parseTimeToMinutes(item.effectiveEndTime);

    if (!currentSession && startMin <= nowTotalMinutes && nowTotalMinutes < endMin) {
      currentSession = item;
      continue;
    }

    if (!nextSession && startMin > nowTotalMinutes) {
      nextSession = item;
    }
  }

  const minutesUntilNext = nextSession
    ? parseTimeToMinutes(nextSession.effectiveStartTime) - nowTotalMinutes
    : null;

  return {
    currentSession,
    nextSession,
    minutesUntilNext,
  };
}

function resolveEffectiveDelivery(
  schedule: ClassSchedule,
  exception: ScheduleException | null
): {
  effectiveDeliveryMode: DeliveryMode;
  effectiveMeetingUrl: string | null;
  effectiveMeetingPlatform: string | null;
} {
  const baseMode: DeliveryMode = schedule.delivery_mode ?? "offline";
  const baseUrl = schedule.meeting_url ?? null;
  const basePlatform = schedule.meeting_platform ?? null;

  if (!exception) {
    return {
      effectiveDeliveryMode: baseMode,
      effectiveMeetingUrl: baseUrl,
      effectiveMeetingPlatform: basePlatform,
    };
  }

  const effectiveDeliveryMode: DeliveryMode =
    exception.new_delivery_mode ??
    (exception.exception_type === "switched_online" ? "online" : baseMode);
  const effectiveMeetingUrl = exception.new_meeting_url ?? baseUrl;

  return {
    effectiveDeliveryMode,
    effectiveMeetingUrl,
    effectiveMeetingPlatform: basePlatform,
  };
}

function matchesRegularScheduleOnDate(
  schedule: ClassSchedule,
  targetDate: string,
  targetDow: 1 | 2 | 3 | 4 | 5 | 6 | 7,
  weekNum: number | null,
  parity: "odd" | "even" | null
): boolean {
  if (schedule.recurrence_type === "once") {
    return Boolean(schedule.start_date && schedule.start_date === targetDate);
  }

  const hasDateRecurrence = Boolean(
    schedule.start_date ||
      schedule.repeat_until ||
      (schedule.repeat_days && schedule.repeat_days.length > 0)
  );

  if (hasDateRecurrence) {
    if (schedule.start_date && targetDate < schedule.start_date) {
      return false;
    }
    if (schedule.repeat_until && targetDate > schedule.repeat_until) {
      return false;
    }
    const activeDays =
      schedule.repeat_days && schedule.repeat_days.length > 0
        ? schedule.repeat_days
        : [schedule.day_of_week];
    return activeDays.includes(targetDow);
  }

  // Legacy week-based fallback
  if (schedule.day_of_week !== targetDow) {
    return false;
  }

  if (weekNum !== null) {
    if (weekNum < schedule.start_week || weekNum > schedule.end_week) {
      return false;
    }
    if (schedule.week_parity !== "all" && parity !== schedule.week_parity) {
      return false;
    }
  }

  return true;
}

/**
 * Expands recurring credit-based class schedules and date-specific exceptions for a single VN date.
 */
export function expandClassesForDate(
  targetDate: string,
  activeSemester: Semester | null,
  schedules: ClassSchedule[],
  exceptions: ScheduleException[],
  courseMap: Map<string, Course>
): DashboardScheduleItem[] {
  const targetDow = getVnDayOfWeekFromDate(targetDate);
  const weekNum = activeSemester
    ? getAcademicWeekNumber(activeSemester.start_date, targetDate)
    : null;
  const parity = weekNum !== null ? getWeekParityLabel(weekNum) : null;

  const results: DashboardScheduleItem[] = [];
  const seenScheduleIds = new Set<string>();

  for (const schedule of schedules) {
    const course = courseMap.get(schedule.course_id);
    if (!course) continue;
    const archivedVnDate = course.archived_at
      ? getVnDateAndTimeFromIso(course.archived_at)?.date ?? null
      : null;
    if (archivedVnDate && targetDate >= archivedVnDate) {
      continue;
    }

    // 1. Incoming rescheduled session moved TO targetDate from another exception_date
    const incomingReschedule = exceptions.find(
      (ex) =>
        ex.schedule_id === schedule.id &&
        ex.exception_type === "rescheduled" &&
        ex.new_date === targetDate
    );

    if (incomingReschedule) {
      seenScheduleIds.add(schedule.id);
      const delivery = resolveEffectiveDelivery(schedule, incomingReschedule);
      results.push({
        schedule,
        course,
        exception: incomingReschedule,
        effectiveRoom: incomingReschedule.new_room ?? schedule.room,
        effectiveStartTime:
          incomingReschedule.new_start_time ?? schedule.start_time,
        effectiveEndTime: incomingReschedule.new_end_time ?? schedule.end_time,
        isCancelled: false,
        ...delivery,
      });
      continue;
    }

    // 2. Regular date-based, single-day, or legacy week-based occurrence check
    if (
      !matchesRegularScheduleOnDate(
        schedule,
        targetDate,
        targetDow,
        weekNum,
        parity
      )
    ) {
      continue;
    }

    const exceptionForDate =
      exceptions.find(
        (ex) =>
          ex.schedule_id === schedule.id && ex.exception_date === targetDate
      ) ?? null;

    // 3. Session rescheduled AWAY from targetDate to another date
    if (exceptionForDate?.exception_type === "rescheduled") {
      continue;
    }

    seenScheduleIds.add(schedule.id);
    const delivery = resolveEffectiveDelivery(schedule, exceptionForDate);
    results.push({
      schedule,
      course,
      exception: exceptionForDate,
      effectiveRoom:
        exceptionForDate?.exception_type === "room_changed"
          ? (exceptionForDate.new_room ?? schedule.room)
          : (exceptionForDate?.new_room ?? schedule.room),
      effectiveStartTime:
        exceptionForDate?.new_start_time ?? schedule.start_time,
      effectiveEndTime: exceptionForDate?.new_end_time ?? schedule.end_time,
      isCancelled: exceptionForDate?.exception_type === "cancelled",
      ...delivery,
    });
  }

  return results
    .filter((item, idx) =>
      seenScheduleIds.has(item.schedule.id)
        ? results.findIndex((r) => r.schedule.id === item.schedule.id) === idx
        : true
    )
    .sort((a, b) => a.effectiveStartTime.localeCompare(b.effectiveStartTime));
}

/**
 * Expands a 7-day Monday..Sunday week starting around `weekStartDate`.
 */
export function expandClassesForWeek(
  weekStartDate: string,
  activeSemester: Semester | null,
  schedules: ClassSchedule[],
  exceptions: ScheduleException[],
  courseMap: Map<string, Course>
): TimetableWeekDay[] {
  const dates = getWeekDates(weekStartDate);
  return dates.map((date) => ({
    date,
    dayOfWeek: getVnDayOfWeekFromDate(date),
    weekNumber: activeSemester
      ? getAcademicWeekNumber(activeSemester.start_date, date)
      : null,
    items: expandClassesForDate(
      date,
      activeSemester,
      schedules,
      exceptions,
      courseMap
    ),
  }));
}

function pickBestCourseDocument(
  courseDocs: StudyDocument[],
  chapterId: string | null
): StudyDocument | null {
  if (courseDocs.length === 0) return null;

  const nonSnapshots = courseDocs.filter((doc) => !doc.is_snapshot);
  const pool = nonSnapshots.length > 0 ? nonSnapshots : courseDocs;

  if (chapterId) {
    const chapterPdf = pool.find(
      (doc) => doc.chapter_id === chapterId && doc.file_type === "pdf"
    );
    if (chapterPdf) return chapterPdf;

    const chapterDoc = pool.find((doc) => doc.chapter_id === chapterId);
    if (chapterDoc) return chapterDoc;
  }

  const coursePdf = pool.find((doc) => doc.file_type === "pdf");
  return coursePdf ?? pool[0] ?? null;
}

export interface BuildTomorrowPrepOptions {
  sessionTypes?: SessionType[];
  milestones?: CourseMilestone[];
  todayVnDate?: string;
}

export interface QuickCaptureCourseTarget {
  courseId: string;
  chapterId: string | null;
  sessionLabel: string;
}

function parseTimeToMinutes(timeStr: string): number {
  const match = /^(\d{1,2}):(\d{2})/.exec(timeStr.trim());
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatSessionTypeLabel(sessionType: SessionType): string {
  switch (sessionType) {
    case "lab":
      return "Tiền lâm sàng";
    case "seminar":
      return "Đi lâm sàng";
    default:
      return "Lý thuyết";
  }
}

/**
 * Finds the active class covering current VN time (or within ±45 mins) or the nearest
 * upcoming class today, returning the course, first in-progress/not-started chapter,
 * and a readable session label for Quick Capture.
 */
export function findCurrentOrNextCourseForCapture(
  activeSemester: Semester | null,
  schedules: ClassSchedule[],
  exceptions: ScheduleException[],
  courses: Course[],
  chapters: Chapter[],
  now = new Date()
): QuickCaptureCourseTarget | null {
  const todayVn = getVnDateString(0, now);
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const todayClasses = expandClassesForDate(
    todayVn,
    activeSemester,
    schedules,
    exceptions,
    courseMap
  ).filter((item) => !item.isCancelled);

  if (todayClasses.length === 0) {
    return null;
  }

  const vnNow = new Date(now.getTime() + VN_OFFSET_MS);
  const currentMinutes = vnNow.getUTCHours() * 60 + vnNow.getUTCMinutes();

  const candidates = todayClasses.map((item) => {
    const startMin = parseTimeToMinutes(item.effectiveStartTime);
    const endMin = parseTimeToMinutes(item.effectiveEndTime);
    const isActive = startMin <= currentMinutes && currentMinutes <= endMin;
    const isUpcoming = startMin > currentMinutes;
    const distanceToInterval = isActive
      ? 0
      : isUpcoming
        ? startMin - currentMinutes
        : currentMinutes - endMin;

    return {
      item,
      startMin,
      endMin,
      isActive,
      isUpcoming,
      distanceToInterval,
    };
  });

  // 1. Active class covering current VN time
  let picked = candidates.find((c) => c.isActive) ?? null;

  // 2. Class within ±45 mins of current VN time
  if (!picked) {
    const withinWindow = candidates
      .filter((c) => c.distanceToInterval <= 45)
      .sort((a, b) => {
        if (a.distanceToInterval !== b.distanceToInterval) {
          return a.distanceToInterval - b.distanceToInterval;
        }
        if (a.isUpcoming !== b.isUpcoming) {
          return a.isUpcoming ? -1 : 1;
        }
        return a.startMin - b.startMin;
      });
    picked = withinWindow[0] ?? null;
  }

  // 3. Nearest upcoming class today
  if (!picked) {
    const upcoming = candidates
      .filter((c) => c.isUpcoming)
      .sort((a, b) => a.startMin - b.startMin);
    picked = upcoming[0] ?? null;
  }

  if (!picked) {
    return null;
  }

  const chosen = picked.item;
  const courseChapters = chapters
    .filter((ch) => ch.course_id === chosen.course.id)
    .slice()
    .sort((a, b) => a.order_index - b.order_index);

  const targetChapter =
    courseChapters.find((ch) => ch.status === "in_progress") ??
    courseChapters.find((ch) => ch.status === "not_started") ??
    null;

  const typeLabel = formatSessionTypeLabel(chosen.schedule.session_type);
  const timeWindow = `${chosen.effectiveStartTime.slice(0, 5)}–${chosen.effectiveEndTime.slice(0, 5)}`;
  const roomSuffix = chosen.effectiveRoom ? ` • ${chosen.effectiveRoom}` : "";

  return {
    courseId: chosen.course.id,
    chapterId: targetChapter?.id ?? null,
    sessionLabel: `${chosen.course.name} • ${typeLabel} (${timeWindow}${roomSuffix})`,
  };
}

/**
 * Builds suggested tomorrow preparation checklist items for a course:
 * 1. Next `in_progress` or `not_started` chapter + quick PDF link (`linked_chapter_id`, `linked_doc_id`).
 * 2. All `open` / `in_progress` `clarify_items` for the course as `"Câu hỏi cần hỏi GV: <title>"`.
 * 3. Nursing session hints (`lab` Tiền lâm sàng / `seminar` Đi lâm sàng) & upcoming milestones (<= 2 days).
 */
export function buildTomorrowPrepItems(
  courseId: string,
  chapters: Chapter[],
  documents: StudyDocument[],
  clarifyItems: ClarifyItem[],
  options?: BuildTomorrowPrepOptions
): PrepChecklistItem[] {
  const items: PrepChecklistItem[] = [];

  const courseChapters = chapters
    .filter((ch) => ch.course_id === courseId)
    .slice()
    .sort((a, b) => a.order_index - b.order_index);

  const courseDocs = documents.filter((doc) => doc.course_id === courseId);

  const nextChapter =
    courseChapters.find((ch) => ch.status === "in_progress") ??
    courseChapters.find((ch) => ch.status === "not_started") ??
    null;

  if (nextChapter) {
    const linkedDoc = pickBestCourseDocument(courseDocs, nextChapter.id);
    items.push({
      id: `prep-chapter-${nextChapter.id}`,
      text: `Đọc trước ${nextChapter.title}`,
      done: false,
      linked_chapter_id: nextChapter.id,
      linked_doc_id: linkedDoc?.id ?? null,
    });
  } else {
    const fallbackDoc = pickBestCourseDocument(courseDocs, null);
    if (fallbackDoc) {
      items.push({
        id: `prep-doc-${fallbackDoc.id}`,
        text: `Xem lại tài liệu: ${fallbackDoc.title}`,
        done: false,
        linked_chapter_id: null,
        linked_doc_id: fallbackDoc.id,
      });
    }
  }

  const pendingClarify = clarifyItems
    .filter(
      (item) =>
        item.course_id === courseId &&
        (item.status === "open" || item.status === "in_progress")
    )
    .slice()
    .sort((a, b) => {
      if (a.priority !== b.priority) {
        return a.priority === "urgent" ? -1 : 1;
      }
      return a.created_at.localeCompare(b.created_at);
    });

  for (const clarify of pendingClarify) {
    items.push({
      id: `prep-clarify-${clarify.id}`,
      text: `Câu hỏi cần hỏi GV: ${clarify.title}`,
      done: false,
      linked_chapter_id: clarify.chapter_id ?? null,
      linked_doc_id: clarify.document_id ?? null,
    });
  }

  const sessionTypes = new Set(options?.sessionTypes ?? []);
  if (sessionTypes.has("lab")) {
    items.push({
      id: `prep-nursing-lab-${courseId}`,
      text: "Chuẩn bị bảng kiểm quy trình & dụng cụ thực hành",
      done: false,
      linked_chapter_id: null,
      linked_doc_id: null,
    });
  }
  if (sessionTypes.has("seminar")) {
    items.push({
      id: `prep-nursing-seminar-${courseId}`,
      text: "Mang áo blouse, ống nghe & sổ tay lâm sàng",
      done: false,
      linked_chapter_id: null,
      linked_doc_id: null,
    });
  }

  if (options?.milestones && options.milestones.length > 0) {
    const todayVn = options.todayVnDate ?? getVnDateString(0);
    const soonMilestones = options.milestones
      .filter((m) => {
        if (m.course_id !== courseId || m.is_done) return false;
        const dueDate = new Date(m.due_at);
        if (Number.isNaN(dueDate.getTime())) return false;
        const milestoneVnDate = getVnDateString(0, dueDate);
        const daysUntil = diffDaysVn(todayVn, milestoneVnDate);
        return daysUntil >= 0 && daysUntil <= 2;
      })
      .slice()
      .sort((a, b) => a.due_at.localeCompare(b.due_at));

    for (const milestone of soonMilestones) {
      items.push({
        id: `prep-milestone-${milestone.id}`,
        text: milestone.location
          ? `Cột mốc sắp tới: ${milestone.title} (${milestone.location})`
          : `Cột mốc sắp tới: ${milestone.title}`,
        done: false,
        linked_chapter_id: null,
        linked_doc_id: null,
      });
    }
  }

  return items;
}

/**
 * Merges newly generated prep checklist items into existing items without
 * overwriting `done` state on items with matching id, text, or chapter link.
 */
export function mergePrepChecklistItems(
  existingItems: PrepChecklistItem[],
  generatedItems: PrepChecklistItem[]
): { items: PrepChecklistItem[]; changed: boolean } {
  const merged = existingItems.map((item) => ({ ...item }));
  let changed = false;

  for (const gen of generatedItems) {
    const genText = gen.text.trim();
    const existingIdx = merged.findIndex((item) => {
      if (item.id === gen.id || item.text.trim() === genText) {
        return true;
      }
      if (
        gen.id.startsWith("prep-chapter-") &&
        gen.linked_chapter_id &&
        item.linked_chapter_id === gen.linked_chapter_id &&
        !item.id.startsWith("prep-clarify-") &&
        !item.text.startsWith("Câu hỏi cần hỏi GV:")
      ) {
        return true;
      }
      return false;
    });

    if (existingIdx >= 0) {
      const current = merged[existingIdx];
      if (!current.linked_doc_id && gen.linked_doc_id) {
        merged[existingIdx] = {
          ...current,
          linked_doc_id: gen.linked_doc_id,
        };
        changed = true;
      }
    } else {
      merged.push({ ...gen });
      changed = true;
    }
  }

  return { items: merged, changed };
}

export const COMPACT_HOUR_HEIGHT_PX = 46;
export const COMPACT_GAP_BAND_HEIGHT_PX = 26;
export const MIN_COLLAPSE_GAP_MINUTES = 60;

export type CompactAxisSegment =
  | {
      kind: "active";
      startMin: number;
      endMin: number;
      topPx: number;
      heightPx: number;
    }
  | {
      kind: "gap";
      startMin: number;
      endMin: number;
      topPx: number;
      heightPx: number;
    };

export interface CompactWeekAxisTick {
  minute: number;
  label: string;
  topPx: number;
}

export interface CompactWeekAxis {
  segments: CompactAxisSegment[];
  axisStartMin: number;
  axisEndMin: number;
  totalHeightPx: number;
  hourTicks: CompactWeekAxisTick[];
  mapMinutesToPx: (minute: number) => number;
}

export function formatMinutesAsHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Builds a piecewise vertical time axis for the Week Timetable view that:
 * 1) trims unused early morning and evening hours across all 7 days, and
 * 2) collapses consecutive empty gaps >= `minCollapseGapMinutes` into slim divider bands.
 */
export function buildCompactWeekAxis(
  expandedWeek: TimetableWeekDay[],
  options?: {
    hourHeightPx?: number;
    gapBandHeightPx?: number;
    minCollapseGapMinutes?: number;
  }
): CompactWeekAxis {
  const hourHeightPx = options?.hourHeightPx ?? COMPACT_HOUR_HEIGHT_PX;
  const gapBandHeightPx = options?.gapBandHeightPx ?? COMPACT_GAP_BAND_HEIGHT_PX;
  const minCollapseGapMinutes =
    options?.minCollapseGapMinutes ?? MIN_COLLAPSE_GAP_MINUTES;
  const minClamp = 5 * 60;
  const maxClamp = 23 * 60;

  const rawIntervals: Array<{ startMin: number; endMin: number }> = [];
  for (const day of expandedWeek) {
    for (const item of day.items) {
      const rawStart = parseTimeToMinutes(item.effectiveStartTime);
      const rawEnd = parseTimeToMinutes(item.effectiveEndTime);
      if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd)) continue;
      const safeStart = Math.max(minClamp, Math.min(maxClamp - 15, rawStart));
      const safeEnd = Math.max(safeStart + 15, Math.min(maxClamp, rawEnd));
      const snappedStart = Math.max(minClamp, Math.floor(safeStart / 30) * 30);
      const snappedEnd = Math.min(maxClamp, Math.ceil(safeEnd / 30) * 30);
      rawIntervals.push({ startMin: snappedStart, endMin: snappedEnd });
    }
  }

  let activeIntervals: Array<{ startMin: number; endMin: number }>;
  if (rawIntervals.length === 0) {
    activeIntervals = [{ startMin: 7 * 60, endMin: 15 * 60 }];
  } else {
    rawIntervals.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
    activeIntervals = [{ ...rawIntervals[0] }];
    for (let i = 1; i < rawIntervals.length; i += 1) {
      const next = rawIntervals[i];
      const current = activeIntervals[activeIntervals.length - 1];
      if (next.startMin - current.endMin < minCollapseGapMinutes) {
        current.endMin = Math.max(current.endMin, next.endMin);
      } else {
        activeIntervals.push({ ...next });
      }
    }
  }

  const segments: CompactAxisSegment[] = [];
  let cursorTop = 0;

  for (let i = 0; i < activeIntervals.length; i += 1) {
    const interval = activeIntervals[i];
    if (i > 0) {
      const prev = activeIntervals[i - 1];
      if (interval.startMin > prev.endMin) {
        segments.push({
          kind: "gap",
          startMin: prev.endMin,
          endMin: interval.startMin,
          topPx: cursorTop,
          heightPx: gapBandHeightPx,
        });
        cursorTop += gapBandHeightPx;
      }
    }

    const activeHeight = ((interval.endMin - interval.startMin) / 60) * hourHeightPx;
    segments.push({
      kind: "active",
      startMin: interval.startMin,
      endMin: interval.endMin,
      topPx: cursorTop,
      heightPx: activeHeight,
    });
    cursorTop += activeHeight;
  }

  const axisStartMin = activeIntervals[0].startMin;
  const axisEndMin = activeIntervals[activeIntervals.length - 1].endMin;
  const totalHeightPx = cursorTop;

  const mapMinutesToPx = (minute: number): number => {
    const clamped = Math.max(axisStartMin, Math.min(axisEndMin, minute));
    for (let i = 0; i < segments.length; i += 1) {
      const seg = segments[i];
      const isLast = i === segments.length - 1;
      if (clamped >= seg.startMin && (clamped < seg.endMin || isLast)) {
        if (seg.kind === "active") {
          return seg.topPx + ((clamped - seg.startMin) / 60) * hourHeightPx;
        }
        const span = Math.max(1, seg.endMin - seg.startMin);
        return seg.topPx + ((clamped - seg.startMin) / span) * seg.heightPx;
      }
    }
    return totalHeightPx;
  };

  const gapEdges: number[] = [];
  for (const seg of segments) {
    if (seg.kind === "gap") {
      gapEdges.push(seg.topPx, seg.topPx + seg.heightPx);
    }
  }
  const nearGapEdge = (topPx: number) =>
    gapEdges.some((edge) => Math.abs(topPx - edge) < 14);

  const hourTicks: CompactWeekAxisTick[] = [];
  const seenMinutes = new Set<number>();
  const addTick = (minute: number, topPx: number) => {
    if (seenMinutes.has(minute)) return;
    seenMinutes.add(minute);
    hourTicks.push({
      minute,
      label: formatMinutesAsHHMM(minute),
      topPx,
    });
  };

  for (const seg of segments) {
    if (seg.kind !== "active") continue;
    const firstWholeHour = Math.ceil(seg.startMin / 60) * 60;
    const lastWholeHour = Math.floor(seg.endMin / 60) * 60;

    for (let m = firstWholeHour; m <= lastWholeHour; m += 60) {
      const topPx = seg.topPx + ((m - seg.startMin) / 60) * hourHeightPx;
      if (!nearGapEdge(topPx)) {
        addTick(m, topPx);
      }
    }

    // Preserve :30 start/end labels when no whole-hour tick sits close by
    if (seg.startMin % 60 !== 0) {
      const topPx = seg.topPx;
      const hasClose = hourTicks.some((t) => Math.abs(t.topPx - topPx) < 28);
      if (!nearGapEdge(topPx) && !hasClose) {
        addTick(seg.startMin, topPx);
      }
    }
    if (seg.endMin % 60 !== 0) {
      const topPx = seg.topPx + seg.heightPx;
      const hasClose = hourTicks.some((t) => Math.abs(t.topPx - topPx) < 28);
      if (!nearGapEdge(topPx) && !hasClose) {
        addTick(seg.endMin, topPx);
      }
    }
  }

  hourTicks.sort((a, b) => a.minute - b.minute);

  return {
    segments,
    axisStartMin,
    axisEndMin,
    totalHeightPx,
    hourTicks,
    mapMinutesToPx,
  };
}
