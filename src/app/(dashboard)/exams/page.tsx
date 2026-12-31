"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  GraduationCap,
  HelpCircle,
  History,
  Loader2,
  Play,
  Plus,
  Sigma,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { JsonDraftReviewer } from "@/components/ai/JsonDraftReviewer";
import { ExamBuilderModal } from "@/components/exam/ExamBuilderModal";
import { MarkdownLatex } from "@/components/shared/MarkdownLatex";
import { NoelWreath } from "@/components/shared/NoelDecorations";
import { VisualMathModal } from "@/components/shared/VisualMathModal";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { generateUuid, resolveClientRepository } from "@/lib/data/repository";
import {
  generateQuestionCsvTemplate,
  parseQuestionsCsv,
  type CsvParseError,
} from "@/lib/csv-questions";
import type { QuizImportPayload } from "@/lib/schemas/ai-import";
import { cn, getCourseColorToken } from "@/lib/utils";
import type {
  Chapter,
  Course,
  Difficulty,
  ExamSession,
  Question,
  QuestionOption,
  QuestionType,
  StudyGuide,
  StudyGuideSource,
  StudyGuideTopic,
} from "@/types/database";

type ExamsTabKey = "questions" | "mistakes" | "history";

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  single_choice: "1 đáp án",
  multi_choice: "Nhiều đáp án",
  true_false: "Đúng / Sai",
  open_ended: "Tình huống / Tự luận",
};

const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: "Dễ",
  medium: "Trung bình",
  hard: "Khó",
};

const DIFFICULTY_BADGE_VARIANT: Record<
  Difficulty,
  "success" | "warning" | "destructive"
> = {
  easy: "success",
  medium: "warning",
  hard: "destructive",
};

const GUIDE_SOURCE_LABELS: Record<StudyGuideSource, string> = {
  manual: "Tự soạn",
  ai_api: "Tạo bằng AI",
  ai_bridge: "Tạo bằng Gemini",
};

function formatVnDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

interface QuestionCardProps {
  question: Question;
  course: Course | null;
  chapter: Chapter | null;
  revealed: boolean;
  onToggleReveal: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  mistakeBadge?: boolean;
}

function QuestionCard({
  question,
  course,
  chapter,
  revealed,
  onToggleReveal,
  onEdit,
  onDelete,
  mistakeBadge = false,
}: QuestionCardProps) {
  const colorToken = course ? getCourseColorToken(course.color_token) : null;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {course && colorToken && (
              <Badge className={cn("border", colorToken.badge)}>
                {course.emoji} {course.name}
              </Badge>
            )}
            {chapter && <Badge variant="outline">{chapter.title}</Badge>}
            <Badge variant="secondary">
              {QUESTION_TYPE_LABELS[question.question_type]}
            </Badge>
            <Badge variant={DIFFICULTY_BADGE_VARIANT[question.difficulty]}>
              {DIFFICULTY_LABELS[question.difficulty]}
            </Badge>
            {question.source_page && (
              <Badge variant="outline" className="font-mono text-xs">
                {question.source_page}
              </Badge>
            )}
            {mistakeBadge && (
              <Badge variant="destructive" className="font-mono">
                Sai {question.wrong_count} lần · Đúng liên tiếp{" "}
                {question.consecutive_correct}/2
              </Badge>
            )}
          </div>

          {(onEdit || onDelete) && (
            <div className="flex items-center gap-1">
              {onEdit && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Chỉnh sửa câu hỏi"
                  onClick={onEdit}
                  className="h-9 w-9"
                >
                  <Edit3 className="h-4 w-4" />
                </Button>
              )}
              {onDelete && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Xóa câu hỏi"
                  onClick={onDelete}
                  className="h-9 w-9 text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="text-[15px] font-medium text-foreground">
          <MarkdownLatex content={question.prompt_md} />
        </div>

        {question.question_type !== "open_ended" && question.options.length > 0 && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {question.options.map((opt) => {
              const isCorrect = question.correct_option_ids.includes(opt.id);
              return (
                <div
                  key={opt.id}
                  className={cn(
                    "flex items-start gap-2.5 rounded-xl border px-3 py-2 text-[14px] transition-colors",
                    revealed && isCorrect
                      ? "border-emerald-500/70 bg-emerald-50/70 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100"
                      : "border-border bg-background/60 text-foreground"
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs font-bold",
                      revealed && isCorrect
                        ? "border-emerald-500 bg-emerald-500 text-white"
                        : "border-border bg-card text-muted-foreground"
                    )}
                  >
                    {opt.id}
                  </span>
                  <div className="min-w-0 flex-1">
                    <MarkdownLatex content={opt.text_md} inline />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onToggleReveal}
            className="min-h-[40px]"
          >
            {revealed ? (
              <>
                <EyeOff className="h-4 w-4" />
                {question.question_type === "open_ended"
                  ? "Ẩn đáp án & barêm điểm"
                  : "Ẩn đáp án & giải thích"}
              </>
            ) : (
              <>
                <Eye className="h-4 w-4" />
                {question.question_type === "open_ended"
                  ? "Xem đáp án & barêm điểm"
                  : "Hiện đáp án & giải thích"}
              </>
            )}
          </Button>
        </div>

        {revealed && (
          <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-[14px] dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <p className="flex items-center gap-1.5 text-[13px] font-semibold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {question.question_type === "open_ended"
                ? "Đáp án gợi ý & Barêm điểm:"
                : `Đáp án đúng: ${question.correct_option_ids.join(", ")}`}
            </p>
            {question.explanation_md ? (
              <div className="text-foreground">
                <MarkdownLatex content={question.explanation_md} />
              </div>
            ) : (
              <p className="text-[13px] text-muted-foreground">
                Chưa có giải thích chi tiết cho câu hỏi này.
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ExamsPageInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [courses, setCourses] = useState<Course[]>([]);
  const [chaptersByCourse, setChaptersByCourse] = useState<Record<string, Chapter[]>>({});
  const [studyGuides, setStudyGuides] = useState<StudyGuide[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [mistakeQuestions, setMistakeQuestions] = useState<Question[]>([]);
  const [examSessions, setExamSessions] = useState<ExamSession[]>([]);

  const [activeTab, setActiveTab] = useState<ExamsTabKey>("questions");
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [showArchivedCourses, setShowArchivedCourses] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: "guide"; item: StudyGuide }
    | { kind: "question"; item: Question }
    | null
  >(null);
  const [deletingTarget, setDeletingTarget] = useState(false);

  const syncExamsUrl = useCallback(
    (nextTab: ExamsTabKey, nextCourseId: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("tab", nextTab);
      if (nextCourseId) {
        params.set("courseId", nextCourseId);
      } else {
        params.delete("courseId");
      }
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams]
  );
  const [filterChapterId, setFilterChapterId] = useState<string>("");
  const [filterDifficulty, setFilterDifficulty] = useState<Difficulty | "all">("all");
  const [filterQuestionType, setFilterQuestionType] = useState<QuestionType | "all">("all");

  // UI reveal & expansion state
  const [expandedGuides, setExpandedGuides] = useState<Record<string, boolean>>({});
  const [revealedQuestions, setRevealedQuestions] = useState<Record<string, boolean>>({});

  // Staging Reviewer (used when Mode 3 CSV import succeeds)
  const [csvDraftPayload, setCsvDraftPayload] = useState<QuizImportPayload | null>(null);
  const [csvTargetCourseId, setCsvTargetCourseId] = useState<string>("");
  const [csvTargetChapterId, setCsvTargetChapterId] = useState<string>("");

  // Phase 6 ExamBuilderModal state
  const [examBuilderOpen, setExamBuilderOpen] = useState(false);
  const [examBuilderPresetMistakes, setExamBuilderPresetMistakes] = useState(false);

  // Study Guide Manual Create/Edit Modal
  const [guideModalOpen, setGuideModalOpen] = useState(false);
  const [editingGuide, setEditingGuide] = useState<StudyGuide | null>(null);
  const [guideCourseId, setGuideCourseId] = useState("");
  const [guideChapterId, setGuideChapterId] = useState("");
  const [guideTitleInput, setGuideTitleInput] = useState("");
  const [guideTopicsDraft, setGuideTopicsDraft] = useState<StudyGuideTopic[]>([]);
  const [savingGuide, setSavingGuide] = useState(false);

  // Question Manual Create/Edit Modal
  const [questionModalOpen, setQuestionModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [qCourseId, setQCourseId] = useState("");
  const [qChapterId, setQChapterId] = useState("");
  const [qType, setQType] = useState<QuestionType>("single_choice");
  const [qDifficulty, setQDifficulty] = useState<Difficulty>("medium");
  const [qPrompt, setQPrompt] = useState("");
  const [qOptions, setQOptions] = useState<QuestionOption[]>([
    { id: "A", text_md: "" },
    { id: "B", text_md: "" },
    { id: "C", text_md: "" },
    { id: "D", text_md: "" },
  ]);
  const [qCorrectIds, setQCorrectIds] = useState<string[]>(["A"]);
  const [qExplanation, setQExplanation] = useState("");
  const [qSourcePage, setQSourcePage] = useState("");
  const [qPreviewMode, setQPreviewMode] = useState(false);
  const [qMathTarget, setQMathTarget] = useState<"prompt" | "explanation" | null>(null);
  const [savingQuestion, setSavingQuestion] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const addMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!addMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (target && addMenuRef.current?.contains(target)) return;
      setAddMenuOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAddMenuOpen(false);
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [addMenuOpen]);

  // CSV Import Modal
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvModalCourseId, setCsvModalCourseId] = useState("");
  const [csvModalChapterId, setCsvModalChapterId] = useState("");
  const [csvText, setCsvText] = useState("");
  const [csvErrors, setCsvErrors] = useState<CsvParseError[]>([]);

  // Sync URL query params once on mount
  useEffect(() => {
    const tabParam = searchParams.get("tab");
    const courseParam = searchParams.get("courseId");
    if (
      tabParam === "questions" ||
      tabParam === "mistakes" ||
      tabParam === "history"
    ) {
      setActiveTab(tabParam);
    } else if (tabParam === "guides") {
      setActiveTab("questions");
    }
    if (courseParam) {
      setSelectedCourseId(courseParam);
    }
  }, [searchParams]);

  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const repo = await resolveClientRepository();
      const [courseItems, guides, allQuestions, mistakes, sessions] =
        await Promise.all([
          repo.listCourses(),
          repo.listStudyGuides(selectedCourseId || undefined),
          repo.listQuestions({
            courseId: selectedCourseId || undefined,
            chapterId: filterChapterId || undefined,
            difficulty: filterDifficulty,
            questionType: filterQuestionType,
          }),
          repo.listQuestions({
            courseId: selectedCourseId || undefined,
            mistakesOnly: true,
          }),
          repo.listExamSessions(selectedCourseId || undefined),
        ]);

      const nextCourses = courseItems.map((c) => c.course);
      const nextChapterMap: Record<string, Chapter[]> = {};
      for (const item of courseItems) {
        nextChapterMap[item.course.id] = item.chapters;
      }

      setCourses(nextCourses);
      setChaptersByCourse(nextChapterMap);
      setStudyGuides(guides);
      setQuestions(allQuestions);
      setMistakeQuestions(mistakes);
      setExamSessions(sessions);

      // Default first guide expanded if none set
      setExpandedGuides((prev) => {
        if (Object.keys(prev).length > 0 || guides.length === 0) return prev;
        return { [guides[0].id]: true };
      });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể tải dữ liệu Phòng thi."
      );
    } finally {
      setLoading(false);
    }
  }, [selectedCourseId, filterChapterId, filterDifficulty, filterQuestionType]);

  useEffect(() => {
    void loadAllData();
  }, [loadAllData]);

  const courseMap = useMemo(() => {
    const map = new Map<string, Course>();
    courses.forEach((c) => map.set(c.id, c));
    return map;
  }, [courses]);

  const hasArchivedCourses = useMemo(
    () => courses.some((c) => Boolean(c.archived_at)),
    [courses]
  );

  // Auto-enable archived toggle when deep-linking directly to an archived course
  useEffect(() => {
    if (!selectedCourseId) return;
    if (courseMap.get(selectedCourseId)?.archived_at) {
      setShowArchivedCourses(true);
    }
  }, [courseMap, selectedCourseId]);

  const visibleCourses = useMemo(
    () => (showArchivedCourses ? courses : courses.filter((c) => !c.archived_at)),
    [courses, showArchivedCourses]
  );

  const isVisibleCourse = useCallback(
    (courseId: string) => {
      if (showArchivedCourses || selectedCourseId) return true;
      return !courseMap.get(courseId)?.archived_at;
    },
    [courseMap, selectedCourseId, showArchivedCourses]
  );

  const visibleStudyGuides = useMemo(
    () => studyGuides.filter((g) => isVisibleCourse(g.course_id)),
    [studyGuides, isVisibleCourse]
  );
  const visibleQuestions = useMemo(
    () => questions.filter((q) => isVisibleCourse(q.course_id)),
    [questions, isVisibleCourse]
  );
  const visibleMistakeQuestions = useMemo(
    () => mistakeQuestions.filter((q) => isVisibleCourse(q.course_id)),
    [mistakeQuestions, isVisibleCourse]
  );
  const visibleExamSessions = useMemo(
    () => examSessions.filter((s) => isVisibleCourse(s.course_id)),
    [examSessions, isVisibleCourse]
  );

  const chapterMap = useMemo(() => {
    const map = new Map<string, Chapter>();
    Object.values(chaptersByCourse).forEach((list) => {
      list.forEach((ch) => map.set(ch.id, ch));
    });
    return map;
  }, [chaptersByCourse]);

  const availableChapters = useMemo(() => {
    if (!selectedCourseId) return [];
    return chaptersByCourse[selectedCourseId] ?? [];
  }, [chaptersByCourse, selectedCourseId]);

  const allChaptersFlat = useMemo(
    () => Object.values(chaptersByCourse).flat(),
    [chaptersByCourse]
  );

  // Study Guide handlers
  const handleToggleTopicMastered = async (guide: StudyGuide, topicId: string) => {
    const nextOutline = guide.outline_json.map((t) =>
      t.id === topicId ? { ...t, mastered: !t.mastered } : t
    );

    // Optimistic update
    setStudyGuides((prev) =>
      prev.map((g) => (g.id === guide.id ? { ...g, outline_json: nextOutline } : g))
    );

    try {
      const repo = await resolveClientRepository();
      await repo.updateStudyGuide(guide.id, { outline_json: nextOutline });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể cập nhật tiến độ đề cương.");
      void loadAllData();
    }
  };

  const openCreateGuideModal = () => {
    const defaultCourse = selectedCourseId || courses[0]?.id || "";
    setEditingGuide(null);
    setGuideCourseId(defaultCourse);
    setGuideChapterId(filterChapterId || "");
    setGuideTitleInput("");
    setGuideTopicsDraft([
      {
        id: generateUuid(),
        topic: "",
        summary_md: "",
        key_formulas: [],
        common_traps: "",
        mastered: false,
      },
    ]);
    setGuideModalOpen(true);
  };

  const openEditGuideModal = (guide: StudyGuide) => {
    setEditingGuide(guide);
    setGuideCourseId(guide.course_id);
    setGuideChapterId(guide.chapter_id ?? "");
    setGuideTitleInput(guide.title);
    setGuideTopicsDraft(
      guide.outline_json.map((t) => ({
        ...t,
        key_formulas: [...(t.key_formulas ?? [])],
        common_traps: t.common_traps ?? "",
      }))
    );
    setGuideModalOpen(true);
  };

  const handleSaveGuideModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guideCourseId) {
      toast.error("Vui lòng chọn môn học.");
      return;
    }
    if (!guideTitleInput.trim()) {
      toast.error("Tiêu đề đề cương không được để trống.");
      return;
    }
    const validTopics = guideTopicsDraft
      .filter((t) => t.topic.trim() && t.summary_md.trim())
      .map((t) => ({
        id: t.id || generateUuid(),
        topic: t.topic.trim(),
        summary_md: t.summary_md.trim(),
        key_formulas: (t.key_formulas ?? []).map((f) => f.trim()).filter(Boolean),
        common_traps: t.common_traps?.trim() || undefined,
        mastered: Boolean(t.mastered),
      }));
    if (validTopics.length === 0) {
      toast.error("Cần ít nhất 1 chủ đề có tên và nội dung tóm tắt.");
      return;
    }

    setSavingGuide(true);
    try {
      const repo = await resolveClientRepository();
      if (editingGuide) {
        await repo.updateStudyGuide(editingGuide.id, {
          chapter_id: guideChapterId || null,
          title: guideTitleInput.trim(),
          outline_json: validTopics,
        });
        toast.success("Đã cập nhật đề cương.");
      } else {
        await repo.createStudyGuide({
          course_id: guideCourseId,
          chapter_id: guideChapterId || null,
          title: guideTitleInput.trim(),
          outline_json: validTopics,
          source: "manual",
        });
        toast.success("Đã tạo đề cương mới.");
      }
      setGuideModalOpen(false);
      await loadAllData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu đề cương.");
    } finally {
      setSavingGuide(false);
    }
  };

  const handleDeleteGuide = (guide: StudyGuide) => {
    setPendingDelete({ kind: "guide", item: guide });
  };

  // Question Modal handlers
  const openCreateQuestionModal = () => {
    const defaultCourse = selectedCourseId || courses[0]?.id || "";
    setEditingQuestion(null);
    setQCourseId(defaultCourse);
    setQChapterId(filterChapterId || "");
    setQType("single_choice");
    setQDifficulty("medium");
    setQPrompt("");
    setQOptions([
      { id: "A", text_md: "" },
      { id: "B", text_md: "" },
      { id: "C", text_md: "" },
      { id: "D", text_md: "" },
    ]);
    setQCorrectIds(["A"]);
    setQExplanation("");
    setQSourcePage("");
    setQPreviewMode(false);
    setQuestionModalOpen(true);
  };

  const openEditQuestionModal = (q: Question) => {
    setEditingQuestion(q);
    setQCourseId(q.course_id);
    setQChapterId(q.chapter_id ?? "");
    setQType(q.question_type);
    setQDifficulty(q.difficulty);
    setQPrompt(q.prompt_md);
    setQOptions(q.options.map((o) => ({ ...o })));
    setQCorrectIds([...q.correct_option_ids]);
    setQExplanation(q.explanation_md ?? "");
    setQSourcePage(q.source_page ?? "");
    setQPreviewMode(false);
    setQuestionModalOpen(true);
  };

  const handleQuestionTypeSelect = (nextType: QuestionType) => {
    setQType(nextType);
    if (nextType === "open_ended") {
      setQOptions([]);
      setQCorrectIds([]);
    } else if (nextType === "true_false") {
      setQOptions([
        { id: "A", text_md: "Đúng" },
        { id: "B", text_md: "Sai" },
      ]);
      setQCorrectIds(["A"]);
    } else {
      if (qOptions.length < 2) {
        setQOptions([
          { id: "A", text_md: "" },
          { id: "B", text_md: "" },
          { id: "C", text_md: "" },
          { id: "D", text_md: "" },
        ]);
        setQCorrectIds(["A"]);
      } else if (nextType === "single_choice" && qCorrectIds.length > 1) {
        setQCorrectIds([qCorrectIds[0]]);
      }
    }
  };

  const toggleModalCorrectOption = (optId: string) => {
    if (qType === "multi_choice") {
      setQCorrectIds((prev) =>
        prev.includes(optId) ? prev.filter((id) => id !== optId) : [...prev, optId]
      );
    } else {
      setQCorrectIds([optId]);
    }
  };

  const handleSaveQuestionModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qCourseId) {
      toast.error("Vui lòng chọn môn học.");
      return;
    }
    if (!qPrompt.trim()) {
      toast.error("Nội dung câu hỏi không được để trống.");
      return;
    }
    const isOpenEnded = qType === "open_ended";
    const cleanOptions = isOpenEnded
      ? []
      : qOptions
          .map((o) => ({ id: o.id.trim(), text_md: o.text_md.trim() }))
          .filter((o) => o.text_md.length > 0);
    if (!isOpenEnded && cleanOptions.length < 2) {
      toast.error("Cần nhập ít nhất 2 phương án trả lời.");
      return;
    }
    const validIds = new Set(cleanOptions.map((o) => o.id));
    const cleanCorrect = isOpenEnded ? [] : qCorrectIds.filter((id) => validIds.has(id));
    if (!isOpenEnded && cleanCorrect.length === 0) {
      toast.error("Vui lòng chọn ít nhất 1 đáp án đúng.");
      return;
    }
    if (isOpenEnded && !qExplanation.trim()) {
      toast.error("Câu tự luận / ca lâm sàng cần có đáp án gợi ý & barêm chấm điểm.");
      return;
    }

    setSavingQuestion(true);
    try {
      const repo = await resolveClientRepository();
      if (editingQuestion) {
        await repo.updateQuestion(editingQuestion.id, {
          chapter_id: qChapterId || null,
          question_type: qType,
          difficulty: qDifficulty,
          prompt_md: qPrompt.trim(),
          options: cleanOptions,
          correct_option_ids: cleanCorrect,
          explanation_md: qExplanation.trim() || null,
          source_page: qSourcePage.trim() || null,
        });
        toast.success("Đã cập nhật câu hỏi.");
      } else {
        await repo.createQuestion({
          course_id: qCourseId,
          chapter_id: qChapterId || null,
          question_type: qType,
          difficulty: qDifficulty,
          prompt_md: qPrompt.trim(),
          options: cleanOptions,
          correct_option_ids: cleanCorrect,
          explanation_md: qExplanation.trim() || null,
          source_page: qSourcePage.trim() || null,
        });
        toast.success("Đã thêm câu hỏi mới.");
      }
      setQuestionModalOpen(false);
      await loadAllData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu câu hỏi.");
    } finally {
      setSavingQuestion(false);
    }
  };

  const handleDeleteQuestion = (q: Question) => {
    setPendingDelete({ kind: "question", item: q });
  };

  const confirmPendingDelete = async () => {
    if (!pendingDelete) return;
    setDeletingTarget(true);
    try {
      const repo = await resolveClientRepository();
      if (pendingDelete.kind === "guide") {
        await repo.deleteStudyGuide(pendingDelete.item.id);
        toast.success("Đã xóa đề cương.");
      } else {
        await repo.deleteQuestion(pendingDelete.item.id);
        toast.success("Đã xóa câu hỏi.");
      }
      setPendingDelete(null);
      await loadAllData();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : pendingDelete.kind === "guide"
            ? "Không thể xóa đề cương."
            : "Không thể xóa câu hỏi."
      );
    } finally {
      setDeletingTarget(false);
    }
  };

  // CSV Modal handlers
  const openCsvModal = () => {
    setCsvModalCourseId(selectedCourseId || courses[0]?.id || "");
    setCsvModalChapterId(filterChapterId || "");
    setCsvText("");
    setCsvErrors([]);
    setCsvModalOpen(true);
  };

  const handleDownloadCsvTemplate = () => {
    const csvContent = generateQuestionCsvTemplate();
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "studyos-questions-template.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success("Đã tải file CSV mẫu (UTF-8).");
  };

  const handleCsvFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setCsvText(text);
      setCsvErrors([]);
    } catch {
      toast.error("Không thể đọc nội dung tệp CSV.");
    }
  };

  const handleParseCsvToStaging = () => {
    if (!csvModalCourseId) {
      toast.error("Vui lòng chọn môn học đích.");
      return;
    }
    const result = parseQuestionsCsv(csvText);
    if (!result.ok) {
      setCsvErrors(result.errors);
      toast.error(`CSV có ${result.errors.length} lỗi. Vui lòng kiểm tra chi tiết.`);
      return;
    }

    setCsvErrors([]);
    setCsvTargetCourseId(csvModalCourseId);
    setCsvTargetChapterId(csvModalChapterId);
    setCsvDraftPayload({
      version: "1.0",
      type: "quiz_batch",
      questions: result.questions,
    });
    setCsvModalOpen(false);
    toast.success(`Đã đọc ${result.questions.length} câu hỏi từ CSV! Rà soát trước khi lưu.`);
  };

  const openExamLauncher = (mistakesOnly = false) => {
    setExamBuilderPresetMistakes(mistakesOnly);
    setExamBuilderOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* Compact Header + Course Filter + Primary Actions */}
      <div className="relative flex flex-col gap-2.5 rounded-2xl border border-border bg-card px-4 py-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <NoelWreath className="pointer-events-none absolute right-2.5 top-2.5 hidden h-7 w-7 opacity-90 sm:block" />

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <h1 className="font-heading text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
            Phòng thi
          </h1>

          <div className="w-full sm:w-56 md:w-64">
            <Select
              id="exams-course-filter"
              aria-label="Lọc theo môn học"
              value={selectedCourseId}
              onValueChange={(val) => {
                setSelectedCourseId(val);
                setFilterChapterId("");
                syncExamsUrl(activeTab, val);
              }}
              className="h-9 min-h-[36px] text-sm"
              options={[
                { value: "", label: "Tất cả môn học" },
                ...visibleCourses.map((c) => ({
                  value: c.id,
                  label: c.archived_at
                    ? `${c.emoji} ${c.name} (Đã kết thúc)`
                    : `${c.emoji} ${c.name}`,
                })),
              ]}
            />
          </div>

          {hasArchivedCourses && (
            <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-secondary/40 px-2.5 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                checked={showArchivedCourses}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setShowArchivedCourses(checked);
                  if (
                    !checked &&
                    selectedCourseId &&
                    courseMap.get(selectedCourseId)?.archived_at
                  ) {
                    setSelectedCourseId("");
                    setFilterChapterId("");
                    syncExamsUrl(activeTab, "");
                  }
                }}
                className="h-3.5 w-3.5 rounded border-input accent-primary"
              />
              <span>Môn đã kết thúc</span>
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:pr-8">
          <Link
            href={
              selectedCourseId
                ? `/exams/generate?courseId=${encodeURIComponent(selectedCourseId)}`
                : "/exams/generate"
            }
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "h-9 min-h-[36px] px-3 text-sm"
            )}
          >
            <Sparkles className="h-4 w-4 text-primary" />
            Tạo đề AI
          </Link>

          <Button
            type="button"
            size="sm"
            onClick={() => openExamLauncher(false)}
            className="h-9 min-h-[36px] px-3.5 text-sm"
          >
            <Play className="h-4 w-4" />
            Bắt đầu Thi thử
          </Button>
        </div>
      </div>

      {/* CSV Staging Reviewer Banner (when imported via Mode 3) */}
      {csvDraftPayload && (
        <JsonDraftReviewer
          payload={csvDraftPayload}
          courseId={csvTargetCourseId}
          chapterId={csvTargetChapterId || null}
          courses={courses}
          chapters={allChaptersFlat}
          source="manual"
          onSaved={() => {
            setCsvDraftPayload(null);
            setActiveTab("questions");
            void loadAllData();
          }}
          onCancel={() => setCsvDraftPayload(null)}
        />
      )}

      {/* Main 4 Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => {
          const next = val as ExamsTabKey;
          setActiveTab(next);
          syncExamsUrl(next, selectedCourseId);
        }}
      >
        <TabsList className="grid h-auto grid-cols-3 gap-1">
          <TabsTrigger value="questions" className="gap-1.5 whitespace-normal py-2 text-center text-xs leading-snug sm:text-sm">
            <HelpCircle className="h-4 w-4 shrink-0" />
            <span>Ngân hàng ({visibleQuestions.length})</span>
          </TabsTrigger>
          <TabsTrigger value="mistakes" className="gap-1.5 whitespace-normal py-2 text-center text-xs leading-snug sm:text-sm">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Câu sai ({visibleMistakeQuestions.length})</span>
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-1.5 whitespace-normal py-2 text-center text-xs leading-snug sm:text-sm">
            <History className="h-4 w-4 shrink-0" />
            <span>Lịch sử ({visibleExamSessions.length})</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: STUDY GUIDES */}
        <TabsContent value="guides" className="space-y-4">
          <div className="flex justify-end">
            <Button type="button" onClick={openCreateGuideModal} className="min-h-[42px]">
              <Plus className="h-4 w-4" />
              Tạo Đề cương thủ công
            </Button>
          </div>

          {loading ? (
            <div className="space-y-3">
              <div className="h-32 animate-pulse rounded-2xl bg-muted" />
              <div className="h-32 animate-pulse rounded-2xl bg-muted" />
            </div>
          ) : visibleStudyGuides.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                <BookMarked className="h-10 w-10 text-muted-foreground" />
                <p className="font-medium text-foreground">Chưa có đề cương ôn luyện nào</p>
                <p className="max-w-md text-[14px] text-muted-foreground">
                  Tạo đề cương tự động từ tài liệu bằng trợ lý AI hoặc tự soạn dàn ý ôn tập.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Link
                    href="/exams/generate?outputType=study_guide"
                    className={buttonVariants({ variant: "outline" })}
                  >
                    <Sparkles className="h-4 w-4" />
                    Tạo Đề cương bằng AI
                  </Link>
                  <Button onClick={openCreateGuideModal}>
                    <Plus className="h-4 w-4" />
                    Tạo thủ công
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {visibleStudyGuides.map((guide) => {
                const course = courseMap.get(guide.course_id) ?? null;
                const chapter = guide.chapter_id
                  ? chapterMap.get(guide.chapter_id) ?? null
                  : null;
                const totalTopics = guide.outline_json.length;
                const masteredCount = guide.outline_json.filter((t) => t.mastered).length;
                const pct =
                  totalTopics > 0 ? Math.round((masteredCount / totalTopics) * 100) : 0;
                const isExpanded = Boolean(expandedGuides[guide.id]);
                const colorToken = course ? getCourseColorToken(course.color_token) : null;

                return (
                  <Card key={guide.id}>
                    <CardHeader className="pb-3">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {course && colorToken && (
                              <Badge className={cn("border", colorToken.badge)}>
                                {course.emoji} {course.name}
                              </Badge>
                            )}
                            {chapter && <Badge variant="outline">{chapter.title}</Badge>}
                            <Badge variant="secondary">
                              {GUIDE_SOURCE_LABELS[guide.source]}
                            </Badge>
                          </div>
                          <CardTitle className="text-lg">
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() =>
                                setExpandedGuides((prev) => ({
                                  ...prev,
                                  [guide.id]: !prev[guide.id],
                                }))
                              }
                              className="flex w-full items-center gap-2 text-left hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
                            >
                              {isExpanded ? (
                                <ChevronDown className="h-5 w-5 shrink-0 text-primary" />
                              ) : (
                                <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
                              )}
                              <span>{guide.title}</span>
                            </button>
                          </CardTitle>
                        </div>

                        <div className="flex items-center gap-1.5 self-end sm:self-start">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => openEditGuideModal(guide)}
                            aria-label={`Sửa đề cương ${guide.title}`}
                            className="min-h-[40px] min-w-[40px]"
                          >
                            <Edit3 className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleDeleteGuide(guide)}
                            aria-label={`Xóa đề cương ${guide.title}`}
                            className="min-h-[40px] min-w-[40px] text-destructive hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>

                      {/* Mastery Progress Bar */}
                      <div className="mt-2 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">
                            Đã nắm vững{" "}
                            <strong className="font-mono text-foreground tabular-nums">
                              {masteredCount}/{totalTopics}
                            </strong>{" "}
                            chủ đề
                          </span>
                          <span className="font-mono font-semibold text-primary tabular-nums">
                            {pct}%
                          </span>
                        </div>
                        <Progress value={pct} />
                      </div>
                    </CardHeader>

                    {isExpanded && (
                      <CardContent className="space-y-3 border-t border-border/80 pt-4">
                        {guide.outline_json.map((topic, tIdx) => (
                          <div
                            key={topic.id}
                            className={cn(
                              "space-y-2.5 rounded-2xl border p-4 transition-colors",
                              topic.mastered
                                ? "border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20"
                                : "border-border bg-background/60"
                            )}
                          >
                            <label className="flex cursor-pointer items-start gap-3">
                              <input
                                type="checkbox"
                                checked={topic.mastered}
                                onChange={() => handleToggleTopicMastered(guide, topic.id)}
                                className="mt-1 h-5 w-5 shrink-0 rounded border-input accent-primary"
                              />
                              <span
                                className={cn(
                                  "font-heading text-base font-semibold text-foreground",
                                  topic.mastered && "line-through opacity-75"
                                )}
                              >
                                {tIdx + 1}. {topic.topic}
                              </span>
                            </label>

                            <div className="pl-8 space-y-2.5">
                              <MarkdownLatex content={topic.summary_md} />

                              {topic.key_formulas && topic.key_formulas.length > 0 && (
                                <div className="space-y-1.5">
                                  <p className="text-[13px] font-bold uppercase tracking-wide text-muted-foreground">
                                    Công thức cần nhớ
                                  </p>
                                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    {topic.key_formulas.map((formula, fIdx) => (
                                      <div
                                        key={fIdx}
                                        className="rounded-xl border border-primary/25 bg-accent/40 px-3 py-2 text-[14px]"
                                      >
                                        <MarkdownLatex content={formula} />
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {topic.common_traps && topic.common_traps.trim().length > 0 && (
                                <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
                                  <p className="mb-1 flex items-center gap-1.5 font-semibold">
                                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                                    Bẫy đề thi / Lưu ý hay sai:
                                  </p>
                                  <MarkdownLatex content={topic.common_traps} />
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </CardContent>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* TAB 2: QUESTION BANK */}
        <TabsContent value="questions" className="space-y-3">
          {/* Single-row Compact Sub-filters & + Thêm Popover */}
          <div className="flex flex-col gap-2 rounded-xl border border-border bg-card px-3 py-2.5 shadow-xs sm:flex-row sm:flex-wrap sm:items-center lg:flex-nowrap">
            <div className="w-full sm:min-w-[170px] sm:flex-1">
              <Select
                id="q-filter-chapter"
                aria-label="Lọc theo chương"
                value={filterChapterId}
                disabled={!selectedCourseId}
                onValueChange={setFilterChapterId}
                className="h-9 min-h-[36px] text-sm"
                options={[
                  {
                    value: "",
                    label: selectedCourseId
                      ? "Tất cả chương"
                      : "Chọn môn để lọc chương",
                  },
                  ...availableChapters.map((ch) => ({
                    value: ch.id,
                    label: ch.title,
                  })),
                ]}
              />
            </div>

            <div className="w-full sm:w-40">
              <Select
                id="q-filter-difficulty"
                aria-label="Lọc theo độ khó"
                value={filterDifficulty}
                onValueChange={(val) =>
                  setFilterDifficulty(val as Difficulty | "all")
                }
                className="h-9 min-h-[36px] text-sm"
                options={[
                  { value: "all", label: "Mọi độ khó" },
                  { value: "easy", label: "Độ khó: Dễ" },
                  { value: "medium", label: "Độ khó: Trung bình" },
                  { value: "hard", label: "Độ khó: Khó" },
                ]}
              />
            </div>

            <div className="w-full sm:w-44">
              <Select
                id="q-filter-type"
                aria-label="Lọc theo loại câu hỏi"
                value={filterQuestionType}
                onValueChange={(val) =>
                  setFilterQuestionType(val as QuestionType | "all")
                }
                className="h-9 min-h-[36px] text-sm"
                options={[
                  { value: "all", label: "Mọi loại câu hỏi" },
                  { value: "single_choice", label: "1 đáp án đúng" },
                  { value: "multi_choice", label: "Nhiều đáp án đúng" },
                  { value: "true_false", label: "Đúng / Sai" },
                  { value: "open_ended", label: "Tình huống / Tự luận" },
                ]}
              />
            </div>

            <div ref={addMenuRef} className="relative shrink-0">
              <Button
                type="button"
                size="sm"
                aria-haspopup="menu"
                aria-expanded={addMenuOpen}
                onClick={() => setAddMenuOpen((prev) => !prev)}
                className="h-9 min-h-[36px] w-full gap-1.5 px-3 text-sm sm:w-auto"
              >
                <Plus className="h-4 w-4" />
                <span>Thêm</span>
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 transition-transform",
                    addMenuOpen && "rotate-180"
                  )}
                />
              </Button>

              {addMenuOpen && (
                <div
                  role="menu"
                  aria-label="Thêm câu hỏi"
                  className="absolute right-0 top-full z-30 mt-1.5 w-52 space-y-0.5 rounded-xl border border-border bg-popover p-1 shadow-xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAddMenuOpen(false);
                      openCreateQuestionModal();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-foreground hover:bg-muted"
                  >
                    <Plus className="h-4 w-4 shrink-0 text-primary" />
                    <span>Tạo câu hỏi thủ công</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAddMenuOpen(false);
                      openCsvModal();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-foreground hover:bg-muted"
                  >
                    <FileSpreadsheet className="h-4 w-4 shrink-0 text-primary" />
                    <span>Nhập từ file CSV</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {loading ? (
            <div className="space-y-3">
              <div className="h-40 animate-pulse rounded-2xl bg-muted" />
              <div className="h-40 animate-pulse rounded-2xl bg-muted" />
            </div>
          ) : visibleQuestions.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                <HelpCircle className="h-10 w-10 text-muted-foreground" />
                <p className="font-medium text-foreground">
                  Chưa có câu hỏi nào khớp bộ lọc
                </p>
                <p className="max-w-md text-[14px] text-muted-foreground">
                  Bạn có thể nhờ AI tạo hàng loạt câu hỏi từ tài liệu, nhập từ file CSV hoặc tự thêm câu hỏi mới.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Link
                    href="/exams/generate"
                    className={buttonVariants({ variant: "outline" })}
                  >
                    <Sparkles className="h-4 w-4" />
                    Tạo bằng AI
                  </Link>
                  <Button variant="outline" onClick={openCsvModal}>
                    <FileSpreadsheet className="h-4 w-4" />
                    Import CSV
                  </Button>
                  <Button onClick={openCreateQuestionModal}>
                    <Plus className="h-4 w-4" />
                    Tạo câu hỏi
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {visibleQuestions.map((q) => (
                <QuestionCard
                  key={q.id}
                  question={q}
                  course={courseMap.get(q.course_id) ?? null}
                  chapter={q.chapter_id ? chapterMap.get(q.chapter_id) ?? null : null}
                  revealed={Boolean(revealedQuestions[q.id])}
                  onToggleReveal={() =>
                    setRevealedQuestions((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                  }
                  onEdit={() => openEditQuestionModal(q)}
                  onDelete={() => handleDeleteQuestion(q)}
                />
              ))}
            </div>
          )}
        </TabsContent>

        {/* TAB 3: MISTAKES NOTEBOOK */}
        <TabsContent value="mistakes" className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <h2 className="font-heading text-[18px] font-bold text-foreground">
                Sổ tay Câu sai
              </h2>
              <p className="text-[14px] text-muted-foreground">
                Tự động lưu các câu bạn từng làm sai và chỉ gỡ khỏi sổ tay khi bạn trả lời đúng liên tiếp 2 lần.
              </p>
            </div>
            <Button
              type="button"
              disabled={visibleMistakeQuestions.length === 0}
              onClick={() => openExamLauncher(true)}
              className="min-h-[44px] shrink-0"
            >
              <Play className="h-4 w-4" />
              Luyện lại {visibleMistakeQuestions.length} câu sai ngay
            </Button>
          </div>

          {visibleMistakeQuestions.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                <CheckCircle2 className="h-10 w-10 text-emerald-500" />
                <p className="font-medium text-foreground">
                  Tuyệt vời! Sổ tay Câu sai đang trống
                </p>
                <p className="max-w-md text-xs text-muted-foreground">
                  Khi làm bài thi thử, mọi câu trả lời sai sẽ được gom về đây để bạn luyện lại đến
                  khi thành thạo.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {visibleMistakeQuestions.map((q) => (
                <QuestionCard
                  key={q.id}
                  question={q}
                  course={courseMap.get(q.course_id) ?? null}
                  chapter={q.chapter_id ? chapterMap.get(q.chapter_id) ?? null : null}
                  revealed={Boolean(revealedQuestions[q.id])}
                  onToggleReveal={() =>
                    setRevealedQuestions((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                  }
                  mistakeBadge
                />
              ))}
            </div>
          )}
        </TabsContent>

        {/* TAB 4: EXAM HISTORY */}
        <TabsContent value="history" className="space-y-4">
          {visibleExamSessions.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                <History className="h-10 w-10 text-muted-foreground" />
                <p className="font-medium text-foreground">Chưa có lịch sử thi thử</p>
                <p className="max-w-md text-xs text-muted-foreground">
                  Bắt đầu bài thi giả lập để theo dõi điểm số hệ 10, phân tích điểm yếu theo chương
                  và số lần chuyển tab.
                </p>
                <Button onClick={() => openExamLauncher(false)}>
                  <Play className="h-4 w-4" />
                  Bắt đầu Thi thử
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {visibleExamSessions.map((session) => {
                const course = courseMap.get(session.course_id) ?? null;
                const colorToken = course ? getCourseColorToken(course.color_token) : null;
                const scoreText =
                  session.score_10 !== null ? session.score_10.toFixed(1) : "--";

                return (
                  <Card key={session.id}>
                    <CardHeader className="pb-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {course && colorToken && (
                              <Badge className={cn("border", colorToken.badge)}>
                                {course.emoji} {course.name}
                              </Badge>
                            )}
                            <Badge variant={session.mode === "exam" ? "default" : "secondary"}>
                              {session.mode === "exam" ? "Thi thật" : "Ôn luyện"}
                            </Badge>
                          </div>
                          <CardTitle className="text-base">{session.title}</CardTitle>
                        </div>

                        <div className="rounded-xl border border-border bg-muted/40 px-3 py-1.5 text-right">
                          <p className="text-xs text-muted-foreground">Điểm</p>
                          <p className="font-mono text-lg font-bold text-primary tabular-nums">
                            {scoreText}/10
                          </p>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                          Đúng {session.correct_count}/{session.total_questions} câu
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {formatVnDateTime(session.started_at)}
                        </span>
                        {session.mode === "exam" && (
                          <Badge
                            variant={session.tab_switch_count > 0 ? "warning" : "outline"}
                            className="font-mono text-xs"
                          >
                            Rời tab: {session.tab_switch_count}
                          </Badge>
                        )}
                      </div>

                      <div className="flex justify-end">
                        <Link
                          href={`/exams/session/${session.id}`}
                          className={cn(
                            buttonVariants({ variant: "outline", size: "sm" }),
                            "min-h-[38px]"
                          )}
                        >
                          <GraduationCap className="h-4 w-4" />
                          {session.submitted_at ? "Xem chi tiết bài làm" : "Tiếp tục làm bài"}
                        </Link>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* DIALOG 1: MANUAL STUDY GUIDE CREATE/EDIT */}
      <Dialog open={guideModalOpen} onOpenChange={setGuideModalOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editingGuide ? "Chỉnh sửa Đề cương ôn luyện" : "Tạo Đề cương ôn luyện mới"}
            </DialogTitle>
            <DialogDescription>
              Soạn các chủ đề chính, chỉ số cần nhớ và các điểm dễ nhầm lẫn khi đi thi.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveGuideModal} className="mt-3 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="modal-guide-course" className="text-xs font-medium">
                  Môn học
                </label>
                <Select
                  id="modal-guide-course"
                  value={guideCourseId}
                  disabled={Boolean(editingGuide)}
                  onValueChange={(val) => {
                    setGuideCourseId(val);
                    setGuideChapterId("");
                  }}
                  options={courses.map((c) => ({
                    value: c.id,
                    label: `${c.emoji} ${c.name}`,
                  }))}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="modal-guide-chapter" className="text-xs font-medium">
                  Chương (tùy chọn)
                </label>
                <Select
                  id="modal-guide-chapter"
                  value={guideChapterId}
                  onValueChange={setGuideChapterId}
                  options={[
                    { value: "", label: "Toàn môn" },
                    ...(chaptersByCourse[guideCourseId] ?? []).map((ch) => ({
                      value: ch.id,
                      label: ch.title,
                    })),
                  ]}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="modal-guide-title" className="text-xs font-medium">
                Tiêu đề Đề cương
              </label>
              <Input
                id="modal-guide-title"
                value={guideTitleInput}
                onChange={(e) => setGuideTitleInput(e.target.value)}
                placeholder="VD: Đề cương giữa kỳ Giải tích 1"
                required
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Danh sách Chủ đề ({guideTopicsDraft.length})
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setGuideTopicsDraft((prev) => [
                      ...prev,
                      {
                        id: generateUuid(),
                        topic: "",
                        summary_md: "",
                        key_formulas: [],
                        common_traps: "",
                        mastered: false,
                      },
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm chủ đề
                </Button>
              </div>

              {guideTopicsDraft.map((t, idx) => (
                <div
                  key={t.id}
                  className="space-y-2.5 rounded-xl border border-border bg-muted/20 p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <Badge variant="secondary">Chủ đề {idx + 1}</Badge>
                    {guideTopicsDraft.length > 1 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setGuideTopicsDraft((prev) =>
                            prev.filter((item) => item.id !== t.id)
                          )
                        }
                        className="h-8 text-destructive hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>

                  <Input
                    aria-label={`Tên chủ đề ${idx + 1}`}
                    value={t.topic}
                    onChange={(e) =>
                      setGuideTopicsDraft((prev) =>
                        prev.map((item) =>
                          item.id === t.id ? { ...item, topic: e.target.value } : item
                        )
                      )
                    }
                    placeholder="Tên chủ đề..."
                    required
                  />
                  <Textarea
                    aria-label={`Tóm tắt chủ đề ${idx + 1}`}
                    value={t.summary_md}
                    onChange={(e) =>
                      setGuideTopicsDraft((prev) =>
                        prev.map((item) =>
                          item.id === t.id ? { ...item, summary_md: e.target.value } : item
                        )
                      )
                    }
                    rows={3}
                    placeholder="Nội dung tóm tắt trọng tâm..."
                    required
                  />
                  <Textarea
                    aria-label={`Chỉ số và công thức chủ đề ${idx + 1}`}
                    value={(t.key_formulas ?? []).join("\n")}
                    onChange={(e) =>
                      setGuideTopicsDraft((prev) =>
                        prev.map((item) =>
                          item.id === t.id
                            ? { ...item, key_formulas: e.target.value.split("\n") }
                            : item
                        )
                      )
                    }
                    rows={2}
                    placeholder="Mỗi dòng 1 chỉ số hoặc công thức cần nhớ, VD: SpO2 bình thường 95–100%"
                  />
                  <Input
                    aria-label={`Lưu ý bẫy chủ đề ${idx + 1}`}
                    value={t.common_traps ?? ""}
                    onChange={(e) =>
                      setGuideTopicsDraft((prev) =>
                        prev.map((item) =>
                          item.id === t.id ? { ...item, common_traps: e.target.value } : item
                        )
                      )
                    }
                    placeholder="Bẫy đề thi / lỗi dễ mắc (tùy chọn)"
                  />
                </div>
              ))}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setGuideModalOpen(false)}
                disabled={savingGuide}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={savingGuide}>
                {savingGuide ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Đang lưu...
                  </>
                ) : (
                  "Lưu Đề cương"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DIALOG 2: MANUAL QUESTION CREATE/EDIT */}
      <Dialog open={questionModalOpen} onOpenChange={setQuestionModalOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <div className="flex items-center justify-between gap-2 pr-8">
              <DialogTitle>
                {editingQuestion ? "Chỉnh sửa Câu hỏi" : "Tạo Câu hỏi mới"}
              </DialogTitle>
              <Button
                type="button"
                size="sm"
                variant={qPreviewMode ? "default" : "outline"}
                onClick={() => setQPreviewMode((prev) => !prev)}
              >
                {qPreviewMode ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {qPreviewMode ? "Ẩn xem trước" : "Xem trước"}
              </Button>
            </div>
            <DialogDescription>
              Chọn loại câu hỏi trắc nghiệm hoặc tình huống lâm sàng tự luận, có thể chèn ký hiệu y khoa bằng nút fx Công thức.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveQuestionModal} className="mt-3 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="modal-q-course" className="text-xs font-medium">
                  Môn học
                </label>
                <Select
                  id="modal-q-course"
                  value={qCourseId}
                  disabled={Boolean(editingQuestion)}
                  onValueChange={(val) => {
                    setQCourseId(val);
                    setQChapterId("");
                  }}
                  options={courses.map((c) => ({
                    value: c.id,
                    label: `${c.emoji} ${c.name}`,
                  }))}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="modal-q-chapter" className="text-xs font-medium">
                  Chương (tùy chọn)
                </label>
                <Select
                  id="modal-q-chapter"
                  value={qChapterId}
                  onValueChange={setQChapterId}
                  options={[
                    { value: "", label: "Toàn môn" },
                    ...(chaptersByCourse[qCourseId] ?? []).map((ch) => ({
                      value: ch.id,
                      label: ch.title,
                    })),
                  ]}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="modal-q-type" className="text-xs font-medium">
                  Loại câu hỏi
                </label>
                <Select
                  id="modal-q-type"
                  value={qType}
                  onValueChange={(val) =>
                    handleQuestionTypeSelect(val as QuestionType)
                  }
                  options={[
                    { value: "single_choice", label: "1 đáp án đúng" },
                    { value: "multi_choice", label: "Nhiều đáp án đúng" },
                    { value: "true_false", label: "Đúng / Sai" },
                    { value: "open_ended", label: "Tự luận / Ca lâm sàng" },
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="modal-q-diff" className="text-xs font-medium">
                  Độ khó
                </label>
                <Select
                  id="modal-q-diff"
                  value={qDifficulty}
                  onValueChange={(val) => setQDifficulty(val as Difficulty)}
                  options={[
                    { value: "easy", label: "Dễ" },
                    { value: "medium", label: "Trung bình" },
                    { value: "hard", label: "Khó" },
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="modal-q-page" className="text-xs font-medium">
                  Trang tài liệu
                </label>
                <Input
                  id="modal-q-page"
                  value={qSourcePage}
                  onChange={(e) => setQSourcePage(e.target.value)}
                  placeholder="VD: Trang 42"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="modal-q-prompt" className="text-[14px] font-semibold">
                  {qType === "open_ended"
                    ? "Tình huống lâm sàng / Câu hỏi tự luận"
                    : "Nội dung câu hỏi"}
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setQMathTarget("prompt")}
                  className="bg-accent text-accent-foreground hover:bg-accent/80"
                >
                  <Sigma className="h-4 w-4" />
                  fx Công thức
                </Button>
              </div>
              <Textarea
                id="modal-q-prompt"
                value={qPrompt}
                onChange={(e) => setQPrompt(e.target.value)}
                rows={3}
                placeholder={
                  qType === "open_ended"
                    ? "Nhập tình huống người bệnh, dấu hiệu sinh tồn, yêu cầu xử trí..."
                    : "Nhập nội dung câu hỏi..."
                }
                required
              />
              {qPreviewMode && qPrompt.trim() && (
                <div className="rounded-xl border border-border bg-muted/30 p-3">
                  <MarkdownLatex content={qPrompt} />
                </div>
              )}
            </div>

            {qType !== "open_ended" && (
              <div className="space-y-2">
                <span className="text-[14px] font-semibold">
                  Phương án trả lời (chạm chữ cái để chọn đáp án đúng)
                </span>
                {qOptions.map((opt) => {
                  const isCorrect = qCorrectIds.includes(opt.id);
                  return (
                    <div key={opt.id} className="space-y-1">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-pressed={isCorrect}
                          onClick={() => toggleModalCorrectOption(opt.id)}
                          className={cn(
                            "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-xs font-bold transition-colors",
                            isCorrect
                              ? "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "border-border bg-card text-muted-foreground hover:bg-muted"
                          )}
                        >
                          {opt.id}
                        </button>
                        <Input
                          value={opt.text_md}
                          onChange={(e) =>
                            setQOptions((prev) =>
                              prev.map((o) =>
                                o.id === opt.id ? { ...o, text_md: e.target.value } : o
                              )
                            )
                          }
                          placeholder={`Nội dung phương án ${opt.id}...`}
                        />
                      </div>
                      {qPreviewMode && opt.text_md.trim() && (
                        <div className="ml-12 rounded-lg border border-border/60 bg-muted/30 px-2.5 py-1 text-[14px]">
                          <MarkdownLatex content={opt.text_md} inline />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="modal-q-exp" className="text-[14px] font-semibold">
                  {qType === "open_ended"
                    ? "Đáp án gợi ý & Barêm chấm điểm (bắt buộc)"
                    : "Giải thích đáp án (tùy chọn)"}
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setQMathTarget("explanation")}
                  className="bg-accent text-accent-foreground hover:bg-accent/80"
                >
                  <Sigma className="h-4 w-4" />
                  fx Công thức
                </Button>
              </div>
              <Textarea
                id="modal-q-exp"
                value={qExplanation}
                onChange={(e) => setQExplanation(e.target.value)}
                rows={qType === "open_ended" ? 3 : 2}
                placeholder={
                  qType === "open_ended"
                    ? "Nêu các ý chính cần trả lời để người học tự đối chiếu và chấm điểm..."
                    : "Giải thích ngắn gọn đáp án đúng..."
                }
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setQuestionModalOpen(false)}
                disabled={savingQuestion}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={savingQuestion}>
                {savingQuestion ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Đang lưu...
                  </>
                ) : (
                  "Lưu Câu hỏi"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DIALOG 3: MODE 3 CSV IMPORT */}
      <Dialog open={csvModalOpen} onOpenChange={setCsvModalOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-primary" />
              Nhập hàng loạt câu hỏi từ file CSV
            </DialogTitle>
            <DialogDescription>
              Tải file mẫu chuẩn Excel UTF-8, điền câu hỏi và dán/tải lên để mở màn hình Duyệt bản
              nháp.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-3 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 p-3">
              <span className="text-xs text-muted-foreground">
                Cột bắt buộc: <code>question_type, difficulty, prompt_md, option_a, option_b, correct_option_ids</code>
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleDownloadCsvTemplate}
              >
                <Download className="h-4 w-4" />
                Tải file CSV mẫu (UTF-8)
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="csv-course" className="text-xs font-medium">
                  Môn học đích
                </label>
                <Select
                  id="csv-course"
                  value={csvModalCourseId}
                  onValueChange={(val) => {
                    setCsvModalCourseId(val);
                    setCsvModalChapterId("");
                  }}
                  options={courses.map((c) => ({
                    value: c.id,
                    label: `${c.emoji} ${c.name}`,
                  }))}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="csv-chapter" className="text-xs font-medium">
                  Chương (tùy chọn)
                </label>
                <Select
                  id="csv-chapter"
                  value={csvModalChapterId}
                  onValueChange={setCsvModalChapterId}
                  options={[
                    { value: "", label: "Toàn môn" },
                    ...(chaptersByCourse[csvModalCourseId] ?? []).map((ch) => ({
                      value: ch.id,
                      label: ch.title,
                    })),
                  ]}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="csv-file-input" className="text-xs font-medium">
                Chọn file <code>.csv</code> từ máy
              </label>
              <label
                htmlFor="csv-file-input"
                className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-background/60 p-4 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
              >
                <Upload className="h-4 w-4 text-primary" />
                <span>Chọn tệp CSV (UTF-8)</span>
                <input
                  id="csv-file-input"
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvFileUpload}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="csv-text-area" className="text-xs font-medium">
                Hoặc dán trực tiếp nội dung CSV
              </label>
              <Textarea
                id="csv-text-area"
                value={csvText}
                onChange={(e) => {
                  setCsvText(e.target.value);
                  setCsvErrors([]);
                }}
                rows={7}
                className="font-mono text-xs"
                placeholder="question_type,difficulty,prompt_md,option_a,option_b,option_c,option_d,correct_option_ids,explanation_md,source_page"
              />
            </div>

            {csvErrors.length > 0 && (
              <div
                role="alert"
                className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
              >
                <p className="flex items-center gap-1.5 font-semibold">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  Phát hiện {csvErrors.length} lỗi CSV:
                </p>
                <ul className="list-disc space-y-0.5 pl-5">
                  {csvErrors.map((err, idx) => (
                    <li key={idx}>
                      <strong>Dòng {err.row}:</strong> {err.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCsvModalOpen(false)}>
              Hủy
            </Button>
            <Button
              type="button"
              disabled={!csvText.trim()}
              onClick={handleParseCsvToStaging}
            >
              Duyệt bản nháp
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Shared Delete Confirmation Dialog (replaces native window.confirm) */}
      <Dialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open && !deletingTarget) setPendingDelete(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {pendingDelete?.kind === "guide"
                ? "Xóa đề cương?"
                : "Xóa câu hỏi khỏi Ngân hàng?"}
            </DialogTitle>
            <DialogDescription>
              {pendingDelete?.kind === "guide"
                ? `Đề cương "${pendingDelete.item.title}" sẽ bị xóa vĩnh viễn.`
                : "Câu hỏi này sẽ bị xóa vĩnh viễn khỏi Ngân hàng câu hỏi."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4 gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={deletingTarget}
              onClick={() => setPendingDelete(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deletingTarget}
              onClick={() => void confirmPendingDelete()}
            >
              {deletingTarget && <Loader2 className="h-4 w-4 animate-spin" />}
              Xóa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG 4: EXAM BUILDER MODAL */}
      <ExamBuilderModal
        open={examBuilderOpen}
        onOpenChange={setExamBuilderOpen}
        defaultCourseId={selectedCourseId || undefined}
        defaultMistakesOnly={examBuilderPresetMistakes}
        courses={visibleCourses}
        chaptersByCourse={chaptersByCourse}
      />

      {/* Visual MathLive Modal for Manual Questions */}
      <VisualMathModal
        open={Boolean(qMathTarget)}
        onOpenChange={(open) => {
          if (!open) setQMathTarget(null);
        }}
        initialLatex=""
        onConfirm={(formula) => {
          const wrapped = ` $${formula}$ `;
          if (qMathTarget === "prompt") {
            setQPrompt((prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}$${formula}$`);
          } else if (qMathTarget === "explanation") {
            setQExplanation((prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}$${formula}$`);
          }
          void wrapped;
        }}
      />
    </div>
  );
}

export default function ExamsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-9 w-72 animate-pulse rounded-xl bg-muted" />
          <div className="h-24 animate-pulse rounded-2xl bg-muted" />
          <div className="h-64 animate-pulse rounded-2xl bg-muted" />
        </div>
      }
    >
      <ExamsPageInner />
    </Suspense>
  );
}
