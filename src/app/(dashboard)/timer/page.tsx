"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  BarChart3,
  Bell,
  BellOff,
  BookOpen,
  CheckCircle2,
  Clock,
  Coffee,
  Pause,
  Play,
  Plus,
  Square,
  Target,
  Timer as TimerIcon,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { NoelMiniTree } from "@/components/shared/NoelDecorations";
import { formatMmSs } from "@/components/timer/MiniTimerBar";
import { useStudyTimer } from "@/components/timer/StudyTimerContext";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { resolveClientRepository } from "@/lib/data/repository";
import { getVnDateString } from "@/lib/timetable";
import { cn, getCourseColorToken } from "@/lib/utils";
import type { Course, StudyGoal, StudySession, StudyTimerMode } from "@/types/database";

function formatMinutesLabel(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs === 0) return `${mins} phút`;
  if (mins === 0) return `${hrs} giờ`;
  return `${hrs}h ${mins}p`;
}

export default function StudyTimerPage() {
  const queryClient = useQueryClient();
  const {
    state,
    setCourse,
    setMode,
    setPomodoroDurations,
    setCountdownMinutes,
    setBellMuted,
    startTimer,
    pauseTimer,
    resumeTimer,
    startBreakPhase,
    stopTimer,
  } = useStudyTimer();

  const todayDate = useMemo(() => getVnDateString(0), []);
  const [activeTab, setActiveTab] = useState<"clock" | "goals" | "stats">("clock");
  const [goalDate, setGoalDate] = useState<string>(todayDate);
  const [statsRangeDays, setStatsRangeDays] = useState<7 | 30>(7);
  const [earlyStopDialogOpen, setEarlyStopDialogOpen] = useState(false);

  // Goal creator form
  const [goalCourseId, setGoalCourseId] = useState("");
  const [goalMinutes, setGoalMinutes] = useState(60);
  const [goalRepeatDaily, setGoalRepeatDaily] = useState(false);
  const [savingGoal, setSavingGoal] = useState(false);

  // Browser notification state
  const [notifPermission, setNotifPermission] = useState<string>("default");
  useEffect(() => {
    if (typeof window !== "undefined" && typeof Notification !== "undefined") {
      setNotifPermission(Notification.permission);
    }
  }, []);

  const rangeFromDate = useMemo(
    () => getVnDateString(-(statsRangeDays - 1)),
    [statsRangeDays]
  );

  const { data: courses = [], isLoading: coursesLoading } = useQuery<Course[]>({
    queryKey: ["timer-courses"],
    queryFn: async () => {
      const repo = await resolveClientRepository();
      const timetable = await repo.getTimetableData();
      return timetable.courses;
    },
  });

  const { data: goals = [], isLoading: goalsLoading } = useQuery<StudyGoal[]>({
    queryKey: ["study-goals", goalDate],
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.listStudyGoals(goalDate);
    },
  });

  const sessionsFromDate = goalDate < rangeFromDate ? goalDate : rangeFromDate;
  const sessionsToDate = goalDate > todayDate ? goalDate : todayDate;

  const { data: sessions = [], isLoading: sessionsLoading } = useQuery<StudySession[]>({
    queryKey: ["study-sessions", sessionsFromDate, sessionsToDate],
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.listStudySessions(sessionsFromDate, sessionsToDate);
    },
  });

  const refreshStats = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["study-sessions"] });
    void queryClient.invalidateQueries({ queryKey: ["study-goals"] });
  }, [queryClient]);

  useEffect(() => {
    window.addEventListener("tha:study-stats-updated", refreshStats);
    return () => window.removeEventListener("tha:study-stats-updated", refreshStats);
  }, [refreshStats]);

  const activeCourses = useMemo(
    () => courses.filter((c) => !c.archived_at),
    [courses]
  );

  // Auto-select first active course if unset
  useEffect(() => {
    if (activeCourses.length === 0) return;
    if (!state.courseId || !activeCourses.some((c) => c.id === state.courseId)) {
      setCourse(activeCourses[0].id, activeCourses[0].name);
    }
    if (!goalCourseId || !activeCourses.some((c) => c.id === goalCourseId)) {
      setGoalCourseId(activeCourses[0].id);
    }
  }, [activeCourses, state.courseId, goalCourseId, setCourse]);

  const courseMap = useMemo(
    () => new Map(courses.map((c) => [c.id, c])),
    [courses]
  );

  const goalDateSecondsByCourse = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      if (s.study_date === goalDate && s.phase === "focus") {
        map.set(s.course_id, (map.get(s.course_id) ?? 0) + s.actual_seconds);
      }
    }
    return map;
  }, [sessions, goalDate]);

  const todayTotalMinutes = useMemo(() => {
    let totalSec = 0;
    for (const s of sessions) {
      if (s.study_date === todayDate && s.phase === "focus") {
        totalSec += s.actual_seconds;
      }
    }
    return Math.round(totalSec / 60);
  }, [sessions, todayDate]);

  const rangeTotalMinutes = useMemo(() => {
    const totalSec = sessions
      .filter((s) => s.phase === "focus")
      .reduce((sum, s) => sum + s.actual_seconds, 0);
    return Math.round(totalSec / 60);
  }, [sessions]);

  const completedSessionsCount = useMemo(
    () => sessions.filter((s) => s.phase === "focus" && s.completed).length,
    [sessions]
  );

  // Stacked daily chart buckets
  const dailyBuckets = useMemo(() => {
    const list: Array<{
      date: string;
      shortLabel: string;
      totalMin: number;
      segments: Array<{ courseId: string; minutes: number }>;
    }> = [];

    for (let offset = -(statsRangeDays - 1); offset <= 0; offset += 1) {
      const dateStr = getVnDateString(offset);
      const daySessions = sessions.filter(
        (s) => s.study_date === dateStr && s.phase === "focus"
      );
      const perCourse = new Map<string, number>();
      let totalSec = 0;
      for (const s of daySessions) {
        totalSec += s.actual_seconds;
        perCourse.set(
          s.course_id,
          (perCourse.get(s.course_id) ?? 0) + s.actual_seconds
        );
      }
      const [, mm, dd] = dateStr.split("-");
      list.push({
        date: dateStr,
        shortLabel: `${dd}/${mm}`,
        totalMin: Math.round(totalSec / 60),
        segments: Array.from(perCourse.entries()).map(([courseId, sec]) => ({
          courseId,
          minutes: Math.max(1, Math.round(sec / 60)),
        })),
      });
    }
    return list;
  }, [sessions, statsRangeDays]);

  const maxDailyMin = useMemo(
    () => Math.max(30, ...dailyBuckets.map((b) => b.totalMin)),
    [dailyBuckets]
  );

  const courseBreakdown = useMemo(() => {
    const map = new Map<string, { minutes: number; count: number; todayMinutes: number }>();
    for (const s of sessions) {
      if (s.phase !== "focus") continue;
      const prev = map.get(s.course_id) ?? { minutes: 0, count: 0, todayMinutes: 0 };
      const mins = Math.round(s.actual_seconds / 60);
      map.set(s.course_id, {
        minutes: prev.minutes + mins,
        count: prev.count + 1,
        todayMinutes: prev.todayMinutes + (s.study_date === todayDate ? mins : 0),
      });
    }
    return Array.from(map.entries())
      .map(([courseId, data]) => ({
        course: courseMap.get(courseId) ?? null,
        courseId,
        ...data,
      }))
      .sort((a, b) => b.minutes - a.minutes);
  }, [sessions, courseMap, todayDate]);

  const handleRequestNotifications = async () => {
    if (typeof window === "undefined" || typeof Notification === "undefined") {
      toast.info("Trình duyệt này không hỗ trợ thông báo đẩy.");
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
      if (result === "granted") {
        toast.success("Đã bật thông báo hết giờ trên trình duyệt!");
      } else {
        toast.info("Bạn có thể vẫn nghe chuông trực tiếp khi mở ứng dụng.");
      }
    } catch {
      toast.error("Không thể yêu cầu quyền thông báo.");
    }
  };

  const handleStopClick = () => {
    if (state.phase === "focus" && state.elapsedSeconds >= 300) {
      setEarlyStopDialogOpen(true);
    } else if (state.mode === "stopwatch" && state.elapsedSeconds >= 60) {
      void stopTimer(true);
    } else {
      void stopTimer(false);
    }
  };

  const handleSaveGoal = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!goalCourseId) {
      toast.error("Hãy chọn môn học.");
      return;
    }
    setSavingGoal(true);
    try {
      const repo = await resolveClientRepository();
      await repo.upsertStudyGoal({
        course_id: goalCourseId,
        target_date: goalDate,
        repeat_daily: goalRepeatDaily,
        target_minutes: goalMinutes,
      });
      refreshStats();
      toast.success("Đã lưu kế hoạch giờ học!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu kế hoạch.");
    } finally {
      setSavingGoal(false);
    }
  };

  const handleDeleteGoal = async (id: string) => {
    try {
      const repo = await resolveClientRepository();
      await repo.deleteStudyGoal(id);
      refreshStats();
      toast.success("Đã xóa mục tiêu.");
    } catch {
      toast.error("Không thể xóa mục tiêu.");
    }
  };

  const isActiveOrPaused = state.status === "running" || state.status === "paused";
  const displaySec =
    state.mode === "stopwatch" ? state.elapsedSeconds : state.remainingSeconds;
  const progressPct =
    state.mode === "stopwatch" || state.plannedSeconds <= 0
      ? 100
      : Math.min(
          100,
          Math.max(0, Math.round((state.elapsedSeconds / state.plannedSeconds) * 100))
        );

  const ringRadius = 96;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressPct / 100);

  return (
    <div className="space-y-5">
      {/* Compact Header */}
      <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-extrabold tracking-tight text-foreground">
            Hẹn giờ học
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="px-3 py-1 font-mono text-xs">
            Hôm nay: {formatMinutesLabel(todayTotalMinutes)}
          </Badge>
          <Button
            type="button"
            size="sm"
            variant={state.bellMuted ? "outline" : "secondary"}
            onClick={() => setBellMuted(!state.bellMuted)}
          >
            {state.bellMuted ? (
              <BellOff className="h-4 w-4 text-muted-foreground" />
            ) : (
              <Bell className="h-4 w-4 text-primary" />
            )}
            Chuông: {state.bellMuted ? "TẮT" : "BẬT"}
          </Button>
          {notifPermission !== "granted" && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleRequestNotifications}
            >
              Bật thông báo nền
            </Button>
          )}
        </div>
      </section>

      {/* 3-Tab Switcher */}
      <div
        role="tablist"
        aria-label="Chức năng đồng hồ học"
        className="grid w-full grid-cols-3 gap-1 rounded-2xl border border-border bg-card p-1 shadow-sm sm:inline-flex sm:w-auto sm:flex-wrap sm:items-center"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "clock"}
          onClick={() => setActiveTab("clock")}
          className={cn(
            "inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-xs font-semibold transition-colors sm:gap-1.5 sm:px-4 sm:text-sm",
            activeTab === "clock"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <TimerIcon className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
          <span className="truncate">Đồng hồ</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "goals"}
          onClick={() => setActiveTab("goals")}
          className={cn(
            "inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-xs font-semibold transition-colors sm:gap-1.5 sm:px-4 sm:text-sm",
            activeTab === "goals"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <Target className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
          <span className="truncate">Kế hoạch ({goals.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "stats"}
          onClick={() => setActiveTab("stats")}
          className={cn(
            "inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-xs font-semibold transition-colors sm:gap-1.5 sm:px-4 sm:text-sm",
            activeTab === "stats"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <BarChart3 className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
          <span className="truncate">Thống kê</span>
        </button>
      </div>

      {/* TAB 1: CLOCK */}
      {activeTab === "clock" && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
          {/* Clock Card */}
          <Card className="relative overflow-hidden md:col-span-7">
            <NoelMiniTree className="absolute right-3 top-3 hidden h-9 w-8 opacity-90 sm:block" />
            <CardContent className="flex flex-col items-center gap-6 p-6">
              {/* Mode Selector */}
              <div className="inline-flex flex-wrap justify-center gap-1.5 rounded-2xl bg-secondary/75 p-1">
                {(
                  [
                    { id: "pomodoro", label: "Pomodoro" },
                    { id: "countdown", label: "Đếm ngược" },
                    { id: "stopwatch", label: "Bấm giờ" },
                  ] as Array<{ id: StudyTimerMode; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isActiveOrPaused}
                    onClick={() => setMode(item.id)}
                    className={cn(
                      "rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors disabled:opacity-60 sm:text-sm",
                      state.mode === item.id
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Break Badge (when on break) + Pomodoro Cycle Dots */}
              {(state.phase !== "focus" || state.mode === "pomodoro") && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {state.phase !== "focus" && (
                    <Badge variant="secondary" className="px-3 py-1 text-xs">
                      {state.phase === "short_break" ? "Nghỉ ngắn" : "Nghỉ dài"}
                    </Badge>
                  )}
                  {state.mode === "pomodoro" && (
                    <div className="flex items-center gap-1" title="Chu kỳ Pomodoro">
                      {[0, 1, 2, 3].map((dotIdx) => (
                        <span
                          key={dotIdx}
                          className={cn(
                            "h-2.5 w-2.5 rounded-full transition-colors",
                            dotIdx < state.pomodoroCycleCount % 4
                              ? "bg-primary"
                              : "bg-secondary"
                          )}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Progress Ring & Digital Readout */}
              <div className="relative flex h-56 w-56 items-center justify-center">
                <svg className="h-full w-full -rotate-90" viewBox="0 0 220 220">
                  <circle
                    cx="110"
                    cy="110"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="12"
                    className="text-secondary"
                  />
                  <circle
                    cx="110"
                    cy="110"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className="text-primary transition-[stroke-dashoffset] duration-300"
                  />
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-mono text-4xl font-extrabold tracking-tight tabular-nums text-foreground sm:text-5xl">
                    {formatMmSs(displaySec)}
                  </span>
                  <span className="mt-1 max-w-[150px] truncate text-xs font-medium text-muted-foreground">
                    {state.courseName || "Chưa chọn môn"}
                  </span>
                </div>
              </div>

              {/* Action Controls */}
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {state.status === "idle" && (
                  <Button
                    type="button"
                    size="lg"
                    disabled={courses.length === 0}
                    onClick={startTimer}
                    className="min-h-[48px] px-7"
                  >
                    <Play className="h-4 w-4" />
                    Bắt đầu học
                  </Button>
                )}

                {state.status === "running" && (
                  <>
                    <Button
                      type="button"
                      size="lg"
                      variant="secondary"
                      onClick={pauseTimer}
                      className="min-h-[48px]"
                    >
                      <Pause className="h-4 w-4" />
                      Tạm dừng
                    </Button>
                    <Button
                      type="button"
                      size="lg"
                      variant="outline"
                      onClick={handleStopClick}
                      className="min-h-[48px]"
                    >
                      <Square className="h-4 w-4" />
                      Dừng
                    </Button>
                  </>
                )}

                {state.status === "paused" && (
                  <>
                    <Button
                      type="button"
                      size="lg"
                      onClick={resumeTimer}
                      className="min-h-[48px]"
                    >
                      <Play className="h-4 w-4" />
                      Tiếp tục
                    </Button>
                    <Button
                      type="button"
                      size="lg"
                      variant="outline"
                      onClick={handleStopClick}
                      className="min-h-[48px]"
                    >
                      <Square className="h-4 w-4" />
                      Kết thúc
                    </Button>
                  </>
                )}

                {state.status === "idle" && state.mode === "pomodoro" && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => startBreakPhase(false)}
                    className="min-h-[48px]"
                  >
                    <Coffee className="h-4 w-4" />
                    Nghỉ {state.pomodoroShortBreakMin}p
                  </Button>
                )}

                {state.courseId && (
                  <Link
                    href={`/courses/${state.courseId}`}
                    className={cn(
                      buttonVariants({ variant: "outline", size: "lg" }),
                      "min-h-[48px]"
                    )}
                  >
                    <BookOpen className="h-4 w-4 text-primary" />
                    Vào môn học
                    <ArrowUpRight className="h-4 w-4" />
                  </Link>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Timer Config Card */}
          <Card className="md:col-span-5">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Thiết lập phiên học</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-foreground" htmlFor="timer-course">
                    Môn học đang học
                  </label>
                  {state.courseId && (
                    <Link
                      href={`/courses/${state.courseId}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      Mở môn học
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
                {coursesLoading ? (
                  <Skeleton className="h-11 w-full rounded-xl" />
                ) : activeCourses.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
                    Bạn chưa có môn học đang mở nào. Hãy tạo ít nhất 1 môn trong mục Phòng học.
                  </p>
                ) : (
                  <Select
                    id="timer-course"
                    disabled={isActiveOrPaused}
                    value={state.courseId}
                    onValueChange={(nextId) => {
                      const found = courseMap.get(nextId);
                      setCourse(nextId, found?.name ?? "");
                    }}
                    options={activeCourses.map((c) => ({
                      value: c.id,
                      label: `${c.emoji} ${c.name}`,
                    }))}
                  />
                )}
              </div>

              {state.mode === "pomodoro" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={
                        state.pomodoroFocusMin === 25 && state.pomodoroShortBreakMin === 5
                          ? "secondary"
                          : "outline"
                      }
                      disabled={isActiveOrPaused}
                      onClick={() => setPomodoroDurations(25, 5, 15)}
                    >
                      Chuẩn 25/5p
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={
                        state.pomodoroFocusMin === 50 && state.pomodoroShortBreakMin === 10
                          ? "secondary"
                          : "outline"
                      }
                      disabled={isActiveOrPaused}
                      onClick={() => setPomodoroDurations(50, 10, 20)}
                    >
                      Học sâu 50/10p
                    </Button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <label htmlFor="pomo-focus-min" className="text-xs font-semibold text-muted-foreground">
                        Học (p)
                      </label>
                      <Input
                        id="pomo-focus-min"
                        type="number"
                        min={1}
                        max={180}
                        disabled={isActiveOrPaused}
                        value={state.pomodoroFocusMin}
                        onChange={(e) =>
                          setPomodoroDurations(
                            Number(e.target.value) || 25,
                            state.pomodoroShortBreakMin,
                            state.pomodoroLongBreakMin
                          )
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="pomo-short-break-min" className="text-xs font-semibold text-muted-foreground">
                        Nghỉ ngắn
                      </label>
                      <Input
                        id="pomo-short-break-min"
                        type="number"
                        min={1}
                        max={60}
                        disabled={isActiveOrPaused}
                        value={state.pomodoroShortBreakMin}
                        onChange={(e) =>
                          setPomodoroDurations(
                            state.pomodoroFocusMin,
                            Number(e.target.value) || 5,
                            state.pomodoroLongBreakMin
                          )
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="pomo-long-break-min" className="text-xs font-semibold text-muted-foreground">
                        Nghỉ dài
                      </label>
                      <Input
                        id="pomo-long-break-min"
                        type="number"
                        min={1}
                        max={90}
                        disabled={isActiveOrPaused}
                        value={state.pomodoroLongBreakMin}
                        onChange={(e) =>
                          setPomodoroDurations(
                            state.pomodoroFocusMin,
                            state.pomodoroShortBreakMin,
                            Number(e.target.value) || 15
                          )
                        }
                      />
                    </div>
                  </div>
                </div>
              )}

              {state.mode === "countdown" && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {[15, 30, 45, 60, 90].map((min) => (
                      <Button
                        key={min}
                        type="button"
                        size="sm"
                        variant={state.countdownMinutes === min ? "secondary" : "outline"}
                        disabled={isActiveOrPaused}
                        onClick={() => setCountdownMinutes(min)}
                      >
                        {min} phút
                      </Button>
                    ))}
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="countdown-custom-min" className="text-xs font-semibold text-muted-foreground">
                      Tự nhập số phút
                    </label>
                    <Input
                      id="countdown-custom-min"
                      type="number"
                      min={1}
                      max={360}
                      disabled={isActiveOrPaused}
                      value={state.countdownMinutes}
                      onChange={(e) =>
                        setCountdownMinutes(Number(e.target.value) || 30)
                      }
                    />
                  </div>
                </div>
              )}

              {state.mode === "stopwatch" && (
                <p className="rounded-xl border border-border bg-secondary/35 p-3 text-xs text-muted-foreground">
                  Chế độ Bấm giờ đếm tăng dần tự do. Khi bấm <strong>Dừng</strong> (nếu ≥ 1 phút), hệ thống sẽ lưu lại số phút thực học vào môn bạn đã chọn.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: DAILY PER-COURSE GOALS (WITH REPEAT TOGGLE) */}
      {activeTab === "goals" && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
          <Card className="md:col-span-5">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Đặt mục tiêu giờ học</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveGoal} className="space-y-3.5">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground" htmlFor="goal-date">
                    Ngày áp dụng
                  </label>
                  <Input
                    id="goal-date"
                    type="date"
                    value={goalDate}
                    onChange={(e) => setGoalDate(e.target.value)}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground" htmlFor="goal-course">
                    Môn học
                  </label>
                  <Select
                    id="goal-course"
                    value={goalCourseId}
                    onValueChange={setGoalCourseId}
                    options={activeCourses.map((c) => ({
                      value: c.id,
                      label: `${c.emoji} ${c.name}`,
                    }))}
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="goal-target-minutes" className="text-xs font-semibold text-foreground">
                    Thời lượng mục tiêu (phút)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {[30, 60, 90, 120, 180].map((m) => (
                      <Button
                        key={m}
                        type="button"
                        size="sm"
                        variant={goalMinutes === m ? "secondary" : "outline"}
                        onClick={() => setGoalMinutes(m)}
                      >
                        {formatMinutesLabel(m)}
                      </Button>
                    ))}
                  </div>
                  <Input
                    id="goal-target-minutes"
                    type="number"
                    min={5}
                    max={1440}
                    value={goalMinutes}
                    onChange={(e) => setGoalMinutes(Number(e.target.value) || 30)}
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-secondary/30 p-3 text-sm font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={goalRepeatDaily}
                    onChange={(e) => setGoalRepeatDaily(e.target.checked)}
                    className="h-4 w-4 rounded border-input accent-primary"
                  />
                  <span>Lặp lại mục tiêu này hàng ngày</span>
                </label>

                <Button type="submit" disabled={savingGoal || activeCourses.length === 0} className="w-full">
                  <Plus className="h-4 w-4" />
                  Lưu mục tiêu
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="md:col-span-7">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Tiến độ mục tiêu ({goalDate === todayDate ? "Hôm nay" : goalDate})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {goalsLoading ? (
                <Skeleton className="h-28 w-full rounded-2xl" />
              ) : goals.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-border bg-secondary/25 p-6 text-center text-sm text-muted-foreground">
                  Chưa có mục tiêu nào cho ngày này. Hãy thêm mục tiêu cho môn học ở cột bên!
                </p>
              ) : (
                <ul className="space-y-3">
                  {goals.map((g) => {
                    const course = courseMap.get(g.course_id);
                    const token = getCourseColorToken(course?.color_token);
                    const studiedMinutes = Math.round(
                      (goalDateSecondsByCourse.get(g.course_id) ?? 0) / 60
                    );
                    const pct = Math.min(
                      100,
                      Math.round((studiedMinutes / Math.max(1, g.target_minutes)) * 100)
                    );
                    const done = studiedMinutes >= g.target_minutes;

                    return (
                      <li
                        key={g.id}
                        className="rounded-2xl border border-border bg-background/60 p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={cn(
                                "rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                                token.badge
                              )}
                            >
                              {course ? `${course.emoji} ${course.name}` : "Môn học"}
                            </span>
                            <Badge variant="outline" className="text-xs">
                              {g.repeat_daily ? "Lặp hàng ngày" : "Chỉ ngày này"}
                            </Badge>
                            {done && (
                              <Badge variant="success" className="text-xs">
                                <CheckCircle2 className="h-3 w-3" />
                                Đạt mục tiêu
                              </Badge>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                if (course) setCourse(course.id, course.name);
                                setActiveTab("clock");
                              }}
                            >
                              <Play className="h-3.5 w-3.5" />
                              Học ngay
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label="Xóa mục tiêu"
                              onClick={() => void handleDeleteGoal(g.id)}
                              className="h-9 w-9 text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <Progress value={pct} className="h-2" />
                          <div className="flex items-center justify-between font-mono text-xs text-muted-foreground">
                            <span>
                              {goalDate === todayDate
                                ? `Hôm nay: ${formatMinutesLabel(studiedMinutes)} / ${formatMinutesLabel(g.target_minutes)}`
                                : `Ngày ${goalDate}: ${formatMinutesLabel(studiedMinutes)} / ${formatMinutesLabel(g.target_minutes)}`}
                            </span>
                            <span>{pct}%</span>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: ANALYTICS (DAILY & PER-COURSE) */}
      {activeTab === "stats" && (
        <div className="space-y-5">
          {/* Summary Strip */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Card>
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Học hôm nay</p>
                  <p className="mt-0.5 font-heading text-xl font-extrabold text-foreground">
                    {formatMinutesLabel(todayTotalMinutes)}
                  </p>
                </div>
                <Clock className="h-6 w-6 text-primary" />
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">
                    Tổng {statsRangeDays} ngày
                  </p>
                  <p className="mt-0.5 font-heading text-xl font-extrabold text-foreground">
                    {formatMinutesLabel(rangeTotalMinutes)}
                  </p>
                </div>
                <BarChart3 className="h-6 w-6 text-primary" />
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Phiên hoàn thành</p>
                  <p className="mt-0.5 font-heading text-xl font-extrabold text-foreground">
                    {completedSessionsCount} phiên
                  </p>
                </div>
                <CheckCircle2 className="h-6 w-6 text-primary" />
              </CardContent>
            </Card>
          </div>

          {/* Stacked Bar Chart */}
          <Card>
            <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="text-base">
                Biểu đồ giờ học theo ngày ({statsRangeDays} ngày gần nhất)
              </CardTitle>
              <div className="inline-flex gap-1 rounded-xl bg-secondary p-1">
                <button
                  type="button"
                  onClick={() => setStatsRangeDays(7)}
                  className={cn(
                    "rounded-lg px-3 py-1 text-xs font-semibold transition-colors",
                    statsRangeDays === 7
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  7 ngày
                </button>
                <button
                  type="button"
                  onClick={() => setStatsRangeDays(30)}
                  className={cn(
                    "rounded-lg px-3 py-1 text-xs font-semibold transition-colors",
                    statsRangeDays === 30
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  30 ngày
                </button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {sessionsLoading ? (
                <Skeleton className="h-52 w-full rounded-2xl" />
              ) : (
                <div className="overflow-x-auto pb-2">
                  <div
                    className={cn(
                      "flex h-52 items-end gap-1.5 pt-6",
                      statsRangeDays === 30 ? "min-w-[680px]" : "w-full"
                    )}
                  >
                    {dailyBuckets.map((bucket) => {
                      const heightPct = Math.round((bucket.totalMin / maxDailyMin) * 100);
                      return (
                        <div
                          key={bucket.date}
                          title={`${bucket.shortLabel}: ${formatMinutesLabel(bucket.totalMin)}`}
                          className="flex flex-1 flex-col items-center gap-1.5"
                        >
                          <span className="h-5 font-mono text-[12px] text-muted-foreground">
                            {bucket.totalMin > 0 ? `${bucket.totalMin}p` : ""}
                          </span>
                          <div className="flex h-36 w-full max-w-[36px] flex-col justify-end overflow-hidden rounded-t-xl bg-secondary/45">
                            {bucket.segments.map((seg) => {
                              const c = courseMap.get(seg.courseId);
                              const token = getCourseColorToken(c?.color_token);
                              const segPct =
                                bucket.totalMin > 0
                                  ? Math.max(4, Math.round((seg.minutes / bucket.totalMin) * heightPct))
                                  : 0;
                              return (
                                <div
                                  key={seg.courseId}
                                  style={{ height: `${segPct}%` }}
                                  className={cn("w-full", token.dot)}
                                  title={`${c?.name ?? "Môn học"}: ${seg.minutes} phút`}
                                />
                              );
                            })}
                          </div>
                          <span className="font-mono text-[12px] text-muted-foreground">
                            {statsRangeDays === 30 && Number(bucket.shortLabel.slice(0, 2)) % 3 !== 1
                              ? ""
                              : bucket.shortLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Per-Course Breakdown */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Chi tiết theo từng môn học</CardTitle>
            </CardHeader>
            <CardContent>
              {courseBreakdown.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
                  Chưa có dữ liệu phiên học nào trong khoảng thời gian này.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {courseBreakdown.map((item) => {
                    const token = getCourseColorToken(item.course?.color_token);
                    return (
                      <li
                        key={item.courseId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-background/60 p-3.5"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className={cn("h-3 w-3 rounded-full", token.dot)} />
                          <span className="font-heading text-sm font-bold text-foreground">
                            {item.course ? `${item.course.emoji} ${item.course.name}` : "Môn học"}
                          </span>
                          <Badge variant="outline" className="text-xs">
                            {item.count} phiên
                          </Badge>
                        </div>
                        <div className="flex items-center gap-3 font-mono text-xs">
                          <span className="text-muted-foreground">
                            Hôm nay: <strong>{formatMinutesLabel(item.todayMinutes)}</strong>
                          </span>
                          <span className="text-primary font-bold">
                            Tổng: {formatMinutesLabel(item.minutes)}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Early-Stop >= 5 Minutes Confirmation Dialog */}
      <Dialog open={earlyStopDialogOpen} onOpenChange={setEarlyStopDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Lưu lại thời gian vừa học?</DialogTitle>
            <DialogDescription>
              Bạn đã học được{" "}
              <strong className="text-foreground">
                {Math.max(1, Math.round(state.elapsedSeconds / 60))} phút
              </strong>
              . Bạn có muốn ghi nhận số phút này vào thống kê môn{" "}
              <strong className="text-foreground">{state.courseName || "đang chọn"}</strong> không?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4 flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setEarlyStopDialogOpen(false);
                void stopTimer(false);
              }}
            >
              Không lưu, đặt lại
            </Button>
            <Button
              type="button"
              onClick={() => {
                setEarlyStopDialogOpen(false);
                void stopTimer(true);
              }}
            >
              Lưu {Math.max(1, Math.round(state.elapsedSeconds / 60))} phút
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
