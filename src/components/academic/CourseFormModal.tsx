"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Check } from "lucide-react";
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
import {
  COURSE_CATEGORY_LABELS,
  COURSE_COLOR_TOKENS,
  cn,
  type CourseColorToken,
} from "@/lib/utils";
import type { ColorToken, Course, CourseCategory, Semester } from "@/types/database";
import {
  COURSE_CATEGORIES_ORDER,
  COURSE_EMOJI_PRESETS,
  TARGET_GRADE_PRESETS,
} from "./academic-labels";

export interface CourseFormValues {
  semester_id: string;
  code: string | null;
  name: string;
  credits: number;
  category: CourseCategory;
  color_token: ColorToken;
  emoji: string;
  instructor_name: string | null;
  target_grade: string | null;
}

export interface CourseFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  semesterId: string;
  semesters?: Semester[];
  initialCourse?: Course | null;
  onSubmit: (values: CourseFormValues) => Promise<void>;
}

const COLOR_TOKEN_KEYS = Object.keys(COURSE_COLOR_TOKENS) as CourseColorToken[];

export function CourseFormModal({
  open,
  onOpenChange,
  semesterId,
  semesters = [],
  initialCourse,
  onSubmit,
}: CourseFormModalProps) {
  const formId = useId();
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const creditsInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedSemesterId, setSelectedSemesterId] = useState(semesterId);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [credits, setCredits] = useState("3");
  const [category, setCategory] = useState<CourseCategory>("general");
  const [colorToken, setColorToken] = useState<ColorToken>("lavender");
  const [emoji, setEmoji] = useState("📚");
  const [instructorName, setInstructorName] = useState("");
  const [targetGrade, setTargetGrade] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; credits?: string; submit?: string }>({});
  const [touched, setTouched] = useState<{ name?: boolean; credits?: boolean }>({});

  const isEdit = Boolean(initialCourse);

  useEffect(() => {
    if (!open) return;
    if (initialCourse) {
      setSelectedSemesterId(initialCourse.semester_id);
      setName(initialCourse.name);
      setCode(initialCourse.code ?? "");
      setCredits(String(initialCourse.credits));
      setCategory(initialCourse.category);
      setColorToken(initialCourse.color_token);
      setEmoji(initialCourse.emoji || "📚");
      setInstructorName(initialCourse.instructor_name ?? "");
      setTargetGrade(initialCourse.target_grade ?? "");
    } else {
      setSelectedSemesterId(semesterId);
      setName("");
      setCode("");
      setCredits("3");
      setCategory("general");
      setColorToken("lavender");
      setEmoji("📚");
      setInstructorName("");
      setTargetGrade("");
    }
    setErrors({});
    setTouched({});
    setSubmitting(false);
  }, [open, initialCourse, semesterId]);

  const validateName = (val: string): string | undefined => {
    if (!val.trim()) return "Vui lòng nhập tên môn học.";
    if (val.trim().length < 2) return "Tên môn học cần ít nhất 2 ký tự.";
    return undefined;
  };

  const validateCredits = (val: string): string | undefined => {
    const num = Number(val);
    if (!Number.isFinite(num) || !Number.isInteger(num) || num < 1 || num > 15) {
      return "Số tín chỉ phải là số nguyên từ 1 đến 15.";
    }
    return undefined;
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const nameErr = validateName(name);
    const creditsErr = validateCredits(credits);

    if (nameErr || creditsErr) {
      setTouched({ name: true, credits: true });
      setErrors({ name: nameErr, credits: creditsErr });
      if (nameErr) {
        nameInputRef.current?.focus();
      } else if (creditsErr) {
        creditsInputRef.current?.focus();
      }
      return;
    }

    setSubmitting(true);
    setErrors({});
    try {
      await onSubmit({
        semester_id: selectedSemesterId || semesterId,
        code: code.trim() ? code.trim().toUpperCase() : null,
        name: name.trim(),
        credits: Number.parseInt(credits, 10),
        category,
        color_token: colorToken,
        emoji: emoji.trim() || "📚",
        instructor_name: instructorName.trim() ? instructorName.trim() : null,
        target_grade: targetGrade.trim() ? targetGrade.trim().toUpperCase() : null,
      });
      onOpenChange(false);
    } catch (err) {
      setErrors({
        submit: err instanceof Error ? err.message : "Không thể lưu môn học. Vui lòng thử lại.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const previewToken = COURSE_COLOR_TOKENS[colorToken] ?? COURSE_COLOR_TOKENS.lavender;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Chỉnh sửa môn học" : "Thêm môn học mới"}</DialogTitle>
          <DialogDescription>
            Thiết lập thông tin học phần, màu pastel nhận diện và mục tiêu điểm cho học kỳ.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          {/* Live Course Badge Preview */}
          <div
            className={cn(
              "flex items-center gap-3 rounded-2xl border px-4 py-3 transition-colors",
              previewToken.bg,
              previewToken.border
            )}
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-card/85 text-xl shadow-sm">
              {emoji || "📚"}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {code.trim() && (
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase",
                      previewToken.badge
                    )}
                  >
                    {code.trim().toUpperCase()}
                  </span>
                )}
                <span className={cn("text-xs font-medium", previewToken.text)}>
                  {COURSE_CATEGORY_LABELS[category]} · {credits || "3"} TC
                </span>
              </div>
              <p className={cn("truncate font-heading text-sm font-bold", previewToken.text)}>
                {name.trim() || "Tên môn học sẽ hiển thị tại đây"}
              </p>
            </div>
          </div>

          {semesters.length > 1 && (
            <div className="space-y-1.5">
              <label
                htmlFor={`${formId}-semester`}
                className="block text-sm font-medium text-foreground"
              >
                Học kỳ
              </label>
              <Select
                id={`${formId}-semester`}
                name="semester_id"
                value={selectedSemesterId}
                onValueChange={setSelectedSemesterId}
                options={semesters.map((sem) => ({
                  value: sem.id,
                  label: sem.is_active ? `${sem.name} (Đang học)` : sem.name,
                }))}
              />
            </div>
          )}

          {/* Course Name + Code */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor={`${formId}-name`} className="block text-sm font-medium text-foreground">
                Tên môn học <span aria-hidden="true" className="text-destructive">*</span>
              </label>
              <Input
                ref={nameInputRef}
                id={`${formId}-name`}
                name="name"
                required
                autoFocus
                value={name}
                onChange={(e) => {
                  const val = e.target.value;
                  setName(val);
                  if (errors.name) {
                    setErrors((prev) => ({ ...prev, name: validateName(val) }));
                  }
                }}
                onBlur={() => {
                  setTouched((prev) => ({ ...prev, name: true }));
                  setErrors((prev) => ({ ...prev, name: validateName(name) }));
                }}
                aria-invalid={touched.name && Boolean(errors.name) ? "true" : undefined}
                aria-describedby={errors.name ? `${formId}-name-err` : undefined}
                placeholder="VD: Giải tích 1"
              />
              {touched.name && errors.name && (
                <p id={`${formId}-name-err`} role="alert" className="text-xs text-destructive">
                  {errors.name}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${formId}-code`} className="block text-sm font-medium text-foreground">
                Mã học phần
              </label>
              <Input
                id={`${formId}-code`}
                name="code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="VD: MI1111"
                className="font-mono uppercase"
              />
            </div>
          </div>

          {/* Credits + Instructor + Target Grade */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label
                htmlFor={`${formId}-credits`}
                className="block text-sm font-medium text-foreground"
              >
                Số tín chỉ <span aria-hidden="true" className="text-destructive">*</span>
              </label>
              <Input
                ref={creditsInputRef}
                id={`${formId}-credits`}
                name="credits"
                type="number"
                inputMode="numeric"
                min={1}
                max={15}
                required
                value={credits}
                onChange={(e) => {
                  const val = e.target.value;
                  setCredits(val);
                  if (errors.credits) {
                    setErrors((prev) => ({ ...prev, credits: validateCredits(val) }));
                  }
                }}
                onBlur={() => {
                  setTouched((prev) => ({ ...prev, credits: true }));
                  setErrors((prev) => ({ ...prev, credits: validateCredits(credits) }));
                }}
                aria-invalid={touched.credits && Boolean(errors.credits) ? "true" : undefined}
                aria-describedby={errors.credits ? `${formId}-credits-err` : undefined}
                className="font-mono tabular-nums"
              />
              {touched.credits && errors.credits && (
                <p id={`${formId}-credits-err`} role="alert" className="text-xs text-destructive">
                  {errors.credits}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={`${formId}-instructor`}
                className="block text-sm font-medium text-foreground"
              >
                Giảng viên
              </label>
              <Input
                id={`${formId}-instructor`}
                name="instructor_name"
                value={instructorName}
                onChange={(e) => setInstructorName(e.target.value)}
                placeholder="VD: TS. Nguyễn Văn A"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={`${formId}-target`}
                className="block text-sm font-medium text-foreground"
              >
                Mục tiêu điểm
              </label>
              <Input
                id={`${formId}-target`}
                name="target_grade"
                list={`${formId}-grade-list`}
                value={targetGrade}
                onChange={(e) => setTargetGrade(e.target.value)}
                placeholder="VD: A+"
                className="font-mono uppercase"
              />
              <datalist id={`${formId}-grade-list`}>
                {TARGET_GRADE_PRESETS.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Category (5 options -> visible radio pills) */}
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">Phân loại môn học</legend>
            <div className="flex flex-wrap gap-2">
              {COURSE_CATEGORIES_ORDER.map((cat) => {
                const selected = category === cat;
                return (
                  <label
                    key={cat}
                    className={cn(
                      "inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-ring",
                      selected
                        ? "border-primary bg-primary/10 text-primary dark:bg-primary/20"
                        : "border-border bg-card text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                    )}
                  >
                    <input
                      type="radio"
                      name="category"
                      value={cat}
                      checked={selected}
                      onChange={() => setCategory(cat)}
                      className="sr-only"
                    />
                    <span>{COURSE_CATEGORY_LABELS[cat]}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* 8 Pastel Color Tokens */}
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">Màu sắc thẻ môn học</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {COLOR_TOKEN_KEYS.map((tokenKey) => {
                const token = COURSE_COLOR_TOKENS[tokenKey];
                const selected = colorToken === tokenKey;
                return (
                  <label
                    key={tokenKey}
                    className={cn(
                      "flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-all focus-within:ring-2 focus-within:ring-ring",
                      token.bg,
                      token.text,
                      selected
                        ? "border-primary ring-2 ring-primary/40"
                        : cn(token.border, "opacity-85 hover:opacity-100")
                    )}
                  >
                    <input
                      type="radio"
                      name="color_token"
                      value={tokenKey}
                      checked={selected}
                      onChange={() => setColorToken(tokenKey)}
                      className="sr-only"
                    />
                    <span className={cn("h-3.5 w-3.5 shrink-0 rounded-full", token.dot)} />
                    <span className="flex-1 truncate">{token.label}</span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* Emoji Picker Presets + Custom */}
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">Biểu tượng môn học</legend>
            <div className="grid max-h-48 grid-cols-6 gap-1.5 overflow-y-auto rounded-xl border border-border/70 bg-muted/20 p-1.5 sm:grid-cols-8">
              {COURSE_EMOJI_PRESETS.map((preset) => {
                const selected = emoji === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setEmoji(preset)}
                    aria-label={`Chọn biểu tượng ${preset}`}
                    aria-pressed={selected}
                    className={cn(
                      "inline-flex h-11 w-full items-center justify-center rounded-xl border text-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected
                        ? "border-primary bg-primary/10 shadow-sm"
                        : "border-border bg-card hover:bg-muted/70"
                    )}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2.5 pt-1">
              <label
                htmlFor={`${formId}-emoji-custom`}
                className="text-xs font-medium text-muted-foreground"
              >
                Hoặc nhập emoji khác:
              </label>
              <Input
                id={`${formId}-emoji-custom`}
                name="emoji_custom"
                value={emoji}
                onChange={(e) => setEmoji(e.target.value)}
                className="h-11 w-20 text-center text-lg"
                maxLength={4}
              />
            </div>
          </fieldset>

          {errors.submit && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
            >
              {errors.submit}
            </div>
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
            <Button type="submit" disabled={submitting}>
              {submitting ? "Đang lưu..." : isEdit ? "Lưu thay đổi" : "Tạo môn học"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
