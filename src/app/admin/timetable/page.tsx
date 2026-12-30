"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  LayoutGrid,
  List,
  Loader2,
  LogOut,
  MapPin,
  RefreshCw,
  ShieldCheck,
  User,
  Users,
} from "lucide-react";
import {
  DAY_OF_WEEK_LABELS,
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
import {
  isValidHttpUrl,
  parseTimeMinutes,
  TimetableCalendarView,
  TimetableLiveBanner,
  type TimetableMilestoneEntry,
  type TimetableViewMode,
} from "@/components/academic/TimetableBoard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { AdminTimetableUser } from "@/app/api/admin/timetable/users/route";
import type { TimetableData } from "@/lib/data/repository";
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
import { cn } from "@/lib/utils";
import type { Course } from "@/types/database";

class UnauthorizedError extends Error {
  constructor() {
    super("Unauthorized");
    this.name = "UnauthorizedError";
  }
}

interface SessionStatus {
  authenticated: boolean;
  configured: boolean;
  username: string | null;
}

export default function AdminTimetablePage() {
  const queryClient = useQueryClient();

  const [sessionState, setSessionState] = useState<SessionStatus | null>(null);
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [vnNow, setVnNow] = useState<CurrentVnTimeInfo>(() => getCurrentVnTimeInfo());
  const todayVn = vnNow.dateStr;

  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [selectedSemesterId, setSelectedSemesterId] = useState<string>("");
  const [anchorDate, setAnchorDate] = useState<string>(() => getVnDateString(0));
  const [selectedDate, setSelectedDate] = useState<string>(() => getVnDateString(0));
  const [viewMode, setViewMode] = useState<TimetableViewMode>("week");

  const [selectedSession, setSelectedSession] = useState<SelectedTimetableSession | null>(null);
  const [selectedMilestone, setSelectedMilestone] = useState<TimetableMilestoneEntry | null>(null);

  useEffect(() => {
    setVnNow(getCurrentVnTimeInfo());
    const timer = window.setInterval(() => {
      setVnNow(getCurrentVnTimeInfo());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setViewMode("day");
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/timetable/session", { cache: "no-store" })
      .then((res) => res.json())
      .then((data: SessionStatus) => {
        if (active) setSessionState(data);
      })
      .catch(() => {
        if (active) {
          setSessionState({ authenticated: false, configured: true, username: null });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const isAuthenticated = Boolean(sessionState?.authenticated);

  const {
    data: usersData,
    isLoading: usersLoading,
    isError: usersError,
    error: usersErrorObj,
    refetch: refetchUsers,
  } = useQuery<{ users: AdminTimetableUser[] }>({
    queryKey: ["admin-timetable-users"],
    enabled: isAuthenticated,
    retry: false,
    queryFn: async () => {
      const res = await fetch("/api/admin/timetable/users", { cache: "no-store" });
      if (res.status === 401) throw new UnauthorizedError();
      const json = (await res.json()) as { users?: AdminTimetableUser[]; error?: string };
      if (!res.ok) {
        throw new Error(json.error || "Không thể tải danh sách tài khoản.");
      }
      return { users: json.users ?? [] };
    },
  });

  const users = useMemo(() => usersData?.users ?? [], [usersData]);

  useEffect(() => {
    if (!selectedUserId && users.length > 0) {
      setSelectedUserId(users[0].id);
    }
  }, [selectedUserId, users]);

  const {
    data: timetable,
    isLoading: timetableLoading,
    isFetching: timetableFetching,
    isError: timetableError,
    error: timetableErrorObj,
    refetch: refetchTimetable,
  } = useQuery<TimetableData>({
    queryKey: ["admin-timetable-data", selectedUserId, selectedSemesterId],
    enabled: isAuthenticated && Boolean(selectedUserId),
    retry: false,
    queryFn: async () => {
      const params = new URLSearchParams({ userId: selectedUserId });
      if (selectedSemesterId) params.set("semesterId", selectedSemesterId);
      const res = await fetch(`/api/admin/timetable/data?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.status === 401) throw new UnauthorizedError();
      const json = (await res.json()) as TimetableData & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || "Không thể tải thời khóa biểu.");
      }
      return json;
    },
  });

  useEffect(() => {
    if (
      usersErrorObj instanceof UnauthorizedError ||
      timetableErrorObj instanceof UnauthorizedError
    ) {
      setSessionState((prev) => ({
        authenticated: false,
        configured: prev?.configured ?? true,
        username: null,
      }));
      queryClient.removeQueries({ queryKey: ["admin-timetable-users"] });
      queryClient.removeQueries({ queryKey: ["admin-timetable-data"] });
    }
  }, [usersErrorObj, timetableErrorObj, queryClient]);

  useEffect(() => {
    if (!selectedSemesterId && timetable?.selectedSemester?.id) {
      setSelectedSemesterId(timetable.selectedSemester.id);
    }
  }, [selectedSemesterId, timetable?.selectedSemester?.id]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError(null);
    try {
      const res = await fetch("/api/admin/timetable/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const json = (await res.json()) as {
        authenticated?: boolean;
        username?: string;
        error?: string;
      };
      if (!res.ok || !json.authenticated) {
        setLoginError(json.error || "Đăng nhập thất bại.");
        return;
      }
      setPassword("");
      setSessionState({
        authenticated: true,
        configured: true,
        username: json.username ?? username,
      });
    } catch {
      setLoginError("Không thể kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/admin/timetable/session", { method: "DELETE" });
    } finally {
      setSessionState((prev) => ({
        authenticated: false,
        configured: prev?.configured ?? true,
        username: null,
      }));
      setSelectedUserId("");
      setSelectedSemesterId("");
      setSelectedSession(null);
      setSelectedMilestone(null);
      queryClient.removeQueries({ queryKey: ["admin-timetable-users"] });
      queryClient.removeQueries({ queryKey: ["admin-timetable-data"] });
    }
  };

  const handleSelectUser = (nextUserId: string) => {
    setSelectedUserId(nextUserId);
    setSelectedSemesterId("");
    setSelectedSession(null);
    setSelectedMilestone(null);
  };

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

  const selectedUser = users.find((u) => u.id === selectedUserId) ?? null;

  if (sessionState === null) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          Đang kiểm tra phiên đăng nhập...
        </div>
      </main>
    );
  }

  if (!isAuthenticated) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
        <Card className="w-full max-w-md shadow-md">
          <CardContent className="space-y-5 p-6 sm:p-8">
            <div className="space-y-2 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <h1 className="font-heading text-2xl font-extrabold text-foreground">
                Quản trị · Thời khóa biểu
              </h1>
              <p className="text-sm text-muted-foreground">
                Đăng nhập bằng tài khoản quản trị để xem lịch học và lịch thi của các tài khoản trong hệ thống.
              </p>
            </div>

            {!sessionState.configured && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Máy chủ chưa cấu hình biến môi trường{" "}
                  <code className="font-mono font-semibold">ADMIN_VIEWER_PASSWORD</code>{" "}
                  và{" "}
                  <code className="font-mono font-semibold">ADMIN_SESSION_SECRET</code>.
                </span>
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-username"
                  className="text-sm font-semibold text-foreground"
                >
                  Tài khoản
                </label>
                <Input
                  id="admin-username"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-password"
                  className="text-sm font-semibold text-foreground"
                >
                  Mật khẩu
                </label>
                <div className="relative">
                  <Input
                    id="admin-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Nhập mật khẩu quản trị"
                    className="pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {loginError && (
                <div className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{loginError}</span>
                </div>
              )}

              <Button
                type="submit"
                disabled={loggingIn || !sessionState.configured}
                className="min-h-[44px] w-full"
              >
                {loggingIn && <Loader2 className="h-4 w-4 animate-spin" />}
                Đăng nhập
              </Button>
            </form>
          </CardContent>
        </Card>
      </main>
    );
  }

  const sessionOnlineUrl = isValidHttpUrl(selectedSession?.effectiveMeetingUrl)
    ? selectedSession.effectiveMeetingUrl
    : null;
  const milestoneVnParts = selectedMilestone
    ? getVnDateAndTimeFromIso(selectedMilestone.milestone.due_at)
    : null;

  return (
    <main className="min-h-screen bg-background px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Top Header Card */}
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary" className="gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                  Quản trị · Chỉ xem
                </Badge>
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
              {selectedUser && (
                <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Users className="h-4 w-4 text-primary" />
                  Đang xem:{" "}
                  <span className="font-semibold text-foreground">
                    {selectedUser.displayName}
                  </span>
                  {selectedUser.email && (
                    <span className="truncate">({selectedUser.email})</span>
                  )}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="w-full sm:w-64">
                <Select
                  aria-label="Chọn tài khoản cần xem lịch"
                  value={selectedUserId}
                  disabled={usersLoading || users.length === 0}
                  onValueChange={handleSelectUser}
                  options={users.map((u) => ({
                    value: u.id,
                    label: u.email ? `${u.displayName} (${u.email})` : u.displayName,
                  }))}
                />
              </div>

              {timetable && timetable.semesters.length > 0 && (
                <div className="w-full sm:w-48">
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
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Tải lại dữ liệu"
                  title="Tải lại dữ liệu"
                  className="h-11 w-11 min-h-[44px] min-w-[44px] shrink-0"
                  onClick={() => {
                    void refetchUsers();
                    if (selectedUserId) void refetchTimetable();
                  }}
                >
                  <RefreshCw
                    className={cn(
                      "h-4 w-4",
                      (timetableFetching || usersLoading) && "animate-spin"
                    )}
                  />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px] flex-1 sm:flex-initial"
                  onClick={handleLogout}
                >
                  <LogOut className="h-4 w-4" />
                  Đăng xuất
                </Button>
              </div>
            </div>
          </div>

          <TimetableLiveBanner
            currentSession={currentSession}
            nextSession={nextSession}
            minutesUntilNext={minutesUntilNext}
            currentRemainingMinutes={currentRemainingMinutes}
            todayVn={todayVn}
            onSelectSession={setSelectedSession}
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
              onClick={() => setViewMode((prev) => (prev === "week" ? "day" : "week"))}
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

        {/* States & Calendar */}
        {usersError ? (
          <Card className="border-destructive/40 bg-destructive/5">
            <CardContent className="flex flex-col gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-sm text-destructive">
                <AlertCircle className="h-5 w-5 shrink-0" />
                <span>
                  {usersErrorObj instanceof Error
                    ? usersErrorObj.message
                    : "Không thể tải danh sách tài khoản."}
                </span>
              </div>
              <Button variant="outline" size="sm" onClick={() => refetchUsers()}>
                <RefreshCw className="h-4 w-4" />
                Thử lại
              </Button>
            </CardContent>
          </Card>
        ) : !usersLoading && users.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              Chưa có tài khoản nào trong hệ thống.
            </CardContent>
          </Card>
        ) : timetableError ? (
          <Card className="border-destructive/40 bg-destructive/5">
            <CardContent className="flex flex-col gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-sm text-destructive">
                <AlertCircle className="h-5 w-5 shrink-0" />
                <span>
                  {timetableErrorObj instanceof Error
                    ? timetableErrorObj.message
                    : "Không thể tải Thời khóa biểu."}
                </span>
              </div>
              <Button variant="outline" size="sm" onClick={() => refetchTimetable()}>
                <RefreshCw className="h-4 w-4" />
                Thử lại
              </Button>
            </CardContent>
          </Card>
        ) : usersLoading || timetableLoading || !timetable ? (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-7">
            {Array.from({ length: 7 }).map((_, idx) => (
              <Skeleton key={idx} className="h-52 w-full rounded-2xl" />
            ))}
          </div>
        ) : timetable.courses.length === 0 ? (
          <Card>
            <CardContent className="space-y-1 p-8 text-center">
              <p className="font-heading text-base font-semibold text-foreground">
                Học kỳ này chưa có môn học nào
              </p>
              <p className="text-sm text-muted-foreground">
                Tài khoản đang chọn chưa tạo môn học hoặc lịch học trong học kỳ này.
              </p>
            </CardContent>
          </Card>
        ) : (
          <TimetableCalendarView
            viewMode={viewMode}
            expandedWeek={expandedWeek}
            milestonesByDate={milestonesByDate}
            todayVn={todayVn}
            vnNow={vnNow}
            activeDayEntry={activeDayEntry}
            onSelectDate={setSelectedDate}
            onSelectSession={setSelectedSession}
            onSelectMilestone={setSelectedMilestone}
            emptyHint="Tài khoản này không có lịch học hoặc lịch thi trong ngày này."
          />
        )}
      </div>

      {/* Read-only Class Session Detail Dialog */}
      <Dialog
        open={Boolean(selectedSession)}
        onOpenChange={(open) => {
          if (!open) setSelectedSession(null);
        }}
      >
        <DialogContent className="max-w-lg">
          {selectedSession && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2 pr-8">
                  <span
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                      SESSION_TYPE_BADGE_CLASS[selectedSession.schedule.session_type]
                    )}
                  >
                    {SESSION_TYPE_LABELS[selectedSession.schedule.session_type]}
                  </span>
                  {selectedSession.effectiveDeliveryMode === "online" && (
                    <Badge
                      variant="secondary"
                      className="border-sky-300 bg-sky-100 text-sky-900 dark:border-sky-800 dark:bg-sky-950/70 dark:text-sky-200"
                    >
                      <Globe className="h-3 w-3" />
                      Online
                    </Badge>
                  )}
                  {selectedSession.exception && (
                    <Badge
                      variant={selectedSession.isCancelled ? "destructive" : "warning"}
                    >
                      {EXCEPTION_TYPE_LABELS[selectedSession.exception.exception_type]}
                    </Badge>
                  )}
                </div>
                <DialogTitle className="mt-1">
                  {selectedSession.course.emoji} {selectedSession.course.name}
                </DialogTitle>
                <DialogDescription>
                  {DAY_OF_WEEK_LABELS[selectedSession.schedule.day_of_week]} ·{" "}
                  {formatDateVnNumeric(selectedSession.date)}
                </DialogDescription>
              </DialogHeader>

              <div className="mt-3 space-y-3 text-sm">
                <div className="flex items-center gap-2 text-foreground">
                  <Clock className="h-4 w-4 shrink-0 text-primary" />
                  <span className="font-mono font-semibold tabular-nums">
                    {formatTimeShort(selectedSession.effectiveStartTime)}–
                    {formatTimeShort(selectedSession.effectiveEndTime)}
                  </span>
                </div>

                {selectedSession.effectiveDeliveryMode === "online" ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/70 p-3 dark:border-sky-900 dark:bg-sky-950/40">
                    <div className="flex items-center gap-2 text-sky-900 dark:text-sky-200">
                      <Globe className="h-4 w-4 shrink-0" />
                      <span className="font-medium">
                        {selectedSession.effectiveMeetingPlatform || "Học trực tuyến"}
                      </span>
                    </div>
                    {sessionOnlineUrl && !selectedSession.isCancelled && (
                      <a
                        href={sessionOnlineUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Vào lớp
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-foreground">
                    <MapPin className="h-4 w-4 shrink-0 text-primary" />
                    <span>{selectedSession.effectiveRoom || "Chưa ghi phòng"}</span>
                  </div>
                )}

                {selectedSession.schedule.instructor && (
                  <div className="flex items-center gap-2 text-foreground">
                    <User className="h-4 w-4 shrink-0 text-primary" />
                    <span>{selectedSession.schedule.instructor}</span>
                  </div>
                )}

                {selectedSession.exception?.note && (
                  <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                    <p className="mb-1 font-semibold text-foreground">Ghi chú thay đổi</p>
                    <p>{selectedSession.exception.note}</p>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Read-only Milestone / Exam Detail Dialog */}
      <Dialog
        open={Boolean(selectedMilestone)}
        onOpenChange={(open) => {
          if (!open) setSelectedMilestone(null);
        }}
      >
        <DialogContent className="max-w-lg">
          {selectedMilestone && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2 pr-8">
                  <span
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                      MILESTONE_TYPE_BADGE_CLASS[
                        selectedMilestone.milestone.milestone_type
                      ]
                    )}
                  >
                    {MILESTONE_TYPE_LABELS[selectedMilestone.milestone.milestone_type]}
                  </span>
                  <Badge
                    variant={selectedMilestone.milestone.is_done ? "success" : "outline"}
                  >
                    {selectedMilestone.milestone.is_done
                      ? "Đã hoàn thành"
                      : "Sắp diễn ra"}
                  </Badge>
                </div>
                <DialogTitle className="mt-1">
                  {selectedMilestone.milestone.title}
                </DialogTitle>
                <DialogDescription>
                  {selectedMilestone.course.emoji} {selectedMilestone.course.name}
                </DialogDescription>
              </DialogHeader>

              <div className="mt-3 space-y-3 text-sm">
                <div className="flex items-center gap-2 text-foreground">
                  <CalendarClock className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span className="font-mono font-semibold tabular-nums">
                    {milestoneVnParts
                      ? `${milestoneVnParts.time} · ${formatDateVnNumeric(milestoneVnParts.date)}`
                      : selectedMilestone.timeLabel}
                  </span>
                </div>

                {selectedMilestone.milestone.location && (
                  <div className="flex items-center gap-2 text-foreground">
                    <MapPin className="h-4 w-4 shrink-0 text-primary" />
                    <span>{selectedMilestone.milestone.location}</span>
                  </div>
                )}

                {selectedMilestone.milestone.note && (
                  <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                    <p className="mb-1 font-semibold text-foreground">Ghi chú</p>
                    <p className="whitespace-pre-wrap">
                      {selectedMilestone.milestone.note}
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}
