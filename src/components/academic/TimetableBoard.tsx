"use client";

import React, { useMemo } from "react";
import {
  CalendarClock,
  Clock,
  ExternalLink,
  Globe,
  MapPin,
  Radio,
} from "lucide-react";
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
import type { SelectedTimetableSession } from "@/components/academic/ScheduleExceptionModal";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  buildCompactWeekAxis,
  formatMinutesAsHHMM,
  type CompactWeekAxis,
  type CurrentVnTimeInfo,
  type DashboardScheduleItem,
  type TimetableWeekDay,
} from "@/lib/timetable";
import { cn, getCourseColorToken } from "@/lib/utils";
import type { Course, CourseMilestone } from "@/types/database";

export type TimetableViewMode = "week" | "day";

export interface TimetableMilestoneEntry {
  milestone: CourseMilestone;
  course: Course;
  timeLabel: string;
}

export function parseTimeMinutes(timeStr: string): number {
  const match = /^(\d{1,2}):(\d{2})/.exec(timeStr.trim());
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function formatDurationMinutes(mins: number): string {
  if (mins <= 1) return "1 phút";
  if (mins < 60) return `${mins} phút`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h} giờ` : `${h} giờ ${m} phút`;
}

export function isValidHttpUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function toSelectedSession(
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
 * Computes non-overlapping vertical & horizontal lane positions for sessions on a compact week axis.
 */
function layoutOverlappingSessions(
  items: DashboardScheduleItem[],
  axis: CompactWeekAxis
): PositionedSession[] {
  if (items.length === 0) return [];

  const sorted = items
    .map((item) => {
      const rawStart = parseTimeMinutes(item.effectiveStartTime);
      const rawEnd = parseTimeMinutes(item.effectiveEndTime);
      const clampedStart = Math.max(
        axis.axisStartMin,
        Math.min(axis.axisEndMin - 15, rawStart)
      );
      const clampedEnd = Math.max(
        clampedStart + 15,
        Math.min(axis.axisEndMin, rawEnd)
      );
      return { item, startMin: clampedStart, endMin: clampedEnd };
    })
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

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
      const topPx = axis.mapMinutesToPx(entry.startMin);
      const heightPx = Math.max(
        42,
        axis.mapMinutesToPx(entry.endMin) - topPx
      );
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
        className="w-full min-h-[44px] rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="inline-flex items-center gap-1 font-mono text-[13px] font-semibold text-foreground/90 tabular-nums">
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

export function TimetableLiveBanner({
  currentSession,
  nextSession,
  minutesUntilNext,
  currentRemainingMinutes,
  todayVn,
  onSelectSession,
}: {
  currentSession: DashboardScheduleItem | null;
  nextSession: DashboardScheduleItem | null;
  minutesUntilNext: number | null;
  currentRemainingMinutes: number | null;
  todayVn: string;
  onSelectSession: (session: SelectedTimetableSession) => void;
}) {
  if (!currentSession && !nextSession) return null;

  return (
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
              onClick={() => onSelectSession(toSelectedSession(currentSession, todayVn))}
              className="text-left font-heading font-bold text-foreground hover:text-primary hover:underline"
            >
              {currentSession.course.emoji} {currentSession.course.name}
            </button>
            <span className="font-mono text-xs font-semibold text-rose-700 tabular-nums dark:text-rose-300">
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
              onClick={() => onSelectSession(toSelectedSession(nextSession, todayVn))}
              className="text-left font-heading font-semibold text-foreground hover:text-primary hover:underline"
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
  );
}

export function TimetableCalendarView({
  viewMode,
  expandedWeek,
  milestonesByDate,
  todayVn,
  vnNow,
  activeDayEntry,
  onSelectDate,
  onSelectSession,
  onSelectMilestone,
  emptyHint = "Chọn ngày khác phía trên hoặc bấm + Thêm.",
}: {
  viewMode: TimetableViewMode;
  expandedWeek: TimetableWeekDay[];
  milestonesByDate: Map<string, TimetableMilestoneEntry[]>;
  todayVn: string;
  vnNow: CurrentVnTimeInfo;
  activeDayEntry: TimetableWeekDay | null;
  onSelectDate: (date: string) => void;
  onSelectSession: (session: SelectedTimetableSession) => void;
  onSelectMilestone: (entry: TimetableMilestoneEntry) => void;
  emptyHint?: string;
}) {
  const weekHasMilestones = expandedWeek.some(
    (day) => (milestonesByDate.get(day.date)?.length ?? 0) > 0
  );
  const activeDayMilestones = activeDayEntry
    ? (milestonesByDate.get(activeDayEntry.date) ?? [])
    : [];

  const compactAxis = useMemo(
    () => buildCompactWeekAxis(expandedWeek),
    [expandedWeek]
  );

  const showLiveTimeLine =
    vnNow.totalMinutes >= compactAxis.axisStartMin &&
    vnNow.totalMinutes <= compactAxis.axisEndMin;
  const liveTimeTopPx = compactAxis.mapMinutesToPx(vnNow.totalMinutes);

  if (viewMode === "week") {
    return (
      <section
        aria-label="Thời khóa biểu tuần theo trục giờ"
        className="overflow-x-auto rounded-2xl border border-border bg-card shadow-sm"
      >
        <div className="min-w-[880px]">
          {/* Sticky Day Column Headers */}
          <div className="flex border-b border-border bg-card/95">
            <div className="sticky left-0 z-30 flex w-16 shrink-0 items-center justify-center border-r border-border bg-card py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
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
              <div className="sticky left-0 z-30 flex w-16 shrink-0 flex-col items-center justify-center gap-0.5 border-r border-border bg-card py-2 text-[11px] font-bold uppercase tracking-wide text-rose-700 dark:text-rose-300">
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
                      {dayMilestones.map((entry) => (
                        <button
                          key={entry.milestone.id}
                          type="button"
                          onClick={() => onSelectMilestone(entry)}
                          title={`${entry.timeLabel} · ${entry.milestone.title} (${entry.course.name})`}
                          className={cn(
                            "flex w-full flex-col items-start rounded-lg border px-2 py-1 text-left shadow-xs transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            MILESTONE_TYPE_BADGE_CLASS[entry.milestone.milestone_type],
                            entry.milestone.is_done && "line-through opacity-60"
                          )}
                        >
                          <span className="font-mono text-[11px] font-semibold tabular-nums opacity-85">
                            {entry.timeLabel}
                          </span>
                          <span className="line-clamp-2 w-full font-heading text-[12px] font-bold leading-tight">
                            {entry.milestone.title}
                          </span>
                          <span className="w-full truncate text-[11px] opacity-85">
                            {entry.course.emoji} {entry.course.name}
                          </span>
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Time Axis Body (Smart Compact Piecewise Axis) */}
          <div className="relative flex" style={{ height: `${compactAxis.totalHeightPx}px` }}>
            {/* Left Time Gutter */}
            <div className="sticky left-0 z-30 w-16 shrink-0 border-r border-border bg-card">
              {compactAxis.segments
                .filter((seg) => seg.kind === "gap")
                .map((seg) => (
                  <div
                    key={`gutter-gap-${seg.startMin}-${seg.endMin}`}
                    style={{ top: `${seg.topPx}px`, height: `${seg.heightPx}px` }}
                    aria-hidden="true"
                    className="absolute inset-x-0 flex items-center justify-center border-y border-dashed border-border/80 bg-muted/35 font-mono text-[11px] font-semibold text-muted-foreground"
                  >
                    ···
                  </div>
                ))}

              {compactAxis.hourTicks.map((tick) => {
                const isAtTop = tick.topPx <= 2;
                const isAtBottom = tick.topPx >= compactAxis.totalHeightPx - 2;
                return (
                  <div
                    key={tick.minute}
                    style={{ top: `${tick.topPx}px` }}
                    className={cn(
                      "absolute right-2 font-mono text-[11px] font-medium text-muted-foreground tabular-nums",
                      isAtTop
                        ? "translate-y-0.5"
                        : isAtBottom
                          ? "-translate-y-full pb-0.5"
                          : "-translate-y-1/2"
                    )}
                  >
                    {tick.label}
                  </div>
                );
              })}

              {/* Current-time badge pinned neatly in the left gutter */}
              {showLiveTimeLine && (
                <div
                  aria-label={`Giờ hiện tại ${vnNow.timeLabel}`}
                  style={{ top: `${liveTimeTopPx}px` }}
                  className="pointer-events-none absolute right-1 z-40 -translate-y-1/2 rounded-full bg-rose-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white shadow-sm tabular-nums"
                >
                  {vnNow.timeLabel}
                </div>
              )}
            </div>

            {/* 7 Day Columns Grid */}
            <div className="relative grid flex-1 grid-cols-7 divide-x divide-border">
              {/* Active Horizontal Gridlines */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                {compactAxis.hourTicks.map((tick) => (
                  <div
                    key={`line-${tick.minute}`}
                    style={{ top: `${tick.topPx}px` }}
                    className="absolute left-0 right-0 border-t border-border/50"
                  />
                ))}
              </div>

              {/* Collapsed Empty Gap Divider Bands */}
              {compactAxis.segments
                .filter((seg) => seg.kind === "gap")
                .map((seg) => (
                  <div
                    key={`grid-gap-${seg.startMin}-${seg.endMin}`}
                    data-testid="timetable-collapsed-gap"
                    style={{ top: `${seg.topPx}px`, height: `${seg.heightPx}px` }}
                    className="pointer-events-none absolute left-0 right-0 z-10 flex items-center justify-center border-y border-dashed border-border/80 bg-muted/35"
                  >
                    <span className="rounded-full border border-border/70 bg-card/90 px-2.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground tabular-nums shadow-xs">
                      {formatMinutesAsHHMM(seg.startMin)} – {formatMinutesAsHHMM(seg.endMin)} · Trống
                    </span>
                  </div>
                ))}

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
                const positioned = layoutOverlappingSessions(day.items, compactAxis);

                return (
                  <div
                    key={day.date}
                    className={cn("relative h-full", isToday && "bg-primary/[0.03]")}
                  >
                    {/* Clean Current Time Line inside Today's column (pill lives in left gutter to avoid covering cards) */}
                    {isToday && showLiveTimeLine && (
                      <div
                        aria-hidden="true"
                        style={{ top: `${liveTimeTopPx}px` }}
                        className="pointer-events-none absolute left-0 right-0 z-20 flex items-center"
                      >
                        <span className="relative -ml-1 flex h-2.5 w-2.5 shrink-0 items-center justify-center">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-75" />
                          <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-600" />
                        </span>
                        <div className="h-[2px] flex-1 bg-rose-600/85" />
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
                      const isCompact = heightPx < 66;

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
                            "absolute z-10 flex flex-col justify-between overflow-hidden rounded-xl border py-1.5 pr-2 pl-3 shadow-xs ring-1 ring-black/5 transition-shadow hover:z-20 hover:shadow-md dark:ring-white/10",
                            item.isCancelled
                              ? "border-border/80 bg-muted/75 opacity-75"
                              : cn(token.bg, token.border)
                          )}
                        >
                          {!item.isCancelled && (
                            <span
                              aria-hidden="true"
                              className={cn("absolute inset-y-1.5 left-1 w-1 rounded-full", token.dot)}
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => onSelectSession(toSelectedSession(item, day.date))}
                            className="flex min-h-0 w-full flex-1 flex-col items-start text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                          >
                            <div className="flex w-full items-center justify-between gap-1">
                              <span className="truncate font-mono text-[12px] font-semibold text-foreground/85 tabular-nums">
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
    );
  }

  return (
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
              onClick={() => onSelectDate(day.date)}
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
                {activeDayMilestones.map((entry) => (
                  <button
                    key={entry.milestone.id}
                    type="button"
                    onClick={() => onSelectMilestone(entry)}
                    className={cn(
                      "flex w-full flex-col gap-1.5 rounded-2xl border border-l-4 border-l-rose-500 p-3.5 text-left shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      MILESTONE_TYPE_BADGE_CLASS[entry.milestone.milestone_type],
                      entry.milestone.is_done && "opacity-65"
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-mono text-[13px] font-semibold tabular-nums">
                        <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                        {entry.timeLabel}
                      </span>
                      <span className="rounded-full bg-card/85 px-2.5 py-0.5 text-[12px] font-semibold text-foreground shadow-xs">
                        {MILESTONE_TYPE_LABELS[entry.milestone.milestone_type]}
                      </span>
                    </div>
                    <p
                      className={cn(
                        "font-heading text-[15px] font-bold leading-snug",
                        entry.milestone.is_done && "line-through"
                      )}
                    >
                      {entry.milestone.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium opacity-90">
                      <span>
                        {entry.course.emoji} {entry.course.name}
                      </span>
                      {entry.milestone.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3 shrink-0" />
                          {entry.milestone.location}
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
                <p className="text-xs text-muted-foreground">{emptyHint}</p>
              </div>
            ) : activeDayEntry.items.length > 0 ? (
              <div className="space-y-3">
                {activeDayEntry.items.map((item) => (
                  <SessionPillCard
                    key={`${activeDayEntry.date}-${item.schedule.id}-${item.effectiveStartTime}`}
                    item={item}
                    date={activeDayEntry.date}
                    onClick={onSelectSession}
                  />
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      )}
    </section>
  );
}
