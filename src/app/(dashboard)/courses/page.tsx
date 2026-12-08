"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarCog,
  FileText,
  HelpCircle,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { COURSE_CATEGORIES_ORDER } from "@/components/academic/academic-labels";
import {
  CourseFormModal,
  type CourseFormValues,
} from "@/components/academic/CourseFormModal";
import {
  SemesterManagerModal,
  type SemesterInputValues,
} from "@/components/academic/SemesterManagerModal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import {
  resolveClientRepository,
  type CourseListItem,
} from "@/lib/data/repository";
import {
  COURSE_CATEGORY_LABELS,
  cn,
  getCourseColorToken,
} from "@/lib/utils";
import type { Course, CourseCategory, Semester } from "@/types/database";

type CategoryFilter = "all" | CourseCategory;

export default function CoursesPage() {
  const queryClient = useQueryClient();

  const [selectedSemesterId, setSelectedSemesterId] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [semesterModalOpen, setSemesterModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Course | null>(null);

  const {
    data: semesters = [],
    isLoading: semestersLoading,
  } = useQuery<Semester[]>({
    queryKey: ["semesters"],
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.listSemesters();
    },
  });

  // Sync default semester selection with active semester
  useEffect(() => {
    if (semesters.length === 0) {
      setSelectedSemesterId("");
      return;
    }
    const stillExists = semesters.some((s) => s.id === selectedSemesterId);
    if (!selectedSemesterId || !stillExists) {
      const active = semesters.find((s) => s.is_active) ?? semesters[0];
      if (active) setSelectedSemesterId(active.id);
    }
  }, [semesters, selectedSemesterId]);

  const effectiveSemesterId =
    selectedSemesterId ||
    semesters.find((s) => s.is_active)?.id ||
    semesters[0]?.id ||
    "";

  const {
    data: courseItems = [],
    isLoading: coursesLoading,
    isError: coursesError,
    refetch: refetchCourses,
  } = useQuery<CourseListItem[]>({
    queryKey: ["courses", effectiveSemesterId],
    enabled: semesters.length === 0 || Boolean(effectiveSemesterId),
    queryFn: async () => {
      const repo = await resolveClientRepository();
      return repo.listCourses(effectiveSemesterId || undefined);
    },
  });

  const invalidateAcademic = () => {
    queryClient.invalidateQueries({ queryKey: ["semesters"] });
    queryClient.invalidateQueries({ queryKey: ["courses"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    queryClient.invalidateQueries({ queryKey: ["timetable"] });
  };

  const createSemesterMutation = useMutation({
    mutationFn: async (input: SemesterInputValues) => {
      const repo = await resolveClientRepository();
      return repo.createSemester(input);
    },
    onSuccess: (created) => {
      setSelectedSemesterId(created.id);
      invalidateAcademic();
      toast.success(`Đã tạo học kỳ "${created.name}".`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Không thể tạo học kỳ.");
    },
  });

  const updateSemesterMutation = useMutation({
    mutationFn: async (vars: { id: string; patch: Partial<SemesterInputValues> }) => {
      const repo = await resolveClientRepository();
      return repo.updateSemester(vars.id, vars.patch);
    },
    onSuccess: () => {
      invalidateAcademic();
      toast.success("Đã cập nhật học kỳ.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Không thể cập nhật học kỳ.");
    },
  });

  const deleteSemesterMutation = useMutation({
    mutationFn: async (id: string) => {
      const repo = await resolveClientRepository();
      return repo.deleteSemester(id);
    },
    onSuccess: () => {
      invalidateAcademic();
      toast.success("Đã xóa học kỳ.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Không thể xóa học kỳ.");
    },
  });

  const saveCourseMutation = useMutation({
    mutationFn: async (vars: { id?: string; values: CourseFormValues }) => {
      const repo = await resolveClientRepository();
      if (vars.id) {
        return repo.updateCourse(vars.id, vars.values);
      }
      return repo.createCourse(vars.values);
    },
    onSuccess: (_, vars) => {
      invalidateAcademic();
      toast.success(vars.id ? "Đã cập nhật môn học." : "Đã thêm môn học mới.");
    },
  });

  const deleteCourseMutation = useMutation({
    mutationFn: async (id: string) => {
      const repo = await resolveClientRepository();
      return repo.deleteCourse(id);
    },
    onSuccess: () => {
      setDeleteTarget(null);
      invalidateAcademic();
      toast.success("Đã xóa môn học.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Không thể xóa môn học.");
    },
  });

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return courseItems.filter(({ course }) => {
      if (categoryFilter !== "all" && course.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        course.name.toLowerCase().includes(q) ||
        (course.code && course.code.toLowerCase().includes(q)) ||
        (course.instructor_name && course.instructor_name.toLowerCase().includes(q))
      );
    });
  }, [courseItems, categoryFilter, searchQuery]);

  const totalCredits = useMemo(
    () => courseItems.reduce((sum, item) => sum + (item.course.credits || 0), 0),
    [courseItems]
  );

  const openAddCourse = () => {
    if (!effectiveSemesterId) {
      toast.info("Hãy tạo ít nhất một học kỳ trước khi thêm môn học.");
      setSemesterModalOpen(true);
      return;
    }
    setEditingCourse(null);
    setCourseModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Page Header & Semester Controls */}
      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="font-mono tabular-nums">
                {courseItems.length} môn · {totalCredits} tín chỉ
              </Badge>
            </div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Danh sách Môn học
            </h1>
            <p className="text-sm text-muted-foreground">
              Quản lý học phần theo học kỳ, theo dõi tiến độ chương, điểm nghẽn kiến thức và tài
              liệu PDF.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="w-full sm:w-56">
              <Select
                aria-label="Chọn học kỳ"
                value={effectiveSemesterId}
                onValueChange={setSelectedSemesterId}
                disabled={semestersLoading || semesters.length === 0}
                options={
                  semesters.length > 0
                    ? semesters.map((s) => ({
                        value: s.id,
                        label: s.is_active ? `${s.name} (Đang học)` : s.name,
                      }))
                    : [{ value: "", label: "Chưa có học kỳ" }]
                }
              />
            </div>

            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
              onClick={() => setSemesterModalOpen(true)}
            >
              <CalendarCog className="h-4 w-4" />
              Quản lý Học kỳ
            </Button>

            <Button type="button" className="min-h-[44px]" onClick={openAddCourse}>
              <Plus className="h-4 w-4" />
              Thêm môn học
            </Button>
          </div>
        </div>

        {/* Search + Category Filter Pills */}
        <div className="mt-5 flex flex-col gap-3 border-t border-border pt-4 lg:flex-row lg:items-center lg:justify-between">
          <search className="relative w-full lg:max-w-xs">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              aria-label="Tìm môn học theo tên hoặc giảng viên"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên môn học hoặc giảng viên..."
              className="pl-10"
            />
          </search>

          <div
            role="group"
            aria-label="Lọc theo phân loại môn học"
            className="flex flex-wrap items-center gap-1.5"
          >
            <button
              type="button"
              onClick={() => setCategoryFilter("all")}
              aria-pressed={categoryFilter === "all"}
              className={cn(
                "inline-flex min-h-[44px] items-center rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                categoryFilter === "all"
                  ? "border-primary bg-primary text-primary-foreground shadow-sm"
                  : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              Tất cả
            </button>
            {COURSE_CATEGORIES_ORDER.map((cat) => {
              const active = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  aria-pressed={active}
                  className={cn(
                    "inline-flex min-h-[44px] items-center rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-primary bg-primary text-primary-foreground shadow-sm"
                      : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  {COURSE_CATEGORY_LABELS[cat]}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Course Cards Bento Grid */}
      {coursesError ? (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="flex flex-col gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-destructive">
              Không thể tải danh sách môn học. Vui lòng thử lại.
            </p>
            <Button variant="outline" size="sm" onClick={() => refetchCourses()}>
              Thử lại
            </Button>
          </CardContent>
        </Card>
      ) : semestersLoading || coursesLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-56 w-full rounded-2xl" />
          <Skeleton className="h-56 w-full rounded-2xl" />
          <Skeleton className="h-56 w-full rounded-2xl" />
        </div>
      ) : filteredCourses.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 p-10 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Sparkles className="h-6 w-6" />
            </span>
            <div className="space-y-1">
              <h2 className="font-heading text-lg font-semibold text-foreground">
                {courseItems.length === 0
                  ? "Chưa có môn học nào trong học kỳ này"
                  : "Không tìm thấy môn học phù hợp"}
              </h2>
              <p className="max-w-md text-sm text-muted-foreground">
                {courseItems.length === 0
                  ? "Thêm môn học đầu tiên để bắt đầu xây dựng cây chương, tài liệu PDF và lịch học."
                  : "Thử thay đổi bộ lọc phân loại hoặc từ khóa tìm kiếm."}
              </p>
            </div>
            {courseItems.length === 0 ? (
              <Button className="mt-1 min-h-[44px]" onClick={openAddCourse}>
                <Plus className="h-4 w-4" />
                Thêm môn học đầu tiên
              </Button>
            ) : (
              <Button
                variant="outline"
                className="mt-1 min-h-[44px]"
                onClick={() => {
                  setCategoryFilter("all");
                  setSearchQuery("");
                }}
              >
                Xóa bộ lọc
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredCourses.map(({ course, chapters, openClarifyCount, documentCount }) => {
            const token = getCourseColorToken(course.color_token);
            const totalChapters = chapters.length;
            const completedChapters = chapters.filter((ch) => ch.status === "completed").length;
            const progressPct =
              totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0;

            return (
              <article
                key={course.id}
                className="group flex flex-col justify-between rounded-2xl border border-border bg-card shadow-sm transition-all hover:border-primary/40 hover:shadow-md"
              >
                {/* Pastel Top Header Band */}
                <div
                  className={cn(
                    "rounded-t-2xl border-b p-4 sm:p-5",
                    token.bg,
                    token.border
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/courses/${course.id}`}
                      className="flex min-w-0 flex-1 items-start gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-card/90 text-2xl shadow-sm">
                        {course.emoji || "📚"}
                      </span>
                      <div className="min-w-0 space-y-1">
                        <span className={cn("block text-[13px] font-semibold", token.text)}>
                          {COURSE_CATEGORY_LABELS[course.category]}
                        </span>
                        <h2
                          className={cn(
                            "font-heading text-[18px] font-bold leading-snug group-hover:underline",
                            token.text
                          )}
                        >
                          {course.name}
                        </h2>
                      </div>
                    </Link>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Sửa môn ${course.name}`}
                        onClick={() => {
                          setEditingCourse(course);
                          setCourseModalOpen(true);
                        }}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-card/75 text-foreground/80 transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Xóa môn ${course.name}`}
                        onClick={() => setDeleteTarget(course)}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-card/75 text-destructive/85 transition-colors hover:bg-card hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Card Body */}
                <div className="flex flex-1 flex-col justify-between gap-4 p-4 sm:p-5">
                  <div className="space-y-3">
                    {/* Meta row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        GV: {course.instructor_name || "Chưa cập nhật"}
                      </span>
                      <div className="flex items-center gap-2 font-mono tabular-nums">
                        <span>{course.credits} TC</span>
                        {course.target_grade && (
                          <Badge variant="outline" className="font-mono">
                            Mục tiêu {course.target_grade}
                          </Badge>
                        )}
                      </div>
                    </div>

                    {/* Chapter progress */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Tiến độ chương</span>
                        <span className="font-mono font-semibold tabular-nums text-foreground">
                          {completedChapters}/{totalChapters} ({progressPct}%)
                        </span>
                      </div>
                      <Progress value={progressPct} />
                    </div>
                  </div>

                  {/* Badges & Hub Link */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="secondary" className="font-mono tabular-nums">
                        <FileText className="h-3 w-3" />
                        {documentCount} PDF
                      </Badge>
                      <Badge
                        variant={openClarifyCount > 0 ? "warning" : "secondary"}
                        className="font-mono tabular-nums"
                      >
                        <HelpCircle className="h-3 w-3" />
                        {openClarifyCount} làm rõ
                      </Badge>
                    </div>

                    <Link
                      href={`/courses/${course.id}`}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/10"
                    >
                      Vào môn học
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Course Add/Edit Modal */}
      <CourseFormModal
        open={courseModalOpen}
        onOpenChange={setCourseModalOpen}
        semesterId={effectiveSemesterId}
        semesters={semesters}
        initialCourse={editingCourse}
        onSubmit={async (values) => {
          await saveCourseMutation.mutateAsync({
            id: editingCourse?.id,
            values,
          });
        }}
      />

      {/* Semester Manager Modal */}
      <SemesterManagerModal
        open={semesterModalOpen}
        onOpenChange={setSemesterModalOpen}
        semesters={semesters}
        onCreateSemester={async (input) => {
          await createSemesterMutation.mutateAsync(input);
        }}
        onUpdateSemester={async (id, patch) => {
          await updateSemesterMutation.mutateAsync({ id, patch });
        }}
        onDeleteSemester={async (id) => {
          await deleteSemesterMutation.mutateAsync(id);
        }}
      />

      {/* Delete Course Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Xóa môn học?
            </DialogTitle>
            <DialogDescription>
              Bạn sắp xóa môn{" "}
              <strong className="text-foreground">
                {deleteTarget?.emoji} {deleteTarget?.name}
              </strong>
              . Toàn bộ cây chương và lịch học liên quan đến môn này cũng sẽ bị xóa.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              autoFocus
              disabled={deleteCourseMutation.isPending}
              onClick={() => setDeleteTarget(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteCourseMutation.isPending}
              onClick={() => {
                if (deleteTarget) {
                  deleteCourseMutation.mutate(deleteTarget.id);
                }
              }}
            >
              {deleteCourseMutation.isPending ? "Đang xóa..." : "Xác nhận xóa"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
