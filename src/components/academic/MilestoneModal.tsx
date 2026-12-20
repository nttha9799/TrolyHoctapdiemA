"use client";

import React, { useEffect, useState } from "react";
import { CalendarClock, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { MILESTONE_TYPE_LABELS } from "@/components/academic/academic-labels";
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
import { Textarea } from "@/components/ui/textarea";
import { resolveClientRepository } from "@/lib/data/repository";
import { getVnDateString } from "@/lib/timetable";
import type { Course, CourseMilestone, MilestoneType } from "@/types/database";

export interface MilestoneModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courses: Course[];
  defaultCourseId?: string;
  defaultDate?: string;
  initialMilestone?: CourseMilestone | null;
  onSaved?: () => void;
}

const MILESTONE_TYPES_ORDER: MilestoneType[] = [
  "theory_exam",
  "practical_exam",
  "clinical_rotation",
  "assignment_deadline",
];

function extractVnDateAndTime(isoStr?: string | null): { date: string; time: string } {
  if (!isoStr) {
    return { date: getVnDateString(7), time: "08:00" };
  }
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) {
    return { date: getVnDateString(7), time: "08:00" };
  }
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${hour}:${get("minute")}`,
  };
}

export function MilestoneModal({
  open,
  onOpenChange,
  courses,
  defaultCourseId,
  defaultDate,
  initialMilestone,
  onSaved,
}: MilestoneModalProps) {
  const isEditing = Boolean(initialMilestone);

  const [courseId, setCourseId] = useState(defaultCourseId ?? courses[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [milestoneType, setMilestoneType] = useState<MilestoneType>("theory_exam");
  const [dueDate, setDueDate] = useState(getVnDateString(7));
  const [dueTime, setDueTime] = useState("08:00");
  const [location, setLocation] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialMilestone) {
      const parsed = extractVnDateAndTime(initialMilestone.due_at);
      setCourseId(initialMilestone.course_id);
      setTitle(initialMilestone.title);
      setMilestoneType(initialMilestone.milestone_type);
      setDueDate(parsed.date);
      setDueTime(parsed.time);
      setLocation(initialMilestone.location ?? "");
      setNote(initialMilestone.note ?? "");
    } else {
      setCourseId(defaultCourseId ?? courses[0]?.id ?? "");
      setTitle("");
      setMilestoneType("theory_exam");
      setDueDate(defaultDate || getVnDateString(7));
      setDueTime("08:00");
      setLocation("");
      setNote("");
    }
  }, [open, initialMilestone, defaultCourseId, defaultDate, courses]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseId) {
      toast.error("Vui lòng chọn môn học.");
      return;
    }
    if (!title.trim()) {
      toast.error("Vui lòng nhập tên kỳ thi hoặc lịch đi viện.");
      return;
    }
    if (!dueDate) {
      toast.error("Vui lòng chọn ngày diễn ra.");
      return;
    }

    const dueAtIso = new Date(`${dueDate}T${dueTime || "08:00"}:00+07:00`).toISOString();

    setSaving(true);
    try {
      const repo = await resolveClientRepository();
      if (initialMilestone) {
        await repo.updateMilestone(initialMilestone.id, {
          course_id: courseId,
          title: title.trim(),
          milestone_type: milestoneType,
          due_at: dueAtIso,
          location: location.trim() || null,
          note: note.trim() || null,
        });
        toast.success("Đã cập nhật cột mốc!");
      } else {
        await repo.createMilestone({
          course_id: courseId,
          title: title.trim(),
          milestone_type: milestoneType,
          due_at: dueAtIso,
          location: location.trim() || null,
          note: note.trim() || null,
        });
        toast.success("Đã thêm kỳ thi / lịch đi viện mới!");
      }
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu cột mốc.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialMilestone) return;
    setDeleting(true);
    try {
      const repo = await resolveClientRepository();
      await repo.deleteMilestone(initialMilestone.id);
      toast.success("Đã xóa cột mốc.");
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể xóa cột mốc.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <CalendarClock className="h-4 w-4" />
            </span>
            {isEditing ? "Cập nhật cột mốc quan trọng" : "Thêm kỳ thi / lịch đi viện"}
          </DialogTitle>
          <DialogDescription>
            Khi gần đến ngày thi lý thuyết hoặc thực hành, hệ thống sẽ tự nhắc ôn bài sớm hơn.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="milestone-course" className="text-[14px] font-semibold text-foreground">
              Môn học
            </label>
            <Select
              id="milestone-course"
              value={courseId}
              disabled={courses.length === 0}
              onValueChange={setCourseId}
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.emoji} {c.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="milestone-type" className="text-[14px] font-semibold text-foreground">
              Loại cột mốc
            </label>
            <Select
              id="milestone-type"
              value={milestoneType}
              onValueChange={(val) => setMilestoneType(val as MilestoneType)}
            >
              {MILESTONE_TYPES_ORDER.map((t) => (
                <option key={t} value={t}>
                  {MILESTONE_TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="milestone-title" className="text-[14px] font-semibold text-foreground">
              Tên kỳ thi / Lịch trình
            </label>
            <Input
              id="milestone-title"
              autoFocus
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Thi chạy trạm Tiêm truyền, Trực khoa Nội B..."
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="milestone-date" className="text-[14px] font-semibold text-foreground">
                Ngày
              </label>
              <Input
                id="milestone-date"
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="milestone-time" className="text-[14px] font-semibold text-foreground">
                Giờ bắt đầu
              </label>
              <Input
                id="milestone-time"
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="milestone-location" className="text-[14px] font-semibold text-foreground">
              Phòng thi / Khoa phòng bệnh viện
            </label>
            <Input
              id="milestone-location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Ví dụ: Phòng tiền lâm sàng P.203, BV Chợ Rẫy - Khoa Hồi sức"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="milestone-note" className="text-[14px] font-semibold text-foreground">
              Ghi chú dặn dò (áo blouse, dụng cụ, bài cần xem)
            </label>
            <Textarea
              id="milestone-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Mang ống nghe, đồng hồ bấm giây, bảng kiểm tiêm tĩnh mạch..."
            />
          </div>

          <DialogFooter className="mt-5 flex-wrap items-center justify-between gap-2">
            <div>
              {initialMilestone && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={deleting || saving}
                  onClick={handleDelete}
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  {deleting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                  Xóa cột mốc
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={saving || deleting}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {isEditing ? "Lưu thay đổi" : "Lưu cột mốc"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
