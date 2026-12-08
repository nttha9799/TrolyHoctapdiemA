"use client";

import React, { useEffect, useId, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  Clock,
  ExternalLink,
  Globe,
  MapPin,
  RotateCcw,
  Trash2,
  User,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
import { Textarea } from "@/components/ui/textarea";
import { getVnDayOfWeekFromDate } from "@/lib/timetable";
import { cn, getCourseColorToken } from "@/lib/utils";
import type {
  ClassSchedule,
  Course,
  DeliveryMode,
  ExceptionType,
  ScheduleException,
} from "@/types/database";
import {
  DAY_OF_WEEK_LABELS,
  DAY_OF_WEEK_SHORT,
  EXCEPTION_TYPE_LABELS,
  formatDateVnNumeric,
  formatTimeShort,
  normalizeTimeForDb,
  SESSION_TYPE_BADGE_CLASS,
  SESSION_TYPE_LABELS,
} from "./academic-labels";

export interface SelectedTimetableSession {
  date: string;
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

export interface CreateScheduleExceptionPayload {
  schedule_id: string;
  exception_date: string;
  exception_type: ExceptionType;
  new_date: string | null;
  new_start_time: string | null;
  new_end_time: string | null;
  new_room: string | null;
  new_delivery_mode?: DeliveryMode | null;
  new_meeting_url?: string | null;
  note: string | null;
}

export interface ScheduleExceptionModalProps {
  session: SelectedTimetableSession | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreateException: (payload: CreateScheduleExceptionPayload) => Promise<void>;
  onDeleteException: (exceptionId: string) => Promise<void>;
  onDeleteSchedule: (scheduleId: string) => Promise<void>;
}

const EXCEPTION_CHOICES: Array<{ type: ExceptionType; label: string; hint: string }> = [
  { type: "room_changed", label: "Đổi phòng", hint: "Chỉ đổi phòng cho buổi ngày này" },
  { type: "switched_online", label: "Chuyển học Online", hint: "Học trực tuyến riêng buổi này" },
  { type: "cancelled", label: "Nghỉ học", hint: "Báo nghỉ / ngày lễ đúng ngày này" },
  { type: "rescheduled", label: "Học bù", hint: "Dời sang ngày, giờ hoặc phòng khác" },
];

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function formatScheduleRecurrenceSummary(schedule: ClassSchedule, fallbackDate: string): string {
  if (schedule.recurrence_type === "once") {
    return `Chỉ 1 ngày ${formatDateVnNumeric(schedule.start_date ?? fallbackDate)}`;
  }

  const daysList =
    schedule.repeat_days && schedule.repeat_days.length > 0
      ? schedule.repeat_days.map((d) => DAY_OF_WEEK_SHORT[d]).join(", ")
      : DAY_OF_WEEK_LABELS[schedule.day_of_week];

  if (schedule.start_date && schedule.repeat_until) {
    return `Từ ${formatDateVnNumeric(schedule.start_date)} đến ${formatDateVnNumeric(schedule.repeat_until)} (${daysList})`;
  }
  if (schedule.start_date) {
    return `Từ ngày ${formatDateVnNumeric(schedule.start_date)} · Lặp hàng tuần (${daysList})`;
  }
  if (schedule.repeat_until) {
    return `Đến ngày ${formatDateVnNumeric(schedule.repeat_until)} · (${daysList})`;
  }
  return `Lặp hàng tuần (${daysList})`;
}

export function ScheduleExceptionModal({
  session,
  open,
  onOpenChange,
  onCreateException,
  onDeleteException,
  onDeleteSchedule,
}: ScheduleExceptionModalProps) {
  const formId = useId();

  const [exceptionType, setExceptionType] = useState<ExceptionType>("room_changed");
  const [newRoom, setNewRoom] = useState("");
  const [newMeetingUrl, setNewMeetingUrl] = useState("");
  const [newDate, setNewDate] = useState("");
  const [newStartTime, setNewStartTime] = useState("");
  const [newEndTime, setNewEndTime] = useState("");
  const [note, setNote] = useState("");
  const [confirmDeleteSchedule, setConfirmDeleteSchedule] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !session) return;
    setExceptionType("room_changed");
    setNewRoom(session.effectiveRoom ?? session.schedule.room ?? "");
    setNewMeetingUrl(session.effectiveMeetingUrl ?? session.schedule.meeting_url ?? "");
    setNewDate(session.date);
    setNewStartTime(formatTimeShort(session.schedule.start_time));
    setNewEndTime(formatTimeShort(session.schedule.end_time));
    setNote("");
    setConfirmDeleteSchedule(false);
    setSubmitting(false);
    setErrorMsg(null);
  }, [open, session]);

  if (!session) return null;

  const token = getCourseColorToken(session.course.color_token);
  const targetExceptionDate = session.exception?.exception_date ?? session.date;
  const sessionDow = getVnDayOfWeekFromDate(session.date);
  const isOnline = session.effectiveDeliveryMode === "online";
  const validOnlineUrl =
    session.effectiveMeetingUrl && isValidHttpUrl(session.effectiveMeetingUrl)
      ? session.effectiveMeetingUrl
      : null;

  const handleCreateException = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);

    if (exceptionType === "room_changed" && !newRoom.trim()) {
      setErrorMsg("Vui lòng nhập phòng học mới.");
      return;
    }

    const trimmedMeetingUrl = newMeetingUrl.trim();
    if (exceptionType === "switched_online") {
      if (trimmedMeetingUrl && !isValidHttpUrl(trimmedMeetingUrl)) {
        setErrorMsg("Link phòng học Online cần bắt đầu bằng http:// hoặc https://");
        return;
      }
    }

    if (exceptionType === "rescheduled") {
      if (!newDate) {
        setErrorMsg("Vui lòng chọn ngày học bù.");
        return;
      }
      if (!newStartTime || !newEndTime || newEndTime <= newStartTime) {
        setErrorMsg("Giờ kết thúc học bù phải sau giờ bắt đầu.");
        return;
      }
    }

    setSubmitting(true);
    try {
      await onCreateException({
        schedule_id: session.schedule.id,
        exception_date: session.date,
        exception_type: exceptionType,
        new_date: exceptionType === "rescheduled" ? newDate : null,
        new_start_time:
          exceptionType === "rescheduled" ? normalizeTimeForDb(newStartTime) : null,
        new_end_time:
          exceptionType === "rescheduled" ? normalizeTimeForDb(newEndTime) : null,
        new_room:
          exceptionType === "cancelled" || exceptionType === "switched_online"
            ? null
            : newRoom.trim()
              ? newRoom.trim()
              : null,
        new_delivery_mode: exceptionType === "switched_online" ? "online" : null,
        new_meeting_url:
          exceptionType === "switched_online" ? (trimmedMeetingUrl || null) : null,
        note: note.trim() ? note.trim() : null,
      });
      onOpenChange(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể lưu ngoại lệ.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveException = async () => {
    if (!session.exception) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onDeleteException(session.exception.id);
      onOpenChange(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể gỡ ngoại lệ.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRecurring = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onDeleteSchedule(session.schedule.id);
      onOpenChange(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể xóa lịch học.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span>{session.course.emoji}</span>
            <span className="truncate">{session.course.name}</span>
          </DialogTitle>
          <DialogDescription>
            Buổi học ngày {formatDateVnNumeric(session.date)} ({DAY_OF_WEEK_LABELS[sessionDow]})
          </DialogDescription>
        </DialogHeader>

        {/* Session Detail Card */}
        <div className={cn("mt-4 rounded-2xl border p-4", token.bg, token.border)}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-[13px] font-semibold",
                  SESSION_TYPE_BADGE_CLASS[session.schedule.session_type]
                )}
              >
                {SESSION_TYPE_LABELS[session.schedule.session_type]}
              </span>
              {isOnline && (
                <Badge
                  variant="secondary"
                  className="border-sky-300 bg-sky-100/90 text-sky-900 dark:border-sky-800 dark:bg-sky-950/70 dark:text-sky-200"
                >
                  <Globe className="h-3.5 w-3.5" />
                  Online
                  {session.effectiveMeetingPlatform
                    ? ` · ${session.effectiveMeetingPlatform}`
                    : ""}
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isOnline && validOnlineUrl && !session.isCancelled && (
                <a
                  href={validOnlineUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-1.5 text-[14px] font-semibold text-white shadow-sm transition-colors hover:bg-sky-700"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Vào lớp Online
                </a>
              )}

              <Link
                href={`/courses/${session.course.id}`}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-card/90 px-3 py-1.5 text-[14px] font-semibold text-foreground shadow-sm transition-colors hover:bg-card"
              >
                Vào môn học
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className={cn("mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2", token.text)}>
            <div className="flex items-center gap-1.5 font-mono tabular-nums">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>
                {formatTimeShort(session.effectiveStartTime)} –{" "}
                {formatTimeShort(session.effectiveEndTime)}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {isOnline ? (
                <>
                  <Globe className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {session.effectiveMeetingPlatform || "Học trực tuyến"}
                    {!validOnlineUrl ? " (Chưa gắn link)" : ""}
                  </span>
                </>
              ) : (
                <>
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  <span>Phòng / Khoa: {session.effectiveRoom || "Chưa gán"}</span>
                </>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <User className="h-3.5 w-3.5 shrink-0" />
              <span>
                GV: {session.schedule.instructor || session.course.instructor_name || "Chưa gán"}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5 shrink-0" />
              <span>{formatScheduleRecurrenceSummary(session.schedule, session.date)}</span>
            </div>
          </div>
        </div>

        {/* Active Exception Banner (if exists) */}
        {session.exception ? (
          <div className="mt-4 space-y-3 rounded-2xl border border-amber-300 bg-amber-50/80 p-4 dark:border-amber-800/80 dark:bg-amber-950/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge variant="warning">
                  {EXCEPTION_TYPE_LABELS[session.exception.exception_type]}
                </Badge>
                <span className="text-xs font-medium text-amber-900 dark:text-amber-200">
                  Áp dụng cho ngày {formatDateVnNumeric(targetExceptionDate)}
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-[44px]"
                disabled={submitting}
                onClick={handleRemoveException}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Gỡ ngoại lệ ngày này
              </Button>
            </div>
            {session.exception.note && (
              <p className="text-xs text-amber-900/90 dark:text-amber-100/90">
                Ghi chú: {session.exception.note}
              </p>
            )}
          </div>
        ) : (
          /* Create 1-Day Exception Form */
          <form
            onSubmit={handleCreateException}
            noValidate
            className="mt-4 space-y-3 rounded-2xl border border-border bg-muted/30 p-4"
          >
            <div>
              <h3 className="font-heading text-sm font-semibold text-foreground">
                Thay đổi riêng ngày {formatDateVnNumeric(session.date)}
              </h3>
              <p className="text-xs text-muted-foreground">
                Chỉ ghi đè đúng ngày này, không làm hỏng lịch lặp các tuần khác.
              </p>
            </div>

            <fieldset className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <legend className="sr-only">Chọn loại ngoại lệ</legend>
              {EXCEPTION_CHOICES.map((opt) => {
                const selected = exceptionType === opt.type;
                return (
                  <label
                    key={opt.type}
                    className={cn(
                      "flex min-h-[44px] cursor-pointer flex-col justify-center rounded-xl border px-3 py-2 transition-colors focus-within:ring-2 focus-within:ring-ring",
                      selected
                        ? "border-primary bg-primary/10 text-primary dark:bg-primary/20"
                        : "border-border bg-card text-foreground hover:bg-muted/70"
                    )}
                  >
                    <input
                      type="radio"
                      name="exception_type"
                      value={opt.type}
                      checked={selected}
                      onChange={() => setExceptionType(opt.type)}
                      className="sr-only"
                    />
                    <span className="text-xs font-semibold">{opt.label}</span>
                    <span className="text-[11px] text-muted-foreground">{opt.hint}</span>
                  </label>
                );
              })}
            </fieldset>

            {exceptionType === "room_changed" && (
              <div className="space-y-1.5">
                <label htmlFor={`${formId}-new-room`} className="block text-[14px] font-semibold">
                  Phòng học / Khoa phòng mới{" "}
                  <span aria-hidden="true" className="text-destructive">*</span>
                </label>
                <Input
                  id={`${formId}-new-room`}
                  name="new_room"
                  value={newRoom}
                  onChange={(e) => setNewRoom(e.target.value)}
                  placeholder="VD: P.405 hoặc Khoa Ngoại"
                  required
                />
              </div>
            )}

            {exceptionType === "switched_online" && (
              <div className="space-y-1.5">
                <label
                  htmlFor={`${formId}-new-meeting-url`}
                  className="block text-[14px] font-semibold"
                >
                  Link phòng học Online (Google Meet / Zoom)
                </label>
                <Input
                  id={`${formId}-new-meeting-url`}
                  name="new_meeting_url"
                  type="url"
                  value={newMeetingUrl}
                  onChange={(e) => setNewMeetingUrl(e.target.value)}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="https://meet.google.com/..."
                />
              </div>
            )}

            {exceptionType === "rescheduled" && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor={`${formId}-new-date`} className="block text-xs font-medium">
                    Ngày học bù <span aria-hidden="true" className="text-destructive">*</span>
                  </label>
                  <Input
                    id={`${formId}-new-date`}
                    name="new_date"
                    type="date"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="font-mono"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor={`${formId}-resched-room`}
                    className="block text-[14px] font-semibold"
                  >
                    Phòng / Khoa học bù
                  </label>
                  <Input
                    id={`${formId}-resched-room`}
                    name="resched_room"
                    value={newRoom}
                    onChange={(e) => setNewRoom(e.target.value)}
                    placeholder="VD: P.202"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor={`${formId}-resched-start`} className="block text-xs font-medium">
                    Giờ bắt đầu
                  </label>
                  <Input
                    id={`${formId}-resched-start`}
                    name="new_start_time"
                    type="time"
                    value={newStartTime}
                    onChange={(e) => setNewStartTime(e.target.value)}
                    className="font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor={`${formId}-resched-end`} className="block text-xs font-medium">
                    Giờ kết thúc
                  </label>
                  <Input
                    id={`${formId}-resched-end`}
                    name="new_end_time"
                    type="time"
                    value={newEndTime}
                    onChange={(e) => setNewEndTime(e.target.value)}
                    className="font-mono"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor={`${formId}-note`} className="block text-xs font-medium">
                Ghi chú (tùy chọn)
              </label>
              <Textarea
                id={`${formId}-note`}
                name="note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="VD: Giảng viên đi công tác, bảo trì máy chiếu..."
                className="min-h-[68px]"
              />
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {errorMsg}
              </p>
            )}

            <div className="flex justify-end">
              <Button type="submit" disabled={submitting}>
                {submitting ? "Đang lưu..." : "Lưu ngoại lệ 1 buổi"}
              </Button>
            </div>
          </form>
        )}

        {/* Delete schedule danger zone */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
          {confirmDeleteSchedule ? (
            <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3">
              <span className="flex items-center gap-1.5 text-xs font-medium text-destructive">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Xóa toàn bộ lịch học này?
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="min-h-[44px]"
                  disabled={submitting}
                  onClick={handleDeleteRecurring}
                >
                  Xác nhận xóa
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-[44px]"
                  disabled={submitting}
                  onClick={() => setConfirmDeleteSchedule(false)}
                >
                  Hủy
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-[44px] text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => setConfirmDeleteSchedule(true)}
            >
              <Trash2 className="h-4 w-4" />
              Xóa lịch học này
            </Button>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
