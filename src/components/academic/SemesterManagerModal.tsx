"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Calendar, CheckCircle2, Pencil, Plus, Trash2 } from "lucide-react";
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
import { Switch } from "@/components/ui/switch";
import type { Semester } from "@/types/database";
import { formatDateVnNumeric } from "./academic-labels";

export interface SemesterInputValues {
  name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
}

export interface SemesterManagerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  semesters: Semester[];
  onCreateSemester: (input: SemesterInputValues) => Promise<void>;
  onUpdateSemester: (id: string, patch: Partial<SemesterInputValues>) => Promise<void>;
  onDeleteSemester: (id: string) => Promise<void>;
}

export function SemesterManagerModal({
  open,
  onOpenChange,
  semesters,
  onCreateSemester,
  onUpdateSemester,
  onDeleteSemester,
}: SemesterManagerModalProps) {
  const formId = useId();
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setStartDate("");
    setEndDate("");
    setIsActive(semesters.length === 0);
    setErrorMsg(null);
  };

  useEffect(() => {
    if (!open) return;
    resetForm();
    setConfirmDeleteId(null);
    setBusyId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const startEdit = (sem: Semester) => {
    setEditingId(sem.id);
    setName(sem.name);
    setStartDate(sem.start_date);
    setEndDate(sem.end_date);
    setIsActive(sem.is_active);
    setErrorMsg(null);
    setConfirmDeleteId(null);
    nameInputRef.current?.focus();
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg("Vui lòng nhập tên học kỳ (VD: HK1 2026-2027).");
      nameInputRef.current?.focus();
      return;
    }
    if (!startDate || !endDate) {
      setErrorMsg("Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc.");
      return;
    }
    if (endDate < startDate) {
      setErrorMsg("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      if (editingId) {
        await onUpdateSemester(editingId, {
          name: name.trim(),
          start_date: startDate,
          end_date: endDate,
          is_active: isActive,
        });
      } else {
        await onCreateSemester({
          name: name.trim(),
          start_date: startDate,
          end_date: endDate,
          is_active: isActive,
        });
      }
      resetForm();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể lưu học kỳ.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (sem: Semester) => {
    if (sem.is_active) return;
    setBusyId(sem.id);
    try {
      await onUpdateSemester(sem.id, { is_active: true });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await onDeleteSemester(id);
      if (editingId === id) resetForm();
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Quản lý Học kỳ</DialogTitle>
          <DialogDescription>
            Ngày bắt đầu học kỳ được dùng để tính số tuần thực tế (Tuần 1, 2, 3...) và tuần
            chẵn/lẻ trên Thời khóa biểu.
          </DialogDescription>
        </DialogHeader>

        {/* Existing Semesters List */}
        <div className="mt-4 space-y-2">
          <h3 className="text-sm font-semibold text-foreground">
            Danh sách học kỳ ({semesters.length})
          </h3>

          {semesters.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted/30 p-4 text-center text-sm text-muted-foreground">
              Chưa có học kỳ nào. Hãy tạo học kỳ đầu tiên bên dưới.
            </div>
          ) : (
            <ul className="space-y-2">
              {semesters.map((sem) => {
                const isBusy = busyId === sem.id;
                const confirming = confirmDeleteId === sem.id;
                return (
                  <li
                    key={sem.id}
                    className="flex flex-col gap-3 rounded-xl border border-border bg-background/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading text-sm font-bold text-foreground">
                          {sem.name}
                        </span>
                        {sem.is_active && (
                          <Badge variant="success">
                            <CheckCircle2 className="h-3 w-3" />
                            Đang học
                          </Badge>
                        )}
                      </div>
                      <p className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground tabular-nums">
                        <Calendar className="h-3.5 w-3.5 shrink-0" />
                        {formatDateVnNumeric(sem.start_date)} → {formatDateVnNumeric(sem.end_date)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!sem.is_active && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-[44px]"
                          disabled={isBusy}
                          onClick={() => handleToggleActive(sem)}
                        >
                          Đặt hiện tại
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Sửa học kỳ ${sem.name}`}
                        disabled={isBusy}
                        onClick={() => startEdit(sem)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>

                      {confirming ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            className="min-h-[44px]"
                            disabled={isBusy}
                            onClick={() => handleDelete(sem.id)}
                          >
                            Xác nhận xóa
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="min-h-[44px]"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Thôi
                          </Button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Xóa học kỳ ${sem.name}`}
                          disabled={isBusy || semesters.length <= 1}
                          title={
                            semesters.length <= 1
                              ? "Cần giữ lại ít nhất 1 học kỳ"
                              : `Xóa ${sem.name}`
                          }
                          onClick={() => setConfirmDeleteId(sem.id)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Create / Edit Semester Form */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="mt-5 space-y-3 rounded-2xl border border-border bg-muted/30 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-heading text-sm font-semibold text-foreground">
              {editingId ? "Cập nhật học kỳ" : "Thêm học kỳ mới"}
            </h3>
            {editingId && (
              <Button type="button" variant="ghost" size="sm" onClick={resetForm}>
                Hủy sửa
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-3">
              <label htmlFor={`${formId}-sem-name`} className="block text-xs font-medium">
                Tên học kỳ <span aria-hidden="true" className="text-destructive">*</span>
              </label>
              <Input
                ref={nameInputRef}
                id={`${formId}-sem-name`}
                name="semester_name"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="VD: HK2 2026-2027"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${formId}-sem-start`} className="block text-xs font-medium">
                Ngày bắt đầu (Tuần 1) <span aria-hidden="true" className="text-destructive">*</span>
              </label>
              <Input
                id={`${formId}-sem-start`}
                name="start_date"
                type="date"
                required
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                className="font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${formId}-sem-end`} className="block text-xs font-medium">
                Ngày kết thúc <span aria-hidden="true" className="text-destructive">*</span>
              </label>
              <Input
                id={`${formId}-sem-end`}
                name="end_date"
                type="date"
                required
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                className="font-mono"
              />
            </div>

            <div className="flex items-end pb-1">
              <label
                htmlFor={`${formId}-sem-active`}
                className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-medium text-foreground"
              >
                <Switch
                  id={`${formId}-sem-active`}
                  checked={isActive}
                  onCheckedChange={setIsActive}
                />
                <span>Học kỳ hiện tại</span>
              </label>
            </div>
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {errorMsg}
            </p>
          )}

          <div className="flex justify-end pt-1">
            <Button type="submit" disabled={submitting}>
              <Plus className="h-4 w-4" />
              {submitting ? "Đang lưu..." : editingId ? "Lưu học kỳ" : "Thêm học kỳ"}
            </Button>
          </div>
        </form>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
