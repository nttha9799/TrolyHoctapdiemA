import { dataUrlToBlob, stripDataUrlsFromScene } from "@/lib/canvas-utils";
import { getStudyOSDb, putSnapshotBlob } from "@/lib/db/dexie";
import {
  appendCalloutToTipTapNote,
  buildClarifyResolutionCalloutNode,
  calculateCatchUpSpread,
  calculateNextReview,
} from "@/lib/ebbinghaus";
import {
  DEFAULT_COURSE_DOCUMENT_FOLDERS,
  isFolderDescendant,
  markDefaultFoldersSeeded,
  wasDefaultFoldersSeeded,
} from "@/lib/documents";
import { gradeExamSession, selectExamQuestions } from "@/lib/exam-engine";
import { setDemoCookieClient } from "@/lib/supabase/client";
import {
  buildTomorrowPrepItems,
  expandClassesForDate,
  getVnDateString,
} from "@/lib/timetable";
import type {
  CanvasBoard,
  CanvasSceneJson,
  Chapter,
  ClarifyItem,
  ClassSchedule,
  Course,
  CourseMilestone,
  DocumentFolder,
  ExamAnswerRecord,
  ExamSession,
  GlobalSearchResult,
  Note,
  PdfAnnotation,
  PdfAnnotationPosition,
  PrepChecklist,
  Question,
  ReviewRating,
  ReviewSchedule,
  SafeUserSettings,
  ScheduleException,
  Semester,
  SessionType,
  StudyDocument,
  StudyGoal,
  StudyGuide,
  StudySession,
} from "@/types/database";
import {
  createDemoSeedDataset,
  DEMO_USER_ID,
  type DemoDataset,
} from "./demo-seed";
import {
  buildClarifyItemListEntries,
  buildCourseHubDataFromData,
  buildCourseListItems,
  buildDashboardSummaryFromData,
  buildGlobalSearchResult,
  buildTimetableDataFromData,
  createCanvasBoardSchema,
  createChapterSchema,
  createClarifyItemSchema,
  createClassScheduleSchema,
  createCourseSchema,
  createDocumentFolderSchema,
  createDocumentSchema,
  createExamSessionSchema,
  createMilestoneSchema,
  createNoteSchema,
  createPdfAnnotationSchema,
  createQuestionSchema,
  createScheduleExceptionSchema,
  createSemesterSchema,
  createStudyGuideSchema,
  examAnswerRecordSchema,
  filterQuestionsList,
  generateUuid,
  normalizeScheduleRecurrenceAndDelivery,
  normalizeStudyGuideTopics,
  orderQuestionsBySession,
  prunePrepChecklistClarifyItems,
  reviewRatingSchema,
  saveCanvasBoardPatchSchema,
  saveExamProgressSchema,
  saveNotePatchSchema,
  selectChapterQuestions,
  sortCourseMilestones,
  sortExamSessions,
  sortReviewSchedules,
  sortStudyGuides,
  syncPrepChecklistItemsWithGenerated,
  toSafeUserSettings,
  updateChapterSchema,
  updateClarifyItemSchema,
  updateClassScheduleSchema,
  updateCourseSchema,
  updateDocumentFolderSchema,
  updateDocumentSchema,
  updateMilestoneSchema,
  updatePdfAnnotationSchema,
  updateQuestionSchema,
  updateSemesterSchema,
  updateStudyGuideSchema,
  updateUserSettingsSchema,
  validateExceptionPayload,
  validateMergedQuestionConsistency,
  validateScheduleTimesAndWeeks,
  type ChapterWorkspaceData,
  type ClarifyFilters,
  type ClarifyItemListEntry,
  type CourseHubData,
  type CourseListItem,
  type CreateChapterInput,
  type CreateClarifyInput,
  type CreateClassScheduleInput,
  type CreateCourseInput,
  type CreateDocumentFolderInput,
  type CreateDocumentInput,
  type CreateExamSessionInput,
  type CreateMilestoneInput,
  type CreatePdfAnnotationInput,
  type CreateQuestionInput,
  type CreateScheduleExceptionInput,
  type CreateSemesterInput,
  type CreateStudyGuideInput,
  type CreateStudySessionInput,
  type DashboardSummary,
  type ExamSessionDetail,
  type QuestionFilters,
  type SaveExamProgressInput,
  type SessionUser,
  type StudyOSRepository,
  type SyncState,
  type TimetableData,
  type UpdateChapterInput,
  type UpdateClarifyInput,
  type UpdateClassScheduleInput,
  type UpdateCourseInput,
  type UpdateDocumentFolderInput,
  type UpdateDocumentInput,
  type UpdateMilestoneInput,
  type UpdateQuestionInput,
  type UpdateSemesterInput,
  type UpdateStudyGuideInput,
  type UpdateUserSettingsInput,
  type UpsertStudyGoalInput,
} from "./repository";

const DEMO_STORE_KEY = "studyos_demo_dataset_v3_nursing";
let inMemoryDemoFallback: DemoDataset | null = null;

function isValidDemoDataset(candidate: unknown): candidate is DemoDataset {
  if (!candidate || typeof candidate !== "object") return false;
  const parsed = candidate as Partial<DemoDataset>;
  return (
    parsed.version === 3 &&
    Array.isArray(parsed.courses) &&
    Array.isArray(parsed.courseMilestones)
  );
}

function readLocalStorageDemo(): DemoDataset | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DEMO_STORE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isValidDemoDataset(parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeLocalStorageDemo(dataset: DemoDataset): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEMO_STORE_KEY, JSON.stringify(dataset));
  } catch {
    // Ignore quota errors in restricted browsing modes
  }
}

export async function loadDemoDataset(): Promise<DemoDataset> {
  if (typeof window === "undefined") {
    return createDemoSeedDataset();
  }

    const db = getStudyOSDb();
  if (db) {
    try {
      const stored = await db.demoStore.get(DEMO_STORE_KEY);
      if (stored && isValidDemoDataset(stored.data)) {
        inMemoryDemoFallback = stored.data;
        return stored.data;
      }
    } catch {
      // Fallback to localStorage below
    }
  }

  const fromLocalStorage = readLocalStorageDemo();
  if (fromLocalStorage) {
    inMemoryDemoFallback = fromLocalStorage;
    if (db) {
      await db.demoStore
        .put({ key: DEMO_STORE_KEY, data: fromLocalStorage })
        .catch(() => undefined);
    }
    return fromLocalStorage;
  }

  if (inMemoryDemoFallback) {
    return inMemoryDemoFallback;
  }

  const seeded = createDemoSeedDataset();
  await saveDemoDataset(seeded);
  return seeded;
}

export async function saveDemoDataset(dataset: DemoDataset): Promise<void> {
  if (typeof window === "undefined") return;

  inMemoryDemoFallback = dataset;
  writeLocalStorageDemo(dataset);

  const db = getStudyOSDb();
  if (db) {
    await db.demoStore
      .put({ key: DEMO_STORE_KEY, data: dataset })
      .catch(() => undefined);
  }
}

export async function resetDemoData(): Promise<DemoDataset> {
  const fresh = createDemoSeedDataset();
  inMemoryDemoFallback = fresh;
  await saveDemoDataset(fresh);
  return fresh;
}

function cascadeRemoveCourses(
  dataset: DemoDataset,
  removedCourseIds: Set<string>
): DemoDataset {
  if (removedCourseIds.size === 0) return dataset;

  const removedChapterIds = new Set(
    dataset.chapters
      .filter((ch) => removedCourseIds.has(ch.course_id))
      .map((ch) => ch.id)
  );
  const removedScheduleIds = new Set(
    dataset.classSchedules
      .filter((sc) => removedCourseIds.has(sc.course_id))
      .map((sc) => sc.id)
  );
  const removedDocIds = new Set(
    dataset.documents
      .filter((doc) => removedCourseIds.has(doc.course_id))
      .map((doc) => doc.id)
  );

  return {
    ...dataset,
    courses: dataset.courses.filter((c) => !removedCourseIds.has(c.id)),
    chapters: dataset.chapters.filter((ch) => !removedCourseIds.has(ch.course_id)),
    classSchedules: dataset.classSchedules.filter(
      (sc) => !removedCourseIds.has(sc.course_id)
    ),
    scheduleExceptions: dataset.scheduleExceptions.filter(
      (ex) => !removedScheduleIds.has(ex.schedule_id)
    ),
    prepChecklists: dataset.prepChecklists.filter(
      (pc) => !removedCourseIds.has(pc.course_id)
    ),
    documents: dataset.documents.filter(
      (doc) => !removedCourseIds.has(doc.course_id)
    ),
    pdfAnnotations: dataset.pdfAnnotations.filter(
      (ann) => !removedDocIds.has(ann.document_id)
    ),
    notes: dataset.notes.filter((n) => !removedCourseIds.has(n.course_id)),
    canvasBoards: dataset.canvasBoards.filter(
      (b) => !removedCourseIds.has(b.course_id)
    ),
    clarifyItems: dataset.clarifyItems.filter(
      (ci) => !removedCourseIds.has(ci.course_id)
    ),
    reviewSchedules: dataset.reviewSchedules.filter(
      (rs) =>
        !removedCourseIds.has(rs.course_id) &&
        !removedChapterIds.has(rs.chapter_id)
    ),
    studyGuides: dataset.studyGuides.filter(
      (sg) => !removedCourseIds.has(sg.course_id)
    ),
    questions: dataset.questions.filter(
      (q) => !removedCourseIds.has(q.course_id)
    ),
    examSessions: dataset.examSessions.filter(
      (es) => !removedCourseIds.has(es.course_id)
    ),
    courseMilestones: dataset.courseMilestones.filter(
      (cm) => !removedCourseIds.has(cm.course_id)
    ),
  };
}

export class DemoRepository implements StudyOSRepository {
  readonly mode = "demo" as const;
  private workspaceLoadPromises = new Map<
    string,
    Promise<ChapterWorkspaceData | null>
  >();

  async getCurrentSessionUser(): Promise<SessionUser> {
    const dataset = await loadDemoDataset();
    return {
      id: DEMO_USER_ID,
      email: "sinhvien.demo@studyos.edu.vn",
      displayName: dataset.userSettings.display_name ?? "Nguyễn Thị Thái Hà",
      isDemo: true,
    };
  }

  async getUserSettings(): Promise<SafeUserSettings> {
    const dataset = await loadDemoDataset();
    return toSafeUserSettings(dataset.userSettings);
  }

  async updateUserSettings(
    patch: UpdateUserSettingsInput
  ): Promise<SafeUserSettings> {
    const parsed = updateUserSettingsSchema.parse(patch);
    const dataset = await loadDemoDataset();
    const updated = {
      ...dataset.userSettings,
      ...(parsed.display_name !== undefined
        ? { display_name: parsed.display_name }
        : {}),
      ...(parsed.student_id !== undefined
        ? { student_id: parsed.student_id }
        : {}),
      ...(parsed.major !== undefined ? { major: parsed.major } : {}),
      ...(parsed.school !== undefined ? { school: parsed.school } : {}),
      ...(parsed.academic_year !== undefined
        ? { academic_year: parsed.academic_year }
        : {}),
      ...(parsed.bio !== undefined ? { bio: parsed.bio } : {}),
      ...(parsed.avatar_emoji !== undefined
        ? { avatar_emoji: parsed.avatar_emoji }
        : {}),
      ...(parsed.profile_completed !== undefined
        ? { profile_completed: parsed.profile_completed }
        : {}),
      ...(parsed.theme !== undefined ? { theme: parsed.theme } : {}),
      ...(parsed.ai_model !== undefined ? { ai_model: parsed.ai_model } : {}),
      ...(parsed.push_enabled !== undefined
        ? { push_enabled: parsed.push_enabled }
        : {}),
      ...(parsed.prep_reminder_time !== undefined
        ? { prep_reminder_time: parsed.prep_reminder_time }
        : {}),
      ...(parsed.class_reminder_enabled !== undefined
        ? { class_reminder_enabled: parsed.class_reminder_enabled }
        : {}),
      ...(parsed.class_reminder_offsets_minutes !== undefined
        ? { class_reminder_offsets_minutes: parsed.class_reminder_offsets_minutes }
        : {}),
      ...(parsed.exam_reminder_enabled !== undefined
        ? { exam_reminder_enabled: parsed.exam_reminder_enabled }
        : {}),
      ...(parsed.exam_reminder_offsets_minutes !== undefined
        ? { exam_reminder_offsets_minutes: parsed.exam_reminder_offsets_minutes }
        : {}),
      updated_at: new Date().toISOString(),
    };

    await saveDemoDataset({
      ...dataset,
      userSettings: updated,
    });

    return toSafeUserSettings(updated);
  }

  async signOut(): Promise<void> {
    setDemoCookieClient(false);
  }

  async getOpenClarifyCount(): Promise<number> {
    const dataset = await loadDemoDataset();
    return dataset.clarifyItems.filter(
      (item) => item.status === "open" || item.status === "in_progress"
    ).length;
  }

  async getDashboardSummary(): Promise<DashboardSummary> {
    await this.ensureTomorrowPrepChecklists();
    const dataset = await loadDemoDataset();
    return buildDashboardSummaryFromData({
      semesters: dataset.semesters,
      courses: dataset.courses,
      chapters: dataset.chapters,
      classSchedules: dataset.classSchedules,
      scheduleExceptions: dataset.scheduleExceptions,
      prepChecklists: dataset.prepChecklists,
      clarifyItems: dataset.clarifyItems,
      reviewSchedules: dataset.reviewSchedules,
      questions: dataset.questions,
      documents: dataset.documents,
      milestones: dataset.courseMilestones,
    });
  }

  // ==========================================================================
  // Phase 2: Semesters
  // ==========================================================================

  async listSemesters(): Promise<Semester[]> {
    const dataset = await loadDemoDataset();
    return dataset.semesters
      .slice()
      .sort((a, b) => b.start_date.localeCompare(a.start_date));
  }

  async createSemester(input: CreateSemesterInput): Promise<Semester> {
    const parsed = createSemesterSchema.parse(input);
    const dataset = await loadDemoDataset();

    const shouldBeActive =
      parsed.is_active ?? dataset.semesters.length === 0;

    const created: Semester = {
      id: generateUuid(),
      user_id: DEMO_USER_ID,
      name: parsed.name,
      start_date: parsed.start_date,
      end_date: parsed.end_date,
      is_active: shouldBeActive,
      created_at: new Date().toISOString(),
    };

    const existing = shouldBeActive
      ? dataset.semesters.map((s) => ({ ...s, is_active: false }))
      : dataset.semesters;

    await saveDemoDataset({
      ...dataset,
      semesters: [...existing, created],
    });

    return created;
  }

  async updateSemester(
    id: string,
    patch: UpdateSemesterInput
  ): Promise<Semester> {
    const parsed = updateSemesterSchema.parse(patch);
    const dataset = await loadDemoDataset();
    const target = dataset.semesters.find((s) => s.id === id);
    if (!target) {
      throw new Error("Không tìm thấy học kỳ.");
    }

    const nextStart = parsed.start_date ?? target.start_date;
    const nextEnd = parsed.end_date ?? target.end_date;
    if (nextStart > nextEnd) {
      throw new Error("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
    }

    const updated: Semester = {
      ...target,
      ...(parsed.name !== undefined ? { name: parsed.name } : {}),
      start_date: nextStart,
      end_date: nextEnd,
      ...(parsed.is_active !== undefined ? { is_active: parsed.is_active } : {}),
    };

    const nextSemesters = dataset.semesters.map((s) => {
      if (s.id === id) return updated;
      if (parsed.is_active === true) return { ...s, is_active: false };
      return s;
    });

    await saveDemoDataset({
      ...dataset,
      semesters: nextSemesters,
    });

    return updated;
  }

  async deleteSemester(id: string): Promise<void> {
    const dataset = await loadDemoDataset();
    const removedCourseIds = new Set(
      dataset.courses.filter((c) => c.semester_id === id).map((c) => c.id)
    );
    const cleaned = cascadeRemoveCourses(dataset, removedCourseIds);

    await saveDemoDataset({
      ...cleaned,
      semesters: cleaned.semesters.filter((s) => s.id !== id),
    });
  }

  // ==========================================================================
  // Phase 2: Courses & Course Hub
  // ==========================================================================

  async listCourses(semesterId?: string): Promise<CourseListItem[]> {
    const dataset = await loadDemoDataset();
    return buildCourseListItems(
      dataset.courses,
      dataset.chapters,
      dataset.clarifyItems,
      dataset.documents,
      semesterId
    );
  }

  async createCourse(input: CreateCourseInput): Promise<Course> {
    const parsed = createCourseSchema.parse(input);
    const dataset = await loadDemoDataset();

    if (!dataset.semesters.some((s) => s.id === parsed.semester_id)) {
      throw new Error("Học kỳ không tồn tại.");
    }

    const created: Course = {
      id: generateUuid(),
      user_id: DEMO_USER_ID,
      semester_id: parsed.semester_id,
      code: parsed.code ?? null,
      name: parsed.name,
      credits: parsed.credits ?? 3,
      category: parsed.category,
      color_token: parsed.color_token ?? "rose",
      emoji: parsed.emoji ?? "🩺",
      instructor_name: parsed.instructor_name ?? null,
      target_grade: parsed.target_grade ?? null,
      archived_at: null,
      created_at: new Date().toISOString(),
    };

    const nowIso = new Date().toISOString();
    const defaultFolders: DocumentFolder[] = DEFAULT_COURSE_DOCUMENT_FOLDERS.map(
      (name, index) => ({
        id: generateUuid(),
        user_id: DEMO_USER_ID,
        course_id: created.id,
        parent_folder_id: null,
        name,
        order_index: index,
        created_at: nowIso,
        updated_at: nowIso,
      })
    );
    markDefaultFoldersSeeded(created.id);

    await saveDemoDataset({
      ...dataset,
      courses: [...dataset.courses, created],
      documentFolders: [...(dataset.documentFolders ?? []), ...defaultFolders],
    });

    return created;
  }

  async updateCourse(id: string, patch: UpdateCourseInput): Promise<Course> {
    const parsed = updateCourseSchema.parse(patch);
    const dataset = await loadDemoDataset();
    const target = dataset.courses.find((c) => c.id === id);
    if (!target) {
      throw new Error("Không tìm thấy môn học.");
    }

    if (
      parsed.semester_id &&
      !dataset.semesters.some((s) => s.id === parsed.semester_id)
    ) {
      throw new Error("Học kỳ không tồn tại.");
    }

    const updated: Course = {
      ...target,
      ...(parsed.semester_id !== undefined
        ? { semester_id: parsed.semester_id }
        : {}),
      ...(parsed.code !== undefined ? { code: parsed.code } : {}),
      ...(parsed.name !== undefined ? { name: parsed.name } : {}),
      ...(parsed.credits !== undefined ? { credits: parsed.credits } : {}),
      ...(parsed.category !== undefined ? { category: parsed.category } : {}),
      ...(parsed.color_token !== undefined
        ? { color_token: parsed.color_token }
        : {}),
      ...(parsed.emoji !== undefined ? { emoji: parsed.emoji } : {}),
      ...(parsed.instructor_name !== undefined
        ? { instructor_name: parsed.instructor_name }
        : {}),
      ...(parsed.target_grade !== undefined
        ? { target_grade: parsed.target_grade }
        : {}),
      ...(parsed.archived_at !== undefined
        ? { archived_at: parsed.archived_at }
        : {}),
    };

    await saveDemoDataset({
      ...dataset,
      courses: dataset.courses.map((c) => (c.id === id ? updated : c)),
    });

    return updated;
  }

  async setCourseArchived(
    id: string,
    archived: boolean
  ): Promise<{ course: Course; completedMilestonesCount: number }> {
    const dataset = await loadDemoDataset();
    const target = dataset.courses.find((c) => c.id === id);
    if (!target) {
      throw new Error("Không tìm thấy môn học.");
    }

    const updatedCourse: Course = {
      ...target,
      archived_at: archived ? new Date().toISOString() : null,
    };

    let completedMilestonesCount = 0;
    const nextMilestones = archived
      ? dataset.courseMilestones.map((m) => {
          if (m.course_id === id && !m.is_done) {
            completedMilestonesCount += 1;
            return { ...m, is_done: true };
          }
          return m;
        })
      : dataset.courseMilestones;

    await saveDemoDataset({
      ...dataset,
      courses: dataset.courses.map((c) => (c.id === id ? updatedCourse : c)),
      courseMilestones: nextMilestones,
    });

    return { course: updatedCourse, completedMilestonesCount };
  }

  async deleteCourse(id: string): Promise<void> {
    const dataset = await loadDemoDataset();
    const nextDataset = cascadeRemoveCourses(dataset, new Set([id]));
    await saveDemoDataset(nextDataset);
  }

  async getCourseHubData(courseId: string): Promise<CourseHubData | null> {
    let dataset = await loadDemoDataset();
    const course = dataset.courses.find((c) => c.id === courseId) ?? null;
    if (course) {
      const existingFolders = (dataset.documentFolders ?? []).filter(
        (f) => f.course_id === courseId
      );
      if (existingFolders.length > 0) {
        markDefaultFoldersSeeded(courseId);
      } else if (!wasDefaultFoldersSeeded(courseId)) {
        markDefaultFoldersSeeded(courseId);
        const nowIso = new Date().toISOString();
        const seeded: DocumentFolder[] = DEFAULT_COURSE_DOCUMENT_FOLDERS.map(
          (name, index) => ({
            id: generateUuid(),
            user_id: DEMO_USER_ID,
            course_id: courseId,
            parent_folder_id: null,
            name,
            order_index: index,
            created_at: nowIso,
            updated_at: nowIso,
          })
        );
        dataset = {
          ...dataset,
          documentFolders: [...(dataset.documentFolders ?? []), ...seeded],
        };
        await saveDemoDataset(dataset);
      }
    }

    return buildCourseHubDataFromData({
      course,
      semesters: dataset.semesters,
      chapters: dataset.chapters,
      schedules: dataset.classSchedules,
      exceptions: dataset.scheduleExceptions,
      documents: dataset.documents,
      folders: dataset.documentFolders ?? [],
      notes: dataset.notes,
      clarifyItems: dataset.clarifyItems,
      examSessions: dataset.examSessions,
    });
  }

  // ==========================================================================
  // Phase 2: Chapters
  // ==========================================================================

  async listChapters(courseId: string): Promise<Chapter[]> {
    const dataset = await loadDemoDataset();
    return dataset.chapters
      .filter((ch) => ch.course_id === courseId)
      .slice()
      .sort((a, b) => {
        if (a.order_index !== b.order_index) {
          return a.order_index - b.order_index;
        }
        return a.created_at.localeCompare(b.created_at);
      });
  }

  async createChapter(input: CreateChapterInput): Promise<Chapter> {
    const parsed = createChapterSchema.parse(input);
    const dataset = await loadDemoDataset();

    if (!dataset.courses.some((c) => c.id === parsed.course_id)) {
      throw new Error("Môn học không tồn tại.");
    }

    const existingChapters = dataset.chapters.filter(
      (ch) => ch.course_id === parsed.course_id
    );
    const maxOrder = existingChapters.reduce(
      (max, ch) => Math.max(max, ch.order_index),
      0
    );

    const status = parsed.status ?? "not_started";
    const nowIso = new Date().toISOString();

    const created: Chapter = {
      id: generateUuid(),
      user_id: DEMO_USER_ID,
      course_id: parsed.course_id,
      title: parsed.title,
      description: parsed.description ?? null,
      order_index: parsed.order_index ?? maxOrder + 1,
      status,
      completed_at: status === "completed" ? nowIso : null,
      created_at: nowIso,
    };

    await saveDemoDataset({
      ...dataset,
      chapters: [...dataset.chapters, created],
    });

    return created;
  }

  async updateChapter(id: string, patch: UpdateChapterInput): Promise<Chapter> {
    const parsed = updateChapterSchema.parse(patch);
    const dataset = await loadDemoDataset();
    const target = dataset.chapters.find((ch) => ch.id === id);
    if (!target) {
      throw new Error("Không tìm thấy chương học.");
    }

    let completedAt = target.completed_at;
    if (parsed.completed_at !== undefined) {
      completedAt = parsed.completed_at;
    } else if (parsed.status !== undefined) {
      completedAt =
        parsed.status === "completed"
          ? (target.completed_at ?? new Date().toISOString())
          : null;
    }

    const updated: Chapter = {
      ...target,
      ...(parsed.title !== undefined ? { title: parsed.title } : {}),
      ...(parsed.description !== undefined
        ? { description: parsed.description }
        : {}),
      ...(parsed.order_index !== undefined
        ? { order_index: parsed.order_index }
        : {}),
      ...(parsed.status !== undefined ? { status: parsed.status } : {}),
      completed_at: completedAt,
    };

    await saveDemoDataset({
      ...dataset,
      chapters: dataset.chapters.map((ch) => (ch.id === id ? updated : ch)),
    });

    return updated;
  }

  async reorderChapters(
    courseId: string,
    orderedChapterIds: string[]
  ): Promise<Chapter[]> {
    const dataset = await loadDemoDataset();
    const courseChapters = dataset.chapters
      .filter((ch) => ch.course_id === courseId)
      .slice()
      .sort((a, b) => a.order_index - b.order_index);

    const chapterById = new Map(courseChapters.map((ch) => [ch.id, ch]));
    const orderedIds: string[] = [];
    const seen = new Set<string>();

    for (const id of orderedChapterIds) {
      if (chapterById.has(id) && !seen.has(id)) {
        seen.add(id);
        orderedIds.push(id);
      }
    }
    for (const ch of courseChapters) {
      if (!seen.has(ch.id)) {
        seen.add(ch.id);
        orderedIds.push(ch.id);
      }
    }

    const orderMap = new Map<string, number>();
    orderedIds.forEach((id, index) => orderMap.set(id, index + 1));

    const nextChapters = dataset.chapters.map((ch) =>
      ch.course_id === courseId && orderMap.has(ch.id)
        ? { ...ch, order_index: orderMap.get(ch.id)! }
        : ch
    );

    await saveDemoDataset({
      ...dataset,
      chapters: nextChapters,
    });

    return nextChapters
      .filter((ch) => ch.course_id === courseId)
      .sort((a, b) => a.order_index - b.order_index);
  }

  async deleteChapter(id: string): Promise<void> {
    const dataset = await loadDemoDataset();
    await saveDemoDataset({
      ...dataset,
      chapters: dataset.chapters.filter((ch) => ch.id !== id),
      documents: dataset.documents.map((doc) =>
        doc.chapter_id === id ? { ...doc, chapter_id: null } : doc
      ),
      notes: dataset.notes.map((n) =>
        n.chapter_id === id ? { ...n, chapter_id: null } : n
      ),
      canvasBoards: dataset.canvasBoards.map((b) =>
        b.chapter_id === id ? { ...b, chapter_id: null } : b
      ),
      clarifyItems: dataset.clarifyItems.map((ci) =>
        ci.chapter_id === id ? { ...ci, chapter_id: null } : ci
      ),
      studyGuides: dataset.studyGuides.map((sg) =>
        sg.chapter_id === id ? { ...sg, chapter_id: null } : sg
      ),
      questions: dataset.questions.map((q) =>
        q.chapter_id === id ? { ...q, chapter_id: null } : q
      ),
      reviewSchedules: dataset.reviewSchedules.filter(
        (rs) => rs.chapter_id !== id
      ),
    });
  }

  // ==========================================================================
  // Phase 2: Credit Timetable & Schedule Exceptions
  // ==========================================================================

  async getTimetableData(semesterId?: string): Promise<TimetableData> {
    const dataset = await loadDemoDataset();
    return buildTimetableDataFromData({
      semesters: dataset.semesters,
      courses: dataset.courses,
      schedules: dataset.classSchedules,
      exceptions: dataset.scheduleExceptions,
      milestones: dataset.courseMilestones,
      semesterId,
    });
  }

  async createClassSchedule(
    input: CreateClassScheduleInput
  ): Promise<ClassSchedule> {
    const parsed = createClassScheduleSchema.parse(input);
    const dataset = await loadDemoDataset();

    if (!dataset.courses.some((c) => c.id === parsed.course_id)) {
      throw new Error("Môn học không tồn tại.");
    }

    const startWeek = parsed.start_week ?? 1;
    const endWeek = parsed.end_week ?? 16;
    const { start_time, end_time } = validateScheduleTimesAndWeeks(
      parsed.start_time,
      parsed.end_time,
      startWeek,
      endWeek
    );
    const normalized = normalizeScheduleRecurrenceAndDelivery({
      day_of_week: parsed.day_of_week,
      recurrence_type: parsed.recurrence_type,
      start_date: parsed.start_date,
      repeat_until: parsed.repeat_until,
      repeat_days: parsed.repeat_days,
      delivery_mode: parsed.delivery_mode,
      meeting_url: parsed.meeting_url,
      meeting_platform: parsed.meeting_platform,
    });

    const created: ClassSchedule = {
      id: generateUuid(),
      user_id: DEMO_USER_ID,
      course_id: parsed.course_id,
      session_type: parsed.session_type,
      day_of_week: normalized.day_of_week,
      start_time,
      end_time,
      room: parsed.room ?? null,
      instructor: parsed.instructor ?? null,
      start_week: startWeek,
      end_week: endWeek,
      week_parity: parsed.week_parity ?? "all",
      recurrence_type: normalized.recurrence_type,
      start_date: normalized.start_date,
      repeat_until: normalized.repeat_until,
      repeat_days: normalized.repeat_days,
      delivery_mode: normalized.delivery_mode,
      meeting_url: normalized.meeting_url,
      meeting_platform: normalized.meeting_platform,
      created_at: new Date().toISOString(),
    };

    await saveDemoDataset({
      ...dataset,
      classSchedules: [...dataset.classSchedules, created],
    });

    return created;
  }

  async updateClassSchedule(
    id: string,
    patch: UpdateClassScheduleInput
  ): Promise<ClassSchedule> {
    const parsed = updateClassScheduleSchema.parse(patch);
    const dataset = await loadDemoDataset();
    const target = dataset.classSchedules.find((sc) => sc.id === id);
    if (!target) {
      throw new Error("Không tìm thấy lịch học.");
    }

    if (
      parsed.course_id &&
      !dataset.courses.some((c) => c.id === parsed.course_id)
    ) {
      throw new Error("Môn học không tồn tại.");
    }

    const nextStartWeek = parsed.start_week ?? target.start_week;
    const nextEndWeek = parsed.end_week ?? target.end_week;
    const { start_time, end_time } = validateScheduleTimesAndWeeks(
      parsed.start_time ?? target.start_time,
      parsed.end_time ?? target.end_time,
      nextStartWeek,
      nextEndWeek
    );

    const nextRepeatDays =
      parsed.repeat_days !== undefined ? parsed.repeat_days : target.repeat_days;
    const normalized = normalizeScheduleRecurrenceAndDelivery({
      day_of_week:
        parsed.day_of_week ??
        (parsed.repeat_days && parsed.repeat_days.length > 0
          ? parsed.repeat_days[0]
          : target.day_of_week),
      recurrence_type:
        parsed.recurrence_type ?? target.recurrence_type ?? "weekly",
      start_date:
        parsed.start_date !== undefined
          ? parsed.start_date
          : (target.start_date ?? null),
      repeat_until:
        parsed.repeat_until !== undefined
          ? parsed.repeat_until
          : (target.repeat_until ?? null),
      repeat_days: nextRepeatDays ?? null,
      delivery_mode:
        parsed.delivery_mode ?? target.delivery_mode ?? "offline",
      meeting_url:
        parsed.meeting_url !== undefined
          ? parsed.meeting_url
          : (target.meeting_url ?? null),
      meeting_platform:
        parsed.meeting_platform !== undefined
          ? parsed.meeting_platform
          : (target.meeting_platform ?? null),
    });

    const updated: ClassSchedule = {
      ...target,
      ...(parsed.course_id !== undefined ? { course_id: parsed.course_id } : {}),
      ...(parsed.session_type !== undefined
        ? { session_type: parsed.session_type }
        : {}),
      day_of_week: normalized.day_of_week,
      start_time,
      end_time,
      ...(parsed.room !== undefined ? { room: parsed.room } : {}),
      ...(parsed.instructor !== undefined
        ? { instructor: parsed.instructor }
        : {}),
      start_week: nextStartWeek,
      end_week: nextEndWeek,
      ...(parsed.week_parity !== undefined
        ? { week_parity: parsed.week_parity }
        : {}),
      recurrence_type: normalized.recurrence_type,
      start_date: normalized.start_date,
      repeat_until: normalized.repeat_until,
      repeat_days: normalized.repeat_days,
      delivery_mode: normalized.delivery_mode,
      meeting_url: normalized.meeting_url,
      meeting_platform: normalized.meeting_platform,
    };

    await saveDemoDataset({
      ...dataset,
      classSchedules: dataset.classSchedules.map((sc) =>
        sc.id === id ? updated : sc
      ),
    });

    return updated;
  }

  async deleteClassSchedule(id: string): Promise<void> {
    const dataset = await loadDemoDataset();
    await saveDemoDataset({
      ...dataset,
      classSchedules: dataset.classSchedules.filter((sc) => sc.id !== id),
      scheduleExceptions: dataset.scheduleExceptions.filter(
        (ex) => ex.schedule_id !== id
      ),
    });
  }

  async createScheduleException(
    input: CreateScheduleExceptionInput
  ): Promise<ScheduleException> {
    const parsed = createScheduleExceptionSchema.parse(input);
    const normalized = validateExceptionPayload(parsed);
    const dataset = await loadDemoDataset();

    if (
      !dataset.classSchedules.some((sc) => sc.id === normalized.schedule_id)
    ) {
      throw new Error("Lịch học gốc không tồn tại.");
    }

    const created: ScheduleException = {
      id: generateUuid(),
      user_id: DEMO_USER_ID,
      schedule_id: normalized.schedule_id,
      exception_date: normalized.exception_date,
      exception_type: normalized.exception_type,
      new_date: normalized.new_date ?? null,
      new_start_time: normalized.new_start_time ?? null,
      new_end_time: normalized.new_end_time ?? null,
      new_room: normalized.new_room ?? null,
      new_delivery_mode: normalized.new_delivery_mode ?? null,
      new_meeting_url: normalized.new_meeting_url ?? null,
      note: normalized.note ?? null,
      created_at: new Date().toISOString(),
    };

    // Replace any existing exception on the exact same (schedule_id, exception_date)
    const filtered = dataset.scheduleExceptions.filter(
      (ex) =>
        !(
          ex.schedule_id === normalized.schedule_id &&
          ex.exception_date === normalized.exception_date
        )
    );

    await saveDemoDataset({
      ...dataset,
      scheduleExceptions: [...filtered, created],
    });

    return created;
  }

  async deleteScheduleException(id: string): Promise<void> {
    const dataset = await loadDemoDataset();
    await saveDemoDataset({
      ...dataset,
      scheduleExceptions: dataset.scheduleExceptions.filter((ex) => ex.id !== id),
    });
  }

  // ==========================================================================
  // Phase 2: Tomorrow Prep Checklists
  // ==========================================================================

  async ensureTomorrowPrepChecklists(): Promise<
    Array<{ checklist: PrepChecklist; course: Course }>
  > {
    const dataset = await loadDemoDataset();
    const tomorrowDate = getVnDateString(1);
    const activeSemester =
      dataset.semesters.find((s) => s.is_active) ?? dataset.semesters[0] ?? null;

    const courseMap = new Map<string, Course>(
      dataset.courses.map((c) => [c.id, c])
    );

    const tomorrowClasses = expandClassesForDate(
      tomorrowDate,
      activeSemester,
      dataset.classSchedules,
      dataset.scheduleExceptions,
      courseMap
    );

    const todayDate = getVnDateString(0);
    const tomorrowCourseIds: string[] = [];
    const tomorrowSessionTypesByCourse = new Map<string, SessionType[]>();
    for (const cls of tomorrowClasses) {
      if (cls.isCancelled) continue;
      if (!tomorrowCourseIds.includes(cls.course.id)) {
        tomorrowCourseIds.push(cls.course.id);
      }
      const types = tomorrowSessionTypesByCourse.get(cls.course.id) ?? [];
      if (!types.includes(cls.schedule.session_type)) {
        types.push(cls.schedule.session_type);
        tomorrowSessionTypesByCourse.set(cls.course.id, types);
      }
    }

    let nextPrepChecklists = dataset.prepChecklists.slice();
    let changed = false;

    for (const courseId of tomorrowCourseIds) {
      const generated = buildTomorrowPrepItems(
        courseId,
        dataset.chapters,
        dataset.documents,
        dataset.clarifyItems,
        {
          sessionTypes: tomorrowSessionTypesByCourse.get(courseId),
          milestones: dataset.courseMilestones,
          todayVnDate: todayDate,
        }
      );

      const existingIndex = nextPrepChecklists.findIndex(
        (pc) => pc.course_id === courseId && pc.target_date === tomorrowDate
      );

      if (existingIndex >= 0) {
        const existing = nextPrepChecklists[existingIndex];
        const merged = syncPrepChecklistItemsWithGenerated(
          existing.items,
          generated
        );
        if (merged.changed) {
          nextPrepChecklists[existingIndex] = {
            ...existing,
            items: merged.items,
          };
          changed = true;
        }
      } else {
        const created: PrepChecklist = {
          id: generateUuid(),
          user_id: DEMO_USER_ID,
          course_id: courseId,
          target_date: tomorrowDate,
          items: generated,
          created_at: new Date().toISOString(),
        };
        nextPrepChecklists.push(created);
        changed = true;
      }
    }

    const tomorrowCourseIdSet = new Set(tomorrowCourseIds);
    for (let i = 0; i < nextPrepChecklists.length; i++) {
      const pc = nextPrepChecklists[i];
      if (pc.target_date !== tomorrowDate || tomorrowCourseIdSet.has(pc.course_id)) {
        continue;
      }
      const pruned = prunePrepChecklistClarifyItems(
        pc.items,
        pc.course_id,
        dataset.clarifyItems
      );
      if (pruned.changed) {
        nextPrepChecklists[i] = { ...pc, items: pruned.items };
        changed = true;
      }
    }

    if (changed) {
      await saveDemoDataset({
        ...dataset,
        prepChecklists: nextPrepChecklists,
      });
    }

    const result: Array<{ checklist: PrepChecklist; course: Course }> = [];
    const includedIds = new Set<string>();

    for (const courseId of tomorrowCourseIds) {
      const course = courseMap.get(courseId);
      const checklist = nextPrepChecklists.find(
        (pc) => pc.course_id === courseId && pc.target_date === tomorrowDate
      );
      if (course && checklist) {
        includedIds.add(checklist.id);
        result.push({ checklist, course });
      }
    }

    for (const checklist of nextPrepChecklists) {
      if (checklist.target_date !== tomorrowDate || includedIds.has(checklist.id)) {
        continue;
      }
      const course = courseMap.get(checklist.course_id);
      if (course) {
        result.push({ checklist, course });
      }
    }

    return result;
  }

  async togglePrepChecklistItem(
    checklistId: string,
    itemId: string,
    done: boolean
  ): Promise<PrepChecklist> {
    const dataset = await loadDemoDataset();
    const target = dataset.prepChecklists.find((pc) => pc.id === checklistId);
    if (!target) {
      throw new Error("Không tìm thấy danh sách chuẩn bị bài.");
    }

    const hasItem = target.items.some((item) => item.id === itemId);
    if (!hasItem) {
      throw new Error("Không tìm thấy đầu việc trong danh sách.");
    }

    const updated: PrepChecklist = {
      ...target,
      items: target.items.map((item) =>
        item.id === itemId ? { ...item, done } : item
      ),
    };

    await saveDemoDataset({
      ...dataset,
      prepChecklists: dataset.prepChecklists.map((pc) =>
        pc.id === checklistId ? updated : pc
      ),
    });

    return updated;
  }

  async addPrepChecklistItem(
    checklistId: string,
    text: string
  ): Promise<PrepChecklist> {
    const trimmed = text.trim();
    if (!trimmed) {
      throw new Error("Nội dung đầu việc không được để trống.");
    }

    const dataset = await loadDemoDataset();
    const target = dataset.prepChecklists.find((pc) => pc.id === checklistId);
    if (!target) {
      throw new Error("Không tìm thấy danh sách chuẩn bị bài.");
    }

    const updated: PrepChecklist = {
      ...target,
      items: [
        ...target.items,
        {
          id: generateUuid(),
          text: trimmed,
          done: false,
          linked_chapter_id: null,
          linked_doc_id: null,
        },
      ],
    };

    await saveDemoDataset({
      ...dataset,
      prepChecklists: dataset.prepChecklists.map((pc) =>
        pc.id === checklistId ? updated : pc
      ),
    });

    return updated;
  }

  async deletePrepChecklistItem(
    checklistId: string,
    itemId: string
  ): Promise<PrepChecklist> {
    const dataset = await loadDemoDataset();
    const target = dataset.prepChecklists.find((pc) => pc.id === checklistId);
    if (!target) {
      throw new Error("Không tìm thấy danh sách chuẩn bị bài.");
    }

    const updated: PrepChecklist = {
      ...target,
      items: target.items.filter((item) => item.id !== itemId),
    };

    await saveDemoDataset({
      ...dataset,
      prepChecklists: dataset.prepChecklists.map((pc) =>
        pc.id === checklistId ? updated : pc
      ),
    });

    return updated;
  }

  // ==========================================================================
  // Phase 3: Library Documents, PDF Annotations, Chapter Workspace & Clarify
  // ==========================================================================

  async listDocuments(
    courseId?: string,
    includeSnapshots = false
  ): Promise<StudyDocument[]> {
    const dataset = await loadDemoDataset();
    return dataset.documents
      .filter((doc) => {
        if (doc.deleted_at) return false;
        if (courseId && doc.course_id !== courseId) return false;
        if (!includeSnapshots && doc.is_snapshot) return false;
        return true;
      })
      .slice()
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }

  async listTrashedDocuments(courseId?: string): Promise<StudyDocument[]> {
    const dataset = await loadDemoDataset();
    return dataset.documents
      .filter((doc) => {
        if (!doc.deleted_at) return false;
        if (doc.is_snapshot) return false;
        if (courseId && doc.course_id !== courseId) return false;
        return true;
      })
      .slice()
      .sort((a, b) =>
        (b.deleted_at ?? b.updated_at).localeCompare(a.deleted_at ?? a.updated_at)
      );
  }

  async getDocument(documentId: string): Promise<StudyDocument | null> {
    const dataset = await loadDemoDataset();
    return dataset.documents.find((doc) => doc.id === documentId) ?? null;
  }

  async listDocumentFolders(courseId: string): Promise<DocumentFolder[]> {
    let dataset = await loadDemoDataset();
    let folders = (dataset.documentFolders ?? []).filter(
      (folder) => folder.course_id === courseId
    );
    const courseExists = dataset.courses.some((c) => c.id === courseId);

    if (folders.length > 0) {
      markDefaultFoldersSeeded(courseId);
    } else if (courseExists && !wasDefaultFoldersSeeded(courseId)) {
      markDefaultFoldersSeeded(courseId);
      const nowIso = new Date().toISOString();
      const seeded: DocumentFolder[] = DEFAULT_COURSE_DOCUMENT_FOLDERS.map(
        (name, index) => ({
          id: generateUuid(),
          user_id: DEMO_USER_ID,
          course_id: courseId,
          parent_folder_id: null,
          name,
          order_index: index,
          created_at: nowIso,
          updated_at: nowIso,
        })
      );
      dataset = {
        ...dataset,
        documentFolders: [...(dataset.documentFolders ?? []), ...seeded],
      };
      await saveDemoDataset(dataset);
      folders = seeded;
    }

    return folders
      .slice()
      .sort((a, b) => {
        if (a.order_index !== b.order_index) return a.order_index - b.order_index;
        return a.name.localeCompare(b.name, "vi");
      });
  }

  async createDocumentFolder(
    input: CreateDocumentFolderInput
  ): Promise<DocumentFolder> {
    const parsed = createDocumentFolderSchema.parse(input);
    const dataset = await loadDemoDataset();
    const existingFolders = dataset.documentFolders ?? [];

    if (!dataset.courses.some((c) => c.id === parsed.course_id)) {
      throw new Error("Không tìm thấy môn học để tạo thư mục.");
    }
    if (
      parsed.parent_folder_id &&
      !existingFolders.some(
        (f) => f.id === parsed.parent_folder_id && f.course_id === parsed.course_id
      )
    ) {
      throw new Error("Thư mục cha không tồn tại.");
    }

    const siblingCount = existingFolders.filter(
      (f) =>
        f.course_id === parsed.course_id &&
        (f.parent_folder_id ?? null) === (parsed.parent_folder_id ?? null)
    ).length;

    const nowIso = new Date().toISOString();
    const created: DocumentFolder = {
      id: generateUuid(),
      user_id: DEMO_USER_ID,
      course_id: parsed.course_id,
      parent_folder_id: parsed.parent_folder_id ?? null,
      name: parsed.name,
      order_index: parsed.order_index ?? siblingCount,
      created_at: nowIso,
      updated_at: nowIso,
    };

    await saveDemoDataset({
      ...dataset,
      documentFolders: [...existingFolders, created],
    });

    return created;
  }

  async updateDocumentFolder(
    id: string,
    patch: UpdateDocumentFolderInput
  ): Promise<DocumentFolder> {
    const parsed = updateDocumentFolderSchema.parse(patch);
    const dataset = await loadDemoDataset();
    const existingFolders = dataset.documentFolders ?? [];
    const target = existingFolders.find((f) => f.id === id);
    if (!target) {
      throw new Error("Không tìm thấy thư mục.");
    }

    if (parsed.parent_folder_id !== undefined && parsed.parent_folder_id !== null) {
      const courseFolders = existingFolders.filter(
        (f) => f.course_id === target.course_id
      );
      if (!courseFolders.some((f) => f.id === parsed.parent_folder_id)) {
        throw new Error("Thư mục đích không tồn tại.");
      }
      if (isFolderDescendant(courseFolders, parsed.parent_folder_id, id)) {
        throw new Error("Không thể chuyển thư mục vào chính nó hoặc thư mục con.");
      }
    }

    const updated: DocumentFolder = {
      ...target,
      ...(parsed.name !== undefined ? { name: parsed.name } : {}),
      ...(parsed.parent_folder_id !== undefined
        ? { parent_folder_id: parsed.parent_folder_id }
        : {}),
      ...(parsed.order_index !== undefined
        ? { order_index: parsed.order_index }
        : {}),
      updated_at: new Date().toISOString(),
    };

    await saveDemoDataset({
      ...dataset,
      documentFolders: existingFolders.map((f) => (f.id === id ? updated : f)),
    });

    return updated;
  }

  async deleteDocumentFolder(id: string): Promise<void> {
    const dataset = await loadDemoDataset();
    const existingFolders = dataset.documentFolders ?? [];
    const target = existingFolders.find((f) => f.id === id);
    if (!target) return;

    const fallbackParentId = target.parent_folder_id ?? null;
    const nowIso = new Date().toISOString();
    markDefaultFoldersSeeded(target.course_id);

    await saveDemoDataset({
      ...dataset,
      documentFolders: existingFolders
        .filter((f) => f.id !== id)
        .map((f) =>
          f.parent_folder_id === id
            ? { ...f, parent_folder_id: fallbackParentId, updated_at: nowIso }
            : f
        ),
      documents: dataset.documents.map((doc) =>
        doc.folder_id === id
          ? { ...doc, folder_id: fallbackParentId, updated_at: nowIso }
          : doc
      ),
    });
  }

  async createDocument(input: CreateDocumentInput): Promise<StudyDocument> {
    const parsed = createDocumentSchema.parse(input);
    const dataset = await loadDemoDataset();

    const courseExists = dataset.courses.some((c) => c.id === parsed.course_id);
    if (!courseExists) {
      throw new Error("Không tìm thấy môn học để gắn tài liệu.");
    }

    const nowIso = new Date().toISOString();
    const created: StudyDocument = {
      id: generateUuid(),
      user_id: DEMO_USER_ID,
      course_id: parsed.course_id,
      chapter_id: parsed.chapter_id ?? null,
      folder_id: parsed.folder_id ?? null,
      title: parsed.title,
      file_type: parsed.file_type,
      mime_type: parsed.mime_type,
      drive_file_id: parsed.drive_file_id,
      file_size_bytes: parsed.file_size_bytes,
      page_count: parsed.page_count ?? null,
      last_read_page: parsed.last_read_page ?? 1,
      is_snapshot: parsed.is_snapshot ?? false,
      linked_document_id: parsed.linked_document_id ?? null,
      external_url: parsed.external_url ?? null,
      link_tag: parsed.link_tag ?? null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    await saveDemoDataset({
      ...dataset,
      documents: [...dataset.documents, created],
    });

    return created;
  }

  async updateDocument(
    id: string,
    patch: UpdateDocumentInput
  ): Promise<StudyDocument> {
    const parsed = updateDocumentSchema.parse(patch);
    const dataset = await loadDemoDataset();
    const target = dataset.documents.find((doc) => doc.id === id);
    if (!target) {
      throw new Error("Không tìm thấy tài liệu.");
    }

    const updated: StudyDocument = {
      ...target,
      ...(parsed.title !== undefined ? { title: parsed.title } : {}),
      ...(parsed.chapter_id !== undefined
        ? { chapter_id: parsed.chapter_id }
        : {}),
      ...(parsed.folder_id !== undefined
        ? { folder_id: parsed.folder_id }
        : {}),
      ...(parsed.page_count !== undefined
        ? { page_count: parsed.page_count }
        : {}),
      ...(parsed.last_read_page !== undefined
        ? { last_read_page: parsed.last_read_page }
        : {}),
      ...(parsed.linked_document_id !== undefined
        ? { linked_document_id: parsed.linked_document_id }
        : {}),
      ...(parsed.external_url !== undefined
        ? { external_url: parsed.external_url }
        : {}),
      ...(parsed.link_tag !== undefined ? { link_tag: parsed.link_tag } : {}),
      updated_at: new Date().toISOString(),
    };

    await saveDemoDataset({
      ...dataset,
      documents: dataset.documents.map((doc) => (doc.id === id ? updated : doc)),
    });

    return updated;
  }

  async softDeleteDocument(id: string): Promise<StudyDocument> {
    const dataset = await loadDemoDataset();
    const target = dataset.documents.find((doc) => doc.id === id);
    if (!target) {
      throw new Error("Không tìm thấy tài liệu.");
    }
    const nowIso = new Date().toISOString();
    const updated: StudyDocument = {
      ...target,
      deleted_at: target.deleted_at ?? nowIso,
      updated_at: nowIso,
    };
    await saveDemoDataset({
      ...dataset,
      documents: dataset.documents.map((doc) => (doc.id === id ? updated : doc)),
    });
    return updated;
  }

  async restoreDocument(id: string): Promise<StudyDocument> {
    const dataset = await loadDemoDataset();
    const target = dataset.documents.find((doc) => doc.id === id);
    if (!target) {
      throw new Error("Không tìm thấy tài liệu trong thùng rác.");
    }
    const updated: StudyDocument = {
      ...target,
      deleted_at: null,
      updated_at: new Date().toISOString(),
    };
    await saveDemoDataset({
      ...dataset,
      documents: dataset.documents.map((doc) => (doc.id === id ? updated : doc)),
    });
    return updated;
  }

  async deleteDocument(id: string): Promise<void> {
    const dataset = await loadDemoDataset();
    await saveDemoDataset({
      ...dataset,
      documents: dataset.documents.filter((doc) => doc.id !== id),
      pdfAnnotations: dataset.pdfAnnotations.filter(
        (ann) => ann.document_id !== id
      ),
    });
  }

  async listPdfAnnotations(documentId: string): Promise<PdfAnnotation[]> {
    const dataset = await loadDemoDataset();
    return dataset.pdfAnnotations
      .filter((ann) => ann.document_id === documentId)
      .slice()
      .sort((a, b) => {
        if (a.page_number !== b.page_number) {
          return a.page_number - b.page_number;
        }
        return a.created_at.localeCompare(b.created_at);
      });
  }

  async createPdfAnnotation(
    input: CreatePdfAnnotationInput
  ): Promise<PdfAnnotation> {
    const parsed = createPdfAnnotationSchema.parse(input);
    const dataset = await loadDemoDataset();

    const docExists = dataset.documents.some((d) => d.id === parsed.document_id);
    if (!docExists) {
      throw new Error("Không tìm thấy tài liệu PDF.");
    }

    const created: PdfAnnotation = {
      id: generateUuid(),
      user_id: DEMO_USER_ID,
      document_id: parsed.document_id,
      page_number: parsed.page_number,
      annotation_type: parsed.annotation_type,
      color: parsed.color ?? "yellow",
      selected_text: parsed.selected_text ?? null,
      note_content: parsed.note_content ?? null,
      position_data: parsed.position_data,
      created_at: new Date().toISOString(),
    };

    await saveDemoDataset({
      ...dataset,
      pdfAnnotations: [...dataset.pdfAnnotations, created],
    });

    return created;
  }

  async updatePdfAnnotation(
    id: string,
    patch: {
      note_content?: string | null;
      color?: string;
      position_data?: PdfAnnotationPosition;
    }
  ): Promise<PdfAnnotation> {
    const parsed = updatePdfAnnotationSchema.parse(patch);
    const dataset = await loadDemoDataset();
    const target = dataset.pdfAnnotations.find((ann) => ann.id === id);
    if (!target) {
      throw new Error("Không tìm thấy ghi chú/highlight trên PDF.");
    }

    const updated: PdfAnnotation = {
      ...target,
      ...(parsed.note_content !== undefined
        ? { note_content: parsed.note_content }
        : {}),
      ...(parsed.color !== undefined ? { color: parsed.color } : {}),
      ...(parsed.position_data !== undefined
        ? { position_data: parsed.position_data }
        : {}),
    };

    await saveDemoDataset({
      ...dataset,
      pdfAnnotations: dataset.pdfAnnotations.map((ann) =>
        ann.id === id ? updated : ann
      ),
    });

    return updated;
  }

  async deletePdfAnnotation(id: string): Promise<void> {
    const dataset = await loadDemoDataset();
    await saveDemoDataset({
      ...dataset,
      pdfAnnotations: dataset.pdfAnnotations.filter((ann) => ann.id !== id),
    });
  }

  async getChapterWorkspaceData(
    courseId: string,
    chapterId: string
  ): Promise<ChapterWorkspaceData | null> {
    const key = `${courseId}:${chapterId}`;
    const existing = this.workspaceLoadPromises.get(key);
    if (existing) return existing;
    const promise = this.loadChapterWorkspaceDataInternal(courseId, chapterId).finally(
      () => {
        this.workspaceLoadPromises.delete(key);
      }
    );
    this.workspaceLoadPromises.set(key, promise);
    return promise;
  }

  private async loadChapterWorkspaceDataInternal(
    courseId: string,
    chapterId: string
  ): Promise<ChapterWorkspaceData | null> {
    const dataset = await loadDemoDataset();
    const course = dataset.courses.find((c) => c.id === courseId);
    if (!course) {
      return null;
    }

    const isGeneral = chapterId === "general";
    const chapter: Chapter | undefined = isGeneral
      ? {
          id: "general",
          user_id: course.user_id,
          course_id: course.id,
          title: "Góc học chung",
          description: "Không gian học chung cho toàn môn (không cần chia chương)",
          order_index: 0,
          status: "in_progress",
          completed_at: null,
          created_at: course.created_at,
        }
      : dataset.chapters.find(
          (ch) => ch.id === chapterId && ch.course_id === courseId
        );
    if (!chapter) {
      return null;
    }

    const targetChapterId = isGeneral ? null : chapterId;
    let nextNotes = dataset.notes;
    let nextCanvasBoards = dataset.canvasBoards;
    let mutated = false;
    const nowIso = new Date().toISOString();

    let chapterNotes = nextNotes
      .filter((n) => n.course_id === courseId && n.chapter_id === targetChapterId)
      .slice()
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

    if (chapterNotes.length === 0) {
      const primaryNote: Note = {
        id: generateUuid(),
        user_id: DEMO_USER_ID,
        course_id: courseId,
        chapter_id: targetChapterId,
        title: isGeneral ? `Ghi chú chung: ${course.name}` : `Ghi chú: ${chapter.title}`,
        content_json: { type: "doc", content: [{ type: "paragraph" }] },
        content_text: "",
        updated_at: nowIso,
        created_at: nowIso,
      };
      nextNotes = [...nextNotes, primaryNote];
      chapterNotes = [primaryNote];
      mutated = true;
    }

    let chapterCanvases = nextCanvasBoards
      .filter((b) => b.course_id === courseId && b.chapter_id === targetChapterId)
      .slice()
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

    if (chapterCanvases.length === 0) {
      const primaryCanvas: CanvasBoard = {
        id: generateUuid(),
        user_id: DEMO_USER_ID,
        course_id: courseId,
        chapter_id: targetChapterId,
        title: isGeneral ? `Bảng vẽ chung: ${course.name}` : `Bảng vẽ: ${chapter.title}`,
        scene_json: { elements: [], appState: {} },
        updated_at: nowIso,
        created_at: nowIso,
      };
      nextCanvasBoards = [...nextCanvasBoards, primaryCanvas];
      chapterCanvases = [primaryCanvas];
      mutated = true;
    }

    if (mutated) {
      await saveDemoDataset({
        ...dataset,
        notes: nextNotes,
        canvasBoards: nextCanvasBoards,
      });
    }

    const documents = dataset.documents
      .filter((doc) => doc.course_id === courseId && !doc.is_snapshot && !doc.deleted_at)
      .slice()
      .sort((a, b) => {
        const aMatch = a.chapter_id === targetChapterId ? 1 : 0;
        const bMatch = b.chapter_id === targetChapterId ? 1 : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
        return b.updated_at.localeCompare(a.updated_at);
      });

    const clarifyItems = dataset.clarifyItems
      .filter(
        (item) =>
          item.course_id === courseId &&
          (isGeneral ? true : item.chapter_id === chapterId || item.chapter_id === null)
      )
      .slice()
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    return {
      course,
      chapter,
      documents,
      notes: chapterNotes,
      canvasBoards: chapterCanvases,
      clarifyItems,
    };
  }

  async createNote(input: {
    course_id: string;
    chapter_id?: string | null;
    title: string;
    content_json?: Record<string, unknown>;
    content_text?: string | null;
  }): Promise<Note> {
    const parsed = createNoteSchema.parse(input);
    const dataset = await loadDemoDataset();
    const nowIso = new Date().toISOString();

    const created: Note = {
      id: generateUuid(),
      user_id: DEMO_USER_ID,
      course_id: parsed.course_id,
      chapter_id: parsed.chapter_id ?? null,
      title: parsed.title,
      content_json: parsed.content_json ?? {
        type: "doc",
        content: [{ type: "paragraph" }],
      },
      content_text: parsed.content_text ?? "",
      updated_at: nowIso,
      created_at: nowIso,
    };

    await saveDemoDataset({
      ...dataset,
      notes: [...dataset.notes, created],
    });

    return created;
  }

  async saveNote(
    noteId: string,
    patch: {
      title?: string;
      content_json: Record<string, unknown>;
      content_text: string;
    }
  ): Promise<{ note: Note; syncState: SyncState }> {
    const parsed = saveNotePatchSchema.parse(patch);
    const dataset = await loadDemoDataset();
    const target = dataset.notes.find((n) => n.id === noteId);
    if (!target) {
      throw new Error("Không tìm thấy ghi chú.");
    }

    const updated: Note = {
      ...target,
      ...(parsed.title !== undefined ? { title: parsed.title } : {}),
      content_json: parsed.content_json,
      content_text: parsed.content_text,
      updated_at: new Date().toISOString(),
    };

    await saveDemoDataset({
      ...dataset,
      notes: dataset.notes.map((n) => (n.id === noteId ? updated : n)),
    });

    return { note: updated, syncState: "demo" };
  }

  async updateNoteChapter(
    noteId: string,
    chapterId: string | null
  ): Promise<Note> {
    const dataset = await loadDemoDataset();
    const target = dataset.notes.find((n) => n.id === noteId);
    if (!target) {
      throw new Error("Không tìm thấy ghi chú.");
    }
    const updated: Note = {
      ...target,
      chapter_id: chapterId,
      updated_at: new Date().toISOString(),
    };
    await saveDemoDataset({
      ...dataset,
      notes: dataset.notes.map((n) => (n.id === noteId ? updated : n)),
    });
    return updated;
  }

  async deleteNote(id: string): Promise<void> {
    const dataset = await loadDemoDataset();
    await saveDemoDataset({
      ...dataset,
      notes: dataset.notes.filter((n) => n.id !== id),
    });
  }

  async listCanvasBoards(
    courseId: string,
    chapterId: string | null
  ): Promise<CanvasBoard[]> {
    const dataset = await loadDemoDataset();
    const targetChapterId = !chapterId || chapterId === "general" ? null : chapterId;
    return dataset.canvasBoards
      .filter((b) => b.course_id === courseId && b.chapter_id === targetChapterId)
      .slice()
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }

  async createCanvasBoard(input: {
    course_id: string;
    chapter_id?: string | null;
    title: string;
  }): Promise<CanvasBoard> {
    const parsed = createCanvasBoardSchema.parse(input);
    const dataset = await loadDemoDataset();
    const nowIso = new Date().toISOString();

    const created: CanvasBoard = {
      id: generateUuid(),
      user_id: DEMO_USER_ID,
      course_id: parsed.course_id,
      chapter_id: parsed.chapter_id ?? null,
      title: parsed.title,
      scene_json: { elements: [], appState: {} },
      updated_at: nowIso,
      created_at: nowIso,
    };

    await saveDemoDataset({
      ...dataset,
      canvasBoards: [...dataset.canvasBoards, created],
    });

    return created;
  }

  async saveCanvasBoard(
    canvasId: string,
    patch: { title?: string; scene_json: Record<string, unknown> }
  ): Promise<{ canvas: CanvasBoard; syncState: SyncState }> {
    const parsed = saveCanvasBoardPatchSchema.parse(patch);
    const dataset = await loadDemoDataset();
    const target = dataset.canvasBoards.find((b) => b.id === canvasId);
    if (!target) {
      throw new Error("Không tìm thấy bảng vẽ.");
    }

    const { cleanedScene, extractedFiles } = stripDataUrlsFromScene(
      parsed.scene_json
    );

    if (extractedFiles.length > 0) {
      await Promise.all(
        extractedFiles.map(async (item) => {
          const blob = dataUrlToBlob(item.dataURL);
          if (blob) {
            await putSnapshotBlob(item.fileId, blob, item.mimeType).catch(
              () => false
            );
          }
        })
      );
    }

    const updated: CanvasBoard = {
      ...target,
      ...(parsed.title !== undefined ? { title: parsed.title } : {}),
      scene_json: cleanedScene as unknown as CanvasSceneJson,
      updated_at: new Date().toISOString(),
    };

    await saveDemoDataset({
      ...dataset,
      canvasBoards: dataset.canvasBoards.map((b) =>
        b.id === canvasId ? updated : b
      ),
    });

    return { canvas: updated, syncState: "demo" };
  }

  async deleteCanvasBoard(id: string): Promise<void> {
    const dataset = await loadDemoDataset();
    await saveDemoDataset({
      ...dataset,
      canvasBoards: dataset.canvasBoards.filter((b) => b.id !== id),
    });
  }

  async flushOfflineSyncQueue(): Promise<{ syncedCount: number }> {
    return { syncedCount: 0 };
  }

  async createClarifyItem(input: CreateClarifyInput): Promise<ClarifyItem> {
    const parsed = createClarifyItemSchema.parse(input);
    const dataset = await loadDemoDataset();

    const courseExists = dataset.courses.some((c) => c.id === parsed.course_id);
    if (!courseExists) {
      throw new Error("Không tìm thấy môn học.");
    }

    const created: ClarifyItem = {
      id: generateUuid(),
      user_id: DEMO_USER_ID,
      course_id: parsed.course_id,
      chapter_id: parsed.chapter_id ?? null,
      document_id: parsed.document_id ?? null,
      page_number: parsed.page_number ?? null,
      snapshot_drive_file_id: parsed.snapshot_drive_file_id ?? null,
      title: parsed.title,
      detail_markdown: parsed.detail_markdown ?? null,
      priority: parsed.priority ?? "normal",
      status: "open",
      resolution_note: null,
      created_at: new Date().toISOString(),
      resolved_at: null,
    };

    await saveDemoDataset({
      ...dataset,
      clarifyItems: [created, ...dataset.clarifyItems],
    });

    await this.ensureTomorrowPrepChecklists();

    return created;
  }

  // ==========================================================================
  // Phase 4: Ebbinghaus Spaced Repetition & Clarify Issue Tracker
  // ==========================================================================

  async listClarifyItems(
    filters?: ClarifyFilters
  ): Promise<ClarifyItemListEntry[]> {
    const dataset = await loadDemoDataset();
    return buildClarifyItemListEntries({
      clarifyItems: dataset.clarifyItems,
      courses: dataset.courses,
      chapters: dataset.chapters,
      documents: dataset.documents,
      filters,
    });
  }

  async updateClarifyItem(
    id: string,
    patch: UpdateClarifyInput
  ): Promise<ClarifyItem> {
    const parsed = updateClarifyItemSchema.parse(patch);
    const dataset = await loadDemoDataset();
    const target = dataset.clarifyItems.find((item) => item.id === id);
    if (!target) {
      throw new Error("Không tìm thấy mục Kiến thức cần làm rõ.");
    }

    let resolvedAt = target.resolved_at;
    if (parsed.status !== undefined) {
      if (parsed.status === "resolved") {
        resolvedAt =
          target.status === "resolved" && target.resolved_at
            ? target.resolved_at
            : new Date().toISOString();
      } else {
        resolvedAt = null;
      }
    }

    const normalizedChapterId =
      parsed.chapter_id !== undefined ? parsed.chapter_id || null : undefined;
    const normalizedDocumentId =
      parsed.document_id !== undefined ? parsed.document_id || null : undefined;

    const updated: ClarifyItem = {
      ...target,
      ...(parsed.title !== undefined ? { title: parsed.title } : {}),
      ...(parsed.detail_markdown !== undefined
        ? { detail_markdown: parsed.detail_markdown }
        : {}),
      ...(parsed.priority !== undefined ? { priority: parsed.priority } : {}),
      ...(parsed.status !== undefined ? { status: parsed.status } : {}),
      ...(parsed.resolution_note !== undefined
        ? { resolution_note: parsed.resolution_note }
        : {}),
      ...(normalizedChapterId !== undefined
        ? { chapter_id: normalizedChapterId }
        : {}),
      ...(normalizedDocumentId !== undefined
        ? { document_id: normalizedDocumentId }
        : {}),
      ...(parsed.page_number !== undefined
        ? { page_number: parsed.page_number }
        : {}),
      resolved_at: resolvedAt,
    };

    await saveDemoDataset({
      ...dataset,
      clarifyItems: dataset.clarifyItems.map((item) =>
        item.id === id ? updated : item
      ),
    });

    await this.ensureTomorrowPrepChecklists();

    return updated;
  }

  async deleteClarifyItem(id: string): Promise<void> {
    const dataset = await loadDemoDataset();
    await saveDemoDataset({
      ...dataset,
      clarifyItems: dataset.clarifyItems.filter((item) => item.id !== id),
    });

    await this.ensureTomorrowPrepChecklists();
  }

  async appendClarifyResolutionToChapterNote(
    clarifyItemId: string
  ): Promise<{ note: Note; clarifyItem: ClarifyItem }> {
    const dataset = await loadDemoDataset();
    const clarifyItem = dataset.clarifyItems.find(
      (item) => item.id === clarifyItemId
    );
    if (!clarifyItem) {
      throw new Error("Không tìm thấy mục Kiến thức cần làm rõ.");
    }
    if (!clarifyItem.chapter_id) {
      throw new Error(
        "Mục này chưa gắn với chương học nào nên không thể chuyển vào ghi chú chương."
      );
    }

    const chapterNotes = dataset.notes
      .filter(
        (n) =>
          n.course_id === clarifyItem.course_id &&
          n.chapter_id === clarifyItem.chapter_id
      )
      .slice()
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

    let primaryNote = chapterNotes[0] ?? null;
    if (!primaryNote) {
      const chapter = dataset.chapters.find(
        (ch) => ch.id === clarifyItem.chapter_id
      );
      primaryNote = await this.createNote({
        course_id: clarifyItem.course_id,
        chapter_id: clarifyItem.chapter_id,
        title: `Ghi chú: ${chapter?.title ?? "Chương học"}`,
        content_json: { type: "doc", content: [{ type: "paragraph" }] },
        content_text: "",
      });
    }

    const callout = buildClarifyResolutionCalloutNode(clarifyItem);
    const nextBody = appendCalloutToTipTapNote(
      primaryNote.content_json,
      primaryNote.content_text,
      callout
    );

    const saved = await this.saveNote(primaryNote.id, {
      content_json: nextBody.content_json,
      content_text: nextBody.content_text,
    });

    return { note: saved.note, clarifyItem };
  }

  async listReviewSchedules(courseId?: string): Promise<ReviewSchedule[]> {
    const dataset = await loadDemoDataset();
    const filtered = courseId
      ? dataset.reviewSchedules.filter((rs) => rs.course_id === courseId)
      : dataset.reviewSchedules;
    return sortReviewSchedules(filtered);
  }

  async activateChapterEbbinghaus(
    courseId: string,
    chapterId: string
  ): Promise<ReviewSchedule> {
    const dataset = await loadDemoDataset();
    const chapter = dataset.chapters.find(
      (ch) => ch.id === chapterId && ch.course_id === courseId
    );
    if (!chapter) {
      throw new Error("Không tìm thấy chương học trong môn này.");
    }

    const tomorrowDate = getVnDateString(1);
    const existing = dataset.reviewSchedules.find(
      (rs) => rs.chapter_id === chapterId
    );

    const nextSchedule: ReviewSchedule = existing
      ? {
          ...existing,
          course_id: courseId,
          stage_index: 0,
          next_review_date: tomorrowDate,
          is_mastered: false,
        }
      : {
          id: generateUuid(),
          user_id: DEMO_USER_ID,
          course_id: courseId,
          chapter_id: chapterId,
          stage_index: 0,
          next_review_date: tomorrowDate,
          last_reviewed_at: null,
          is_mastered: false,
        };

    const nextSchedules = existing
      ? dataset.reviewSchedules.map((rs) =>
          rs.chapter_id === chapterId ? nextSchedule : rs
        )
      : [...dataset.reviewSchedules, nextSchedule];

    await saveDemoDataset({
      ...dataset,
      reviewSchedules: nextSchedules,
    });

    return nextSchedule;
  }

  async submitReviewRating(
    reviewId: string,
    rating: ReviewRating
  ): Promise<ReviewSchedule> {
    const parsedRating = reviewRatingSchema.parse(rating);
    const dataset = await loadDemoDataset();
    const target = dataset.reviewSchedules.find((rs) => rs.id === reviewId);
    if (!target) {
      throw new Error("Không tìm thấy lịch ôn tập.");
    }

    const calc = calculateNextReview(target.stage_index, parsedRating);
    const updated: ReviewSchedule = {
      ...target,
      stage_index: calc.stageIndex,
      next_review_date: calc.nextReviewDate,
      last_reviewed_at: new Date().toISOString(),
      is_mastered: calc.isMastered,
    };

    await saveDemoDataset({
      ...dataset,
      reviewSchedules: dataset.reviewSchedules.map((rs) =>
        rs.id === reviewId ? updated : rs
      ),
    });

    return updated;
  }

  async scheduleWeakChaptersForTomorrow(
    courseId: string,
    chapterIds: string[]
  ): Promise<ReviewSchedule[]> {
    const uniqueIds = Array.from(
      new Set(chapterIds.map((id) => id.trim()).filter(Boolean))
    );
    if (uniqueIds.length === 0) return [];

    const dataset = await loadDemoDataset();
    const tomorrowDate = getVnDateString(1);
    const nextSchedules = dataset.reviewSchedules.slice();
    const results: ReviewSchedule[] = [];

    for (const chapterId of uniqueIds) {
      const chapterExists = dataset.chapters.some(
        (ch) => ch.id === chapterId && ch.course_id === courseId
      );
      if (!chapterExists) continue;

      const idx = nextSchedules.findIndex((rs) => rs.chapter_id === chapterId);
      if (idx >= 0) {
        const updated: ReviewSchedule = {
          ...nextSchedules[idx],
          course_id: courseId,
          stage_index: 0,
          next_review_date: tomorrowDate,
          is_mastered: false,
        };
        nextSchedules[idx] = updated;
        results.push(updated);
      } else {
        const created: ReviewSchedule = {
          id: generateUuid(),
          user_id: DEMO_USER_ID,
          course_id: courseId,
          chapter_id: chapterId,
          stage_index: 0,
          next_review_date: tomorrowDate,
          last_reviewed_at: null,
          is_mastered: false,
        };
        nextSchedules.push(created);
        results.push(created);
      }
    }

    await saveDemoDataset({
      ...dataset,
      reviewSchedules: nextSchedules,
    });

    return results;
  }

  async listChapterQuestions(
    chapterId: string,
    limit = 5
  ): Promise<Question[]> {
    const dataset = await loadDemoDataset();
    return selectChapterQuestions(dataset.questions, chapterId, limit);
  }

  // ==========================================================================
  // Phase 5: Study Guides, Question Bank & Exam History
  // ==========================================================================

  async listStudyGuides(courseId?: string): Promise<StudyGuide[]> {
    const dataset = await loadDemoDataset();
    const filtered = courseId
      ? dataset.studyGuides.filter((sg) => sg.course_id === courseId)
      : dataset.studyGuides;
    return sortStudyGuides(filtered);
  }

  async createStudyGuide(input: CreateStudyGuideInput): Promise<StudyGuide> {
    const parsed = createStudyGuideSchema.parse(input);
    const dataset = await loadDemoDataset();

    if (!dataset.courses.some((c) => c.id === parsed.course_id)) {
      throw new Error("Môn học không tồn tại.");
    }

    const chapterId = parsed.chapter_id || null;
    if (
      chapterId &&
      !dataset.chapters.some(
        (ch) => ch.id === chapterId && ch.course_id === parsed.course_id
      )
    ) {
      throw new Error("Chương học không thuộc môn học này.");
    }

    const nowIso = new Date().toISOString();
    const created: StudyGuide = {
      id: generateUuid(),
      user_id: DEMO_USER_ID,
      course_id: parsed.course_id,
      chapter_id: chapterId,
      title: parsed.title,
      outline_json: normalizeStudyGuideTopics(parsed.outline_json),
      source: parsed.source ?? "manual",
      updated_at: nowIso,
      created_at: nowIso,
    };

    await saveDemoDataset({
      ...dataset,
      studyGuides: [created, ...dataset.studyGuides],
    });

    return created;
  }

  async updateStudyGuide(
    id: string,
    patch: UpdateStudyGuideInput
  ): Promise<StudyGuide> {
    const parsed = updateStudyGuideSchema.parse(patch);
    const dataset = await loadDemoDataset();
    const target = dataset.studyGuides.find((sg) => sg.id === id);
    if (!target) {
      throw new Error("Không tìm thấy đề cương ôn luyện.");
    }

    const nextChapterId =
      parsed.chapter_id !== undefined
        ? parsed.chapter_id || null
        : target.chapter_id;

    if (
      nextChapterId &&
      !dataset.chapters.some(
        (ch) => ch.id === nextChapterId && ch.course_id === target.course_id
      )
    ) {
      throw new Error("Chương học không thuộc môn học này.");
    }

    const updated: StudyGuide = {
      ...target,
      chapter_id: nextChapterId,
      ...(parsed.title !== undefined ? { title: parsed.title } : {}),
      ...(parsed.outline_json !== undefined
        ? { outline_json: normalizeStudyGuideTopics(parsed.outline_json) }
        : {}),
      ...(parsed.source !== undefined ? { source: parsed.source } : {}),
      updated_at: new Date().toISOString(),
    };

    await saveDemoDataset({
      ...dataset,
      studyGuides: dataset.studyGuides.map((sg) => (sg.id === id ? updated : sg)),
    });

    return updated;
  }

  async deleteStudyGuide(id: string): Promise<void> {
    const dataset = await loadDemoDataset();
    await saveDemoDataset({
      ...dataset,
      studyGuides: dataset.studyGuides.filter((sg) => sg.id !== id),
    });
  }

  async listQuestions(filters?: QuestionFilters): Promise<Question[]> {
    const dataset = await loadDemoDataset();
    return filterQuestionsList(dataset.questions, filters);
  }

  async createQuestion(input: CreateQuestionInput): Promise<Question> {
    const [created] = await this.createQuestionsBatch([input]);
    return created;
  }

  async createQuestionsBatch(
    inputs: CreateQuestionInput[]
  ): Promise<Question[]> {
    if (inputs.length === 0) return [];

    const dataset = await loadDemoDataset();
    const courseSet = new Set(dataset.courses.map((c) => c.id));
    const chapterById = new Map(dataset.chapters.map((ch) => [ch.id, ch]));
    const baseTime = Date.now();

    const createdList: Question[] = inputs.map((raw, idx) => {
      const parsed = createQuestionSchema.parse(raw);
      if (!courseSet.has(parsed.course_id)) {
        throw new Error("Môn học không tồn tại.");
      }

      const chapterId = parsed.chapter_id || null;
      if (chapterId) {
        const chapter = chapterById.get(chapterId);
        if (!chapter || chapter.course_id !== parsed.course_id) {
          throw new Error("Chương học không thuộc môn học này.");
        }
      }

      return {
        id: generateUuid(),
        user_id: DEMO_USER_ID,
        course_id: parsed.course_id,
        chapter_id: chapterId,
        question_type: parsed.question_type,
        difficulty: parsed.difficulty ?? "medium",
        prompt_md: parsed.prompt_md,
        options: parsed.options,
        correct_option_ids: parsed.correct_option_ids,
        explanation_md: parsed.explanation_md || null,
        source_page: parsed.source_page || null,
        wrong_count: 0,
        consecutive_correct: 0,
        created_at: new Date(baseTime + idx).toISOString(),
      };
    });

    await saveDemoDataset({
      ...dataset,
      questions: [...createdList, ...dataset.questions],
    });

    return createdList;
  }

  async updateQuestion(
    id: string,
    patch: UpdateQuestionInput
  ): Promise<Question> {
    const parsed = updateQuestionSchema.parse(patch);
    const dataset = await loadDemoDataset();
    const target = dataset.questions.find((q) => q.id === id);
    if (!target) {
      throw new Error("Không tìm thấy câu hỏi.");
    }

    const nextChapterId =
      parsed.chapter_id !== undefined
        ? parsed.chapter_id || null
        : target.chapter_id;

    if (
      nextChapterId &&
      !dataset.chapters.some(
        (ch) => ch.id === nextChapterId && ch.course_id === target.course_id
      )
    ) {
      throw new Error("Chương học không thuộc môn học này.");
    }

    const updated: Question = {
      ...target,
      chapter_id: nextChapterId,
      ...(parsed.question_type !== undefined
        ? { question_type: parsed.question_type }
        : {}),
      ...(parsed.difficulty !== undefined
        ? { difficulty: parsed.difficulty }
        : {}),
      ...(parsed.prompt_md !== undefined ? { prompt_md: parsed.prompt_md } : {}),
      ...(parsed.options !== undefined ? { options: parsed.options } : {}),
      ...(parsed.correct_option_ids !== undefined
        ? { correct_option_ids: parsed.correct_option_ids }
        : {}),
      ...(parsed.explanation_md !== undefined
        ? { explanation_md: parsed.explanation_md || null }
        : {}),
      ...(parsed.source_page !== undefined
        ? { source_page: parsed.source_page || null }
        : {}),
      ...(parsed.wrong_count !== undefined
        ? { wrong_count: parsed.wrong_count }
        : {}),
      ...(parsed.consecutive_correct !== undefined
        ? { consecutive_correct: parsed.consecutive_correct }
        : {}),
    };

    validateMergedQuestionConsistency(updated);

    await saveDemoDataset({
      ...dataset,
      questions: dataset.questions.map((q) => (q.id === id ? updated : q)),
    });

    return updated;
  }

  async deleteQuestion(id: string): Promise<void> {
    const dataset = await loadDemoDataset();
    await saveDemoDataset({
      ...dataset,
      questions: dataset.questions.filter((q) => q.id !== id),
    });
  }

  async listExamSessions(courseId?: string): Promise<ExamSession[]> {
    const dataset = await loadDemoDataset();
    const filtered = courseId
      ? dataset.examSessions.filter((es) => es.course_id === courseId)
      : dataset.examSessions;
    return sortExamSessions(filtered);
  }

  // ==========================================================================
  // Phase 6: Exam Simulator Engine & Grading
  // ==========================================================================

  async createExamSession(input: CreateExamSessionInput): Promise<ExamSession> {
    const parsed = createExamSessionSchema.parse(input);
    const dataset = await loadDemoDataset();

    const course = dataset.courses.find((c) => c.id === parsed.course_id);
    if (!course) {
      throw new Error("Môn học không tồn tại.");
    }

    const chapterIds = Array.from(new Set(parsed.chapter_ids ?? []));
    const { selectedQuestions, questionOrder, initialAnswers } =
      selectExamQuestions(dataset.questions, {
        courseId: parsed.course_id,
        chapterIds,
        mistakesOnly: parsed.mistakes_only,
        count: parsed.count,
        difficulty: parsed.difficulty ?? "all",
        shuffleQuestions: parsed.shuffle_questions ?? true,
        shuffleOptions: parsed.shuffle_options ?? false,
      });

    if (selectedQuestions.length === 0) {
      throw new Error("Không có câu hỏi phù hợp để tạo đề thi.");
    }

    const now = new Date();
    const startedAtIso = now.toISOString();
    const durationMinutes =
      parsed.duration_minutes !== undefined ? parsed.duration_minutes : null;
    const expiresAtIso =
      parsed.mode === "exam" && durationMinutes !== null && durationMinutes > 0
        ? new Date(now.getTime() + durationMinutes * 60_000).toISOString()
        : null;

    const title =
      parsed.title && parsed.title.length > 0
        ? parsed.title
        : `${parsed.mode === "exam" ? "Thi thử" : "Ôn luyện"} - ${course.name}`;

    const session: ExamSession = {
      id: generateUuid(),
      user_id: DEMO_USER_ID,
      course_id: parsed.course_id,
      title,
      mode: parsed.mode,
      chapter_ids: chapterIds,
      duration_minutes: durationMinutes,
      started_at: startedAtIso,
      expires_at: expiresAtIso,
      submitted_at: null,
      tab_switch_count: 0,
      total_questions: selectedQuestions.length,
      correct_count: 0,
      score_10: null,
      question_order: questionOrder,
      chapter_breakdown: {},
      answers_json: initialAnswers,
    };

    await saveDemoDataset({
      ...dataset,
      examSessions: [session, ...dataset.examSessions],
    });

    return session;
  }

  async getExamSession(sessionId: string): Promise<ExamSessionDetail | null> {
    const dataset = await loadDemoDataset();
    const session = dataset.examSessions.find((es) => es.id === sessionId);
    if (!session) return null;

    const course = dataset.courses.find((c) => c.id === session.course_id);
    if (!course) return null;

    const chapters = dataset.chapters
      .filter((ch) => ch.course_id === session.course_id)
      .slice()
      .sort((a, b) => a.order_index - b.order_index);

    const courseQuestions = dataset.questions.filter(
      (q) => q.course_id === session.course_id
    );
    const questions = orderQuestionsBySession(courseQuestions, session);

    return {
      session,
      course,
      chapters,
      questions,
    };
  }

  async saveExamProgress(
    sessionId: string,
    patch: SaveExamProgressInput
  ): Promise<ExamSession> {
    const parsed = saveExamProgressSchema.parse(patch);
    const dataset = await loadDemoDataset();
    const target = dataset.examSessions.find((es) => es.id === sessionId);
    if (!target) {
      throw new Error("Không tìm thấy phiên thi.");
    }

    if (target.submitted_at !== null) {
      return target;
    }

    const updated: ExamSession = {
      ...target,
      ...(parsed.answers_json !== undefined
        ? { answers_json: parsed.answers_json }
        : {}),
      ...(parsed.tab_switch_count !== undefined
        ? { tab_switch_count: parsed.tab_switch_count }
        : {}),
    };

    await saveDemoDataset({
      ...dataset,
      examSessions: dataset.examSessions.map((es) =>
        es.id === sessionId ? updated : es
      ),
    });

    return updated;
  }

  async submitExamSession(
    sessionId: string,
    finalAnswers: ExamAnswerRecord[],
    tabSwitchCount?: number
  ): Promise<ExamSessionDetail> {
    const parsedAnswers = examAnswerRecordSchema.array().parse(finalAnswers);
    const dataset = await loadDemoDataset();
    const target = dataset.examSessions.find((es) => es.id === sessionId);
    if (!target) {
      throw new Error("Không tìm thấy phiên thi.");
    }

    const detail = await this.getExamSession(sessionId);
    if (!detail) {
      throw new Error("Không tìm thấy thông tin môn học của phiên thi.");
    }

    if (detail.session.submitted_at !== null) {
      return detail;
    }

    const graded = gradeExamSession(detail.questions, parsedAnswers);
    const submittedAtIso = new Date().toISOString();

    const updatedSession: ExamSession = {
      ...detail.session,
      submitted_at: submittedAtIso,
      score_10: graded.score10,
      correct_count: graded.correctCount,
      total_questions: graded.totalQuestions,
      chapter_breakdown: graded.chapterBreakdown,
      answers_json: graded.gradedAnswers,
      tab_switch_count:
        tabSwitchCount !== undefined
          ? Math.max(0, Math.trunc(tabSwitchCount))
          : detail.session.tab_switch_count,
    };

    const masteryMap = new Map(
      graded.questionMasteryUpdates.map((u) => [u.questionId, u])
    );

    const updatedAllQuestions = dataset.questions.map((q) => {
      const update = masteryMap.get(q.id);
      if (!update) return q;
      return {
        ...q,
        wrong_count: update.wrong_count,
        consecutive_correct: update.consecutive_correct,
      };
    });

    await saveDemoDataset({
      ...dataset,
      examSessions: dataset.examSessions.map((es) =>
        es.id === sessionId ? updatedSession : es
      ),
      questions: updatedAllQuestions,
    });

    const updatedSessionQuestions = detail.questions.map((q) => {
      const update = masteryMap.get(q.id);
      if (!update) return q;
      return {
        ...q,
        wrong_count: update.wrong_count,
        consecutive_correct: update.consecutive_correct,
      };
    });

    return {
      session: updatedSession,
      course: detail.course,
      chapters: detail.chapters,
      questions: updatedSessionQuestions,
    };
  }

  // ==========================================================================
  // StudyOS v1.1 Nursing Edition: Global Search, Milestones & Catch-Up Spread
  // ==========================================================================

  async searchAll(query: string): Promise<GlobalSearchResult> {
    const dataset = await loadDemoDataset();
    return buildGlobalSearchResult({
      query,
      courses: dataset.courses,
      documents: dataset.documents,
      notes: dataset.notes,
      pdfAnnotations: dataset.pdfAnnotations,
      clarifyItems: dataset.clarifyItems,
      studyGuides: dataset.studyGuides,
      questions: dataset.questions,
    });
  }

  async listMilestones(courseId?: string): Promise<CourseMilestone[]> {
    const dataset = await loadDemoDataset();
    const filtered = courseId
      ? dataset.courseMilestones.filter((m) => m.course_id === courseId)
      : dataset.courseMilestones;
    return sortCourseMilestones(filtered);
  }

  async createMilestone(input: CreateMilestoneInput): Promise<CourseMilestone> {
    const parsed = createMilestoneSchema.parse(input);
    const dataset = await loadDemoDataset();
    if (!dataset.courses.some((c) => c.id === parsed.course_id)) {
      throw new Error("Môn học không tồn tại.");
    }

    const created: CourseMilestone = {
      id: generateUuid(),
      user_id: DEMO_USER_ID,
      course_id: parsed.course_id,
      title: parsed.title,
      milestone_type: parsed.milestone_type,
      due_at: new Date(parsed.due_at).toISOString(),
      location: parsed.location ?? null,
      note: parsed.note ?? null,
      is_done: parsed.is_done ?? false,
      created_at: new Date().toISOString(),
    };

    await saveDemoDataset({
      ...dataset,
      courseMilestones: [...dataset.courseMilestones, created],
    });

    await this.ensureTomorrowPrepChecklists();

    return created;
  }

  async updateMilestone(
    id: string,
    patch: UpdateMilestoneInput
  ): Promise<CourseMilestone> {
    const parsed = updateMilestoneSchema.parse(patch);
    const dataset = await loadDemoDataset();
    const target = dataset.courseMilestones.find((m) => m.id === id);
    if (!target) {
      throw new Error("Không tìm thấy cột mốc học tập.");
    }

    if (
      parsed.course_id !== undefined &&
      !dataset.courses.some((c) => c.id === parsed.course_id)
    ) {
      throw new Error("Môn học không tồn tại.");
    }

    const updated: CourseMilestone = {
      ...target,
      ...(parsed.course_id !== undefined ? { course_id: parsed.course_id } : {}),
      ...(parsed.title !== undefined ? { title: parsed.title } : {}),
      ...(parsed.milestone_type !== undefined
        ? { milestone_type: parsed.milestone_type }
        : {}),
      ...(parsed.due_at !== undefined
        ? { due_at: new Date(parsed.due_at).toISOString() }
        : {}),
      ...(parsed.location !== undefined ? { location: parsed.location } : {}),
      ...(parsed.note !== undefined ? { note: parsed.note } : {}),
      ...(parsed.is_done !== undefined ? { is_done: parsed.is_done } : {}),
    };

    await saveDemoDataset({
      ...dataset,
      courseMilestones: dataset.courseMilestones.map((m) =>
        m.id === id ? updated : m
      ),
    });

    await this.ensureTomorrowPrepChecklists();

    return updated;
  }

  async deleteMilestone(id: string): Promise<void> {
    const dataset = await loadDemoDataset();
    await saveDemoDataset({
      ...dataset,
      courseMilestones: dataset.courseMilestones.filter((m) => m.id !== id),
    });

    await this.ensureTomorrowPrepChecklists();
  }

  async spreadOverdueReviews(spreadDays = 3): Promise<ReviewSchedule[]> {
    const dataset = await loadDemoDataset();
    const todayVnDate = getVnDateString(0);
    const overdue = dataset.reviewSchedules.filter(
      (rs) => !rs.is_mastered && rs.next_review_date < todayVnDate
    );
    if (overdue.length === 0) return [];

    const updates = calculateCatchUpSpread(overdue, todayVnDate, spreadDays);
    const updateMap = new Map(updates.map((u) => [u.id, u.next_review_date]));

    const nextSchedules = dataset.reviewSchedules.map((rs) => {
      const nextDate = updateMap.get(rs.id);
      if (!nextDate) return rs;
      return {
        ...rs,
        next_review_date: nextDate,
      };
    });

    await saveDemoDataset({
      ...dataset,
      reviewSchedules: nextSchedules,
    });

    return sortReviewSchedules(
      nextSchedules.filter((rs) => updateMap.has(rs.id))
    );
  }

  // ==========================================================================
  // Study Timer / Pomodoro & Daily Course Goals
  // ==========================================================================

  async listStudySessions(fromDate: string, toDate: string): Promise<StudySession[]> {
    const dataset = await loadDemoDataset();
    return (dataset.studySessions ?? [])
      .filter((s) => s.study_date >= fromDate && s.study_date <= toDate)
      .slice()
      .sort((a, b) => b.ended_at.localeCompare(a.ended_at));
  }

  async createStudySession(input: CreateStudySessionInput): Promise<StudySession> {
    const dataset = await loadDemoDataset();
    const nowIso = new Date().toISOString();
    const created: StudySession = {
      id: generateUuid(),
      user_id: DEMO_USER_ID,
      course_id: input.course_id,
      mode: input.mode,
      phase: input.phase,
      planned_seconds: Math.max(0, Math.round(input.planned_seconds)),
      actual_seconds: Math.max(0, Math.round(input.actual_seconds)),
      started_at: input.started_at,
      ended_at: input.ended_at,
      study_date: input.study_date,
      completed: Boolean(input.completed),
      created_at: nowIso,
    };

    await saveDemoDataset({
      ...dataset,
      studySessions: [created, ...(dataset.studySessions ?? [])],
    });
    return created;
  }

  async listStudyGoals(dateStr: string): Promise<StudyGoal[]> {
    const dataset = await loadDemoDataset();
    return (dataset.studyGoals ?? [])
      .filter((g) => g.repeat_daily || g.target_date === dateStr)
      .slice()
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }

  async upsertStudyGoal(input: UpsertStudyGoalInput): Promise<StudyGoal> {
    const dataset = await loadDemoDataset();
    const existingList = dataset.studyGoals ?? [];
    const nowIso = new Date().toISOString();

    const matched = input.id
      ? existingList.find((g) => g.id === input.id)
      : existingList.find(
          (g) =>
            g.course_id === input.course_id &&
            ((input.repeat_daily && g.repeat_daily) || g.target_date === input.target_date)
        );

    const clampedMinutes = Math.max(5, Math.min(1440, Math.round(input.target_minutes)));

    if (matched) {
      const updated: StudyGoal = {
        ...matched,
        course_id: input.course_id,
        target_date: input.target_date,
        repeat_daily: input.repeat_daily,
        target_minutes: clampedMinutes,
        updated_at: nowIso,
      };
      await saveDemoDataset({
        ...dataset,
        studyGoals: existingList.map((g) => (g.id === matched.id ? updated : g)),
      });
      return updated;
    }

    const created: StudyGoal = {
      id: generateUuid(),
      user_id: DEMO_USER_ID,
      course_id: input.course_id,
      target_date: input.target_date,
      repeat_daily: input.repeat_daily,
      target_minutes: clampedMinutes,
      created_at: nowIso,
      updated_at: nowIso,
    };
    await saveDemoDataset({
      ...dataset,
      studyGoals: [created, ...existingList],
    });
    return created;
  }

  async deleteStudyGoal(id: string): Promise<void> {
    const dataset = await loadDemoDataset();
    await saveDemoDataset({
      ...dataset,
      studyGoals: (dataset.studyGoals ?? []).filter((g) => g.id !== id),
    });
  }
}

export function createDemoRepository(): DemoRepository {
  return new DemoRepository();
}
