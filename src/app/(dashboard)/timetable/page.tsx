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
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import {
  formatDateVnDayMonth,
  formatDateVnNumeric,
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
import {
  parseTimeMinutes,
  TimetableCalendarView,
  TimetableLiveBanner,
  type TimetableMilestoneEntry,
  type TimetableViewMode,
} from "@/components/academic/TimetableBoard";
import { NoelMiniTree } from "@/components/shared/NoelDecorations";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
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
} from "@/lib/timetable";
import type { Course, CourseMilestone } from "@/types/database";

export default function TimetablePage() {
  const queryClient = useQueryClient();

  const [vnNow, setVnNow] = useState<CurrentVnTimeInfo>(() => getCurrentVnTimeInfo());
  const todayVn = vnNow.dateStr;

  const [selectedSemesterId, setSelectedSemesterId] = useState<string>("");
  const [anchorDate, setAnchorDate] = useState<string>(() => getVnDateString(0));
  const [selectedDate, setSelectedDate] = useState<string>(() => getVnDateString(0));
  const [viewMode, setViewMode] = useState<TimetableViewMode>("week");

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

  // Responsive default: Day view on < 1024px, Time-Axis Week view on >= 1024px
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

  const activeCourses = useMemo(
    () => (timetable?.courses ?? []).filter((c) => !c.archived_at),
    [timetable?.courses]
  );

  const milestoneModalCourses = useMemo(() => {
    if (!editingMilestone) return activeCourses;
    const editingCourse = courseMap.get(editingMilestone.course_id);
    if (!editingCourse || !editingCourse.archived_at) return activeCourses;
    return [editingCourse, ...activeCourses];
  }, [activeCourses, courseMap, editingMilestone]);

  const milestonesByDate = useMemo(() => {
    const map = new Map<string, TimetableMilestoneEntry[]>();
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

  const handleOpenMilestone = (entry: TimetableMilestoneEntry) => {
    setEditingMilestone(entry.milestone);
    setMilestoneModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Top Controls Header */}
      <section className="relative overflow-hidden rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <NoelMiniTree className="absolute right-3 top-2.5 hidden h-9 w-8 opacity-90 sm:block" />
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between sm:pr-10">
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
        <TimetableLiveBanner
          currentSession={currentSession}
          nextSession={nextSession}
          minutesUntilNext={minutesUntilNext}
          currentRemainingMinutes={currentRemainingMinutes}
          todayVn={todayVn}
          onSelectSession={handleOpenSession}
        />

        {/* Week Navigation + Single View Toggle */}
        <div className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4">
          <div
            role="group"
            aria-label="Điều hướng tuần học"
            className="inline-flex h-11 items-center rounded-[10px] border border-border bg-background p-0.5 shadow-xs"
          >
            <button
              type="button"
              aria-label="Tuần trước"
              title="Tuần trước"
              onClick={() => shiftWeek(-7)}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[7px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span aria-hidden="true" className="h-4 w-px bg-border/80" />
            <button
              type="button"
              onClick={jumpToCurrentWeek}
              title="Về tuần hiện tại"
              className="inline-flex min-h-[44px] items-center rounded-[7px] px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Tuần này
            </button>
            <span aria-hidden="true" className="h-4 w-px bg-border/80" />
            <button
              type="button"
              aria-label="Tuần sau"
              title="Tuần sau"
              onClick={() => shiftWeek(7)}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[7px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
            className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[10px] border border-border bg-background text-foreground shadow-xs transition-colors hover:border-primary/45 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
              Hãy tạo môn học ở trang Phòng học trước khi xếp lịch học.
            </p>
            <Link
              href="/courses"
              className={cn(buttonVariants(), "min-h-[44px]")}
            >
              Đi tới trang Phòng học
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
      ) : (
        <TimetableCalendarView
          viewMode={viewMode}
          expandedWeek={expandedWeek}
          milestonesByDate={milestonesByDate}
          todayVn={todayVn}
          vnNow={vnNow}
          activeDayEntry={activeDayEntry}
          onSelectDate={setSelectedDate}
          onSelectSession={handleOpenSession}
          onSelectMilestone={handleOpenMilestone}
        />
      )}

      {/* Add Schedule Modal */}
      <ScheduleFormModal
        open={addScheduleOpen}
        onOpenChange={setAddScheduleOpen}
        courses={activeCourses}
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
        courses={milestoneModalCourses}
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
