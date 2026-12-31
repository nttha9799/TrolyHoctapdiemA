"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  BookMarked,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCheck2,
  HelpCircle,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { MarkdownLatex } from "@/components/shared/MarkdownLatex";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { generateUuid, resolveClientRepository } from "@/lib/data/repository";
import {
  matchExistingChapterByTitle,
  normalizeChapterMatchKey,
  type QuizImportPayload,
  type QuizImportQuestion,
  type StudyGuideImportPayload,
} from "@/lib/schemas/ai-import";
import { cn } from "@/lib/utils";
import type {
  Chapter,
  Course,
  Difficulty,
  QuestionOption,
  QuestionType,
  StudyGuideSource,
  StudyGuideTopic,
} from "@/types/database";

export interface JsonDraftReviewerProps {
  payload: QuizImportPayload | StudyGuideImportPayload;
  courseId: string;
  chapterId?: string | null;
  courses?: Course[];
  chapters?: Chapter[];
  source?: StudyGuideSource;
  onSaved: (result: {
    type: "quiz_batch" | "study_guide";
    count: number;
    title?: string;
    courseId: string;
  }) => void;
  onCancel: () => void;
}

interface EditableGuideTopic {
  localId: string;
  topic: string;
  summary_md: string;
  key_formulas: string[];
  common_traps: string;
}

interface EditableQuestion extends QuizImportQuestion {
  localId: string;
}

const QUESTION_TYPE_OPTIONS: Array<{ value: QuestionType; label: string }> = [
  { value: "single_choice", label: "Trắc nghiệm (1 đáp án)" },
  { value: "multi_choice", label: "Nhiều đáp án đúng" },
  { value: "true_false", label: "Đúng / Sai" },
  { value: "open_ended", label: "Tự luận / Ca lâm sàng" },
];

const DIFFICULTY_OPTIONS: Array<{ value: Difficulty; label: string }> = [
  { value: "easy", label: "Dễ" },
  { value: "medium", label: "Trung bình" },
  { value: "hard", label: "Khó" },
];

export function JsonDraftReviewer({
  payload,
  courseId: initialCourseId,
  chapterId: initialChapterId = null,
  courses,
  chapters,
  source = "ai_bridge",
  onSaved,
  onCancel,
}: JsonDraftReviewerProps) {
  const [selectedCourseId, setSelectedCourseId] = useState(initialCourseId);
  const [selectedChapterId, setSelectedChapterId] = useState<string>(initialChapterId ?? "");
  const [globalPreview, setGlobalPreview] = useState(false);
  const [previewIds, setPreviewIds] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [allowAutoCreateChapters, setAllowAutoCreateChapters] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const PAGE_SIZE = 30;

  // Quiz state
  const [questions, setQuestions] = useState<EditableQuestion[]>(() => {
    if (payload.type !== "quiz_batch") return [];
    return payload.questions.map((q) => ({
      ...q,
      chapter_title: q.chapter_title ?? "",
      localId: generateUuid(),
      options: q.options.map((o) => ({ ...o })),
      correct_option_ids: [...q.correct_option_ids],
      explanation_md: q.explanation_md ?? "",
      source_page: q.source_page ?? "",
    }));
  });

  // Study guide state
  const [guideTitle, setGuideTitle] = useState(() =>
    payload.type === "study_guide" ? payload.title : ""
  );
  const [guideTopics, setGuideTopics] = useState<EditableGuideTopic[]>(() => {
    if (payload.type !== "study_guide") return [];
    return payload.topics.map((t) => ({
      localId: generateUuid(),
      topic: t.topic,
      summary_md: t.summary_md,
      key_formulas: Array.isArray(t.key_formulas) ? [...t.key_formulas] : [],
      common_traps: t.common_traps ?? "",
    }));
  });

  const courseChapters = useMemo(() => {
    if (!chapters) return [];
    return chapters.filter((ch) => ch.course_id === selectedCourseId);
  }, [chapters, selectedCourseId]);

  const pendingNewChapterTitles = useMemo(() => {
    if (payload.type !== "quiz_batch" || selectedChapterId) return [];
    const seen = new Set<string>();
    const unmatched: string[] = [];
    for (const q of questions) {
      const clean = (q.chapter_title ?? "").trim();
      if (!clean) continue;
      if (matchExistingChapterByTitle(clean, courseChapters)) continue;
      const key = normalizeChapterMatchKey(clean) || clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      unmatched.push(clean);
    }
    return unmatched;
  }, [payload.type, selectedChapterId, questions, courseChapters]);

  const toggleItemPreview = (id: string) => {
    setPreviewIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const isItemPreview = (id: string) => globalPreview || Boolean(previewIds[id]);

  // Quiz mutations
  const updateQuestion = (localId: string, patch: Partial<EditableQuestion>) => {
    setQuestions((prev) =>
      prev.map((q) => (q.localId === localId ? { ...q, ...patch } : q))
    );
  };

  const updateQuestionType = (localId: string, nextType: QuestionType) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.localId !== localId) return q;
        if (nextType === "open_ended") {
          return {
            ...q,
            question_type: nextType,
            options: [],
            correct_option_ids: [],
          };
        }
        let nextOptions = q.options;
        if (nextOptions.length < 2) {
          nextOptions =
            nextType === "true_false"
              ? [
                  { id: "A", text_md: "Đúng" },
                  { id: "B", text_md: "Sai" },
                ]
              : [
                  { id: "A", text_md: "" },
                  { id: "B", text_md: "" },
                  { id: "C", text_md: "" },
                  { id: "D", text_md: "" },
                ];
        }
        let nextCorrect = q.correct_option_ids;
        if (nextCorrect.length === 0) {
          nextCorrect = [nextOptions[0].id];
        } else if (nextType !== "multi_choice" && nextCorrect.length > 1) {
          nextCorrect = [nextCorrect[0]];
        }
        return {
          ...q,
          question_type: nextType,
          options: nextOptions,
          correct_option_ids: nextCorrect,
        };
      })
    );
  };

  const updateOptionText = (localId: string, optionId: string, text_md: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.localId !== localId) return q;
        return {
          ...q,
          options: q.options.map((opt) =>
            opt.id === optionId ? { ...opt, text_md } : opt
          ),
        };
      })
    );
  };

  const toggleCorrectOption = (localId: string, optionId: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.localId !== localId) return q;
        if (q.question_type === "multi_choice") {
          const exists = q.correct_option_ids.includes(optionId);
          const next = exists
            ? q.correct_option_ids.filter((id) => id !== optionId)
            : [...q.correct_option_ids, optionId];
          return { ...q, correct_option_ids: next };
        }
        return { ...q, correct_option_ids: [optionId] };
      })
    );
  };

  const addOption = (localId: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.localId !== localId) return q;
        const letters = "ABCDEFGH";
        const nextId =
          letters[q.options.length] ?? `OPT${q.options.length + 1}`;
        const nextOpt: QuestionOption = { id: nextId, text_md: "" };
        return { ...q, options: [...q.options, nextOpt] };
      })
    );
  };

  const removeOption = (localId: string, optionId: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.localId !== localId || q.options.length <= 2) return q;
        return {
          ...q,
          options: q.options.filter((opt) => opt.id !== optionId),
          correct_option_ids: q.correct_option_ids.filter((id) => id !== optionId),
        };
      })
    );
  };

  const removeQuestion = (localId: string) => {
    setQuestions((prev) => prev.filter((q) => q.localId !== localId));
  };

  // Study guide mutations
  const updateTopic = (localId: string, patch: Partial<EditableGuideTopic>) => {
    setGuideTopics((prev) =>
      prev.map((t) => (t.localId === localId ? { ...t, ...patch } : t))
    );
  };

  const updateFormula = (localId: string, formulaIdx: number, value: string) => {
    setGuideTopics((prev) =>
      prev.map((t) => {
        if (t.localId !== localId) return t;
        const next = [...t.key_formulas];
        next[formulaIdx] = value;
        return { ...t, key_formulas: next };
      })
    );
  };

  const addFormula = (localId: string) => {
    setGuideTopics((prev) =>
      prev.map((t) =>
        t.localId === localId
          ? { ...t, key_formulas: [...t.key_formulas, ""] }
          : t
      )
    );
  };

  const removeFormula = (localId: string, formulaIdx: number) => {
    setGuideTopics((prev) =>
      prev.map((t) =>
        t.localId === localId
          ? {
              ...t,
              key_formulas: t.key_formulas.filter((_, idx) => idx !== formulaIdx),
            }
          : t
      )
    );
  };

  const removeTopic = (localId: string) => {
    setGuideTopics((prev) => prev.filter((t) => t.localId !== localId));
  };

  const handleConfirmSave = async () => {
    setValidationError(null);

    if (!selectedCourseId) {
      setValidationError("Vui lòng chọn Môn học đích trước khi lưu.");
      return;
    }

    const resolvedChapterId = selectedChapterId ? selectedChapterId : null;

    if (payload.type === "quiz_batch") {
      if (questions.length === 0) {
        setValidationError("Cần giữ lại ít nhất 1 câu hỏi để lưu vào Ngân hàng.");
        return;
      }

      for (let idx = 0; idx < questions.length; idx += 1) {
        const q = questions[idx];
        if (!q.prompt_md.trim()) {
          setValidationError(`Câu ${idx + 1}: Nội dung câu hỏi không được để trống.`);
          return;
        }
        if (q.question_type === "open_ended") {
          if (!q.explanation_md || !q.explanation_md.trim()) {
            setValidationError(
              `Câu ${idx + 1}: Tình huống / Tự luận cần có đáp án gợi ý & barêm chấm điểm.`
            );
            return;
          }
          continue;
        }
        if (q.options.length < 2 || q.options.some((o) => !o.text_md.trim())) {
          setValidationError(
            `Câu ${idx + 1}: Mỗi phương án trả lời cần có nội dung (tối thiểu 2 phương án).`
          );
          return;
        }
        const validIds = new Set(q.options.map((o) => o.id));
        const validCorrect = q.correct_option_ids.filter((id) => validIds.has(id));
        if (validCorrect.length === 0) {
          setValidationError(`Câu ${idx + 1}: Vui lòng đánh dấu ít nhất 1 đáp án đúng.`);
          return;
        }
      }

      setSaving(true);
      try {
        const repo = await resolveClientRepository();

        // Match existing chapters fuzzily; only auto-create new ones when user explicitly opts in
        const liveChapters: Array<{ id: string; title: string }> = courseChapters.map(
          (ch) => ({ id: ch.id, title: ch.title })
        );
        let createdChaptersCount = 0;

        const resolveQuestionChapterId = async (
          rawChapterTitle?: string | null
        ): Promise<string | null> => {
          if (resolvedChapterId) return resolvedChapterId;
          const cleanTitle = (rawChapterTitle ?? "").trim();
          if (!cleanTitle) return null;
          const existing = matchExistingChapterByTitle(cleanTitle, liveChapters);
          if (existing) return existing.id;
          if (!allowAutoCreateChapters) return null;
          const createdChapter = await repo.createChapter({
            course_id: selectedCourseId,
            title: cleanTitle,
          });
          liveChapters.push({ id: createdChapter.id, title: createdChapter.title });
          createdChaptersCount += 1;
          return createdChapter.id;
        };

        const inputs = [];
        for (const q of questions) {
          const targetChapterId = await resolveQuestionChapterId(q.chapter_title);
          inputs.push({
            course_id: selectedCourseId,
            chapter_id: targetChapterId,
            question_type: q.question_type,
            difficulty: q.difficulty,
            prompt_md: q.prompt_md.trim(),
            options:
              q.question_type === "open_ended"
                ? []
                : q.options.map((o) => ({
                    id: o.id.trim(),
                    text_md: o.text_md.trim(),
                  })),
            correct_option_ids:
              q.question_type === "open_ended" ? [] : q.correct_option_ids,
            explanation_md: q.explanation_md?.trim() ? q.explanation_md.trim() : null,
            source_page: q.source_page?.trim() ? q.source_page.trim() : null,
          });
        }

        await repo.createQuestionsBatch(inputs);
        toast.success(
          createdChaptersCount > 0
            ? `Đã lưu ${inputs.length} câu hỏi và tự tạo ${createdChaptersCount} chương mới!`
            : `Đã lưu ${inputs.length} câu hỏi vào Ngân hàng câu hỏi!`
        );
        onSaved({
          type: "quiz_batch",
          count: inputs.length,
          courseId: selectedCourseId,
        });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Không thể lưu bộ câu hỏi.");
      } finally {
        setSaving(false);
      }
      return;
    }

    // study_guide save
    if (!guideTitle.trim()) {
      setValidationError("Tiêu đề đề cương không được để trống.");
      return;
    }
    if (guideTopics.length === 0) {
      setValidationError("Đề cương cần có ít nhất 1 chủ đề.");
      return;
    }
    for (let idx = 0; idx < guideTopics.length; idx += 1) {
      const t = guideTopics[idx];
      if (!t.topic.trim() || !t.summary_md.trim()) {
        setValidationError(`Chủ đề ${idx + 1}: Cần nhập tên chủ đề và nội dung tóm tắt.`);
        return;
      }
    }

    setSaving(true);
    try {
      const repo = await resolveClientRepository();
      const outlineJson: StudyGuideTopic[] = guideTopics.map((t) => ({
        id: generateUuid(),
        topic: t.topic.trim(),
        summary_md: t.summary_md.trim(),
        key_formulas: t.key_formulas.map((f) => f.trim()).filter(Boolean),
        common_traps: t.common_traps.trim() || undefined,
        mastered: false,
      }));
      await repo.createStudyGuide({
        course_id: selectedCourseId,
        chapter_id: resolvedChapterId,
        title: guideTitle.trim(),
        outline_json: outlineJson,
        source,
      });
      toast.success(`Đã lưu đề cương "${guideTitle.trim()}" (${outlineJson.length} chủ đề)!`);
      onSaved({
        type: "study_guide",
        count: outlineJson.length,
        title: guideTitle.trim(),
        courseId: selectedCourseId,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu đề cương.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border-primary/30 shadow-md">
      <CardHeader className="border-b border-border/80 bg-muted/30">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default" className="gap-1">
                <Sparkles className="h-3.5 w-3.5" />
                Xem trước bản nháp
              </Badge>
              <Badge variant="outline">
                {payload.type === "quiz_batch"
                  ? `${questions.length} câu hỏi`
                  : `${guideTopics.length} chủ đề đề cương`}
              </Badge>
            </div>
            <CardTitle>
              {payload.type === "quiz_batch"
                ? "Kiểm tra & Chỉnh sửa Bộ câu hỏi trước khi lưu"
                : "Kiểm tra & Chỉnh sửa Đề cương ôn luyện"}
            </CardTitle>
            <CardDescription>
              Rà soát lại nội dung câu hỏi, công thức và đáp án đúng trước khi lưu vào môn học.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={globalPreview ? "default" : "outline"}
              size="sm"
              onClick={() => setGlobalPreview((prev) => !prev)}
              className="min-h-[40px]"
            >
              {globalPreview ? (
                <>
                  <EyeOff className="h-4 w-4" />
                  Đang xem trước tất cả
                </>
              ) : (
                <>
                  <Eye className="h-4 w-4" />
                  Xem trước công thức
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onCancel}
              disabled={saving}
              className="min-h-[40px]"
            >
              <X className="h-4 w-4" />
              Hủy bản nháp
            </Button>
          </div>
        </div>

        {/* Target Course / Chapter selector if courses list provided */}
        {courses && courses.length > 0 && (
          <div className="mt-3 grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="reviewer-course"
                className="text-xs font-medium text-muted-foreground"
              >
                Môn học đích
              </label>
              <Select
                id="reviewer-course"
                value={selectedCourseId}
                onValueChange={(val) => {
                  setSelectedCourseId(val);
                  setSelectedChapterId("");
                }}
                options={[
                  { value: "", label: "-- Chọn môn học --" },
                  ...courses.map((c) => ({
                    value: c.id,
                    label: `${c.emoji} ${c.name}`,
                  })),
                ]}
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="reviewer-chapter"
                className="text-xs font-medium text-muted-foreground"
              >
                Chương (tùy chọn)
              </label>
              <Select
                id="reviewer-chapter"
                value={selectedChapterId}
                onValueChange={setSelectedChapterId}
                options={[
                  { value: "", label: "Tự phân loại theo chương/chủ đề (nếu có)" },
                  ...courseChapters.map((ch) => ({
                    value: ch.id,
                    label: ch.title,
                  })),
                ]}
              />
            </div>
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-4 pt-5">
        {validationError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3.5 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        {/* QUIZ BATCH EDITOR */}
        {payload.type === "quiz_batch" ? (
          <div className="space-y-4">
            {questions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-[15px] text-muted-foreground">
                Bạn đã xóa hết câu hỏi trong bản nháp. Hãy hủy hoặc tạo lại bản mới.
              </div>
            ) : (
              <>
                {questions.length > PAGE_SIZE && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-secondary/35 px-3 py-2 text-xs">
                    <span className="font-medium text-muted-foreground">
                      Hiển thị {pageIndex * PAGE_SIZE + 1}–
                      {Math.min((pageIndex + 1) * PAGE_SIZE, questions.length)} /{" "}
                      {questions.length} câu
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={pageIndex === 0}
                        onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                        className="h-8 px-2.5 text-xs"
                      >
                        Trước
                      </Button>
                      <span className="px-1.5 font-mono font-semibold tabular-nums">
                        {pageIndex + 1}/{Math.ceil(questions.length / PAGE_SIZE)}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={(pageIndex + 1) * PAGE_SIZE >= questions.length}
                        onClick={() =>
                          setPageIndex((p) =>
                            Math.min(Math.ceil(questions.length / PAGE_SIZE) - 1, p + 1)
                          )
                        }
                        className="h-8 px-2.5 text-xs"
                      >
                        Sau
                      </Button>
                    </div>
                  </div>
                )}

                {questions
                  .slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE)
                  .map((q, sliceIdx) => {
                    const qIdx = pageIndex * PAGE_SIZE + sliceIdx;
                    const previewOn = isItemPreview(q.localId);
                    return (
                      <div
                        key={q.localId}
                        className="space-y-3 rounded-2xl border border-border bg-background/60 p-4"
                      >
                        {/* Header bar */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="secondary" className="font-mono">
                              Câu {qIdx + 1}
                            </Badge>
                            {!selectedChapterId && q.chapter_title && (
                              <Badge variant="outline" className="text-xs">
                                {q.chapter_title}
                              </Badge>
                            )}
                            {q.source_page && (
                              <Badge variant="outline" className="text-xs">
                                {q.source_page}
                              </Badge>
                            )}
                          </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant={previewOn ? "secondary" : "ghost"}
                          onClick={() => toggleItemPreview(q.localId)}
                          className="min-h-[36px]"
                        >
                          {previewOn ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" />
                              Ẩn xem trước
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" />
                              Xem trước
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`Xóa câu hỏi ${qIdx + 1}`}
                          onClick={() => removeQuestion(q.localId)}
                          className="min-h-[36px] text-destructive hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    {/* Metadata row */}
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                      <div className="space-y-1">
                        <label
                          htmlFor={`q-chapter-${q.localId}`}
                          className="text-xs font-medium text-muted-foreground"
                        >
                          Chương / Chủ đề
                        </label>
                        <Input
                          id={`q-chapter-${q.localId}`}
                          value={q.chapter_title ?? ""}
                          disabled={Boolean(selectedChapterId)}
                          onChange={(e) =>
                            updateQuestion(q.localId, { chapter_title: e.target.value })
                          }
                          placeholder={selectedChapterId ? "Theo chương đã chọn" : "VD: Chương 1"}
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor={`q-type-${q.localId}`}
                          className="text-xs font-medium text-muted-foreground"
                        >
                          Loại câu hỏi
                        </label>
                        <Select
                          id={`q-type-${q.localId}`}
                          value={q.question_type}
                          onValueChange={(val) =>
                            updateQuestionType(q.localId, val as QuestionType)
                          }
                          options={QUESTION_TYPE_OPTIONS}
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor={`q-diff-${q.localId}`}
                          className="text-xs font-medium text-muted-foreground"
                        >
                          Độ khó
                        </label>
                        <Select
                          id={`q-diff-${q.localId}`}
                          value={q.difficulty}
                          onValueChange={(val) =>
                            updateQuestion(q.localId, { difficulty: val as Difficulty })
                          }
                          options={DIFFICULTY_OPTIONS}
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor={`q-page-${q.localId}`}
                          className="text-xs font-medium text-muted-foreground"
                        >
                          Nguồn trang PDF
                        </label>
                        <Input
                          id={`q-page-${q.localId}`}
                          value={q.source_page ?? ""}
                          onChange={(e) =>
                            updateQuestion(q.localId, { source_page: e.target.value })
                          }
                          placeholder="VD: Trang 42"
                        />
                      </div>
                    </div>

                    {/* Prompt */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor={`q-prompt-${q.localId}`}
                        className="text-[13px] font-semibold text-muted-foreground"
                      >
                        Nội dung câu hỏi / Tình huống lâm sàng
                      </label>
                      <Textarea
                        id={`q-prompt-${q.localId}`}
                        value={q.prompt_md}
                        onChange={(e) =>
                          updateQuestion(q.localId, { prompt_md: e.target.value })
                        }
                        rows={3}
                      />
                      {previewOn && (
                        <div className="rounded-xl border border-border bg-card p-3">
                          <p className="mb-1 text-[13px] font-medium text-muted-foreground">
                            Xem trước câu hỏi:
                          </p>
                          <MarkdownLatex content={q.prompt_md} />
                        </div>
                      )}
                    </div>

                    {/* Options (hidden for open_ended) */}
                    {q.question_type !== "open_ended" && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-semibold text-muted-foreground">
                            Phương án trả lời (chạm chữ cái để chọn đáp án đúng)
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => addOption(q.localId)}
                            className="h-9 text-[13px]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Thêm đáp án
                          </Button>
                        </div>

                        <div className="space-y-2">
                          {q.options.map((opt) => {
                            const isCorrect = q.correct_option_ids.includes(opt.id);
                            return (
                              <div key={opt.id} className="space-y-1.5">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    aria-pressed={isCorrect}
                                    aria-label={`Đánh dấu ${opt.id} là đáp án đúng`}
                                    onClick={() => toggleCorrectOption(q.localId, opt.id)}
                                    className={cn(
                                      "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                      isCorrect
                                        ? "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                        : "border-border bg-card text-muted-foreground hover:bg-muted"
                                    )}
                                  >
                                    {opt.id}
                                  </button>
                                  <Input
                                    aria-label={`Nội dung đáp án ${opt.id}`}
                                    value={opt.text_md}
                                    onChange={(e) =>
                                      updateOptionText(q.localId, opt.id, e.target.value)
                                    }
                                  />
                                  {q.options.length > 2 && (
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="ghost"
                                      aria-label={`Xóa phương án ${opt.id}`}
                                      onClick={() => removeOption(q.localId, opt.id)}
                                      className="h-10 w-10 shrink-0 text-muted-foreground hover:text-destructive"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  )}
                                </div>
                                {previewOn && opt.text_md.trim() && (
                                  <div className="ml-12 rounded-lg border border-border/60 bg-card/70 px-3 py-1.5 text-[14px]">
                                    <MarkdownLatex content={opt.text_md} inline />
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Explanation */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor={`q-exp-${q.localId}`}
                        className="text-[13px] font-semibold text-muted-foreground"
                      >
                        {q.question_type === "open_ended"
                          ? "Đáp án gợi ý & Barêm chấm điểm (bắt buộc)"
                          : "Giải thích đáp án (tùy chọn)"}
                      </label>
                      <Textarea
                        id={`q-exp-${q.localId}`}
                        value={q.explanation_md ?? ""}
                        onChange={(e) =>
                          updateQuestion(q.localId, { explanation_md: e.target.value })
                        }
                        rows={q.question_type === "open_ended" ? 3 : 2}
                        placeholder="Giải thích ngắn gọn hoặc nêu các ý chính cần trả lời..."
                      />
                      {previewOn && q.explanation_md?.trim() && (
                        <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 p-3 text-[14px] dark:border-emerald-900/60 dark:bg-emerald-950/30">
                          <MarkdownLatex content={q.explanation_md} />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              </>
            )}
          </div>
        ) : (
          /* STUDY GUIDE EDITOR */
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="guide-draft-title"
                className="text-sm font-medium text-foreground"
              >
                Tiêu đề Đề cương ôn luyện
              </label>
              <Input
                id="guide-draft-title"
                value={guideTitle}
                onChange={(e) => setGuideTitle(e.target.value)}
                placeholder="VD: Đề cương Chương 2: Đạo hàm và Vi phân"
              />
            </div>

            {guideTopics.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                Chưa còn chủ đề nào trong bản nháp đề cương.
              </div>
            ) : (
              guideTopics.map((topic, tIdx) => {
                const previewOn = isItemPreview(topic.localId);
                return (
                  <div
                    key={topic.localId}
                    className="space-y-3 rounded-2xl border border-border bg-background/60 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="secondary" className="gap-1">
                        <BookMarked className="h-3 w-3" />
                        Chủ đề {tIdx + 1}
                      </Badge>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant={previewOn ? "secondary" : "ghost"}
                          onClick={() => toggleItemPreview(topic.localId)}
                          className="min-h-[36px]"
                        >
                          {previewOn ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" />
                              Ẩn xem trước
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" />
                              Xem trước
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`Xóa chủ đề ${tIdx + 1}`}
                          onClick={() => removeTopic(topic.localId)}
                          className="min-h-[36px] text-destructive hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor={`topic-name-${topic.localId}`}
                        className="text-xs font-medium text-muted-foreground"
                      >
                        Tên chủ đề
                      </label>
                      <Input
                        id={`topic-name-${topic.localId}`}
                        value={topic.topic}
                        onChange={(e) =>
                          updateTopic(topic.localId, { topic: e.target.value })
                        }
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor={`topic-summary-${topic.localId}`}
                        className="text-[13px] font-semibold text-muted-foreground"
                      >
                        Tóm tắt trọng tâm
                      </label>
                      <Textarea
                        id={`topic-summary-${topic.localId}`}
                        value={topic.summary_md}
                        onChange={(e) =>
                          updateTopic(topic.localId, { summary_md: e.target.value })
                        }
                        rows={3}
                      />
                      {previewOn && (
                        <div className="rounded-xl border border-border bg-card p-3">
                          <MarkdownLatex content={topic.summary_md} />
                        </div>
                      )}
                    </div>

                    {/* Key formulas */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[13px] font-semibold text-muted-foreground">
                          Chỉ số &amp; Công thức cần nhớ
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => addFormula(topic.localId)}
                          className="h-9 text-[13px]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Thêm công thức / chỉ số
                        </Button>
                      </div>

                      {topic.key_formulas.map((formula, fIdx) => (
                        <div key={fIdx} className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Input
                              aria-label={`Chỉ số hoặc công thức ${fIdx + 1}`}
                              value={formula}
                              onChange={(e) =>
                                updateFormula(topic.localId, fIdx, e.target.value)
                              }
                              placeholder="VD: SpO2 bình thường 95–100%"
                            />
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={`Xóa công thức ${fIdx + 1}`}
                              onClick={() => removeFormula(topic.localId, fIdx)}
                              className="h-10 w-10 shrink-0 text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                          {previewOn && formula.trim() && (
                            <div className="rounded-lg border border-border/60 bg-card px-3 py-1.5">
                              <MarkdownLatex content={formula} />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Common traps */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor={`topic-traps-${topic.localId}`}
                        className="text-xs font-medium text-muted-foreground"
                      >
                        Lỗi sai / Bẫy đề thi thường gặp
                      </label>
                      <Textarea
                        id={`topic-traps-${topic.localId}`}
                        value={topic.common_traps}
                        onChange={(e) =>
                          updateTopic(topic.localId, { common_traps: e.target.value })
                        }
                        rows={2}
                        placeholder="Những điểm dễ nhầm lẫn khi làm bài..."
                      />
                      {previewOn && topic.common_traps.trim() && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-sm text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
                          <MarkdownLatex content={topic.common_traps} />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Opt-in banner when AI suggested chapter_title values that don't match existing chapters */}
        {pendingNewChapterTitles.length > 0 && (
          <div className="rounded-2xl border border-amber-300/80 bg-amber-50/80 p-3.5 text-sm text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-100">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="space-y-1.5">
                <p className="text-xs font-semibold sm:text-sm">
                  Phát hiện {pendingNewChapterTitles.length} tên chương/chủ đề chưa khớp chương hiện có:
                </p>
                <p className="text-xs text-amber-900/90 dark:text-amber-200/90">
                  {pendingNewChapterTitles.slice(0, 5).join(" · ")}
                  {pendingNewChapterTitles.length > 5
                    ? ` · +${pendingNewChapterTitles.length - 5} khác`
                    : ""}
                </p>
                <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={allowAutoCreateChapters}
                    onChange={(e) => setAllowAutoCreateChapters(e.target.checked)}
                    className="h-4 w-4 rounded border-amber-500 accent-primary"
                  />
                  <span>
                    Tự tạo {pendingNewChapterTitles.length} chương mới trên (bỏ chọn để lưu câu hỏi vào chung môn, không tạo thêm chương)
                  </span>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* Sticky Footer CTA */}
        <div className="flex flex-col-reverse gap-2.5 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <HelpCircle className="h-4 w-4 shrink-0" />
            <span>
              Dữ liệu chỉ được lưu vào THA sau khi bạn bấm xác nhận.
            </span>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
              disabled={saving}
              className="min-h-[44px]"
            >
              Quay lại
            </Button>
            <Button
              type="button"
              onClick={handleConfirmSave}
              disabled={saving}
              className="min-h-[44px]"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang lưu...
                </>
              ) : (
                <>
                  <FileCheck2 className="h-4 w-4" />
                  {payload.type === "quiz_batch"
                    ? `Xác nhận lưu vào Ngân hàng (${questions.length} câu)`
                    : "Xác nhận lưu Đề cương"}
                </>
              )}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
