"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Bell,
  CalendarClock,
  CalendarPlus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Globe,
  LayoutGrid,
  List,
  MapPin,
  Plus,
  Radio,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import {
  DAY_OF_WEEK_LABELS,
  DAY_OF_WEEK_SHORT,
  EXCEPTION_TYPE_LABELS,
  formatDateVnDayMonth,
  formatDateVnNumeric,
  formatTimeShort,
  MILESTONE_TYPE_BADGE_CLASS,
  MILESTONE_TYPE_LABELS,
  SESSION_TYPE_BADGE_CLASS,
  SESSION_TYPE_LABELS,
} from "@/components/academic/academic-labels";
import { MilestoneModal } from "@/components/academic/MilestoneModal";
import {
  ScheduleExceptionModal,
  type CreateScheduleExceptionPayload,
  type SelectedTimetableSession,
} from "@/components/academic/ScheduleExceptionModal";
import {
  ScheduleFormModal,
  type ScheduleFormValues,
} from "@/components/academic/ScheduleFormModal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  resolveClientRepository,
  type TimetableData,
} from "@/lib/data/repository";
import {
  addDaysVn,
  expandClassesForDate,
  expandClassesForWeek,
  findCurrentAndNextSession,
  getCurrentVnTimeInfo,
  getVnDateAndTimeFromIso,
  getVnDateString,
  getWeekDates,
  type CurrentVnTimeInfo,
  type DashboardScheduleItem,
} from "@/lib/timetable";
import { cn, getCourseColorToken } from "@/lib/utils";
import type { Course, CourseMilestone } from "@/types/database";

type ViewMode = "week" | "day";

const AXIS_START_HOUR = 6;
const AXIS_END_HOUR = 21;
const AXIS_START_MIN = AXIS_START_HOUR * 60;
const AXIS_END_MIN = AXIS_END_HOUR * 60;
const HOUR_HEIGHT_PX = 56;
const PX_PER_MIN = HOUR_HEIGHT_PX / 60;
const TOTAL_AXIS_HEIGHT_PX = (AXIS_END_HOUR - AXIS_START_HOUR) * HOUR_HEIGHT_PX;
const AXIS_HOURS = Array.from(
  { length: AXIS_END_HOUR - AXIS_START_HOUR + 1 },
  (_, i) => AXIS_START_HOUR + i
);

function parseTimeMinutes(timeStr: string): number {
  const match = /^(\d{1,2}):(\d{2})/.exec(timeStr.trim());
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatDurationMinutes(mins: number): string {
  if (mins <= 1) return "1 phút";
  if (mins < 60) return `${mins} phút`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h} giờ` : `${h} giờ ${m} phút`;
}

function isValidHttpUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function toSelectedSession(
  item: DashboardScheduleItem,
  date: string
): SelectedTimetableSession {
  return {
    date,
    schedule: item.schedule,
    course: item.course,
    exception: item.exception,
    effectiveRoom: item.effectiveRoom,
    effectiveStartTime: item.effectiveStartTime,
    effectiveEndTime: item.effectiveEndTime,
    isCancelled: item.isCancelled,
    effectiveDeliveryMode: item.effectiveDeliveryMode,
    effectiveMeetingUrl: item.effectiveMeetingUrl,
    effectiveMeetingPlatform: item.effectiveMeetingPlatform,
  };
}

interface PositionedSession {
  item: DashboardScheduleItem;
  startMin: number;
  endMin: number;
  topPx: number;
  heightPx: number;
  lane: number;
  totalLanes: number;
}

/**
 * Computes non-overlapping vertical & horizontal lane positions for sessions in a day column.
 */
function layoutOverlappingSessions(items: DashboardScheduleItem[]): PositionedSession[] {
  if (items.length === 0) return [];

  const sorted = items
    .map((item) => {
      const rawStart = parseTimeMinutes(item.effectiveStartTime);
      const rawEnd = parseTimeMinutes(item.effectiveEndTime);
      const clampedStart = Math.max(AXIS_START_MIN, Math.min(AXIS_END_MIN - 30, rawStart));
      const clampedEnd = Math.max(clampedStart + 30, Math.min(AXIS_END_MIN, rawEnd));
      return { item, startMin: clampedStart, endMin: clampedEnd };
    })
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  // Connected overlap clusters
  const clusters: Array<typeof sorted> = [];
  let currentCluster: typeof sorted = [];
  let clusterEnd = -1;

  for (const entry of sorted) {
    if (currentCluster.length === 0 || entry.startMin < clusterEnd) {
      currentCluster.push(entry);
      clusterEnd = Math.max(clusterEnd, entry.endMin);
    } else {
      clusters.push(currentCluster);
      currentCluster = [entry];
      clusterEnd = entry.endMin;
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  const positioned: PositionedSession[] = [];

  for (const cluster of clusters) {
    const laneEndTimes: number[] = [];
    const assigned: Array<{ entry: (typeof sorted)[number]; lane: number }> = [];

    for (const entry of cluster) {
      let laneIndex = laneEndTimes.findIndex((endT) => endT <= entry.startMin);
      if (laneIndex === -1) {
        laneIndex = laneEndTimes.length;
        laneEndTimes.push(entry.endMin);
      } else {
        laneEndTimes[laneIndex] = entry.endMin;
      }
      assigned.push({ entry, lane: laneIndex });
    }

    const totalLanes = Math.max(1, laneEndTimes.length);
    for (const { entry, lane } of assigned) {
      const topPx = (entry.startMin - AXIS_START_MIN) * PX_PER_MIN;
      const heightPx = Math.max(46, (entry.endMin - entry.startMin) * PX_PER_MIN);
      positioned.push({
        item: entry.item,
        startMin: entry.startMin,
        endMin: entry.endMin,
        topPx,
        heightPx,
        lane,
        totalLanes,
      });
    }
  }

  return positioned;
}

function SessionPillCard({
  item,
  date,
  onClick,
}: {
  item: DashboardScheduleItem;
  date: string;
  onClick: (session: SelectedTimetableSession) => void;
}) {
  const token = getCourseColorToken(item.course.color_token);
  const exceptionType = item.exception?.exception_type ?? null;
  const isOnline = item.effectiveDeliveryMode === "online";
  const onlineUrl = isValidHttpUrl(item.effectiveMeetingUrl) ? item.effectiveMeetingUrl : null;

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl border p-3 pl-4 shadow-sm ring-1 ring-black/5 transition-all hover:shadow-md dark:ring-white/10",
        item.isCancelled
          ? "border-border/80 bg-muted/50 opacity-75"
          : cn(token.bg, token.border)
      )}
    >
      {!item.isCancelled && (
        <span aria-hidden="true" className={cn("absolute inset-y-0 left-0 w-1.5", token.dot)} />
      )}
      <button
        type="button"
        onClick={() => onClick(toSelectedSession(item, date))}
        className="w-full min-h-[44px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="inline-flex items-center gap-1 font-mono text-[13px] font-semibold tabular-nums text-foreground/90">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            {formatTimeShort(item.effectiveStartTime)}–{formatTimeShort(item.effectiveEndTime)}
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {isOnline && (
              <Badge
                variant="secondary"
                className="border-sky-300 bg-sky-100/90 px-2 py-0.5 text-xs text-sky-900 dark:border-sky-800 dark:bg-sky-950/70 dark:text-sky-200"
              >
                <Globe className="h-3 w-3" />
                Online
              </Badge>
            )}
            {exceptionType && (
              <Badge
                variant={item.isCancelled ? "destructive" : "warning"}
                className="px-2 py-0.5 text-[12px]"
              >
                {EXCEPTION_TYPE_LABELS[exceptionType]}
              </Badge>
            )}
          </div>
        </div>

        <p
          className={cn(
            "mt-1.5 font-heading text-[15px] font-bold leading-snug text-foreground",
            item.isCancelled && "line-through"
          )}
        >
          {item.course.emoji} {item.course.name}
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span
            className={cn(
              "rounded-full border px-2 py-0.5 text-[12px] font-semibold",
              SESSION_TYPE_BADGE_CLASS[item.schedule.session_type]
            )}
          >
            {SESSION_TYPE_LABELS[item.schedule.session_type]}
          </span>
          {isOnline ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-card/85 px-2.5 py-0.5 text-[12px] font-medium text-foreground shadow-sm">
              <Globe className="h-3 w-3 shrink-0 text-sky-600" />
              {item.effectiveMeetingPlatform || "Học trực tuyến"}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-card/85 px-2.5 py-0.5 text-[12px] font-medium text-foreground shadow-sm">
              <MapPin className="h-3 w-3 shrink-0" />
              {item.effectiveRoom || "Chưa ghi phòng"}
            </span>
          )}
        </div>
      </button>

      {isOnline && onlineUrl && !item.isCancelled && (
        <div className="mt-2.5 flex justify-end border-t border-border/40 pt-2">
          <a
            href={onlineUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-sky-700"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Vào lớp Online
          </a>
        </div>
      )}
    </div>
  );
}

export default function TimetablePage() {
  const queryClient = useQueryClient();

  const [vnNow, setVnNow] = useState<CurrentVnTimeInfo>(() => getCurrentVnTimeInfo());
  const todayVn = vnNow.dateStr;

  const [selectedSemesterId, setSelectedSemesterId] = useState<string>("");
  const [anchorDate, setAnchorDate] = useState<string>(() => getVnDateString(0));
  const [selectedDate, setSelectedDate] = useState<string>(() => getVnDateString(0));
  const [viewMode, setViewMode] = useState<ViewMode>("week");

  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const addMenuRef = useRef<HTMLDivElement | null>(null);
  const [addScheduleOpen, setAddScheduleOpen] = useState(false);
  const [milestoneModalOpen, setMilestoneModalOpen] = useState(false);
  const [editingMilestone, setEditingMilestone] = useState<CourseMilestone | null>(null);
  const [selectedSession, setSelectedSession] = useState<SelectedTimetableSession | null>(null);
  const [sessionModalOpen, setSessionModalOpen] = useState(false);

  // Close the "+ Thêm" menu on outside click or Escape key
  useEffect(() => {
    if (!addMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(event.target as Node)) {
        setAddMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAddMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [addMenuOpen]);

  // Update live Vietnam time every 30s for current-time line and live session banner
  useEffect(() => {
    setVnNow(getCurrentVnTimeInfo());
    const timer = window.setInterval(() => {
      setVnNow(getCurrentVnTimeInfo());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Responsive default: Day view on < 1024px (iPad Mini 7 / Mobile), Time-Axis Week view on >= 1024px
  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setViewMode("day");
    }
  }, []);

  const {
    data: timetable,
    isLoading,
    isError,
    refetch,
  } = useQuery<TimetableData>({
    queryKey: ["timetable", selectedSemesterId],
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.getTimetableData(selectedSemesterId || undefined);
    },
  });

  useEffect(() => {
    if (!selectedSemesterId && timetable?.selectedSemester?.id) {
      setSelectedSemesterId(timetable.selectedSemester.id);
    }
  }, [selectedSemesterId, timetable?.selectedSemester?.id]);

  const invalidateTimetable = () => {
    queryClient.invalidateQueries({ queryKey: ["timetable"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    queryClient.invalidateQueries({ queryKey: ["tomorrow-prep-checklists"] });
    queryClient.invalidateQueries({ queryKey: ["course-hub"] });
    queryClient.invalidateQueries({ queryKey: ["course-milestones"] });
  };

  const createScheduleMutation = useMutation({
    mutationFn: async (values: ScheduleFormValues) => {
      const repo = await resolveClientRepository();
      return repo.createClassSchedule(values);
    },
    onSuccess: () => {
      invalidateTimetable();
      toast.success("Đã thêm lịch học.");
    },
  });

  const deleteScheduleMutation = useMutation({
    mutationFn: async (scheduleId: string) => {
      const repo = await resolveClientRepository();
      return repo.deleteClassSchedule(scheduleId);
    },
    onSuccess: () => {
      invalidateTimetable();
      toast.success("Đã xóa lịch học.");
    },
  });

  const createExceptionMutation = useMutation({
    mutationFn: async (payload: CreateScheduleExceptionPayload) => {
      const repo = await resolveClientRepository();
      return repo.createScheduleException(payload);
    },
    onSuccess: () => {
      invalidateTimetable();
      toast.success("Đã lưu ngoại lệ cho buổi học.");
    },
  });

  const deleteExceptionMutation = useMutation({
    mutationFn: async (exceptionId: string) => {
      const repo = await resolveClientRepository();
      return repo.deleteScheduleException(exceptionId);
    },
    onSuccess: () => {
      invalidateTimetable();
      toast.success("Đã gỡ ngoại lệ buổi học.");
    },
  });

  const activeSemester = timetable?.selectedSemester ?? timetable?.activeSemester ?? null;

  const weekDates = useMemo(() => getWeekDates(anchorDate), [anchorDate]);
  const weekStartDate = weekDates[0] ?? anchorDate;
  const weekEndDate = weekDates[6] ?? anchorDate;

  const courseMap = useMemo(() => {
    const map = new Map<string, Course>();
    for (const c of timetable?.courses ?? []) {
      map.set(c.id, c);
    }
    return map;
  }, [timetable?.courses]);

  const milestonesByDate = useMemo(() => {
    const map = new Map<
      string,
      Array<{ milestone: CourseMilestone; course: Course; timeLabel: string }>
    >();
    for (const milestone of timetable?.milestones ?? []) {
      const course = courseMap.get(milestone.course_id);
      const vnParts = getVnDateAndTimeFromIso(milestone.due_at);
      if (!course || !vnParts) continue;
      const list = map.get(vnParts.date) ?? [];
      list.push({ milestone, course, timeLabel: vnParts.time });
      map.set(vnParts.date, list);
    }
    for (const [, list] of map) {
      list.sort((a, b) => a.timeLabel.localeCompare(b.timeLabel));
    }
    return map;
  }, [timetable?.milestones, courseMap]);

  const expandedWeek = useMemo(() => {
    if (!timetable) return [];
    return expandClassesForWeek(
      anchorDate,
      activeSemester,
      timetable.schedules,
      timetable.exceptions,
      courseMap
    );
  }, [timetable, anchorDate, activeSemester, courseMap]);

  const todayItems = useMemo(() => {
    if (!timetable) return [];
    return expandClassesForDate(
      todayVn,
      activeSemester,
      timetable.schedules,
      timetable.exceptions,
      courseMap
    );
  }, [timetable, todayVn, activeSemester, courseMap]);

  const { currentSession, nextSession, minutesUntilNext } = useMemo(
    () => findCurrentAndNextSession(todayItems, vnNow.totalMinutes),
    [todayItems, vnNow.totalMinutes]
  );

  const currentRemainingMinutes = useMemo(() => {
    if (!currentSession) return null;
    return Math.max(1, parseTimeMinutes(currentSession.effectiveEndTime) - vnNow.totalMinutes);
  }, [currentSession, vnNow.totalMinutes]);

  const activeDayEntry = useMemo(() => {
    return (
      expandedWeek.find((d) => d.date === selectedDate) ??
      expandedWeek.find((d) => d.date === todayVn) ??
      expandedWeek[0] ??
      null
    );
  }, [expandedWeek, selectedDate, todayVn]);

  const weekHasMilestones = useMemo(
    () => expandedWeek.some((day) => (milestonesByDate.get(day.date)?.length ?? 0) > 0),
    [expandedWeek, milestonesByDate]
  );

  const activeDayMilestones = activeDayEntry
    ? (milestonesByDate.get(activeDayEntry.date) ?? [])
    : [];

  const shiftWeek = (offsetDays: number) => {
    const nextAnchor = addDaysVn(anchorDate, offsetDays);
    setAnchorDate(nextAnchor);
    setSelectedDate(addDaysVn(selectedDate, offsetDays));
  };

  const jumpToCurrentWeek = () => {
    setAnchorDate(todayVn);
    setSelectedDate(todayVn);
  };

  const handleOpenSession = (session: SelectedTimetableSession) => {
    setSelectedSession(session);
    setSessionModalOpen(true);
  };

  const showLiveTimeLine =
    vnNow.totalMinutes >= AXIS_START_MIN && vnNow.totalMinutes <= AXIS_END_MIN;
  const liveTimeTopPx = (vnNow.totalMinutes - AXIS_START_MIN) * PX_PER_MIN;

  return (
    <div className="space-y-6">
      {/* Top Controls Header */}
      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[13px] font-medium text-muted-foreground tabular-nums">
                {formatDateVnDayMonth(weekStartDate)} – {formatDateVnNumeric(weekEndDate)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 font-mono text-[12px] font-semibold text-foreground tabular-nums">
                <Clock className="h-3 w-3 text-primary" />
                {vnNow.timeLabel}
              </span>
            </div>

            <h1 className="font-heading text-[26px] font-extrabold tracking-tight text-foreground sm:text-[32px]">
              Thời khóa biểu
            </h1>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            {timetable && timetable.semesters.length > 0 && (
              <div className="w-full sm:w-52">
                <Select
                  aria-label="Chọn học kỳ hiển thị TKB"
                  value={activeSemester?.id ?? ""}
                  onValueChange={setSelectedSemesterId}
                  options={timetable.semesters.map((s) => ({
                    value: s.id,
                    label: s.is_active ? `${s.name} (Đang học)` : s.name,
                  }))}
                />
              </div>
            )}

            <div className="flex items-center gap-2">
              <div ref={addMenuRef} className="relative flex-1 sm:flex-initial">
                <Button
                  type="button"
                  className="min-h-[44px] w-full sm:w-auto"
                  disabled={!timetable || timetable.courses.length === 0}
                  aria-haspopup="menu"
                  aria-expanded={addMenuOpen}
                  onClick={() => setAddMenuOpen((prev) => !prev)}
                >
                  <Plus className="h-4 w-4" />
                  Thêm
                  <ChevronDown className="h-3.5 w-3.5 opacity-80" />
                </Button>

                {addMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Chọn loại lịch cần thêm"
                    className="absolute right-0 top-full z-40 mt-1.5 w-48 rounded-xl border border-border bg-popover p-1 shadow-lg"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAddMenuOpen(false);
                        setAddScheduleOpen(true);
                      }}
                      className="flex min-h-[42px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <CalendarPlus className="h-4 w-4 text-primary" />
                      Lịch học
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAddMenuOpen(false);
                        setEditingMilestone(null);
                        setMilestoneModalOpen(true);
                      }}
                      className="flex min-h-[42px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <CalendarClock className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                      Lịch thi
                    </button>
                  </div>
                )}
              </div>
              <Link
                href="/settings#notifications"
                aria-label="Cài đặt thông báo nhắc lịch"
                title="Cài đặt thông báo nhắc lịch"
                className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-border bg-card text-foreground shadow-xs transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Bell className="h-4 w-4 text-primary" />
              </Link>
            </div>
          </div>
        </div>

        {/* Live Session Banner (Current / Next Session) */}
        {(currentSession || nextSession) && (
          <div className="mt-4 flex flex-col gap-2.5 rounded-2xl border border-primary/25 bg-primary/5 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              {currentSession && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-semibold text-white">
                    <Radio className="h-3.5 w-3.5 animate-pulse" />
                    Đang trong tiết
                  </span>
                  <button
                    type="button"
                    onClick={() => handleOpenSession(toSelectedSession(currentSession, todayVn))}
                    className="font-heading font-bold text-foreground hover:text-primary hover:underline text-left"
                  >
                    {currentSession.course.emoji} {currentSession.course.name}
                  </button>
                  <span className="font-mono text-xs font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
                    (còn {formatDurationMinutes(currentRemainingMinutes ?? 1)})
                  </span>
                  {currentSession.effectiveRoom && currentSession.effectiveDeliveryMode !== "online" && (
                    <span className="text-xs text-muted-foreground">
                      · {currentSession.effectiveRoom}
                    </span>
                  )}
                </div>
              )}

              {nextSession && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge variant="secondary">Sắp vào tiết</Badge>
                  <button
                    type="button"
                    onClick={() => handleOpenSession(toSelectedSession(nextSession, todayVn))}
                    className="font-heading font-semibold text-foreground hover:text-primary hover:underline text-left"
                  >
                    {nextSession.course.emoji} {nextSession.course.name}
                  </button>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    lúc {formatTimeShort(nextSession.effectiveStartTime)} — còn{" "}
                    {formatDurationMinutes(minutesUntilNext ?? 0)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {currentSession?.effectiveDeliveryMode === "online" &&
                isValidHttpUrl(currentSession.effectiveMeetingUrl) && (
                  <a
                    href={currentSession.effectiveMeetingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-sky-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Vào lớp Online
                  </a>
                )}
              {!currentSession &&
                nextSession?.effectiveDeliveryMode === "online" &&
                isValidHttpUrl(nextSession.effectiveMeetingUrl) && (
                  <a
                    href={nextSession.effectiveMeetingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-sky-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Vào lớp Online
                  </a>
                )}
            </div>
          </div>
        )}

        {/* Week Navigation + Single View Toggle */}
        <div className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4">
          <div
            role="group"
            aria-label="Điều hướng tuần học"
            className="inline-flex h-9 items-center rounded-[10px] border border-border bg-background p-0.5 shadow-xs"
          >
            <button
              type="button"
              aria-label="Tuần trước"
              title="Tuần trước"
              onClick={() => shiftWeek(-7)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-[7px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span aria-hidden="true" className="h-4 w-px bg-border/80" />
            <button
              type="button"
              onClick={jumpToCurrentWeek}
              title="Về tuần hiện tại"
              className="inline-flex h-8 items-center rounded-[7px] px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Tuần này
            </button>
            <span aria-hidden="true" className="h-4 w-px bg-border/80" />
            <button
              type="button"
              aria-label="Tuần sau"
              title="Tuần sau"
              onClick={() => shiftWeek(7)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-[7px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              setViewMode((prev) => (prev === "week" ? "day" : "week"))
            }
            aria-label={
              viewMode === "week"
                ? "Đang xem theo tuần (bấm để đổi sang ngày)"
                : "Đang xem theo ngày (bấm để đổi sang tuần)"
            }
            title={
              viewMode === "week"
                ? "Xem theo tuần · Bấm để chuyển sang ngày"
                : "Xem theo ngày · Bấm để chuyển sang tuần"
            }
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-border bg-background text-foreground shadow-xs transition-colors hover:border-primary/45 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {viewMode === "week" ? (
              <LayoutGrid className="h-4 w-4 text-primary" />
            ) : (
              <List className="h-4 w-4 text-primary" />
            )}
          </button>
        </div>
      </section>

      {/* No courses helper banner */}
      {!isLoading && timetable && timetable.courses.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 p-8 text-center">
            <p className="font-heading text-base font-semibold text-foreground">
              Học kỳ này chưa có môn học nào
            </p>
            <p className="text-sm text-muted-foreground">
              Hãy tạo môn học ở trang Học liệu trước khi xếp lịch học.
            </p>
            <Link href="/courses">
              <Button className="min-h-[44px]">Đi tới trang Học liệu</Button>
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Main Timetable Body */}
      {isError ? (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="flex flex-col gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-sm text-destructive">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>Không thể tải Thời khóa biểu. Vui lòng thử lại.</span>
            </div>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              <RefreshCw className="h-4 w-4" />
              Thử lại
            </Button>
          </CardContent>
        </Card>
      ) : isLoading ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-7">
          {Array.from({ length: 7 }).map((_, idx) => (
            <Skeleton key={idx} className="h-52 w-full rounded-2xl" />
          ))}
        </div>
      ) : viewMode === "week" ? (
        /* Time-Axis Weekly Calendar (06:00 - 21:00) */
        <section
          aria-label="Thời khóa biểu tuần theo trục giờ"
          className="overflow-x-auto rounded-2xl border border-border bg-card shadow-sm"
        >
          <div className="min-w-[880px]">
            {/* Sticky Day Column Headers */}
            <div className="flex border-b border-border bg-card/95">
              <div className="flex w-16 shrink-0 items-center justify-center border-r border-border py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Giờ
              </div>
              <div className="grid flex-1 grid-cols-7 divide-x divide-border">
                {expandedWeek.map((day) => {
                  const isToday = day.date === todayVn;
                  return (
                    <div
                      key={day.date}
                      className={cn(
                        "flex items-center justify-between gap-1 px-2.5 py-2.5",
                        isToday && "bg-primary/10"
                      )}
                    >
                      <div>
                        <p
                          className={cn(
                            "font-heading text-xs font-bold",
                            isToday ? "text-primary" : "text-foreground"
                          )}
                        >
                          {DAY_OF_WEEK_LABELS[day.dayOfWeek]}
                        </p>
                        <p className="font-mono text-xs text-muted-foreground tabular-nums">
                          {formatDateVnDayMonth(day.date)}
                        </p>
                      </div>
                      {isToday && (
                        <Badge variant="default" className="px-1.5 py-0.5 text-[12px]">
                          Hôm nay
                        </Badge>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Pinned Exam / Milestone Strip */}
            {weekHasMilestones && (
              <div className="flex border-b border-border bg-rose-50/35 dark:bg-rose-950/15">
                <div className="flex w-16 shrink-0 flex-col items-center justify-center gap-0.5 border-r border-border bg-rose-50/60 py-2 text-[11px] font-bold uppercase tracking-wide text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">
                  <CalendarClock className="h-3.5 w-3.5" />
                  Thi
                </div>
                <div className="grid flex-1 grid-cols-7 divide-x divide-border">
                  {expandedWeek.map((day) => {
                    const dayMilestones = milestonesByDate.get(day.date) ?? [];
                    const isToday = day.date === todayVn;
                    return (
                      <div
                        key={`ms-${day.date}`}
                        className={cn(
                          "flex flex-col gap-1 p-1.5",
                          isToday && "bg-primary/[0.04]"
                        )}
                      >
                        {dayMilestones.map(({ milestone, course, timeLabel }) => (
                          <button
                            key={milestone.id}
                            type="button"
                            onClick={() => {
                              setEditingMilestone(milestone);
                              setMilestoneModalOpen(true);
                            }}
                            title={`${timeLabel} · ${milestone.title} (${course.name})`}
                            className={cn(
                              "flex w-full flex-col items-start rounded-lg border px-2 py-1 text-left shadow-xs transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              MILESTONE_TYPE_BADGE_CLASS[milestone.milestone_type],
                              milestone.is_done && "line-through opacity-60"
                            )}
                          >
                            <span className="font-mono text-[11px] font-semibold tabular-nums opacity-85">
                              {timeLabel}
                            </span>
                            <span className="line-clamp-2 w-full font-heading text-[12px] font-bold leading-tight">
                              {milestone.title}
                            </span>
                            <span className="w-full truncate text-[11px] opacity-85">
                              {course.emoji} {course.name}
                            </span>
                          </button>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Time Axis Body */}
            <div className="relative flex" style={{ height: `${TOTAL_AXIS_HEIGHT_PX}px` }}>
              {/* Left Time Gutter */}
              <div className="relative w-16 shrink-0 border-r border-border bg-muted/20">
                {AXIS_HOURS.map((hour, idx) => {
                  const topPx = idx * HOUR_HEIGHT_PX;
                  const isLast = idx === AXIS_HOURS.length - 1;
                  return (
                    <div
                      key={hour}
                      style={{ top: `${topPx}px` }}
                      className={cn(
                        "absolute right-2 -translate-y-1/2 font-mono text-xs font-medium text-muted-foreground tabular-nums",
                        idx === 0 && "translate-y-1",
                        isLast && "-translate-y-full pb-1"
                      )}
                    >
                      {String(hour).padStart(2, "0")}:00
                    </div>
                  );
                })}
              </div>

              {/* 7 Day Columns Grid */}
              <div className="relative grid flex-1 grid-cols-7 divide-x divide-border">
                {/* Horizontal Hourly Gridlines */}
                <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                  {AXIS_HOURS.slice(0, -1).map((hour, idx) => (
                    <div
                      key={hour}
                      style={{ top: `${idx * HOUR_HEIGHT_PX}px`, height: `${HOUR_HEIGHT_PX}px` }}
                      className="absolute left-0 right-0 border-b border-border/55"
                    />
                  ))}
                </div>

                {/* Faint Full-Width Current Time Line */}
                {showLiveTimeLine && (
                  <div
                    aria-hidden="true"
                    style={{ top: `${liveTimeTopPx}px` }}
                    className="pointer-events-none absolute left-0 right-0 z-20 border-t border-rose-500/35"
                  />
                )}

                {expandedWeek.map((day) => {
                  const isToday = day.date === todayVn;
                  const positioned = layoutOverlappingSessions(day.items);

                  return (
                    <div
                      key={day.date}
                      className={cn("relative h-full", isToday && "bg-primary/[0.03]")}
                    >
                      {/* Bold Current Time Indicator inside Today's column */}
                      {isToday && showLiveTimeLine && (
                        <div
                          aria-label={`Giờ hiện tại ${vnNow.timeLabel}`}
                          style={{ top: `${liveTimeTopPx}px` }}
                          className="pointer-events-none absolute left-0 right-0 z-30 flex items-center"
                        >
                          <span className="relative -ml-1.5 flex h-3 w-3 shrink-0 items-center justify-center">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-75" />
                            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-600" />
                          </span>
                          <div className="h-[2px] flex-1 bg-rose-600" />
                          <span className="mr-1 rounded-full bg-rose-600 px-1.5 py-0.5 font-mono text-[12px] font-bold text-white shadow-sm tabular-nums">
                            {vnNow.timeLabel}
                          </span>
                        </div>
                      )}

                      {positioned.map(({ item, topPx, heightPx, lane, totalLanes }) => {
                        const token = getCourseColorToken(item.course.color_token);
                        const exceptionType = item.exception?.exception_type ?? null;
                        const isOnline = item.effectiveDeliveryMode === "online";
                        const onlineUrl = isValidHttpUrl(item.effectiveMeetingUrl)
                          ? item.effectiveMeetingUrl
                          : null;
                        const widthPct = 100 / totalLanes;
                        const leftPct = lane * widthPct;
                        const isCompact = heightPx < 76;

                        return (
                          <div
                            key={`${day.date}-${item.schedule.id}-${item.effectiveStartTime}`}
                            style={{
                              top: `${topPx + 2}px`,
                              height: `${Math.max(42, heightPx - 4)}px`,
                              left: `calc(${leftPct}% + 3px)`,
                              width: `calc(${widthPct}% - 6px)`,
                            }}
                            className={cn(
                              "absolute z-10 flex flex-col justify-between overflow-hidden rounded-xl border p-1.5 pl-2.5 shadow-sm ring-1 ring-black/10 transition-shadow hover:z-20 hover:shadow-md dark:ring-white/15",
                              item.isCancelled
                                ? "border-border/80 bg-muted/75 opacity-75"
                                : cn(token.bg, token.border)
                            )}
                          >
                            {!item.isCancelled && (
                              <span
                                aria-hidden="true"
                                className={cn("absolute inset-y-0 left-0 w-1", token.dot)}
                              />
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenSession(toSelectedSession(item, day.date))}
                              className="flex min-h-0 flex-1 flex-col items-start overflow-hidden rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <div className="flex w-full items-center justify-between gap-1">
                                <span className="truncate font-mono text-[12px] font-semibold tabular-nums text-foreground/85">
                                  {formatTimeShort(item.effectiveStartTime)}–
                                  {formatTimeShort(item.effectiveEndTime)}
                                </span>
                                <div className="flex shrink-0 items-center gap-1">
                                  {isOnline && (
                                    <span className="inline-flex items-center gap-0.5 rounded bg-sky-600/15 px-1 py-0.5 text-[12px] font-bold text-sky-800 dark:bg-sky-900/60 dark:text-sky-200">
                                      <Globe className="h-2.5 w-2.5" />
                                      Online
                                    </span>
                                  )}
                                  {exceptionType && (
                                    <span
                                      className={cn(
                                        "rounded px-1 py-0.5 text-[12px] font-bold",
                                        item.isCancelled
                                          ? "bg-destructive/15 text-destructive"
                                          : "bg-amber-200/80 text-amber-950 dark:bg-amber-900/70 dark:text-amber-100"
                                      )}
                                    >
                                      {EXCEPTION_TYPE_LABELS[exceptionType]}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <p
                                className={cn(
                                  "mt-0.5 line-clamp-2 w-full font-heading text-[12px] font-bold leading-tight text-foreground",
                                  item.isCancelled && "line-through"
                                )}
                              >
                                {item.course.emoji} {item.course.name}
                              </p>

                              {!isCompact && !(isOnline && onlineUrl && heightPx < 120) && (
                                <p className="mt-auto w-full truncate text-xs text-muted-foreground">
                                  {isOnline
                                    ? item.effectiveMeetingPlatform || "Trực tuyến"
                                    : item.effectiveRoom || "Chưa ghi phòng"}
                                </p>
                              )}
                            </button>

                            {isOnline && onlineUrl && !item.isCancelled && (
                              <a
                                href={onlineUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                aria-label={`Vào lớp Online môn ${item.course.name}`}
                                className="mt-1 inline-flex w-full shrink-0 items-center justify-center gap-1 truncate rounded-lg bg-sky-600 px-1.5 py-0.5 text-[12px] font-semibold text-white transition-colors hover:bg-sky-700"
                              >
                                <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                                <span className="truncate">Vào lớp Online</span>
                              </a>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      ) : (
        /* Day View (Default on Mobile / iPad Mini 7 < 1024px) */
        <section aria-label="Thời khóa biểu theo ngày" className="space-y-4">
          {/* 7-day selector strip */}
          <div className="grid grid-cols-7 gap-1 rounded-2xl border border-border bg-card p-1.5 shadow-sm sm:gap-1.5 sm:p-2">
            {expandedWeek.map((day) => {
              const isSelected = activeDayEntry?.date === day.date;
              const isToday = day.date === todayVn;
              const hasSessions = day.items.length > 0;
              const hasMilestones = (milestonesByDate.get(day.date)?.length ?? 0) > 0;
              const shortDate = formatDateVnDayMonth(day.date);
              const dayOnly = shortDate.split("/")[0] ?? shortDate;
              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setSelectedDate(day.date)}
                  aria-pressed={isSelected}
                  className={cn(
                    "flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : isToday
                        ? "bg-primary/10 text-primary hover:bg-primary/15"
                        : "text-foreground hover:bg-muted"
                  )}
                >
                  <span className="text-xs font-semibold">
                    {DAY_OF_WEEK_SHORT[day.dayOfWeek]}
                  </span>
                  <span className="font-mono text-xs tabular-nums">
                    <span className="sm:hidden">{dayOnly}</span>
                    <span className="hidden sm:inline">{shortDate}</span>
                  </span>
                  <span className="flex h-1.5 items-center justify-center gap-1">
                    {hasSessions && (
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          isSelected ? "bg-primary-foreground" : "bg-primary"
                        )}
                      />
                    )}
                    {hasMilestones && (
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          isSelected ? "bg-amber-200" : "bg-rose-500"
                        )}
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          {activeDayEntry && (
            <Card>
              <CardContent className="space-y-4 p-4 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                  <div>
                    <h2 className="font-heading text-lg font-bold text-foreground">
                      {DAY_OF_WEEK_LABELS[activeDayEntry.dayOfWeek]} ·{" "}
                      {formatDateVnNumeric(activeDayEntry.date)}
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      {activeDayMilestones.length > 0 && activeDayEntry.items.length > 0
                        ? `${activeDayEntry.items.length} buổi học · ${activeDayMilestones.length} lịch thi`
                        : activeDayMilestones.length > 0
                          ? `${activeDayMilestones.length} lịch thi`
                          : `${activeDayEntry.items.length} buổi học được lên lịch`}
                    </p>
                  </div>
                  {activeDayEntry.date === todayVn && <Badge variant="default">Hôm nay</Badge>}
                </div>

                {activeDayMilestones.length > 0 && (
                  <div className="space-y-2.5">
                    {activeDayMilestones.map(({ milestone, course, timeLabel }) => (
                      <button
                        key={milestone.id}
                        type="button"
                        onClick={() => {
                          setEditingMilestone(milestone);
                          setMilestoneModalOpen(true);
                        }}
                        className={cn(
                          "flex w-full flex-col gap-1.5 rounded-2xl border border-l-4 border-l-rose-500 p-3.5 text-left shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          MILESTONE_TYPE_BADGE_CLASS[milestone.milestone_type],
                          milestone.is_done && "opacity-65"
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 font-mono text-[13px] font-semibold tabular-nums">
                            <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                            {timeLabel}
                          </span>
                          <span className="rounded-full bg-card/85 px-2.5 py-0.5 text-[12px] font-semibold text-foreground shadow-xs">
                            {MILESTONE_TYPE_LABELS[milestone.milestone_type]}
                          </span>
                        </div>
                        <p
                          className={cn(
                            "font-heading text-[15px] font-bold leading-snug",
                            milestone.is_done && "line-through"
                          )}
                        >
                          {milestone.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-medium opacity-90">
                          <span>
                            {course.emoji} {course.name}
                          </span>
                          {milestone.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3 w-3 shrink-0" />
                              {milestone.location}
                            </span>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {activeDayMilestones.length === 0 && activeDayEntry.items.length === 0 ? (
                  <div className="space-y-2 rounded-2xl border border-dashed border-border bg-muted/30 p-8 text-center">
                    <p className="font-heading text-sm font-semibold text-foreground">
                      Không có lịch học hoặc lịch thi trong ngày này
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Chọn ngày khác phía trên hoặc bấm + Thêm.
                    </p>
                  </div>
                ) : activeDayEntry.items.length > 0 ? (
                  <div className="space-y-3">
                    {activeDayEntry.items.map((item) => (
                      <SessionPillCard
                        key={`${activeDayEntry.date}-${item.schedule.id}-${item.effectiveStartTime}`}
                        item={item}
                        date={activeDayEntry.date}
                        onClick={handleOpenSession}
                      />
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          )}
        </section>
      )}

      {/* Add Schedule Modal */}
      <ScheduleFormModal
        open={addScheduleOpen}
        onOpenChange={setAddScheduleOpen}
        courses={timetable?.courses ?? []}
        defaultDayOfWeek={activeDayEntry?.dayOfWeek ?? 1}
        defaultSemesterEndDate={activeSemester?.end_date}
        onSubmit={async (values) => {
          await createScheduleMutation.mutateAsync(values);
        }}
      />

      {/* Add / Edit Exam / Milestone Modal */}
      <MilestoneModal
        open={milestoneModalOpen}
        onOpenChange={(open) => {
          setMilestoneModalOpen(open);
          if (!open) setEditingMilestone(null);
        }}
        courses={timetable?.courses ?? []}
        defaultDate={activeDayEntry?.date ?? selectedDate}
        initialMilestone={editingMilestone}
        onSaved={invalidateTimetable}
      />

      {/* Session Detail / 1-Day Exception Modal */}
      <ScheduleExceptionModal
        session={selectedSession}
        open={sessionModalOpen}
        onOpenChange={setSessionModalOpen}
        onCreateException={async (payload) => {
          await createExceptionMutation.mutateAsync(payload);
        }}
        onDeleteException={async (exceptionId) => {
          await deleteExceptionMutation.mutateAsync(exceptionId);
        }}
        onDeleteSchedule={async (scheduleId) => {
          await deleteScheduleMutation.mutateAsync(scheduleId);
        }}
      />
    </div>
  );
}
