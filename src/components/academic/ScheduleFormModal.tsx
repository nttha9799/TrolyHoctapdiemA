"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Globe, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { getVnDateString, getVnDayOfWeekFromDate } from "@/lib/timetable";
import { cn } from "@/lib/utils";
import type {
  ClassSchedule,
  Course,
  DeliveryMode,
  RecurrenceType,
  SessionType,
} from "@/types/database";
import {
  DAY_OF_WEEK_LABELS,
  DAY_OF_WEEK_SHORT,
  formatTimeShort,
  MEETING_PLATFORM_PRESETS,
  normalizeTimeForDb,
  SESSION_TYPE_LABELS,
} from "./academic-labels";

export interface ScheduleFormValues {
  course_id: string;
  session_type: SessionType;
  day_of_week: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  start_time: string;
  end_time: string;
  room: string | null;
  instructor: string | null;
  recurrence_type: RecurrenceType;
  start_date: string | null;
  repeat_until: string | null;
  repeat_days: Array<1 | 2 | 3 | 4 | 5 | 6 | 7> | null;
  delivery_mode: DeliveryMode;
  meeting_url: string | null;
  meeting_platform: string | null;
}

export interface ScheduleFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courses: Course[];
  defaultCourseId?: string;
  defaultDayOfWeek?: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  defaultSemesterEndDate?: string | null;
  initialSchedule?: ClassSchedule | null;
  onSubmit: (values: ScheduleFormValues) => Promise<void>;
}

const SESSION_TYPES: SessionType[] = ["lecture", "lab", "seminar"];
const DAYS_OF_WEEK: Array<1 | 2 | 3 | 4 | 5 | 6 | 7> = [1, 2, 3, 4, 5, 6, 7];

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function ScheduleFormModal({
  open,
  onOpenChange,
  courses,
  defaultCourseId,
  defaultDayOfWeek = 1,
  defaultSemesterEndDate,
  initialSchedule,
  onSubmit,
}: ScheduleFormModalProps) {
  const formId = useId();
  const roomInputRef = useRef<HTMLInputElement | null>(null);
  const meetingUrlInputRef = useRef<HTMLInputElement | null>(null);

  const [courseId, setCourseId] = useState("");
  const [sessionType, setSessionType] = useState<SessionType>("lecture");
  const [startDate, setStartDate] = useState(() => getVnDateString(0));
  const [recurrenceType, setRecurrenceType] = useState<RecurrenceType>("weekly");
  const [repeatDays, setRepeatDays] = useState<Array<1 | 2 | 3 | 4 | 5 | 6 | 7>>([1]);
  const [repeatUntil, setRepeatUntil] = useState("");
  const [startTime, setStartTime] = useState("07:30");
  const [endTime, setEndTime] = useState("09:20");
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("offline");
  const [room, setRoom] = useState("");
  const [meetingPlatform, setMeetingPlatform] = useState<string>("Google Meet");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [instructor, setInstructor] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const todayVn = getVnDateString(0);

    if (initialSchedule) {
      setCourseId(initialSchedule.course_id);
      setSessionType(initialSchedule.session_type);
      setStartDate(initialSchedule.start_date || todayVn);
      setRecurrenceType(initialSchedule.recurrence_type ?? "weekly");
      const initialDays =
        initialSchedule.repeat_days && initialSchedule.repeat_days.length > 0
          ? initialSchedule.repeat_days
          : [initialSchedule.day_of_week];
      setRepeatDays(initialDays);
      setRepeatUntil(initialSchedule.repeat_until ?? defaultSemesterEndDate ?? "");
      setStartTime(formatTimeShort(initialSchedule.start_time));
      setEndTime(formatTimeShort(initialSchedule.end_time));
      setDeliveryMode(initialSchedule.delivery_mode ?? "offline");
      setRoom(initialSchedule.room ?? "");
      setMeetingPlatform(initialSchedule.meeting_platform || "Google Meet");
      setMeetingUrl(initialSchedule.meeting_url ?? "");
      setInstructor(initialSchedule.instructor ?? "");
    } else {
      const firstCourse =
        courses.find((c) => c.id === defaultCourseId) ?? courses[0] ?? null;
      setCourseId(firstCourse?.id ?? "");
      setSessionType("lecture");
      setStartDate(todayVn);
      setRecurrenceType("weekly");
      setRepeatDays([defaultDayOfWeek]);
      setRepeatUntil(defaultSemesterEndDate ?? "");
      setStartTime("07:30");
      setEndTime("09:20");
      setDeliveryMode("offline");
      setRoom("");
      setMeetingPlatform("Google Meet");
      setMeetingUrl("");
      setInstructor(firstCourse?.instructor_name ?? "");
    }
    setErrorMsg(null);
    setSubmitting(false);
  }, [
    open,
    initialSchedule,
    courses,
    defaultCourseId,
    defaultDayOfWeek,
    defaultSemesterEndDate,
  ]);

  const handleCourseChange = (nextCourseId: string) => {
    setCourseId(nextCourseId);
    if (!initialSchedule) {
      const found = courses.find((c) => c.id === nextCourseId);
      if (found?.instructor_name) {
        setInstructor(found.instructor_name);
      }
    }
  };

  const toggleRepeatDay = (day: 1 | 2 | 3 | 4 | 5 | 6 | 7) => {
    setRepeatDays((prev) => {
      if (prev.includes(day)) {
        if (prev.length === 1) return prev;
        return prev.filter((d) => d !== day);
      }
      return [...prev, day].sort((a, b) => a - b);
    });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!courseId) {
      setErrorMsg("Vui lòng chọn môn học.");
      return;
    }
    if (!startDate) {
      setErrorMsg("Vui lòng chọn ngày bắt đầu.");
      return;
    }
    if (!startTime || !endTime || endTime <= startTime) {
      setErrorMsg("Giờ kết thúc phải sau giờ bắt đầu.");
      return;
    }
    if (recurrenceType === "weekly") {
      if (repeatDays.length === 0) {
        setErrorMsg("Vui lòng chọn ít nhất một thứ trong tuần.");
        return;
      }
      if (repeatUntil && repeatUntil < startDate) {
        setErrorMsg("Ngày kết thúc lặp phải sau hoặc bằng ngày bắt đầu.");
        return;
      }
    }

    const trimmedUrl = meetingUrl.trim();
    if (deliveryMode === "online" && trimmedUrl && !isValidHttpUrl(trimmedUrl)) {
      setErrorMsg("Link phòng học Online cần bắt đầu bằng http:// hoặc https://");
      meetingUrlInputRef.current?.focus();
      return;
    }

    const resolvedDow =
      recurrenceType === "once"
        ? getVnDayOfWeekFromDate(startDate)
        : (repeatDays[0] ?? getVnDayOfWeekFromDate(startDate));

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onSubmit({
        course_id: courseId,
        session_type: sessionType,
        day_of_week: resolvedDow,
        start_time: normalizeTimeForDb(startTime),
        end_time: normalizeTimeForDb(endTime),
        room: deliveryMode === "offline" ? (room.trim() || null) : null,
        instructor: instructor.trim() || null,
        recurrence_type: recurrenceType,
        start_date: startDate,
        repeat_until: recurrenceType === "weekly" ? (repeatUntil.trim() || null) : null,
        repeat_days: recurrenceType === "weekly" ? repeatDays : null,
        delivery_mode: deliveryMode,
        meeting_url: deliveryMode === "online" ? (trimmedUrl || null) : null,
        meeting_platform: deliveryMode === "online" ? (meetingPlatform || null) : null,
      });
      onOpenChange(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể lưu lịch học.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {initialSchedule ? "Chỉnh sửa lịch học" : "Thêm lịch học"}
          </DialogTitle>
          <DialogDescription>
            Thiết lập ngày học, hình thức trực tiếp hoặc Online và lịch lặp hàng tuần.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor={`${formId}-course`} className="block text-sm font-medium">
              Môn học <span aria-hidden="true" className="text-destructive">*</span>
            </label>
            <Select
              id={`${formId}-course`}
              name="course_id"
              value={courseId}
              onValueChange={handleCourseChange}
              disabled={courses.length === 0}
              options={
                courses.length > 0
                  ? courses.map((c) => ({
                      value: c.id,
                      label: `${c.emoji} ${c.name}`,
                    }))
                  : [{ value: "", label: "Chưa có môn học trong học kỳ" }]
              }
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Loại buổi học</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {SESSION_TYPES.map((type) => {
                const selected = sessionType === type;
                return (
                  <label
                    key={type}
                    className={cn(
                      "flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border px-3 py-2 text-center text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-ring",
                      selected
                        ? "border-primary bg-primary/10 text-primary dark:bg-primary/20"
                        : "border-border bg-card text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                    )}
                  >
                    <input
                      type="radio"
                      name="session_type"
                      value={type}
                      checked={selected}
                      onChange={() => setSessionType(type)}
                      className="sr-only"
                    />
                    {SESSION_TYPE_LABELS[type]}
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* Delivery Mode: Offline vs Online */}
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Hình thức học</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label
                className={cn(
                  "flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-ring",
                  deliveryMode === "offline"
                    ? "border-primary bg-primary/10 text-primary dark:bg-primary/20"
                    : "border-border bg-card text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                )}
              >
                <input
                  type="radio"
                  name="delivery_mode"
                  value="offline"
                  checked={deliveryMode === "offline"}
                  onChange={() => setDeliveryMode("offline")}
                  className="sr-only"
                />
                <MapPin className="h-4 w-4 shrink-0" />
                Học trực tiếp (Offline)
              </label>

              <label
                className={cn(
                  "flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-ring",
                  deliveryMode === "online"
                    ? "border-primary bg-primary/10 text-primary dark:bg-primary/20"
                    : "border-border bg-card text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                )}
              >
                <input
                  type="radio"
                  name="delivery_mode"
                  value="online"
                  checked={deliveryMode === "online"}
                  onChange={() => setDeliveryMode("online")}
                  className="sr-only"
                />
                <Globe className="h-4 w-4 shrink-0" />
                Học trực tuyến (Online)
              </label>
            </div>
          </fieldset>

          {deliveryMode === "offline" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor={`${formId}-room`} className="block text-[14px] font-semibold">
                  Phòng học / Khoa phòng
                </label>
                <Input
                  ref={roomInputRef}
                  id={`${formId}-room`}
                  name="room"
                  value={room}
                  onChange={(e) => setRoom(e.target.value)}
                  placeholder="VD: P.302 hoặc BV Chợ Rẫy - Khoa Nội"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor={`${formId}-instructor`} className="block text-sm font-medium">
                  Giảng viên buổi học
                </label>
                <Input
                  id={`${formId}-instructor`}
                  name="instructor"
                  value={instructor}
                  onChange={(e) => setInstructor(e.target.value)}
                  placeholder="VD: TS. Nguyễn Văn Hùng"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-2xl border border-sky-200/80 bg-sky-50/40 p-3.5 dark:border-sky-900/60 dark:bg-sky-950/20">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor={`${formId}-platform`} className="block text-sm font-medium">
                    Nền tảng học Online
                  </label>
                  <Select
                    id={`${formId}-platform`}
                    name="meeting_platform"
                    value={meetingPlatform}
                    onValueChange={setMeetingPlatform}
                    options={MEETING_PLATFORM_PRESETS.map((p) => ({
                      value: p,
                      label: p,
                    }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`${formId}-instructor`} className="block text-sm font-medium">
                    Giảng viên buổi học
                  </label>
                  <Input
                    id={`${formId}-instructor`}
                    name="instructor"
                    value={instructor}
                    onChange={(e) => setInstructor(e.target.value)}
                    placeholder="VD: TS. Nguyễn Văn Hùng"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor={`${formId}-meeting-url`} className="block text-sm font-medium">
                  Link phòng học Online
                </label>
                <Input
                  ref={meetingUrlInputRef}
                  id={`${formId}-meeting-url`}
                  name="meeting_url"
                  type="url"
                  value={meetingUrl}
                  onChange={(e) => setMeetingUrl(e.target.value)}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="https://meet.google.com/..."
                />
              </div>
            </div>
          )}

          {/* Time & Start Date */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor={`${formId}-start-date`} className="block text-sm font-medium">
                Từ ngày <span aria-hidden="true" className="text-destructive">*</span>
              </label>
              <Input
                id={`${formId}-start-date`}
                name="start_date"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${formId}-start`} className="block text-sm font-medium">
                Giờ bắt đầu
              </label>
              <Input
                id={`${formId}-start`}
                name="start_time"
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${formId}-end`} className="block text-sm font-medium">
                Giờ kết thúc
              </label>
              <Input
                id={`${formId}-end`}
                name="end_time"
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="font-mono"
              />
            </div>
          </div>

          {/* Recurrence */}
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Tần suất lặp lại</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label
                className={cn(
                  "flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border px-3 py-2 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-ring",
                  recurrenceType === "once"
                    ? "border-primary bg-primary/10 text-primary dark:bg-primary/20"
                    : "border-border bg-card text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                )}
              >
                <input
                  type="radio"
                  name="recurrence_type"
                  value="once"
                  checked={recurrenceType === "once"}
                  onChange={() => setRecurrenceType("once")}
                  className="sr-only"
                />
                Chỉ 1 buổi (ngày này)
              </label>

              <label
                className={cn(
                  "flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border px-3 py-2 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-ring",
                  recurrenceType === "weekly"
                    ? "border-primary bg-primary/10 text-primary dark:bg-primary/20"
                    : "border-border bg-card text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                )}
              >
                <input
                  type="radio"
                  name="recurrence_type"
                  value="weekly"
                  checked={recurrenceType === "weekly"}
                  onChange={() => setRecurrenceType("weekly")}
                  className="sr-only"
                />
                Lặp lại hàng tuần
              </label>
            </div>
          </fieldset>

          {recurrenceType === "weekly" && (
            <div className="space-y-3 rounded-2xl border border-border bg-muted/25 p-3.5">
              <fieldset className="space-y-2">
                <legend className="text-xs font-semibold text-foreground">
                  Các thứ học trong tuần
                </legend>
                <div className="grid grid-cols-7 gap-1.5">
                  {DAYS_OF_WEEK.map((d) => {
                    const checked = repeatDays.includes(d);
                    return (
                      <label
                        key={d}
                        title={DAY_OF_WEEK_LABELS[d]}
                        className={cn(
                          "flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border text-xs font-semibold transition-colors focus-within:ring-2 focus-within:ring-ring",
                          checked
                            ? "border-primary bg-primary text-primary-foreground shadow-sm"
                            : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                        )}
                      >
                        <input
                          type="checkbox"
                          name="repeat_days"
                          value={d}
                          checked={checked}
                          onChange={() => toggleRepeatDay(d)}
                          className="sr-only"
                          aria-label={DAY_OF_WEEK_LABELS[d]}
                        />
                        {DAY_OF_WEEK_SHORT[d]}
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="space-y-1.5">
                <label htmlFor={`${formId}-repeat-until`} className="block text-xs font-medium">
                  Lặp đến ngày (tùy chọn)
                </label>
                <Input
                  id={`${formId}-repeat-until`}
                  name="repeat_until"
                  type="date"
                  value={repeatUntil}
                  onChange={(e) => setRepeatUntil(e.target.value)}
                  className="font-mono"
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {errorMsg}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Hủy
            </Button>
            <Button type="submit" disabled={submitting || courses.length === 0}>
              {submitting
                ? "Đang lưu..."
                : initialSchedule
                  ? "Cập nhật lịch"
                  : "Thêm vào TKB"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
