import { dataUrlToBlob, stripDataUrlsFromScene } from "@/lib/canvas-utils";
import {
  getPendingSyncItems,
  putSnapshotBlob,
  queuePendingSync,
  removePendingSyncItem,
} from "@/lib/db/dexie";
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
import {
  DEFAULT_REMINDER_OFFSETS_MINUTES,
  normalizeReminderOffsets,
} from "@/lib/push-reminders";
import {
  createSupabaseBrowserClient,
  isSupabaseConfigured,
  setDemoCookieClient,
} from "@/lib/supabase/client";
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
  PrepChecklistItem,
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
  UserSettings,
} from "@/types/database";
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

const LEGACY_SAFE_SETTINGS_SELECT =
  "user_id, display_name, student_id, major, school, academic_year, bio, avatar_emoji, profile_completed, theme, ai_model, encrypted_gemini_key, encrypted_google_refresh_token, google_drive_folder_id, push_enabled, prep_reminder_time, updated_at";

const SAFE_SETTINGS_SELECT =
  `${LEGACY_SAFE_SETTINGS_SELECT}, class_reminder_enabled, class_reminder_offsets_minutes, exam_reminder_enabled, exam_reminder_offsets_minutes`;

function isMissingReminderColumnsError(
  err: { message?: string } | null | undefined
): boolean {
  const msg = err?.message?.toLowerCase() ?? "";
  return (
    msg.includes("class_reminder_") ||
    msg.includes("exam_reminder_") ||
    msg.includes("schema cache")
  );
}

function isNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return true;
  }
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : typeof err === "object" && err !== null && "message" in err
          ? String((err as { message: unknown }).message)
          : "";
  const lower = message.toLowerCase();
  return (
    err instanceof TypeError ||
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("network request failed") ||
    lower.includes("fetch failed") ||
    lower.includes("load failed") ||
    lower.includes("err_internet_disconnected")
  );
}

export class SupabaseRepository implements StudyOSRepository {
  readonly mode = "supabase" as const;
  private noteMetaCache = new Map<string, Note>();
  private canvasMetaCache = new Map<string, CanvasBoard>();
  private workspaceLoadPromises = new Map<
    string,
    Promise<ChapterWorkspaceData | null>
  >();

  private getClient() {
    if (!isSupabaseConfigured()) {
      throw new Error("Supabase is not configured.");
    }
    return createSupabaseBrowserClient();
  }

  private async requireUser(): Promise<SessionUser> {
    const user = await this.getCurrentSessionUser();
    if (!user) {
      throw new Error("Not authenticated.");
    }
    return user;
  }

  async getCurrentSessionUser(): Promise<SessionUser | null> {
    const supabase = this.getClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return null;
    }

    const metadataName =
      (user.user_metadata?.full_name as string | undefined) ??
      (user.user_metadata?.name as string | undefined) ??
      null;

    return {
      id: user.id,
      email: user.email ?? null,
      displayName: metadataName,
      isDemo: false,
    };
  }

  async getUserSettings(): Promise<SafeUserSettings | null> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return null;

    let { data, error } = await supabase
      .from("user_settings")
      .select(SAFE_SETTINGS_SELECT)
      .eq("user_id", user.id)
      .maybeSingle();

    if (error && isMissingReminderColumnsError(error)) {
      const legacy = await supabase
        .from("user_settings")
        .select(LEGACY_SAFE_SETTINGS_SELECT)
        .eq("user_id", user.id)
        .maybeSingle();
      data = legacy.data as typeof data;
      error = legacy.error;
    }

    if (error) {
      throw new Error(`Failed to load user_settings: ${error.message}`);
    }

    if (!data) {
      const defaults: UserSettings = {
        user_id: user.id,
        display_name: user.displayName,
        student_id: null,
        major: null,
        school: null,
        academic_year: null,
        bio: null,
        avatar_emoji: "🎓",
        profile_completed: false,
        theme: "system",
        ai_model: "gemini-2.5-flash",
        encrypted_gemini_key: null,
        encrypted_google_refresh_token: null,
        google_drive_folder_id: null,
        push_enabled: false,
        prep_reminder_time: "18:00:00",
        class_reminder_enabled: true,
        class_reminder_offsets_minutes: [...DEFAULT_REMINDER_OFFSETS_MINUTES],
        exam_reminder_enabled: true,
        exam_reminder_offsets_minutes: [...DEFAULT_REMINDER_OFFSETS_MINUTES],
        updated_at: new Date().toISOString(),
      };
      return toSafeUserSettings(defaults);
    }

    return toSafeUserSettings(data as UserSettings);
  }

  async updateUserSettings(
    patch: UpdateUserSettingsInput
  ): Promise<SafeUserSettings> {
    const parsed = updateUserSettingsSchema.parse(patch);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const payload: Record<string, unknown> = {
      user_id: user.id,
      updated_at: new Date().toISOString(),
    };
    if (parsed.display_name !== undefined) payload.display_name = parsed.display_name;
    if (parsed.student_id !== undefined) payload.student_id = parsed.student_id;
    if (parsed.major !== undefined) payload.major = parsed.major;
    if (parsed.school !== undefined) payload.school = parsed.school;
    if (parsed.academic_year !== undefined) payload.academic_year = parsed.academic_year;
    if (parsed.bio !== undefined) payload.bio = parsed.bio;
    if (parsed.avatar_emoji !== undefined) payload.avatar_emoji = parsed.avatar_emoji;
    if (parsed.profile_completed !== undefined) {
      payload.profile_completed = parsed.profile_completed;
    }
    if (parsed.theme !== undefined) payload.theme = parsed.theme;
    if (parsed.ai_model !== undefined) payload.ai_model = parsed.ai_model;
    if (parsed.push_enabled !== undefined) payload.push_enabled = parsed.push_enabled;
    if (parsed.prep_reminder_time !== undefined) {
      payload.prep_reminder_time = parsed.prep_reminder_time;
    }
    if (parsed.class_reminder_enabled !== undefined) {
      payload.class_reminder_enabled = parsed.class_reminder_enabled;
    }
    if (parsed.class_reminder_offsets_minutes !== undefined) {
      payload.class_reminder_offsets_minutes = normalizeReminderOffsets(
        parsed.class_reminder_offsets_minutes
      );
    }
    if (parsed.exam_reminder_enabled !== undefined) {
      payload.exam_reminder_enabled = parsed.exam_reminder_enabled;
    }
    if (parsed.exam_reminder_offsets_minutes !== undefined) {
      payload.exam_reminder_offsets_minutes = normalizeReminderOffsets(
        parsed.exam_reminder_offsets_minutes
      );
    }

    let { data, error } = await supabase
      .from("user_settings")
      .upsert(payload, { onConflict: "user_id" })
      .select(SAFE_SETTINGS_SELECT)
      .single();

    if (error && isMissingReminderColumnsError(error)) {
      const legacyPayload = { ...payload };
      delete legacyPayload.class_reminder_enabled;
      delete legacyPayload.class_reminder_offsets_minutes;
      delete legacyPayload.exam_reminder_enabled;
      delete legacyPayload.exam_reminder_offsets_minutes;

      const legacy = await supabase
        .from("user_settings")
        .upsert(legacyPayload, { onConflict: "user_id" })
        .select(LEGACY_SAFE_SETTINGS_SELECT)
        .single();
      data = legacy.data as typeof data;
      error = legacy.error;
    }

    if (error) {
      throw new Error(`Failed to update user_settings: ${error.message}`);
    }

    return toSafeUserSettings(data as UserSettings);
  }

  async signOut(): Promise<void> {
    setDemoCookieClient(false);
    const supabase = this.getClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      throw new Error(`Sign out failed: ${error.message}`);
    }
  }

  async getOpenClarifyCount(): Promise<number> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return 0;

    const { count, error } = await supabase
      .from("clarify_items")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .in("status", ["open", "in_progress"]);

    if (error) {
      throw new Error(`Failed to count open clarify items: ${error.message}`);
    }

    return count ?? 0;
  }

  async getDashboardSummary(): Promise<DashboardSummary> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) {
      return buildDashboardSummaryFromData({
        semesters: [],
        courses: [],
        chapters: [],
        classSchedules: [],
        scheduleExceptions: [],
        prepChecklists: [],
        clarifyItems: [],
        reviewSchedules: [],
        questions: [],
        documents: [],
      });
    }

    const todayDate = getVnDateString(0);
    const tomorrowDate = getVnDateString(1);

    const [
      semestersRes,
      coursesRes,
      chaptersRes,
      schedulesRes,
      exceptionsRes,
      prepRes,
      clarifyRes,
      reviewsRes,
      questionsRes,
      documentsRes,
      milestonesRes,
    ] = await Promise.all([
      supabase.from("semesters").select("*").eq("user_id", user.id),
      supabase.from("courses").select("*").eq("user_id", user.id),
      supabase.from("chapters").select("*").eq("user_id", user.id),
      supabase.from("class_schedules").select("*").eq("user_id", user.id),
      supabase.from("schedule_exceptions").select("*").eq("user_id", user.id),
      supabase.from("prep_checklists").select("*").eq("user_id", user.id),
      supabase.from("clarify_items").select("*").eq("user_id", user.id),
      supabase
        .from("review_schedules")
        .select("*")
        .eq("user_id", user.id)
        .eq("is_mastered", false),
      supabase
        .from("questions")
        .select("id, wrong_count, consecutive_correct")
        .eq("user_id", user.id),
      supabase.from("documents").select("*").eq("user_id", user.id),
      supabase.from("course_milestones").select("*").eq("user_id", user.id),
    ]);

    const criticalErr =
      semestersRes.error ||
      coursesRes.error ||
      chaptersRes.error ||
      schedulesRes.error ||
      exceptionsRes.error ||
      prepRes.error ||
      clarifyRes.error ||
      reviewsRes.error ||
      questionsRes.error ||
      documentsRes.error;
    if (criticalErr) {
      throw new Error(`Không thể tải dữ liệu Trang chủ: ${criticalErr.message}`);
    }

    const semesters = (semestersRes.data ?? []) as Semester[];
    const courses = (coursesRes.data ?? []) as Course[];
    const chapters = (chaptersRes.data ?? []) as Chapter[];
    const classSchedules = (schedulesRes.data ?? []) as ClassSchedule[];
    const scheduleExceptions = (exceptionsRes.data ?? []) as ScheduleException[];
    const prepChecklists = ((prepRes.data ?? []) as PrepChecklist[]).slice();
    const clarifyItems = (clarifyRes.data ?? []) as ClarifyItem[];
    const reviewSchedules = (reviewsRes.data ?? []) as ReviewSchedule[];
    const questions = (questionsRes.data ?? []) as Pick<
      Question,
      "id" | "wrong_count" | "consecutive_correct"
    >[];
    const documents = (documentsRes.data ?? []) as StudyDocument[];
    const milestones = milestonesRes.error
      ? []
      : ((milestonesRes.data ?? []) as CourseMilestone[]);

    // Ensure tomorrow prep checklists in-place using the already-fetched data (saves 9 duplicate DB queries).
    const activeSemester =
      semesters.find((s) => s.is_active) ?? semesters[0] ?? null;
    const courseMap = new Map<string, Course>(courses.map((c) => [c.id, c]));
    const tomorrowClasses = expandClassesForDate(
      tomorrowDate,
      activeSemester,
      classSchedules,
      scheduleExceptions,
      courseMap
    );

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

    const existingTomorrowByCourse = new Map<string, PrepChecklist>();
    for (const pc of prepChecklists) {
      if (pc.target_date === tomorrowDate) {
        existingTomorrowByCourse.set(pc.course_id, pc);
      }
    }

    for (const courseId of tomorrowCourseIds) {
      const generated = buildTomorrowPrepItems(
        courseId,
        chapters,
        documents,
        clarifyItems,
        {
          sessionTypes: tomorrowSessionTypesByCourse.get(courseId),
          milestones,
          todayVnDate: todayDate,
        }
      );
      const existing = existingTomorrowByCourse.get(courseId);
      if (existing) {
        const merged = syncPrepChecklistItemsWithGenerated(
          existing.items,
          generated
        );
        if (merged.changed) {
          const { data: updatedRow, error: updateErr } = await supabase
            .from("prep_checklists")
            .update({ items: merged.items })
            .eq("id", existing.id)
            .eq("user_id", user.id)
            .select("*")
            .single();
          if (!updateErr && updatedRow) {
            const idx = prepChecklists.findIndex((p) => p.id === existing.id);
            if (idx >= 0) prepChecklists[idx] = updatedRow as PrepChecklist;
          }
        }
      } else {
        const { data: createdRow, error: upsertErr } = await supabase
          .from("prep_checklists")
          .upsert(
            {
              user_id: user.id,
              course_id: courseId,
              target_date: tomorrowDate,
              items: generated,
            },
            { onConflict: "user_id,course_id,target_date" }
          )
          .select("*")
          .single();
        if (!upsertErr && createdRow) {
          prepChecklists.push(createdRow as PrepChecklist);
        }
      }
    }

    return buildDashboardSummaryFromData({
      semesters,
      courses,
      chapters,
      classSchedules,
      scheduleExceptions,
      prepChecklists,
      clarifyItems,
      reviewSchedules,
      questions,
      documents,
      milestones,
    });
  }

  // ==========================================================================
  // Phase 2: Semesters
  // ==========================================================================

  async listSemesters(): Promise<Semester[]> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    const { data, error } = await supabase
      .from("semesters")
      .select("*")
      .eq("user_id", user.id)
      .order("start_date", { ascending: false });

    if (error) {
      throw new Error(`Failed to list semesters: ${error.message}`);
    }

    return (data ?? []) as Semester[];
  }

  async createSemester(input: CreateSemesterInput): Promise<Semester> {
    const parsed = createSemesterSchema.parse(input);
    const supabase = this.getClient();
    const user = await this.requireUser();

    let isActive = parsed.is_active;
    if (isActive === undefined) {
      const { count, error: countErr } = await supabase
        .from("semesters")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id);
      if (countErr) {
        throw new Error(`Failed to check existing semesters: ${countErr.message}`);
      }
      isActive = (count ?? 0) === 0;
    }

    if (isActive) {
      const { error: deactivateErr } = await supabase
        .from("semesters")
        .update({ is_active: false })
        .eq("user_id", user.id);
      if (deactivateErr) {
        throw new Error(
          `Failed to deactivate existing semesters: ${deactivateErr.message}`
        );
      }
    }

    const { data, error } = await supabase
      .from("semesters")
      .insert({
        user_id: user.id,
        name: parsed.name,
        start_date: parsed.start_date,
        end_date: parsed.end_date,
        is_active: isActive,
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to create semester: ${error.message}`);
    }

    return data as Semester;
  }

  async updateSemester(
    id: string,
    patch: UpdateSemesterInput
  ): Promise<Semester> {
    const parsed = updateSemesterSchema.parse(patch);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data: existing, error: fetchErr } = await supabase
      .from("semesters")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchErr) {
      throw new Error(`Failed to load semester: ${fetchErr.message}`);
    }
    if (!existing) {
      throw new Error("Không tìm thấy học kỳ.");
    }

    const current = existing as Semester;
    const nextStart = parsed.start_date ?? current.start_date;
    const nextEnd = parsed.end_date ?? current.end_date;
    if (nextStart > nextEnd) {
      throw new Error("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
    }

    if (parsed.is_active === true) {
      const { error: deactivateErr } = await supabase
        .from("semesters")
        .update({ is_active: false })
        .eq("user_id", user.id)
        .neq("id", id);
      if (deactivateErr) {
        throw new Error(
          `Failed to deactivate other semesters: ${deactivateErr.message}`
        );
      }
    }

    const updatePayload: Record<string, unknown> = {};
    if (parsed.name !== undefined) updatePayload.name = parsed.name;
    if (parsed.start_date !== undefined) updatePayload.start_date = parsed.start_date;
    if (parsed.end_date !== undefined) updatePayload.end_date = parsed.end_date;
    if (parsed.is_active !== undefined) updatePayload.is_active = parsed.is_active;

    if (Object.keys(updatePayload).length === 0) {
      return current;
    }

    const { data, error } = await supabase
      .from("semesters")
      .update(updatePayload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to update semester: ${error.message}`);
    }

    return data as Semester;
  }

  async deleteSemester(id: string): Promise<void> {
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { error } = await supabase
      .from("semesters")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      throw new Error(`Failed to delete semester: ${error.message}`);
    }
  }

  // ==========================================================================
  // Phase 2: Courses & Course Hub
  // ==========================================================================

  async listCourses(semesterId?: string): Promise<CourseListItem[]> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    const coursesQuery = semesterId
      ? supabase
          .from("courses")
          .select("*")
          .eq("user_id", user.id)
          .eq("semester_id", semesterId)
      : supabase.from("courses").select("*").eq("user_id", user.id);

    const [coursesRes, chaptersRes, clarifyRes, docsRes] = await Promise.all([
      coursesQuery,
      supabase.from("chapters").select("*").eq("user_id", user.id),
      supabase
        .from("clarify_items")
        .select("*")
        .eq("user_id", user.id)
        .in("status", ["open", "in_progress"]),
      supabase.from("documents").select("*").eq("user_id", user.id),
    ]);

    if (coursesRes.error) {
      throw new Error(`Failed to list courses: ${coursesRes.error.message}`);
    }
    if (chaptersRes.error) {
      throw new Error(`Failed to list chapters: ${chaptersRes.error.message}`);
    }
    if (clarifyRes.error) {
      throw new Error(`Failed to list clarify items: ${clarifyRes.error.message}`);
    }
    if (docsRes.error) {
      throw new Error(`Failed to list documents: ${docsRes.error.message}`);
    }

    return buildCourseListItems(
      (coursesRes.data ?? []) as Course[],
      (chaptersRes.data ?? []) as Chapter[],
      (clarifyRes.data ?? []) as ClarifyItem[],
      (docsRes.data ?? []) as StudyDocument[],
      semesterId
    );
  }

  async createCourse(input: CreateCourseInput): Promise<Course> {
    const parsed = createCourseSchema.parse(input);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data, error } = await supabase
      .from("courses")
      .insert({
        user_id: user.id,
        semester_id: parsed.semester_id,
        code: parsed.code ?? null,
        name: parsed.name,
        credits: parsed.credits ?? 3,
        category: parsed.category,
        color_token: parsed.color_token ?? "rose",
        emoji: parsed.emoji ?? "🩺",
        instructor_name: parsed.instructor_name ?? null,
        target_grade: parsed.target_grade ?? null,
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to create course: ${error.message}`);
    }

    const created = data as Course;
    await this.seedDefaultDocumentFolders(created.id, user.id).catch(() => []);

    return created;
  }

  async updateCourse(id: string, patch: UpdateCourseInput): Promise<Course> {
    const parsed = updateCourseSchema.parse(patch);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const updatePayload: Record<string, unknown> = {};
    if (parsed.semester_id !== undefined) updatePayload.semester_id = parsed.semester_id;
    if (parsed.code !== undefined) updatePayload.code = parsed.code;
    if (parsed.name !== undefined) updatePayload.name = parsed.name;
    if (parsed.credits !== undefined) updatePayload.credits = parsed.credits;
    if (parsed.category !== undefined) updatePayload.category = parsed.category;
    if (parsed.color_token !== undefined) updatePayload.color_token = parsed.color_token;
    if (parsed.emoji !== undefined) updatePayload.emoji = parsed.emoji;
    if (parsed.instructor_name !== undefined) {
      updatePayload.instructor_name = parsed.instructor_name;
    }
    if (parsed.target_grade !== undefined) updatePayload.target_grade = parsed.target_grade;
    if (parsed.archived_at !== undefined) updatePayload.archived_at = parsed.archived_at;

    const { data, error } = await supabase
      .from("courses")
      .update(updatePayload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to update course: ${error.message}`);
    }

    return data as Course;
  }

  async setCourseArchived(
    id: string,
    archived: boolean
  ): Promise<{ course: Course; completedMilestonesCount: number }> {
    const supabase = this.getClient();
    const user = await this.requireUser();
    const archivedAt = archived ? new Date().toISOString() : null;

    const { data, error } = await supabase
      .from("courses")
      .update({ archived_at: archivedAt })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      if (error.message?.toLowerCase().includes("archived_at")) {
        throw new Error(
          "Cơ sở dữ liệu chưa có cột archived_at. Hãy chạy migration supabase/migrations/0014_add_course_archived_at.sql trong Supabase SQL Editor."
        );
      }
      throw new Error(`Failed to update course archive state: ${error.message}`);
    }

    let completedMilestonesCount = 0;
    if (archived) {
      const { data: updatedMilestones, error: msErr } = await supabase
        .from("course_milestones")
        .update({ is_done: true })
        .eq("course_id", id)
        .eq("user_id", user.id)
        .eq("is_done", false)
        .select("id");

      if (!msErr && Array.isArray(updatedMilestones)) {
        completedMilestonesCount = updatedMilestones.length;
      }
    }

    return {
      course: data as Course,
      completedMilestonesCount,
    };
  }

  async deleteCourse(id: string): Promise<void> {
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { error } = await supabase
      .from("courses")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      throw new Error(`Failed to delete course: ${error.message}`);
    }
  }

  async getCourseHubData(courseId: string): Promise<CourseHubData | null> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return null;

    const { data: courseRow, error: courseErr } = await supabase
      .from("courses")
      .select("*")
      .eq("id", courseId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (courseErr) {
      throw new Error(`Failed to load course: ${courseErr.message}`);
    }
    if (!courseRow) return null;

    const course = courseRow as Course;

    const [
      semestersRes,
      chaptersRes,
      schedulesRes,
      exceptionsRes,
      docsRes,
      foldersRes,
      notesRes,
      clarifyRes,
      examsRes,
    ] = await Promise.all([
      supabase
        .from("semesters")
        .select("*")
        .eq("user_id", user.id)
        .eq("id", course.semester_id),
      supabase
        .from("chapters")
        .select("*")
        .eq("user_id", user.id)
        .eq("course_id", courseId),
      supabase
        .from("class_schedules")
        .select("*")
        .eq("user_id", user.id)
        .eq("course_id", courseId),
      supabase.from("schedule_exceptions").select("*").eq("user_id", user.id),
      supabase
        .from("documents")
        .select("*")
        .eq("user_id", user.id)
        .eq("course_id", courseId),
      supabase
        .from("document_folders")
        .select("*")
        .eq("user_id", user.id)
        .eq("course_id", courseId),
      supabase
        .from("notes")
        .select("*")
        .eq("user_id", user.id)
        .eq("course_id", courseId),
      supabase
        .from("clarify_items")
        .select("*")
        .eq("user_id", user.id)
        .eq("course_id", courseId),
      supabase
        .from("exam_sessions")
        .select("*")
        .eq("user_id", user.id)
        .eq("course_id", courseId),
    ]);

    let folders = (foldersRes.error ? [] : foldersRes.data ?? []) as DocumentFolder[];
    if (!foldersRes.error) {
      if (folders.length > 0) {
        markDefaultFoldersSeeded(courseId);
      } else if (!wasDefaultFoldersSeeded(courseId)) {
        folders = await this.seedDefaultDocumentFolders(courseId, user.id);
      }
    }

    return buildCourseHubDataFromData({
      course,
      semesters: (semestersRes.data ?? []) as Semester[],
      chapters: (chaptersRes.data ?? []) as Chapter[],
      schedules: (schedulesRes.data ?? []) as ClassSchedule[],
      exceptions: (exceptionsRes.data ?? []) as ScheduleException[],
      documents: (docsRes.data ?? []) as StudyDocument[],
      folders,
      notes: (notesRes.data ?? []) as Note[],
      clarifyItems: (clarifyRes.data ?? []) as ClarifyItem[],
      examSessions: (examsRes.data ?? []) as ExamSession[],
    });
  }

  // ==========================================================================
  // Phase 2: Chapters
  // ==========================================================================

  async listChapters(courseId: string): Promise<Chapter[]> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    const { data, error } = await supabase
      .from("chapters")
      .select("*")
      .eq("user_id", user.id)
      .eq("course_id", courseId)
      .order("order_index", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) {
      throw new Error(`Failed to list chapters: ${error.message}`);
    }

    return (data ?? []) as Chapter[];
  }

  async createChapter(input: CreateChapterInput): Promise<Chapter> {
    const parsed = createChapterSchema.parse(input);
    const supabase = this.getClient();
    const user = await this.requireUser();

    let orderIndex = parsed.order_index;
    if (orderIndex === undefined) {
      const existing = await this.listChapters(parsed.course_id);
      const maxOrder = existing.reduce(
        (max, ch) => Math.max(max, ch.order_index),
        0
      );
      orderIndex = maxOrder + 1;
    }

    const status = parsed.status ?? "not_started";
    const completedAt =
      status === "completed" ? new Date().toISOString() : null;

    const { data, error } = await supabase
      .from("chapters")
      .insert({
        user_id: user.id,
        course_id: parsed.course_id,
        title: parsed.title,
        description: parsed.description ?? null,
        order_index: orderIndex,
        status,
        completed_at: completedAt,
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to create chapter: ${error.message}`);
    }

    return data as Chapter;
  }

  async updateChapter(id: string, patch: UpdateChapterInput): Promise<Chapter> {
    const parsed = updateChapterSchema.parse(patch);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data: existingRow, error: fetchErr } = await supabase
      .from("chapters")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchErr) {
      throw new Error(`Failed to fetch chapter: ${fetchErr.message}`);
    }
    if (!existingRow) {
      throw new Error("Không tìm thấy chương học.");
    }

    const existing = existingRow as Chapter;
    const updatePayload: Record<string, unknown> = {};
    if (parsed.title !== undefined) updatePayload.title = parsed.title;
    if (parsed.description !== undefined) updatePayload.description = parsed.description;
    if (parsed.order_index !== undefined) updatePayload.order_index = parsed.order_index;
    if (parsed.status !== undefined) updatePayload.status = parsed.status;

    if (parsed.completed_at !== undefined) {
      updatePayload.completed_at = parsed.completed_at;
    } else if (parsed.status !== undefined) {
      updatePayload.completed_at =
        parsed.status === "completed"
          ? (existing.completed_at ?? new Date().toISOString())
          : null;
    }

    const { data, error } = await supabase
      .from("chapters")
      .update(updatePayload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to update chapter: ${error.message}`);
    }

    return data as Chapter;
  }

  async reorderChapters(
    courseId: string,
    orderedChapterIds: string[]
  ): Promise<Chapter[]> {
    const supabase = this.getClient();
    const user = await this.requireUser();
    const existing = await this.listChapters(courseId);

    const existingIds = new Set(existing.map((ch) => ch.id));
    const ordered: string[] = [];
    const seen = new Set<string>();

    for (const id of orderedChapterIds) {
      if (existingIds.has(id) && !seen.has(id)) {
        seen.add(id);
        ordered.push(id);
      }
    }
    for (const ch of existing) {
      if (!seen.has(ch.id)) {
        seen.add(ch.id);
        ordered.push(ch.id);
      }
    }

    await Promise.all(
      ordered.map(async (chapterId, index) => {
        const { error } = await supabase
          .from("chapters")
          .update({ order_index: index + 1 })
          .eq("id", chapterId)
          .eq("course_id", courseId)
          .eq("user_id", user.id);

        if (error) {
          throw new Error(`Failed to reorder chapters: ${error.message}`);
        }
      })
    );

    return this.listChapters(courseId);
  }

  async deleteChapter(id: string): Promise<void> {
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { error } = await supabase
      .from("chapters")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      throw new Error(`Failed to delete chapter: ${error.message}`);
    }
  }

  // ==========================================================================
  // Phase 2: Credit Timetable & Schedule Exceptions
  // ==========================================================================

  async getTimetableData(semesterId?: string): Promise<TimetableData> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) {
      return {
        semesters: [],
        activeSemester: null,
        selectedSemester: null,
        courses: [],
        schedules: [],
        exceptions: [],
        milestones: [],
      };
    }

    const [
      semestersRes,
      coursesRes,
      schedulesRes,
      exceptionsRes,
      milestonesRes,
    ] = await Promise.all([
      supabase.from("semesters").select("*").eq("user_id", user.id),
      supabase.from("courses").select("*").eq("user_id", user.id),
      supabase.from("class_schedules").select("*").eq("user_id", user.id),
      supabase.from("schedule_exceptions").select("*").eq("user_id", user.id),
      supabase.from("course_milestones").select("*").eq("user_id", user.id),
    ]);

    if (semestersRes.error) {
      throw new Error(`Failed to load semesters: ${semestersRes.error.message}`);
    }
    if (coursesRes.error) {
      throw new Error(`Failed to load courses: ${coursesRes.error.message}`);
    }
    if (schedulesRes.error) {
      throw new Error(`Failed to load schedules: ${schedulesRes.error.message}`);
    }
    if (exceptionsRes.error) {
      throw new Error(
        `Failed to load schedule exceptions: ${exceptionsRes.error.message}`
      );
    }

    return buildTimetableDataFromData({
      semesters: (semestersRes.data ?? []) as Semester[],
      courses: (coursesRes.data ?? []) as Course[],
      schedules: (schedulesRes.data ?? []) as ClassSchedule[],
      exceptions: (exceptionsRes.data ?? []) as ScheduleException[],
      milestones: milestonesRes.error
        ? []
        : ((milestonesRes.data ?? []) as CourseMilestone[]),
      semesterId,
    });
  }

  async createClassSchedule(
    input: CreateClassScheduleInput
  ): Promise<ClassSchedule> {
    const parsed = createClassScheduleSchema.parse(input);
    const supabase = this.getClient();
    const user = await this.requireUser();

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

    const { data, error } = await supabase
      .from("class_schedules")
      .insert({
        user_id: user.id,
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
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to create class schedule: ${error.message}`);
    }

    return data as ClassSchedule;
  }

  async updateClassSchedule(
    id: string,
    patch: UpdateClassScheduleInput
  ): Promise<ClassSchedule> {
    const parsed = updateClassScheduleSchema.parse(patch);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data: existingRow, error: fetchErr } = await supabase
      .from("class_schedules")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchErr) {
      throw new Error(`Failed to load class schedule: ${fetchErr.message}`);
    }
    if (!existingRow) {
      throw new Error("Không tìm thấy lịch học.");
    }

    const current = existingRow as ClassSchedule;
    const nextStartWeek = parsed.start_week ?? current.start_week;
    const nextEndWeek = parsed.end_week ?? current.end_week;
    const { start_time, end_time } = validateScheduleTimesAndWeeks(
      parsed.start_time ?? current.start_time,
      parsed.end_time ?? current.end_time,
      nextStartWeek,
      nextEndWeek
    );

    const nextRepeatDays =
      parsed.repeat_days !== undefined ? parsed.repeat_days : current.repeat_days;
    const normalized = normalizeScheduleRecurrenceAndDelivery({
      day_of_week:
        parsed.day_of_week ??
        (parsed.repeat_days && parsed.repeat_days.length > 0
          ? parsed.repeat_days[0]
          : current.day_of_week),
      recurrence_type:
        parsed.recurrence_type ?? current.recurrence_type ?? "weekly",
      start_date:
        parsed.start_date !== undefined
          ? parsed.start_date
          : (current.start_date ?? null),
      repeat_until:
        parsed.repeat_until !== undefined
          ? parsed.repeat_until
          : (current.repeat_until ?? null),
      repeat_days: nextRepeatDays ?? null,
      delivery_mode:
        parsed.delivery_mode ?? current.delivery_mode ?? "offline",
      meeting_url:
        parsed.meeting_url !== undefined
          ? parsed.meeting_url
          : (current.meeting_url ?? null),
      meeting_platform:
        parsed.meeting_platform !== undefined
          ? parsed.meeting_platform
          : (current.meeting_platform ?? null),
    });

    const updatePayload: Record<string, unknown> = {
      start_time,
      end_time,
      start_week: nextStartWeek,
      end_week: nextEndWeek,
      day_of_week: normalized.day_of_week,
      recurrence_type: normalized.recurrence_type,
      start_date: normalized.start_date,
      repeat_until: normalized.repeat_until,
      repeat_days: normalized.repeat_days,
      delivery_mode: normalized.delivery_mode,
      meeting_url: normalized.meeting_url,
      meeting_platform: normalized.meeting_platform,
    };
    if (parsed.course_id !== undefined) updatePayload.course_id = parsed.course_id;
    if (parsed.session_type !== undefined) {
      updatePayload.session_type = parsed.session_type;
    }
    if (parsed.room !== undefined) updatePayload.room = parsed.room;
    if (parsed.instructor !== undefined) updatePayload.instructor = parsed.instructor;
    if (parsed.week_parity !== undefined) updatePayload.week_parity = parsed.week_parity;

    const { data, error } = await supabase
      .from("class_schedules")
      .update(updatePayload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to update class schedule: ${error.message}`);
    }

    return data as ClassSchedule;
  }

  async deleteClassSchedule(id: string): Promise<void> {
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { error } = await supabase
      .from("class_schedules")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      throw new Error(`Failed to delete class schedule: ${error.message}`);
    }
  }

  async createScheduleException(
    input: CreateScheduleExceptionInput
  ): Promise<ScheduleException> {
    const parsed = createScheduleExceptionSchema.parse(input);
    const normalized = validateExceptionPayload(parsed);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { error: removeExistingErr } = await supabase
      .from("schedule_exceptions")
      .delete()
      .eq("user_id", user.id)
      .eq("schedule_id", normalized.schedule_id)
      .eq("exception_date", normalized.exception_date);

    if (removeExistingErr) {
      throw new Error(
        `Failed to replace existing schedule exception: ${removeExistingErr.message}`
      );
    }

    const { data, error } = await supabase
      .from("schedule_exceptions")
      .insert({
        user_id: user.id,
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
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to create schedule exception: ${error.message}`);
    }

    return data as ScheduleException;
  }

  async deleteScheduleException(id: string): Promise<void> {
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { error } = await supabase
      .from("schedule_exceptions")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      throw new Error(`Failed to delete schedule exception: ${error.message}`);
    }
  }

  // ==========================================================================
  // Phase 2: Tomorrow Prep Checklists
  // ==========================================================================

  async ensureTomorrowPrepChecklists(): Promise<
    Array<{ checklist: PrepChecklist; course: Course }>
  > {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    const tomorrowDate = getVnDateString(1);

    const [
      semestersRes,
      coursesRes,
      chaptersRes,
      schedulesRes,
      exceptionsRes,
      docsRes,
      clarifyRes,
      prepRes,
      milestonesRes,
    ] = await Promise.all([
      supabase.from("semesters").select("*").eq("user_id", user.id),
      supabase.from("courses").select("*").eq("user_id", user.id),
      supabase.from("chapters").select("*").eq("user_id", user.id),
      supabase.from("class_schedules").select("*").eq("user_id", user.id),
      supabase.from("schedule_exceptions").select("*").eq("user_id", user.id),
      supabase.from("documents").select("*").eq("user_id", user.id),
      supabase.from("clarify_items").select("*").eq("user_id", user.id),
      supabase
        .from("prep_checklists")
        .select("*")
        .eq("user_id", user.id)
        .eq("target_date", tomorrowDate),
      supabase.from("course_milestones").select("*").eq("user_id", user.id),
    ]);

    const semesters = (semestersRes.data ?? []) as Semester[];
    const courses = (coursesRes.data ?? []) as Course[];
    const chapters = (chaptersRes.data ?? []) as Chapter[];
    const schedules = (schedulesRes.data ?? []) as ClassSchedule[];
    const exceptions = (exceptionsRes.data ?? []) as ScheduleException[];
    const documents = (docsRes.data ?? []) as StudyDocument[];
    const clarifyItems = (clarifyRes.data ?? []) as ClarifyItem[];
    const existingChecklists = (prepRes.data ?? []) as PrepChecklist[];
    const milestones = milestonesRes.error
      ? []
      : ((milestonesRes.data ?? []) as CourseMilestone[]);

    const activeSemester =
      semesters.find((s) => s.is_active) ?? semesters[0] ?? null;
    const courseMap = new Map<string, Course>(courses.map((c) => [c.id, c]));

    const tomorrowClasses = expandClassesForDate(
      tomorrowDate,
      activeSemester,
      schedules,
      exceptions,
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

    const existingByCourse = new Map<string, PrepChecklist>(
      existingChecklists.map((pc) => [pc.course_id, pc])
    );

    const finalByCourse = new Map<string, PrepChecklist>(existingByCourse);

    for (const courseId of tomorrowCourseIds) {
      const generated = buildTomorrowPrepItems(
        courseId,
        chapters,
        documents,
        clarifyItems,
        {
          sessionTypes: tomorrowSessionTypesByCourse.get(courseId),
          milestones,
          todayVnDate: todayDate,
        }
      );

      const existing = existingByCourse.get(courseId);
      if (existing) {
        const merged = syncPrepChecklistItemsWithGenerated(
          existing.items,
          generated
        );
        if (merged.changed) {
          const { data: updatedRow, error: updateErr } = await supabase
            .from("prep_checklists")
            .update({ items: merged.items })
            .eq("id", existing.id)
            .eq("user_id", user.id)
            .select("*")
            .single();

          if (updateErr) {
            throw new Error(
              `Failed to update tomorrow prep checklist: ${updateErr.message}`
            );
          }
          finalByCourse.set(courseId, updatedRow as PrepChecklist);
        }
      } else {
        const { data: createdRow, error: upsertErr } = await supabase
          .from("prep_checklists")
          .upsert(
            {
              user_id: user.id,
              course_id: courseId,
              target_date: tomorrowDate,
              items: generated,
            },
            { onConflict: "user_id,course_id,target_date" }
          )
          .select("*")
          .single();

        if (upsertErr) {
          throw new Error(
            `Failed to create tomorrow prep checklist: ${upsertErr.message}`
          );
        }
        finalByCourse.set(courseId, createdRow as PrepChecklist);
      }
    }

    const tomorrowCourseIdSet = new Set(tomorrowCourseIds);
    for (const [courseId, checklist] of existingByCourse.entries()) {
      if (tomorrowCourseIdSet.has(courseId)) continue;
      const pruned = prunePrepChecklistClarifyItems(
        checklist.items,
        courseId,
        clarifyItems
      );
      if (pruned.changed) {
        const { data: updatedRow, error: pruneErr } = await supabase
          .from("prep_checklists")
          .update({ items: pruned.items })
          .eq("id", checklist.id)
          .eq("user_id", user.id)
          .select("*")
          .single();

        if (pruneErr) {
          throw new Error(
            `Failed to prune tomorrow prep checklist: ${pruneErr.message}`
          );
        }
        finalByCourse.set(courseId, updatedRow as PrepChecklist);
      }
    }

    const results: Array<{ checklist: PrepChecklist; course: Course }> = [];
    const seenCourseIds = new Set<string>();

    for (const courseId of tomorrowCourseIds) {
      const course = courseMap.get(courseId);
      const checklist = finalByCourse.get(courseId);
      if (course && checklist) {
        seenCourseIds.add(courseId);
        results.push({ checklist, course });
      }
    }

    for (const [courseId, checklist] of finalByCourse.entries()) {
      if (seenCourseIds.has(courseId)) continue;
      const course = courseMap.get(courseId);
      if (course) {
        results.push({ checklist, course });
      }
    }

    return results;
  }

  private async updatePrepChecklistItems(
    checklistId: string,
    updater: (items: PrepChecklistItem[]) => PrepChecklistItem[]
  ): Promise<PrepChecklist> {
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data: existingRow, error: fetchErr } = await supabase
      .from("prep_checklists")
      .select("*")
      .eq("id", checklistId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchErr) {
      throw new Error(`Failed to fetch prep checklist: ${fetchErr.message}`);
    }
    if (!existingRow) {
      throw new Error("Không tìm thấy danh sách chuẩn bị bài.");
    }

    const existing = existingRow as PrepChecklist;
    const nextItems = updater(existing.items ?? []);

    const { data, error } = await supabase
      .from("prep_checklists")
      .update({ items: nextItems })
      .eq("id", checklistId)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to update prep checklist: ${error.message}`);
    }

    return data as PrepChecklist;
  }

  async togglePrepChecklistItem(
    checklistId: string,
    itemId: string,
    done: boolean
  ): Promise<PrepChecklist> {
    return this.updatePrepChecklistItems(checklistId, (items) => {
      if (!items.some((item) => item.id === itemId)) {
        throw new Error("Không tìm thấy đầu việc trong danh sách.");
      }
      return items.map((item) =>
        item.id === itemId ? { ...item, done } : item
      );
    });
  }

  async addPrepChecklistItem(
    checklistId: string,
    text: string
  ): Promise<PrepChecklist> {
    const trimmed = text.trim();
    if (!trimmed) {
      throw new Error("Nội dung đầu việc không được để trống.");
    }

    return this.updatePrepChecklistItems(checklistId, (items) => [
      ...items,
      {
        id: generateUuid(),
        text: trimmed,
        done: false,
        linked_chapter_id: null,
        linked_doc_id: null,
      },
    ]);
  }

  async deletePrepChecklistItem(
    checklistId: string,
    itemId: string
  ): Promise<PrepChecklist> {
    return this.updatePrepChecklistItems(checklistId, (items) =>
      items.filter((item) => item.id !== itemId)
    );
  }

  // ==========================================================================
  // Phase 3: Library Documents, PDF Annotations, Chapter Workspace & Clarify
  // ==========================================================================

  async listDocuments(
    courseId?: string,
    includeSnapshots = false
  ): Promise<StudyDocument[]> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    let query = supabase
      .from("documents")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });

    if (courseId) {
      query = query.eq("course_id", courseId);
    }
    if (!includeSnapshots) {
      query = query.eq("is_snapshot", false);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Failed to list documents: ${error.message}`);
    }

    return ((data ?? []) as StudyDocument[]).filter((doc) => !doc.deleted_at);
  }

  async listTrashedDocuments(courseId?: string): Promise<StudyDocument[]> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    let query = supabase
      .from("documents")
      .select("*")
      .eq("user_id", user.id)
      .eq("is_snapshot", false)
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false });

    if (courseId) {
      query = query.eq("course_id", courseId);
    }

    const { data, error } = await query;
    if (error) {
      if (error.message.includes("deleted_at")) {
        return [];
      }
      throw new Error(`Failed to list trashed documents: ${error.message}`);
    }

    return (data ?? []) as StudyDocument[];
  }

  async getDocument(documentId: string): Promise<StudyDocument | null> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return null;

    const { data, error } = await supabase
      .from("documents")
      .select("*")
      .eq("id", documentId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to fetch document: ${error.message}`);
    }

    return (data as StudyDocument | null) ?? null;
  }

  private async seedDefaultDocumentFolders(
    courseId: string,
    userId: string
  ): Promise<DocumentFolder[]> {
    markDefaultFoldersSeeded(courseId);
    const supabase = this.getClient();
    const rows = DEFAULT_COURSE_DOCUMENT_FOLDERS.map((name, index) => ({
      user_id: userId,
      course_id: courseId,
      parent_folder_id: null,
      name,
      order_index: index,
    }));

    const { data, error } = await supabase
      .from("document_folders")
      .insert(rows)
      .select("*");

    if (error) {
      return [];
    }

    return ((data ?? []) as DocumentFolder[]).sort(
      (a, b) => a.order_index - b.order_index
    );
  }

  async listDocumentFolders(courseId: string): Promise<DocumentFolder[]> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    const { data, error } = await supabase
      .from("document_folders")
      .select("*")
      .eq("user_id", user.id)
      .eq("course_id", courseId)
      .order("order_index", { ascending: true })
      .order("name", { ascending: true });

    if (error) {
      if (error.message.toLowerCase().includes("document_folders")) {
        return [];
      }
      throw new Error(`Failed to list document folders: ${error.message}`);
    }

    const rows = (data ?? []) as DocumentFolder[];
    if (rows.length > 0) {
      markDefaultFoldersSeeded(courseId);
      return rows;
    }

    if (!wasDefaultFoldersSeeded(courseId)) {
      return this.seedDefaultDocumentFolders(courseId, user.id);
    }

    return rows;
  }

  async createDocumentFolder(
    input: CreateDocumentFolderInput
  ): Promise<DocumentFolder> {
    const parsed = createDocumentFolderSchema.parse(input);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data, error } = await supabase
      .from("document_folders")
      .insert({
        user_id: user.id,
        course_id: parsed.course_id,
        parent_folder_id: parsed.parent_folder_id ?? null,
        name: parsed.name,
        order_index: parsed.order_index ?? 0,
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Không thể tạo thư mục: ${error.message}`);
    }

    return data as DocumentFolder;
  }

  async updateDocumentFolder(
    id: string,
    patch: UpdateDocumentFolderInput
  ): Promise<DocumentFolder> {
    const parsed = updateDocumentFolderSchema.parse(patch);
    const supabase = this.getClient();
    const user = await this.requireUser();

    if (parsed.parent_folder_id !== undefined && parsed.parent_folder_id !== null) {
      const { data: currentRow } = await supabase
        .from("document_folders")
        .select("course_id")
        .eq("id", id)
        .eq("user_id", user.id)
        .maybeSingle();

      if (currentRow?.course_id) {
        const courseFolders = await this.listDocumentFolders(
          currentRow.course_id as string
        );
        if (isFolderDescendant(courseFolders, parsed.parent_folder_id, id)) {
          throw new Error("Không thể chuyển thư mục vào chính nó hoặc thư mục con.");
        }
      }
    }

    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (parsed.name !== undefined) payload.name = parsed.name;
    if (parsed.parent_folder_id !== undefined) {
      payload.parent_folder_id = parsed.parent_folder_id;
    }
    if (parsed.order_index !== undefined) {
      payload.order_index = parsed.order_index;
    }

    const { data, error } = await supabase
      .from("document_folders")
      .update(payload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Không thể cập nhật thư mục: ${error.message}`);
    }

    return data as DocumentFolder;
  }

  async deleteDocumentFolder(id: string): Promise<void> {
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data: targetRow } = await supabase
      .from("document_folders")
      .select("id, course_id, parent_folder_id")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (targetRow?.course_id) {
      markDefaultFoldersSeeded(targetRow.course_id as string);
    }
    const fallbackParentId = (targetRow?.parent_folder_id as string | null) ?? null;

    await supabase
      .from("document_folders")
      .update({
        parent_folder_id: fallbackParentId,
        updated_at: new Date().toISOString(),
      })
      .eq("parent_folder_id", id)
      .eq("user_id", user.id);

    await supabase
      .from("documents")
      .update({
        folder_id: fallbackParentId,
        updated_at: new Date().toISOString(),
      })
      .eq("folder_id", id)
      .eq("user_id", user.id);

    const { error } = await supabase
      .from("document_folders")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      throw new Error(`Không thể xóa thư mục: ${error.message}`);
    }
  }

  async createDocument(input: CreateDocumentInput): Promise<StudyDocument> {
    const parsed = createDocumentSchema.parse(input);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const basePayload = {
      user_id: user.id,
      course_id: parsed.course_id,
      chapter_id: parsed.chapter_id ?? null,
      title: parsed.title,
      file_type: parsed.file_type,
      mime_type: parsed.mime_type,
      drive_file_id: parsed.drive_file_id,
      file_size_bytes: Math.round(parsed.file_size_bytes),
      page_count: parsed.page_count ?? null,
      last_read_page: parsed.last_read_page ?? 1,
      is_snapshot: parsed.is_snapshot ?? false,
    };

    let { data, error } = await supabase
      .from("documents")
      .insert({
        ...basePayload,
        ...(parsed.folder_id ? { folder_id: parsed.folder_id } : {}),
        ...(parsed.linked_document_id
          ? { linked_document_id: parsed.linked_document_id }
          : {}),
        ...(parsed.external_url ? { external_url: parsed.external_url } : {}),
        ...(parsed.link_tag ? { link_tag: parsed.link_tag } : {}),
      })
      .select("*")
      .single();

    if (
      error &&
      (error.message.toLowerCase().includes("linked_document_id") ||
        error.message.toLowerCase().includes("external_url") ||
        error.message.toLowerCase().includes("link_tag") ||
        error.message.toLowerCase().includes("folder_id"))
    ) {
      const fallback = await supabase
        .from("documents")
        .insert(basePayload)
        .select("*")
        .single();
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      throw new Error(`Failed to create document: ${error.message}`);
    }

    return data as StudyDocument;
  }

  async updateDocument(
    id: string,
    patch: UpdateDocumentInput
  ): Promise<StudyDocument> {
    const parsed = updateDocumentSchema.parse(patch);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (parsed.title !== undefined) payload.title = parsed.title;
    if (parsed.chapter_id !== undefined) payload.chapter_id = parsed.chapter_id;
    if (parsed.folder_id !== undefined) payload.folder_id = parsed.folder_id;
    if (parsed.page_count !== undefined) payload.page_count = parsed.page_count;
    if (parsed.last_read_page !== undefined) {
      payload.last_read_page = parsed.last_read_page;
    }
    if (parsed.linked_document_id !== undefined) {
      payload.linked_document_id = parsed.linked_document_id;
    }
    if (parsed.external_url !== undefined) {
      payload.external_url = parsed.external_url;
    }
    if (parsed.link_tag !== undefined) {
      payload.link_tag = parsed.link_tag;
    }

    let { data, error } = await supabase
      .from("documents")
      .update(payload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (
      error &&
      ((parsed.linked_document_id !== undefined &&
        error.message.toLowerCase().includes("linked_document_id")) ||
        (parsed.folder_id !== undefined &&
          error.message.toLowerCase().includes("folder_id")))
    ) {
      const fallbackPayload = { ...payload };
      if (error.message.toLowerCase().includes("linked_document_id")) {
        delete fallbackPayload.linked_document_id;
      }
      if (error.message.toLowerCase().includes("folder_id")) {
        delete fallbackPayload.folder_id;
      }
      const fallback = await supabase
        .from("documents")
        .update(fallbackPayload)
        .eq("id", id)
        .eq("user_id", user.id)
        .select("*")
        .single();
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      throw new Error(`Failed to update document: ${error.message}`);
    }

    return data as StudyDocument;
  }

  async softDeleteDocument(id: string): Promise<StudyDocument> {
    const supabase = this.getClient();
    const user = await this.requireUser();
    const nowIso = new Date().toISOString();

    const { data, error } = await supabase
      .from("documents")
      .update({ deleted_at: nowIso, updated_at: nowIso })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(
        `Không thể chuyển tài liệu vào thùng rác: ${error?.message ?? "Unknown error"}`
      );
    }
    return data as StudyDocument;
  }

  async restoreDocument(id: string): Promise<StudyDocument> {
    const supabase = this.getClient();
    const user = await this.requireUser();
    const nowIso = new Date().toISOString();

    const { data, error } = await supabase
      .from("documents")
      .update({ deleted_at: null, updated_at: nowIso })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(
        `Không thể khôi phục tài liệu: ${error?.message ?? "Unknown error"}`
      );
    }
    return data as StudyDocument;
  }

  async deleteDocument(id: string): Promise<void> {
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { error } = await supabase
      .from("documents")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      throw new Error(`Failed to delete document: ${error.message}`);
    }
  }

  async listPdfAnnotations(documentId: string): Promise<PdfAnnotation[]> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    const { data, error } = await supabase
      .from("pdf_annotations")
      .select("*")
      .eq("user_id", user.id)
      .eq("document_id", documentId)
      .order("page_number", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) {
      throw new Error(`Failed to list PDF annotations: ${error.message}`);
    }

    return (data ?? []) as PdfAnnotation[];
  }

  async createPdfAnnotation(
    input: CreatePdfAnnotationInput
  ): Promise<PdfAnnotation> {
    const parsed = createPdfAnnotationSchema.parse(input);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data, error } = await supabase
      .from("pdf_annotations")
      .insert({
        user_id: user.id,
        document_id: parsed.document_id,
        page_number: parsed.page_number,
        annotation_type: parsed.annotation_type,
        color: parsed.color ?? "yellow",
        selected_text: parsed.selected_text ?? null,
        note_content: parsed.note_content ?? null,
        position_data: parsed.position_data,
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to create PDF annotation: ${error.message}`);
    }

    return data as PdfAnnotation;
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
    const supabase = this.getClient();
    const user = await this.requireUser();

    const payload: Record<string, unknown> = {};
    if (parsed.note_content !== undefined) {
      payload.note_content = parsed.note_content;
    }
    if (parsed.color !== undefined) {
      payload.color = parsed.color;
    }
    if (parsed.position_data !== undefined) {
      payload.position_data = parsed.position_data;
    }

    const { data, error } = await supabase
      .from("pdf_annotations")
      .update(payload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to update PDF annotation: ${error.message}`);
    }

    return data as PdfAnnotation;
  }

  async deletePdfAnnotation(id: string): Promise<void> {
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { error } = await supabase
      .from("pdf_annotations")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      throw new Error(`Failed to delete PDF annotation: ${error.message}`);
    }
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
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return null;

    const isGeneral = chapterId === "general";

    const [courseRes, chapterRes] = await Promise.all([
      supabase
        .from("courses")
        .select("*")
        .eq("id", courseId)
        .eq("user_id", user.id)
        .maybeSingle(),
      isGeneral
        ? Promise.resolve({ data: null, error: null })
        : supabase
            .from("chapters")
            .select("*")
            .eq("id", chapterId)
            .eq("course_id", courseId)
            .eq("user_id", user.id)
            .maybeSingle(),
    ]);

    if (courseRes.error) {
      throw new Error(`Failed to fetch course: ${courseRes.error.message}`);
    }
    if (chapterRes.error) {
      throw new Error(`Failed to fetch chapter: ${chapterRes.error.message}`);
    }

    const course = courseRes.data as Course | null;
    if (!course) return null;

    const chapter: Chapter | null = isGeneral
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
      : (chapterRes.data as Chapter | null);
    if (!chapter) return null;

    const targetChapterId = isGeneral ? null : chapterId;

    const notesQuery = supabase
      .from("notes")
      .select("*")
      .eq("user_id", user.id)
      .eq("course_id", courseId)
      .order("updated_at", { ascending: false });
    const canvasesQuery = supabase
      .from("canvas_boards")
      .select("*")
      .eq("user_id", user.id)
      .eq("course_id", courseId)
      .order("updated_at", { ascending: false });

    const [docsRes, notesRes, canvasesRes, clarifyRes] = await Promise.all([
      supabase
        .from("documents")
        .select("*")
        .eq("user_id", user.id)
        .eq("course_id", courseId)
        .eq("is_snapshot", false)
        .order("updated_at", { ascending: false }),
      targetChapterId === null
        ? notesQuery.is("chapter_id", null)
        : notesQuery.eq("chapter_id", targetChapterId),
      targetChapterId === null
        ? canvasesQuery.is("chapter_id", null)
        : canvasesQuery.eq("chapter_id", targetChapterId),
      supabase
        .from("clarify_items")
        .select("*")
        .eq("user_id", user.id)
        .eq("course_id", courseId)
        .order("created_at", { ascending: false }),
    ]);

    if (docsRes.error) {
      throw new Error(`Failed to fetch documents: ${docsRes.error.message}`);
    }
    if (notesRes.error) {
      throw new Error(`Failed to fetch notes: ${notesRes.error.message}`);
    }
    if (canvasesRes.error) {
      throw new Error(
        `Failed to fetch canvas_boards: ${canvasesRes.error.message}`
      );
    }
    if (clarifyRes.error) {
      throw new Error(
        `Failed to fetch clarify_items: ${clarifyRes.error.message}`
      );
    }

    let notes = (notesRes.data ?? []) as Note[];
    let canvasBoards = (canvasesRes.data ?? []) as CanvasBoard[];

    if (notes.length === 0) {
      const createdNote = await this.createNote({
        course_id: courseId,
        chapter_id: targetChapterId,
        title: isGeneral ? `Ghi chú chung: ${course.name}` : `Ghi chú: ${chapter.title}`,
        content_json: { type: "doc", content: [{ type: "paragraph" }] },
        content_text: "",
      });
      notes = [createdNote];
    }

    if (canvasBoards.length === 0) {
      const createdCanvas = await this.createCanvasBoard({
        course_id: courseId,
        chapter_id: targetChapterId,
        title: isGeneral ? `Bảng vẽ chung: ${course.name}` : `Bảng vẽ: ${chapter.title}`,
      });
      canvasBoards = [createdCanvas];
    }

    for (const note of notes) {
      this.noteMetaCache.set(note.id, note);
    }
    for (const board of canvasBoards) {
      this.canvasMetaCache.set(board.id, board);
    }

    const documents = ((docsRes.data ?? []) as StudyDocument[])
      .filter((doc) => !doc.deleted_at)
      .slice()
      .sort((a, b) => {
        const aMatch = a.chapter_id === targetChapterId ? 1 : 0;
        const bMatch = b.chapter_id === targetChapterId ? 1 : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
        return b.updated_at.localeCompare(a.updated_at);
      });

    const clarifyItems = ((clarifyRes.data ?? []) as ClarifyItem[]).filter(
      (item) => isGeneral || item.chapter_id === chapterId || item.chapter_id === null
    );

    return {
      course,
      chapter,
      documents,
      notes,
      canvasBoards,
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
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data, error } = await supabase
      .from("notes")
      .insert({
        user_id: user.id,
        course_id: parsed.course_id,
        chapter_id: parsed.chapter_id ?? null,
        title: parsed.title,
        content_json: parsed.content_json ?? {
          type: "doc",
          content: [{ type: "paragraph" }],
        },
        content_text: parsed.content_text ?? "",
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to create note: ${error.message}`);
    }

    const note = data as Note;
    this.noteMetaCache.set(note.id, note);
    return note;
  }

  private async resolveSessionUserIdOffline(): Promise<string> {
    try {
      const supabase = this.getClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      return session?.user?.id ?? "";
    } catch {
      return "";
    }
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
    const updatedAt = new Date().toISOString();
    const cached = this.noteMetaCache.get(noteId);

    const buildOptimisticNote = (userId: string): Note => {
      const optimistic: Note = {
        id: noteId,
        user_id: cached?.user_id || userId,
        course_id: cached?.course_id ?? "",
        chapter_id: cached?.chapter_id ?? null,
        title: parsed.title ?? cached?.title ?? "Ghi chú",
        content_json: parsed.content_json,
        content_text: parsed.content_text,
        updated_at: updatedAt,
        created_at: cached?.created_at ?? updatedAt,
      };
      this.noteMetaCache.set(noteId, optimistic);
      return optimistic;
    };

    const queueOffline = async (): Promise<{
      note: Note;
      syncState: SyncState;
    }> => {
      await queuePendingSync({
        entityType: "note",
        entityId: noteId,
        updatedAt,
        payload: {
          ...(parsed.title !== undefined ? { title: parsed.title } : {}),
          content_json: parsed.content_json,
          content_text: parsed.content_text,
        },
      });
      const userId = await this.resolveSessionUserIdOffline();
      return {
        note: buildOptimisticNote(userId),
        syncState: "offline",
      };
    };

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return queueOffline();
    }

    try {
      const supabase = this.getClient();
      const user = await this.requireUser();

      const updatePayload: Record<string, unknown> = {
        content_json: parsed.content_json,
        content_text: parsed.content_text,
        updated_at: updatedAt,
      };
      if (parsed.title !== undefined) {
        updatePayload.title = parsed.title;
      }

      const { data, error } = await supabase
        .from("notes")
        .update(updatePayload)
        .eq("id", noteId)
        .eq("user_id", user.id)
        .select("*")
        .single();

      if (error) {
        if (isNetworkFailure(error)) {
          return queueOffline();
        }
        throw new Error(`Failed to save note: ${error.message}`);
      }

      const saved = data as Note;
      this.noteMetaCache.set(saved.id, saved);
      await removePendingSyncItem(`note:${noteId}`).catch(() => undefined);
      return { note: saved, syncState: "cloud" };
    } catch (err) {
      if (isNetworkFailure(err)) {
        return queueOffline();
      }
      throw err;
    }
  }

  async updateNoteChapter(
    noteId: string,
    chapterId: string | null
  ): Promise<Note> {
    const supabase = this.getClient();
    const user = await this.requireUser();
    const updatedAt = new Date().toISOString();

    const { data, error } = await supabase
      .from("notes")
      .update({ chapter_id: chapterId, updated_at: updatedAt })
      .eq("id", noteId)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Không thể chuyển chương cho ghi chú: ${error.message}`);
    }

    const updated = data as Note;
    this.noteMetaCache.set(updated.id, updated);
    return updated;
  }

  async deleteNote(id: string): Promise<void> {
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { error } = await supabase
      .from("notes")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      throw new Error(`Không thể xóa ghi chú: ${error.message}`);
    }
    this.noteMetaCache.delete(id);
    await removePendingSyncItem(`note:${id}`).catch(() => undefined);
  }

  async listCanvasBoards(
    courseId: string,
    chapterId: string | null
  ): Promise<CanvasBoard[]> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    const targetChapterId = !chapterId || chapterId === "general" ? null : chapterId;
    let query = supabase
      .from("canvas_boards")
      .select("*")
      .eq("user_id", user.id)
      .eq("course_id", courseId)
      .order("updated_at", { ascending: false });

    query =
      targetChapterId === null
        ? query.is("chapter_id", null)
        : query.eq("chapter_id", targetChapterId);

    const { data, error } = await query;
    if (error) {
      throw new Error(`Failed to fetch canvas_boards: ${error.message}`);
    }
    const boards = (data ?? []) as CanvasBoard[];
    for (const board of boards) {
      this.canvasMetaCache.set(board.id, board);
    }
    return boards;
  }

  async createCanvasBoard(input: {
    course_id: string;
    chapter_id?: string | null;
    title: string;
  }): Promise<CanvasBoard> {
    const parsed = createCanvasBoardSchema.parse(input);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data, error } = await supabase
      .from("canvas_boards")
      .insert({
        user_id: user.id,
        course_id: parsed.course_id,
        chapter_id: parsed.chapter_id ?? null,
        title: parsed.title,
        scene_json: { elements: [], appState: {} },
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to create canvas_board: ${error.message}`);
    }

    const board = data as CanvasBoard;
    this.canvasMetaCache.set(board.id, board);
    return board;
  }

  async saveCanvasBoard(
    canvasId: string,
    patch: { title?: string; scene_json: Record<string, unknown> }
  ): Promise<{ canvas: CanvasBoard; syncState: SyncState }> {
    const parsed = saveCanvasBoardPatchSchema.parse(patch);
    const updatedAt = new Date().toISOString();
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

    const cached = this.canvasMetaCache.get(canvasId);
    const buildOptimisticCanvas = (userId: string): CanvasBoard => {
      const optimistic: CanvasBoard = {
        id: canvasId,
        user_id: cached?.user_id || userId,
        course_id: cached?.course_id ?? "",
        chapter_id: cached?.chapter_id ?? null,
        title: parsed.title ?? cached?.title ?? "Bảng vẽ",
        scene_json: cleanedScene as unknown as CanvasSceneJson,
        updated_at: updatedAt,
        created_at: cached?.created_at ?? updatedAt,
      };
      this.canvasMetaCache.set(canvasId, optimistic);
      return optimistic;
    };

    const queueOffline = async (): Promise<{
      canvas: CanvasBoard;
      syncState: SyncState;
    }> => {
      await queuePendingSync({
        entityType: "canvas",
        entityId: canvasId,
        updatedAt,
        payload: {
          ...(parsed.title !== undefined ? { title: parsed.title } : {}),
          scene_json: cleanedScene,
        },
      });
      const userId = await this.resolveSessionUserIdOffline();
      return {
        canvas: buildOptimisticCanvas(userId),
        syncState: "offline",
      };
    };

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return queueOffline();
    }

    try {
      const supabase = this.getClient();
      const user = await this.requireUser();

      const updatePayload: Record<string, unknown> = {
        scene_json: cleanedScene,
        updated_at: updatedAt,
      };
      if (parsed.title !== undefined) {
        updatePayload.title = parsed.title;
      }

      const { data, error } = await supabase
        .from("canvas_boards")
        .update(updatePayload)
        .eq("id", canvasId)
        .eq("user_id", user.id)
        .select("*")
        .single();

      if (error) {
        if (isNetworkFailure(error)) {
          return queueOffline();
        }
        throw new Error(`Failed to save canvas_board: ${error.message}`);
      }

      const saved = data as CanvasBoard;
      this.canvasMetaCache.set(saved.id, saved);
      await removePendingSyncItem(`canvas:${canvasId}`).catch(() => undefined);
      return { canvas: saved, syncState: "cloud" };
    } catch (err) {
      if (isNetworkFailure(err)) {
        return queueOffline();
      }
      throw err;
    }
  }

  async deleteCanvasBoard(id: string): Promise<void> {
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { error } = await supabase
      .from("canvas_boards")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      throw new Error(`Không thể xóa bảng vẽ: ${error.message}`);
    }
    this.canvasMetaCache.delete(id);
    await removePendingSyncItem(`canvas:${id}`).catch(() => undefined);
  }

  async flushOfflineSyncQueue(): Promise<{ syncedCount: number }> {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return { syncedCount: 0 };
    }

    const items = await getPendingSyncItems();
    if (items.length === 0) {
      return { syncedCount: 0 };
    }

    const supabase = this.getClient();
    const user = await this.requireUser();
    let syncedCount = 0;

    for (const item of items) {
      const payload =
        typeof item.payload === "object" && item.payload !== null
          ? (item.payload as Record<string, unknown>)
          : null;

      if (!payload) {
        await removePendingSyncItem(item.id);
        continue;
      }

      try {
        if (item.entityType === "note") {
          const updatePayload: Record<string, unknown> = {
            content_json: payload.content_json ?? {},
            content_text:
              typeof payload.content_text === "string"
                ? payload.content_text
                : "",
            updated_at: item.updatedAt,
          };
          if (typeof payload.title === "string" && payload.title.trim()) {
            updatePayload.title = payload.title.trim();
          }

          const { data, error } = await supabase
            .from("notes")
            .update(updatePayload)
            .eq("id", item.entityId)
            .eq("user_id", user.id)
            .select("*")
            .maybeSingle();

          if (error) {
            if (isNetworkFailure(error)) break;
            throw new Error(`Failed to flush note sync: ${error.message}`);
          }

          if (data) {
            this.noteMetaCache.set(item.entityId, data as Note);
          }
          await removePendingSyncItem(item.id);
          syncedCount++;
        } else if (item.entityType === "canvas") {
          const rawScene =
            typeof payload.scene_json === "object" &&
            payload.scene_json !== null
              ? (payload.scene_json as Record<string, unknown>)
              : { elements: [], appState: {} };
          const { cleanedScene } = stripDataUrlsFromScene(rawScene);

          const updatePayload: Record<string, unknown> = {
            scene_json: cleanedScene,
            updated_at: item.updatedAt,
          };
          if (typeof payload.title === "string" && payload.title.trim()) {
            updatePayload.title = payload.title.trim();
          }

          const { data, error } = await supabase
            .from("canvas_boards")
            .update(updatePayload)
            .eq("id", item.entityId)
            .eq("user_id", user.id)
            .select("*")
            .maybeSingle();

          if (error) {
            if (isNetworkFailure(error)) break;
            throw new Error(`Failed to flush canvas sync: ${error.message}`);
          }

          if (data) {
            this.canvasMetaCache.set(item.entityId, data as CanvasBoard);
          }
          await removePendingSyncItem(item.id);
          syncedCount++;
        }
      } catch (err) {
        if (isNetworkFailure(err)) {
          break;
        }
        throw err;
      }
    }

    return { syncedCount };
  }

  async createClarifyItem(input: CreateClarifyInput): Promise<ClarifyItem> {
    const parsed = createClarifyItemSchema.parse(input);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data, error } = await supabase
      .from("clarify_items")
      .insert({
        user_id: user.id,
        course_id: parsed.course_id,
        chapter_id: parsed.chapter_id ?? null,
        document_id: parsed.document_id ?? null,
        page_number: parsed.page_number ?? null,
        snapshot_drive_file_id: parsed.snapshot_drive_file_id ?? null,
        title: parsed.title,
        detail_markdown: parsed.detail_markdown ?? null,
        priority: parsed.priority ?? "normal",
        status: "open",
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to create clarify_item: ${error.message}`);
    }

    await this.ensureTomorrowPrepChecklists();

    return data as ClarifyItem;
  }

  // ==========================================================================
  // Phase 4: Ebbinghaus Spaced Repetition & Clarify Issue Tracker
  // ==========================================================================

  async listClarifyItems(
    filters?: ClarifyFilters
  ): Promise<ClarifyItemListEntry[]> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    let clarifyQuery = supabase
      .from("clarify_items")
      .select("*")
      .eq("user_id", user.id);

    if (filters?.courseId) {
      clarifyQuery = clarifyQuery.eq("course_id", filters.courseId);
    }
    if (filters?.chapterId) {
      clarifyQuery = clarifyQuery.eq("chapter_id", filters.chapterId);
    }
    if (filters?.status && filters.status !== "all") {
      clarifyQuery = clarifyQuery.eq("status", filters.status);
    }
    if (filters?.priority && filters.priority !== "all") {
      clarifyQuery = clarifyQuery.eq("priority", filters.priority);
    }

    const [clarifyRes, coursesRes, chaptersRes, docsRes] = await Promise.all([
      clarifyQuery,
      supabase.from("courses").select("*").eq("user_id", user.id),
      supabase.from("chapters").select("*").eq("user_id", user.id),
      supabase.from("documents").select("*").eq("user_id", user.id),
    ]);

    if (clarifyRes.error) {
      throw new Error(`Failed to list clarify_items: ${clarifyRes.error.message}`);
    }
    if (coursesRes.error) {
      throw new Error(`Failed to list courses: ${coursesRes.error.message}`);
    }
    if (chaptersRes.error) {
      throw new Error(`Failed to list chapters: ${chaptersRes.error.message}`);
    }
    if (docsRes.error) {
      throw new Error(`Failed to list documents: ${docsRes.error.message}`);
    }

    return buildClarifyItemListEntries({
      clarifyItems: (clarifyRes.data ?? []) as ClarifyItem[],
      courses: (coursesRes.data ?? []) as Course[],
      chapters: (chaptersRes.data ?? []) as Chapter[],
      documents: (docsRes.data ?? []) as StudyDocument[],
      filters,
    });
  }

  async updateClarifyItem(
    id: string,
    patch: UpdateClarifyInput
  ): Promise<ClarifyItem> {
    const parsed = updateClarifyItemSchema.parse(patch);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data: existingRow, error: fetchErr } = await supabase
      .from("clarify_items")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchErr) {
      throw new Error(`Failed to fetch clarify_item: ${fetchErr.message}`);
    }
    if (!existingRow) {
      throw new Error("Không tìm thấy mục Kiến thức cần làm rõ.");
    }

    const existing = existingRow as ClarifyItem;
    const updatePayload: Record<string, unknown> = {};

    if (parsed.title !== undefined) updatePayload.title = parsed.title;
    if (parsed.detail_markdown !== undefined) {
      updatePayload.detail_markdown = parsed.detail_markdown;
    }
    if (parsed.priority !== undefined) updatePayload.priority = parsed.priority;
    if (parsed.resolution_note !== undefined) {
      updatePayload.resolution_note = parsed.resolution_note;
    }
    if (parsed.chapter_id !== undefined) {
      updatePayload.chapter_id = parsed.chapter_id || null;
    }
    if (parsed.document_id !== undefined) {
      updatePayload.document_id = parsed.document_id || null;
    }
    if (parsed.page_number !== undefined) {
      updatePayload.page_number = parsed.page_number;
    }

    if (parsed.status !== undefined) {
      updatePayload.status = parsed.status;
      if (parsed.status === "resolved") {
        updatePayload.resolved_at =
          existing.status === "resolved" && existing.resolved_at
            ? existing.resolved_at
            : new Date().toISOString();
      } else {
        updatePayload.resolved_at = null;
      }
    }

    const { data, error } = await supabase
      .from("clarify_items")
      .update(updatePayload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to update clarify_item: ${error.message}`);
    }

    await this.ensureTomorrowPrepChecklists();

    return data as ClarifyItem;
  }

  async deleteClarifyItem(id: string): Promise<void> {
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { error } = await supabase
      .from("clarify_items")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      throw new Error(`Failed to delete clarify_item: ${error.message}`);
    }

    await this.ensureTomorrowPrepChecklists();
  }

  async appendClarifyResolutionToChapterNote(
    clarifyItemId: string
  ): Promise<{ note: Note; clarifyItem: ClarifyItem }> {
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data: clarifyRow, error: clarifyErr } = await supabase
      .from("clarify_items")
      .select("*")
      .eq("id", clarifyItemId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (clarifyErr) {
      throw new Error(`Failed to fetch clarify_item: ${clarifyErr.message}`);
    }
    if (!clarifyRow) {
      throw new Error("Không tìm thấy mục Kiến thức cần làm rõ.");
    }

    const clarifyItem = clarifyRow as ClarifyItem;
    if (!clarifyItem.chapter_id) {
      throw new Error(
        "Mục này chưa gắn với chương học nào nên không thể chuyển vào ghi chú chương."
      );
    }

    const { data: notesRows, error: notesErr } = await supabase
      .from("notes")
      .select("*")
      .eq("user_id", user.id)
      .eq("course_id", clarifyItem.course_id)
      .eq("chapter_id", clarifyItem.chapter_id)
      .order("updated_at", { ascending: false })
      .limit(1);

    if (notesErr) {
      throw new Error(`Failed to fetch chapter note: ${notesErr.message}`);
    }

    let primaryNote = ((notesRows ?? []) as Note[])[0] ?? null;
    if (!primaryNote) {
      const { data: chapterRow } = await supabase
        .from("chapters")
        .select("title")
        .eq("id", clarifyItem.chapter_id)
        .eq("user_id", user.id)
        .maybeSingle();

      const chapterTitle =
        (chapterRow as { title?: string } | null)?.title ?? "Chương học";

      primaryNote = await this.createNote({
        course_id: clarifyItem.course_id,
        chapter_id: clarifyItem.chapter_id,
        title: `Ghi chú: ${chapterTitle}`,
        content_json: { type: "doc", content: [{ type: "paragraph" }] },
        content_text: "",
      });
    }

    this.noteMetaCache.set(primaryNote.id, primaryNote);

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
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    let query = supabase
      .from("review_schedules")
      .select("*")
      .eq("user_id", user.id);

    if (courseId) {
      query = query.eq("course_id", courseId);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Failed to list review_schedules: ${error.message}`);
    }

    return sortReviewSchedules((data ?? []) as ReviewSchedule[]);
  }

  async activateChapterEbbinghaus(
    courseId: string,
    chapterId: string
  ): Promise<ReviewSchedule> {
    const supabase = this.getClient();
    const user = await this.requireUser();
    const tomorrowDate = getVnDateString(1);

    const { data, error } = await supabase
      .from("review_schedules")
      .upsert(
        {
          user_id: user.id,
          course_id: courseId,
          chapter_id: chapterId,
          stage_index: 0,
          next_review_date: tomorrowDate,
          is_mastered: false,
        },
        { onConflict: "user_id,chapter_id" }
      )
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to activate Ebbinghaus review: ${error.message}`);
    }

    return data as ReviewSchedule;
  }

  async submitReviewRating(
    reviewId: string,
    rating: ReviewRating
  ): Promise<ReviewSchedule> {
    const parsedRating = reviewRatingSchema.parse(rating);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data: existingRow, error: fetchErr } = await supabase
      .from("review_schedules")
      .select("*")
      .eq("id", reviewId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchErr) {
      throw new Error(`Failed to fetch review_schedule: ${fetchErr.message}`);
    }
    if (!existingRow) {
      throw new Error("Không tìm thấy lịch ôn tập.");
    }

    const existing = existingRow as ReviewSchedule;
    const calc = calculateNextReview(existing.stage_index, parsedRating);

    const { data, error } = await supabase
      .from("review_schedules")
      .update({
        stage_index: calc.stageIndex,
        next_review_date: calc.nextReviewDate,
        last_reviewed_at: new Date().toISOString(),
        is_mastered: calc.isMastered,
      })
      .eq("id", reviewId)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to submit review rating: ${error.message}`);
    }

    return data as ReviewSchedule;
  }

  async scheduleWeakChaptersForTomorrow(
    courseId: string,
    chapterIds: string[]
  ): Promise<ReviewSchedule[]> {
    const uniqueIds = Array.from(
      new Set(chapterIds.map((id) => id.trim()).filter(Boolean))
    );
    if (uniqueIds.length === 0) return [];

    const supabase = this.getClient();
    const user = await this.requireUser();
    const tomorrowDate = getVnDateString(1);

    const payload = uniqueIds.map((chapterId) => ({
      user_id: user.id,
      course_id: courseId,
      chapter_id: chapterId,
      stage_index: 0,
      next_review_date: tomorrowDate,
      is_mastered: false,
    }));

    const { data, error } = await supabase
      .from("review_schedules")
      .upsert(payload, { onConflict: "user_id,chapter_id" })
      .select("*");

    if (error) {
      throw new Error(
        `Failed to schedule weak chapters for tomorrow: ${error.message}`
      );
    }

    return (data ?? []) as ReviewSchedule[];
  }

  async listChapterQuestions(
    chapterId: string,
    limit = 5
  ): Promise<Question[]> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    const { data, error } = await supabase
      .from("questions")
      .select("*")
      .eq("user_id", user.id)
      .eq("chapter_id", chapterId);

    if (error) {
      throw new Error(`Failed to list chapter questions: ${error.message}`);
    }

    return selectChapterQuestions((data ?? []) as Question[], chapterId, limit);
  }

  // ==========================================================================
  // Phase 5: Study Guides, Question Bank & Exam History
  // ==========================================================================

  async listStudyGuides(courseId?: string): Promise<StudyGuide[]> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    let query = supabase
      .from("study_guides")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });

    if (courseId) {
      query = query.eq("course_id", courseId);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Failed to list study_guides: ${error.message}`);
    }

    return sortStudyGuides((data ?? []) as StudyGuide[]);
  }

  async createStudyGuide(input: CreateStudyGuideInput): Promise<StudyGuide> {
    const parsed = createStudyGuideSchema.parse(input);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data, error } = await supabase
      .from("study_guides")
      .insert({
        user_id: user.id,
        course_id: parsed.course_id,
        chapter_id: parsed.chapter_id || null,
        title: parsed.title,
        outline_json: normalizeStudyGuideTopics(parsed.outline_json),
        source: parsed.source ?? "manual",
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to create study_guide: ${error.message}`);
    }

    return data as StudyGuide;
  }

  async updateStudyGuide(
    id: string,
    patch: UpdateStudyGuideInput
  ): Promise<StudyGuide> {
    const parsed = updateStudyGuideSchema.parse(patch);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (parsed.chapter_id !== undefined) {
      updatePayload.chapter_id = parsed.chapter_id || null;
    }
    if (parsed.title !== undefined) {
      updatePayload.title = parsed.title;
    }
    if (parsed.outline_json !== undefined) {
      updatePayload.outline_json = normalizeStudyGuideTopics(parsed.outline_json);
    }
    if (parsed.source !== undefined) {
      updatePayload.source = parsed.source;
    }

    const { data, error } = await supabase
      .from("study_guides")
      .update(updatePayload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to update study_guide: ${error.message}`);
    }

    return data as StudyGuide;
  }

  async deleteStudyGuide(id: string): Promise<void> {
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { error } = await supabase
      .from("study_guides")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      throw new Error(`Failed to delete study_guide: ${error.message}`);
    }
  }

  async listQuestions(filters?: QuestionFilters): Promise<Question[]> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    let query = supabase
      .from("questions")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (filters?.courseId) {
      query = query.eq("course_id", filters.courseId);
    }
    if (filters?.chapterId) {
      query = query.eq("chapter_id", filters.chapterId);
    }
    if (filters?.difficulty && filters.difficulty !== "all") {
      query = query.eq("difficulty", filters.difficulty);
    }
    if (filters?.questionType && filters.questionType !== "all") {
      query = query.eq("question_type", filters.questionType);
    }
    if (filters?.mistakesOnly) {
      query = query.gt("wrong_count", 0).lt("consecutive_correct", 2);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Failed to list questions: ${error.message}`);
    }

    return filterQuestionsList((data ?? []) as Question[], filters);
  }

  async createQuestion(input: CreateQuestionInput): Promise<Question> {
    const [created] = await this.createQuestionsBatch([input]);
    return created;
  }

  async createQuestionsBatch(
    inputs: CreateQuestionInput[]
  ): Promise<Question[]> {
    if (inputs.length === 0) return [];

    const supabase = this.getClient();
    const user = await this.requireUser();

    const rows = inputs.map((raw) => {
      const parsed = createQuestionSchema.parse(raw);
      return {
        user_id: user.id,
        course_id: parsed.course_id,
        chapter_id: parsed.chapter_id || null,
        question_type: parsed.question_type,
        difficulty: parsed.difficulty ?? "medium",
        prompt_md: parsed.prompt_md,
        options: parsed.options,
        correct_option_ids: parsed.correct_option_ids,
        explanation_md: parsed.explanation_md || null,
        source_page: parsed.source_page || null,
      };
    });

    const BATCH_SIZE = 100;
    const saved: Question[] = [];
    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const chunk = rows.slice(i, i + BATCH_SIZE);
      const { data, error } = await supabase
        .from("questions")
        .insert(chunk)
        .select("*");

      if (error) {
        throw new Error(`Failed to create questions: ${error.message}`);
      }
      saved.push(...((data ?? []) as Question[]));
    }

    return saved;
  }

  async updateQuestion(
    id: string,
    patch: UpdateQuestionInput
  ): Promise<Question> {
    const parsed = updateQuestionSchema.parse(patch);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data: existingRow, error: fetchErr } = await supabase
      .from("questions")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchErr) {
      throw new Error(`Failed to fetch question: ${fetchErr.message}`);
    }
    if (!existingRow) {
      throw new Error("Không tìm thấy câu hỏi.");
    }

    const existing = existingRow as Question;
    const merged: Question = {
      ...existing,
      chapter_id:
        parsed.chapter_id !== undefined
          ? parsed.chapter_id || null
          : existing.chapter_id,
      question_type: parsed.question_type ?? existing.question_type,
      difficulty: parsed.difficulty ?? existing.difficulty,
      prompt_md: parsed.prompt_md ?? existing.prompt_md,
      options: parsed.options ?? existing.options,
      correct_option_ids:
        parsed.correct_option_ids ?? existing.correct_option_ids,
      explanation_md:
        parsed.explanation_md !== undefined
          ? parsed.explanation_md || null
          : existing.explanation_md,
      source_page:
        parsed.source_page !== undefined
          ? parsed.source_page || null
          : existing.source_page,
      wrong_count: parsed.wrong_count ?? existing.wrong_count,
      consecutive_correct:
        parsed.consecutive_correct ?? existing.consecutive_correct,
    };

    validateMergedQuestionConsistency(merged);

    const updatePayload: Record<string, unknown> = {};
    if (parsed.chapter_id !== undefined) {
      updatePayload.chapter_id = merged.chapter_id;
    }
    if (parsed.question_type !== undefined) {
      updatePayload.question_type = merged.question_type;
    }
    if (parsed.difficulty !== undefined) {
      updatePayload.difficulty = merged.difficulty;
    }
    if (parsed.prompt_md !== undefined) {
      updatePayload.prompt_md = merged.prompt_md;
    }
    if (parsed.options !== undefined) {
      updatePayload.options = merged.options;
    }
    if (parsed.correct_option_ids !== undefined) {
      updatePayload.correct_option_ids = merged.correct_option_ids;
    }
    if (parsed.explanation_md !== undefined) {
      updatePayload.explanation_md = merged.explanation_md;
    }
    if (parsed.source_page !== undefined) {
      updatePayload.source_page = merged.source_page;
    }
    if (parsed.wrong_count !== undefined) {
      updatePayload.wrong_count = merged.wrong_count;
    }
    if (parsed.consecutive_correct !== undefined) {
      updatePayload.consecutive_correct = merged.consecutive_correct;
    }

    if (Object.keys(updatePayload).length === 0) {
      return existing;
    }

    const { data, error } = await supabase
      .from("questions")
      .update(updatePayload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to update question: ${error.message}`);
    }

    return data as Question;
  }

  async deleteQuestion(id: string): Promise<void> {
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { error } = await supabase
      .from("questions")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      throw new Error(`Failed to delete question: ${error.message}`);
    }
  }

  async listExamSessions(courseId?: string): Promise<ExamSession[]> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    let query = supabase
      .from("exam_sessions")
      .select("*")
      .eq("user_id", user.id)
      .order("started_at", { ascending: false });

    if (courseId) {
      query = query.eq("course_id", courseId);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Failed to list exam_sessions: ${error.message}`);
    }

    return sortExamSessions(((data ?? []) as ExamSession[]).map(normalizeExamSessionRow));
  }

  // ==========================================================================
  // Phase 6: Exam Simulator Engine & Grading
  // ==========================================================================

  async createExamSession(input: CreateExamSessionInput): Promise<ExamSession> {
    const parsed = createExamSessionSchema.parse(input);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const [{ data: courseRow, error: courseErr }, { data: questionRows, error: qErr }] =
      await Promise.all([
        supabase
          .from("courses")
          .select("*")
          .eq("id", parsed.course_id)
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("questions")
          .select("*")
          .eq("course_id", parsed.course_id)
          .eq("user_id", user.id),
      ]);

    if (courseErr) {
      throw new Error(`Failed to load course: ${courseErr.message}`);
    }
    if (!courseRow) {
      throw new Error("Môn học không tồn tại.");
    }
    if (qErr) {
      throw new Error(`Failed to load questions: ${qErr.message}`);
    }

    const course = courseRow as Course;
    const chapterIds = Array.from(new Set(parsed.chapter_ids ?? []));
    const { selectedQuestions, questionOrder, initialAnswers } =
      selectExamQuestions((questionRows ?? []) as Question[], {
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

    const { data, error } = await supabase
      .from("exam_sessions")
      .insert({
        user_id: user.id,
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
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to create exam_session: ${error.message}`);
    }

    return normalizeExamSessionRow(data as ExamSession);
  }

  async getExamSession(sessionId: string): Promise<ExamSessionDetail | null> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return null;

    const { data: sessionRow, error: sessionErr } = await supabase
      .from("exam_sessions")
      .select("*")
      .eq("id", sessionId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (sessionErr) {
      throw new Error(`Failed to fetch exam_session: ${sessionErr.message}`);
    }
    if (!sessionRow) return null;

    const session = normalizeExamSessionRow(sessionRow as ExamSession);
    const orderIds =
      session.question_order.length > 0
        ? session.question_order
        : session.answers_json.map((a) => a.question_id);

    const [
      { data: courseRow, error: courseErr },
      { data: chapterRows, error: chapterErr },
      questionsResult,
    ] = await Promise.all([
      supabase
        .from("courses")
        .select("*")
        .eq("id", session.course_id)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("chapters")
        .select("*")
        .eq("course_id", session.course_id)
        .eq("user_id", user.id)
        .order("order_index", { ascending: true }),
      orderIds.length > 0
        ? supabase
            .from("questions")
            .select("*")
            .eq("course_id", session.course_id)
            .eq("user_id", user.id)
            .in("id", orderIds)
        : Promise.resolve({ data: [] as Question[], error: null }),
    ]);

    if (courseErr) {
      throw new Error(`Failed to fetch course for exam_session: ${courseErr.message}`);
    }
    if (!courseRow) return null;
    if (chapterErr) {
      throw new Error(`Failed to fetch chapters for exam_session: ${chapterErr.message}`);
    }
    if (questionsResult.error) {
      throw new Error(
        `Failed to fetch questions for exam_session: ${questionsResult.error.message}`
      );
    }

    const questions = orderQuestionsBySession(
      (questionsResult.data ?? []) as Question[],
      session
    );

    return {
      session,
      course: courseRow as Course,
      chapters: (chapterRows ?? []) as Chapter[],
      questions,
    };
  }

  async saveExamProgress(
    sessionId: string,
    patch: SaveExamProgressInput
  ): Promise<ExamSession> {
    const parsed = saveExamProgressSchema.parse(patch);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data: existingRow, error: fetchErr } = await supabase
      .from("exam_sessions")
      .select("*")
      .eq("id", sessionId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchErr) {
      throw new Error(`Failed to fetch exam_session: ${fetchErr.message}`);
    }
    if (!existingRow) {
      throw new Error("Không tìm thấy phiên thi.");
    }

    const existing = normalizeExamSessionRow(existingRow as ExamSession);
    if (existing.submitted_at !== null) {
      return existing;
    }

    const updatePayload: Record<string, unknown> = {};
    if (parsed.answers_json !== undefined) {
      updatePayload.answers_json = parsed.answers_json;
    }
    if (parsed.tab_switch_count !== undefined) {
      updatePayload.tab_switch_count = parsed.tab_switch_count;
    }

    if (Object.keys(updatePayload).length === 0) {
      return existing;
    }

    const { data: updatedRow, error: updateErr } = await supabase
      .from("exam_sessions")
      .update(updatePayload)
      .eq("id", sessionId)
      .eq("user_id", user.id)
      .is("submitted_at", null)
      .select("*")
      .maybeSingle();

    if (updateErr) {
      throw new Error(`Failed to save exam progress: ${updateErr.message}`);
    }

    if (!updatedRow) {
      const { data: refetched } = await supabase
        .from("exam_sessions")
        .select("*")
        .eq("id", sessionId)
        .eq("user_id", user.id)
        .single();
      return normalizeExamSessionRow(refetched as ExamSession);
    }

    return normalizeExamSessionRow(updatedRow as ExamSession);
  }

  async submitExamSession(
    sessionId: string,
    finalAnswers: ExamAnswerRecord[],
    tabSwitchCount?: number
  ): Promise<ExamSessionDetail> {
    const parsedAnswers = examAnswerRecordSchema.array().parse(finalAnswers);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const detail = await this.getExamSession(sessionId);
    if (!detail) {
      throw new Error("Không tìm thấy phiên thi.");
    }

    if (detail.session.submitted_at !== null) {
      return detail;
    }

    const graded = gradeExamSession(detail.questions, parsedAnswers);
    const submittedAtIso = new Date().toISOString();
    const nextTabSwitchCount =
      tabSwitchCount !== undefined
        ? Math.max(0, Math.trunc(tabSwitchCount))
        : detail.session.tab_switch_count;

    const { data: updatedRow, error: updateErr } = await supabase
      .from("exam_sessions")
      .update({
        submitted_at: submittedAtIso,
        score_10: graded.score10,
        correct_count: graded.correctCount,
        total_questions: graded.totalQuestions,
        chapter_breakdown: graded.chapterBreakdown,
        answers_json: graded.gradedAnswers,
        tab_switch_count: nextTabSwitchCount,
      })
      .eq("id", sessionId)
      .eq("user_id", user.id)
      .is("submitted_at", null)
      .select("*")
      .maybeSingle();

    if (updateErr) {
      throw new Error(`Failed to submit exam_session: ${updateErr.message}`);
    }

    if (!updatedRow) {
      const refetched = await this.getExamSession(sessionId);
      if (!refetched) {
        throw new Error("Không tìm thấy phiên thi.");
      }
      return refetched;
    }

    const masteryResults = await Promise.all(
      graded.questionMasteryUpdates.map((u) =>
        supabase
          .from("questions")
          .update({
            wrong_count: u.wrong_count,
            consecutive_correct: u.consecutive_correct,
          })
          .eq("id", u.questionId)
          .eq("user_id", user.id)
      )
    );

    const failedMastery = masteryResults.find((r) => r.error);
    if (failedMastery?.error) {
      throw new Error(
        `Failed to update question mastery: ${failedMastery.error.message}`
      );
    }

    const masteryMap = new Map(
      graded.questionMasteryUpdates.map((u) => [u.questionId, u])
    );

    const updatedQuestions = detail.questions.map((q) => {
      const update = masteryMap.get(q.id);
      if (!update) return q;
      return {
        ...q,
        wrong_count: update.wrong_count,
        consecutive_correct: update.consecutive_correct,
      };
    });

    return {
      session: normalizeExamSessionRow(updatedRow as ExamSession),
      course: detail.course,
      chapters: detail.chapters,
      questions: updatedQuestions,
    };
  }

  // ==========================================================================
  // StudyOS v1.1 Nursing Edition: Global Search, Milestones & Catch-Up Spread
  // ==========================================================================

  async searchAll(query: string): Promise<GlobalSearchResult> {
    const trimmed = query.trim();
    if (!trimmed) {
      return buildGlobalSearchResult({
        query: "",
        courses: [],
        documents: [],
        notes: [],
        pdfAnnotations: [],
        clarifyItems: [],
        studyGuides: [],
        questions: [],
      });
    }

    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) {
      return buildGlobalSearchResult({
        query: trimmed,
        courses: [],
        documents: [],
        notes: [],
        pdfAnnotations: [],
        clarifyItems: [],
        studyGuides: [],
        questions: [],
      });
    }

    const [
      coursesRes,
      docsRes,
      notesRes,
      annRes,
      clarifyRes,
      guidesRes,
      questionsRes,
    ] = await Promise.all([
      supabase.from("courses").select("*").eq("user_id", user.id),
      supabase
        .from("documents")
        .select("*")
        .eq("user_id", user.id)
        .eq("is_snapshot", false),
      supabase.from("notes").select("*").eq("user_id", user.id),
      supabase.from("pdf_annotations").select("*").eq("user_id", user.id),
      supabase.from("clarify_items").select("*").eq("user_id", user.id),
      supabase.from("study_guides").select("*").eq("user_id", user.id),
      supabase.from("questions").select("*").eq("user_id", user.id),
    ]);

    return buildGlobalSearchResult({
      query: trimmed,
      courses: (coursesRes.data ?? []) as Course[],
      documents: (docsRes.data ?? []) as StudyDocument[],
      notes: (notesRes.data ?? []) as Note[],
      pdfAnnotations: (annRes.data ?? []) as PdfAnnotation[],
      clarifyItems: (clarifyRes.data ?? []) as ClarifyItem[],
      studyGuides: (guidesRes.data ?? []) as StudyGuide[],
      questions: (questionsRes.data ?? []) as Question[],
    });
  }

  async listMilestones(courseId?: string): Promise<CourseMilestone[]> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    let query = supabase
      .from("course_milestones")
      .select("*")
      .eq("user_id", user.id);

    if (courseId) {
      query = query.eq("course_id", courseId);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Failed to list course_milestones: ${error.message}`);
    }

    return sortCourseMilestones((data ?? []) as CourseMilestone[]);
  }

  async createMilestone(input: CreateMilestoneInput): Promise<CourseMilestone> {
    const parsed = createMilestoneSchema.parse(input);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { data, error } = await supabase
      .from("course_milestones")
      .insert({
        user_id: user.id,
        course_id: parsed.course_id,
        title: parsed.title,
        milestone_type: parsed.milestone_type,
        due_at: new Date(parsed.due_at).toISOString(),
        location: parsed.location ?? null,
        note: parsed.note ?? null,
        is_done: parsed.is_done ?? false,
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to create course_milestone: ${error.message}`);
    }

    await this.ensureTomorrowPrepChecklists().catch(() => undefined);

    return data as CourseMilestone;
  }

  async updateMilestone(
    id: string,
    patch: UpdateMilestoneInput
  ): Promise<CourseMilestone> {
    const parsed = updateMilestoneSchema.parse(patch);
    const supabase = this.getClient();
    const user = await this.requireUser();

    const updatePayload: Record<string, unknown> = {};
    if (parsed.course_id !== undefined) updatePayload.course_id = parsed.course_id;
    if (parsed.title !== undefined) updatePayload.title = parsed.title;
    if (parsed.milestone_type !== undefined) {
      updatePayload.milestone_type = parsed.milestone_type;
    }
    if (parsed.due_at !== undefined) {
      updatePayload.due_at = new Date(parsed.due_at).toISOString();
    }
    if (parsed.location !== undefined) updatePayload.location = parsed.location;
    if (parsed.note !== undefined) updatePayload.note = parsed.note;
    if (parsed.is_done !== undefined) updatePayload.is_done = parsed.is_done;

    const { data, error } = await supabase
      .from("course_milestones")
      .update(updatePayload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Failed to update course_milestone: ${error.message}`);
    }

    await this.ensureTomorrowPrepChecklists().catch(() => undefined);

    return data as CourseMilestone;
  }

  async deleteMilestone(id: string): Promise<void> {
    const supabase = this.getClient();
    const user = await this.requireUser();

    const { error } = await supabase
      .from("course_milestones")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      throw new Error(`Failed to delete course_milestone: ${error.message}`);
    }

    await this.ensureTomorrowPrepChecklists().catch(() => undefined);
  }

  async spreadOverdueReviews(spreadDays = 3): Promise<ReviewSchedule[]> {
    const supabase = this.getClient();
    const user = await this.requireUser();
    const todayVnDate = getVnDateString(0);

    const { data: overdueRows, error: fetchErr } = await supabase
      .from("review_schedules")
      .select("*")
      .eq("user_id", user.id)
      .eq("is_mastered", false)
      .lt("next_review_date", todayVnDate);

    if (fetchErr) {
      throw new Error(
        `Failed to fetch overdue review_schedules: ${fetchErr.message}`
      );
    }

    const overdue = (overdueRows ?? []) as ReviewSchedule[];
    if (overdue.length === 0) return [];

    const updates = calculateCatchUpSpread(overdue, todayVnDate, spreadDays);

    const results = await Promise.all(
      updates.map((u) =>
        supabase
          .from("review_schedules")
          .update({ next_review_date: u.next_review_date })
          .eq("id", u.id)
          .eq("user_id", user.id)
          .select("*")
          .single()
      )
    );

    const failed = results.find((r) => r.error);
    if (failed?.error) {
      throw new Error(
        `Failed to spread overdue review_schedules: ${failed.error.message}`
      );
    }

    return sortReviewSchedules(
      results.map((r) => r.data as ReviewSchedule).filter(Boolean)
    );
  }

  // ==========================================================================
  // Study Timer / Pomodoro & Daily Course Goals (with localStorage fallback if 0008 unmigrated)
  // ==========================================================================

  private readFallbackTimerList<T>(key: string): T[] {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }

  private writeFallbackTimerList<T>(key: string, rows: T[]): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(key, JSON.stringify(rows));
    } catch {
      // Ignore storage quota issues
    }
  }

  private isMissingTimerTableError(message: string): boolean {
    const lower = message.toLowerCase();
    return (
      lower.includes("does not exist") ||
      lower.includes("pgrst205") ||
      lower.includes("schema cache")
    );
  }

  async listStudySessions(fromDate: string, toDate: string): Promise<StudySession[]> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    const fallbackKey = `tha_cloud_timer_sessions_${user.id}`;
    const { data, error } = await supabase
      .from("study_sessions")
      .select("*")
      .eq("user_id", user.id)
      .gte("study_date", fromDate)
      .lte("study_date", toDate)
      .order("ended_at", { ascending: false });

    if (error) {
      if (this.isMissingTimerTableError(error.message)) {
        return this.readFallbackTimerList<StudySession>(fallbackKey)
          .filter((s) => s.study_date >= fromDate && s.study_date <= toDate)
          .sort((a, b) => b.ended_at.localeCompare(a.ended_at));
      }
      throw new Error(`Failed to fetch study_sessions: ${error.message}`);
    }

    return (data ?? []) as StudySession[];
  }

  async createStudySession(input: CreateStudySessionInput): Promise<StudySession> {
    const supabase = this.getClient();
    const user = await this.requireUser();
    const fallbackKey = `tha_cloud_timer_sessions_${user.id}`;

    const payload = {
      user_id: user.id,
      course_id: input.course_id,
      mode: input.mode,
      phase: input.phase,
      planned_seconds: Math.max(0, Math.round(input.planned_seconds)),
      actual_seconds: Math.max(0, Math.round(input.actual_seconds)),
      started_at: input.started_at,
      ended_at: input.ended_at,
      study_date: input.study_date,
      completed: Boolean(input.completed),
    };

    const { data, error } = await supabase
      .from("study_sessions")
      .insert(payload)
      .select("*")
      .single();

    if (error) {
      if (this.isMissingTimerTableError(error.message) || isNetworkFailure(error)) {
        const localRow: StudySession = {
          id:
            typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
              ? crypto.randomUUID()
              : `sess-${Date.now()}`,
          ...payload,
          created_at: new Date().toISOString(),
        };
        const existing = this.readFallbackTimerList<StudySession>(fallbackKey);
        this.writeFallbackTimerList(fallbackKey, [localRow, ...existing]);
        return localRow;
      }
      throw new Error(`Failed to create study_session: ${error.message}`);
    }

    return data as StudySession;
  }

  async listStudyGoals(dateStr: string): Promise<StudyGoal[]> {
    const supabase = this.getClient();
    const user = await this.getCurrentSessionUser();
    if (!user) return [];

    const fallbackKey = `tha_cloud_timer_goals_${user.id}`;
    const { data, error } = await supabase
      .from("study_goals")
      .select("*")
      .eq("user_id", user.id)
      .or(`repeat_daily.eq.true,target_date.eq.${dateStr}`)
      .order("updated_at", { ascending: false });

    if (error) {
      if (this.isMissingTimerTableError(error.message)) {
        return this.readFallbackTimerList<StudyGoal>(fallbackKey)
          .filter((g) => g.repeat_daily || g.target_date === dateStr)
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
      }
      throw new Error(`Failed to fetch study_goals: ${error.message}`);
    }

    return (data ?? []) as StudyGoal[];
  }

  async upsertStudyGoal(input: UpsertStudyGoalInput): Promise<StudyGoal> {
    const supabase = this.getClient();
    const user = await this.requireUser();
    const fallbackKey = `tha_cloud_timer_goals_${user.id}`;
    const clampedMinutes = Math.max(5, Math.min(1440, Math.round(input.target_minutes)));
    const nowIso = new Date().toISOString();

    const saveLocalGoal = (): StudyGoal => {
      const existing = this.readFallbackTimerList<StudyGoal>(fallbackKey);
      const matched = input.id
        ? existing.find((g) => g.id === input.id)
        : existing.find(
            (g) =>
              g.course_id === input.course_id &&
              ((input.repeat_daily && g.repeat_daily) || g.target_date === input.target_date)
          );
      if (matched) {
        const updated: StudyGoal = {
          ...matched,
          course_id: input.course_id,
          target_date: input.target_date,
          repeat_daily: input.repeat_daily,
          target_minutes: clampedMinutes,
          updated_at: nowIso,
        };
        this.writeFallbackTimerList(
          fallbackKey,
          existing.map((g) => (g.id === matched.id ? updated : g))
        );
        return updated;
      }
      const created: StudyGoal = {
        id:
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `goal-${Date.now()}`,
        user_id: user.id,
        course_id: input.course_id,
        target_date: input.target_date,
        repeat_daily: input.repeat_daily,
        target_minutes: clampedMinutes,
        created_at: nowIso,
        updated_at: nowIso,
      };
      this.writeFallbackTimerList(fallbackKey, [created, ...existing]);
      return created;
    };

    try {
      const currentGoals = await this.listStudyGoals(input.target_date);
      const matched = input.id
        ? currentGoals.find((g) => g.id === input.id)
        : currentGoals.find(
            (g) =>
              g.course_id === input.course_id &&
              ((input.repeat_daily && g.repeat_daily) || g.target_date === input.target_date)
          );

      if (matched) {
        const { data, error } = await supabase
          .from("study_goals")
          .update({
            target_date: input.target_date,
            repeat_daily: input.repeat_daily,
            target_minutes: clampedMinutes,
            updated_at: nowIso,
          })
          .eq("id", matched.id)
          .eq("user_id", user.id)
          .select("*")
          .single();

        if (error) {
          if (this.isMissingTimerTableError(error.message)) return saveLocalGoal();
          throw new Error(`Failed to update study_goal: ${error.message}`);
        }
        return data as StudyGoal;
      }

      const { data, error } = await supabase
        .from("study_goals")
        .insert({
          user_id: user.id,
          course_id: input.course_id,
          target_date: input.target_date,
          repeat_daily: input.repeat_daily,
          target_minutes: clampedMinutes,
        })
        .select("*")
        .single();

      if (error) {
        if (this.isMissingTimerTableError(error.message)) return saveLocalGoal();
        throw new Error(`Failed to create study_goal: ${error.message}`);
      }
      return data as StudyGoal;
    } catch (err) {
      if (isNetworkFailure(err)) return saveLocalGoal();
      throw err;
    }
  }

  async deleteStudyGoal(id: string): Promise<void> {
    const supabase = this.getClient();
    const user = await this.requireUser();
    const fallbackKey = `tha_cloud_timer_goals_${user.id}`;

    const { error } = await supabase
      .from("study_goals")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      if (this.isMissingTimerTableError(error.message)) {
        const existing = this.readFallbackTimerList<StudyGoal>(fallbackKey);
        this.writeFallbackTimerList(
          fallbackKey,
          existing.filter((g) => g.id !== id)
        );
        return;
      }
      throw new Error(`Failed to delete study_goal: ${error.message}`);
    }
  }
}

function normalizeExamSessionRow(row: ExamSession): ExamSession {
  return {
    ...row,
    chapter_ids: Array.isArray(row.chapter_ids) ? row.chapter_ids : [],
    question_order: Array.isArray(row.question_order) ? row.question_order : [],
    answers_json: Array.isArray(row.answers_json) ? row.answers_json : [],
    chapter_breakdown:
      row.chapter_breakdown && typeof row.chapter_breakdown === "object"
        ? row.chapter_breakdown
        : {},
    score_10:
      row.score_10 === null || row.score_10 === undefined
        ? null
        : Number(row.score_10),
  };
}

export function createSupabaseRepository(): SupabaseRepository {
  return new SupabaseRepository();
}
