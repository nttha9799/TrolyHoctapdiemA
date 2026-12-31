"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Archive,
  CalendarCog,
  ChevronDown,
  ChevronRight,
  FileText,
  HelpCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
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
import { NoelStocking } from "@/components/shared/NoelDecorations";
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
  const [openMenuCourseId, setOpenMenuCourseId] = useState<string | null>(null);
  const [showArchivedSection, setShowArchivedSection] = useState(false);

  useEffect(() => {
    if (!openMenuCourseId) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest("[data-course-card-menu]")) return;
      setOpenMenuCourseId(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenuCourseId(null);
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenuCourseId]);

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
    queryClient.invalidateQueries({ queryKey: ["course-hub"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    queryClient.invalidateQueries({ queryKey: ["timetable"] });
    queryClient.invalidateQueries({ queryKey: ["timer-courses"] });
    queryClient.invalidateQueries({ queryKey: ["clarify-items"] });
  };

  const archiveCourseMutation = useMutation({
    mutationFn: async (vars: { course: Course; archived: boolean }) => {
      const repo = await resolveClientRepository();
      return repo.setCourseArchived(vars.course.id, vars.archived);
    },
    onSuccess: (result, vars) => {
      invalidateAcademic();
      if (vars.archived) {
        const suffix =
          result.completedMilestonesCount > 0
            ? ` và tự động đánh dấu xong ${result.completedMilestonesCount} mốc thi.`
            : ".";
        toast.success(`Đã chuyển "${vars.course.name}" sang Đã kết thúc${suffix}`);
      } else {
        toast.success(`Đã khôi phục "${vars.course.name}" về đang học.`);
      }
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Không thể cập nhật trạng thái môn học."
      );
    },
  });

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

  const activeCourses = useMemo(
    () => filteredCourses.filter(({ course }) => !course.archived_at),
    [filteredCourses]
  );

  const archivedCourses = useMemo(
    () => filteredCourses.filter(({ course }) => Boolean(course.archived_at)),
    [filteredCourses]
  );

  const archivedSectionExpanded =
    showArchivedSection || searchQuery.trim().length > 0;

  const renderCourseCard = ({
    course,
    chapters,
    openClarifyCount,
    documentCount,
  }: CourseListItem) => {
    const token = getCourseColorToken(course.color_token);
    const totalChapters = chapters.length;
    const completedChapters = chapters.filter((ch) => ch.status === "completed").length;
    const progressPct =
      totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0;
    const isArchived = Boolean(course.archived_at);
    const menuOpen = openMenuCourseId === course.id;

    return (
      <article
        key={course.id}
        className={cn(
          "group relative flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs transition-all hover:border-primary/45 hover:shadow-md",
          isArchived && "opacity-85 hover:opacity-100",
          menuOpen && "z-20 border-primary/50"
        )}
      >
        {/* Thin 4px Course Color Stripe */}
        <div className={cn("h-1 w-full shrink-0", isArchived ? "bg-muted-foreground/45" : token.dot)} />

        <div className="flex flex-1 flex-col justify-between gap-3.5 p-4 sm:p-5">
          {/* Header Row: Icon + Name + Compact ⋯ Menu */}
          <div className="flex items-start justify-between gap-2.5">
            <Link
              href={`/courses/${course.id}`}
              className="flex min-w-0 flex-1 items-start gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                className={cn(
                  "flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border text-xl shadow-xs",
                  token.bg,
                  token.border
                )}
              >
                {course.emoji || "📚"}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h2 className="truncate font-heading text-[17px] font-bold leading-snug text-foreground transition-colors group-hover:text-primary">
                    {course.name}
                  </h2>
                  {isArchived && (
                    <span className="shrink-0 rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                      Đã kết thúc
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-xs font-medium text-muted-foreground">
                  {COURSE_CATEGORY_LABELS[course.category]} · {course.credits} TC
                </p>
              </div>
            </Link>

            <div className="relative shrink-0" data-course-card-menu>
              <button
                type="button"
                aria-label={`Tùy chọn môn ${course.name}`}
                aria-expanded={menuOpen}
                onClick={() =>
                  setOpenMenuCourseId((prev) =>
                    prev === course.id ? null : course.id
                  )
                }
                className="inline-flex h-10 w-10 items-center justify-center rounded-[8px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-8 lg:w-8"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-9 z-30 w-52 rounded-xl border border-border bg-popover p-1 text-xs shadow-lg"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuCourseId(null);
                      setEditingCourse(course);
                      setCourseModalOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-foreground hover:bg-muted"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Sửa môn học
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={archiveCourseMutation.isPending}
                    onClick={() => {
                      setOpenMenuCourseId(null);
                      archiveCourseMutation.mutate({
                        course,
                        archived: !isArchived,
                      });
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-foreground hover:bg-muted disabled:opacity-50"
                  >
                    {isArchived ? (
                      <>
                        <RotateCcw className="h-3.5 w-3.5 text-primary" />
                        Khôi phục về đang học
                      </>
                    ) : (
                      <>
                        <Archive className="h-3.5 w-3.5 text-primary" />
                        Đánh dấu đã thi xong
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuCourseId(null);
                      setDeleteTarget(course);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-semibold text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa môn học
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Card Body + Minimal Footer (clickable to open Course Detail) */}
          <Link
            href={`/courses/${course.id}`}
            className="flex flex-1 flex-col justify-between gap-3.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="space-y-2.5">
              <p className="truncate text-xs text-muted-foreground">
                GV: {course.instructor_name || "Chưa cập nhật"}
              </p>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Tiến độ chương</span>
                  <span className="font-sans font-semibold tabular-nums text-foreground">
                    {completedChapters}/{totalChapters} ({progressPct}%)
                  </span>
                </div>
                <Progress value={progressPct} className="h-1.5" />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-3 text-xs">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground tabular-nums">
                <FileText className="h-3.5 w-3.5" />
                {documentCount} tài liệu
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 tabular-nums",
                  !isArchived && openClarifyCount > 0
                    ? "font-semibold text-amber-600 dark:text-amber-400"
                    : "text-muted-foreground"
                )}
              >
                <HelpCircle className="h-3.5 w-3.5" />
                {openClarifyCount} thắc mắc
              </span>
            </div>
          </Link>
        </div>
      </article>
    );
  };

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
      <section className="relative overflow-hidden rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <NoelStocking className="absolute right-2.5 top-2 hidden h-9 w-8 opacity-90 sm:block" />
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between sm:pr-8">
          <div className="space-y-1">
            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Danh sách Môn học
            </h1>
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
            className="inline-flex flex-wrap items-center gap-0.5 rounded-[10px] border border-border bg-muted/45 p-1"
          >
              <button
                type="button"
                onClick={() => setCategoryFilter("all")}
                aria-pressed={categoryFilter === "all"}
                className={cn(
                  "inline-flex h-9 items-center rounded-[7px] px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-8",
                  categoryFilter === "all"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:bg-background/80 hover:text-foreground"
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
                      "inline-flex h-9 items-center rounded-[7px] px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-8",
                      active
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:bg-background/80 hover:text-foreground"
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
        <div className="space-y-6">
          {activeCourses.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {activeCourses.map(renderCourseCard)}
            </div>
          ) : (
            <Card>
              <CardContent className="flex flex-col items-center justify-center gap-3 p-8 text-center">
                <p className="font-heading text-base font-semibold text-foreground">
                  Tất cả môn học trong học kỳ này đã kết thúc
                </p>
                <p className="max-w-md text-sm text-muted-foreground">
                  Dữ liệu PDF, ghi chú, bảng vẽ và đề thi vẫn được giữ nguyên trong mục Đã kết thúc bên dưới.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[44px]"
                    onClick={() => setShowArchivedSection(true)}
                  >
                    Xem {archivedCourses.length} môn đã kết thúc
                  </Button>
                  <Button type="button" className="min-h-[44px]" onClick={openAddCourse}>
                    <Plus className="h-4 w-4" />
                    Thêm môn học mới
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {archivedCourses.length > 0 && (
            <section className="space-y-4">
              <button
                type="button"
                aria-expanded={archivedSectionExpanded}
                onClick={() => setShowArchivedSection((prev) => !prev)}
                className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-2xl border border-border bg-muted/40 px-4 py-2.5 text-left transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex items-center gap-2 font-heading text-sm font-bold text-foreground">
                  {archivedSectionExpanded ? (
                    <ChevronDown className="h-4 w-4 text-primary" />
                  ) : (
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  )}
                  <Archive className="h-4 w-4 text-muted-foreground" />
                  Đã kết thúc ({archivedCourses.length})
                </span>
                <span className="text-xs font-medium text-muted-foreground">
                  {archivedSectionExpanded ? "Thu gọn" : "Mở để tra cứu lại"}
                </span>
              </button>

              {archivedSectionExpanded && (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {archivedCourses.map(renderCourseCard)}
                </div>
              )}
            </section>
          )}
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
