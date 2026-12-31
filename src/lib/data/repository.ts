import { z } from "zod";
import { compressReviewsForUpcomingExams } from "@/lib/ebbinghaus";
import {
  DEFAULT_REMINDER_OFFSETS_MINUTES,
  MAX_REMINDER_OFFSETS,
  MAX_REMINDER_OFFSET_MINUTES,
  MIN_REMINDER_OFFSET_MINUTES,
  normalizeReminderOffsets,
} from "@/lib/push-reminders";
import { QuizImportQuestionSchema } from "@/lib/schemas/ai-import";
import {
  buildTomorrowPrepItems,
  diffDaysVn,
  expandClassesForDate,
  getVnDateString,
  getVnDayOfWeekFromDate,
  mergePrepChecklistItems,
  type DashboardScheduleItem,
} from "@/lib/timetable";
import type {
  AnnotationType,
  CanvasBoard,
  Chapter,
  ChapterStatus,
  ClarifyItem,
  ClarifyPriority,
  ClarifyStatus,
  ClassSchedule,
  ColorToken,
  Course,
  CourseCategory,
  CourseMilestone,
  DeliveryMode,
  Difficulty,
  DocumentFileType,
  DocumentFolder,
  ExamAnswerRecord,
  ExamMode,
  ExamSession,
  GlobalSearchCategory,
  GlobalSearchHit,
  GlobalSearchResult,
  MilestoneType,
  Note,
  PdfAnnotation,
  PdfAnnotationPosition,
  PrepChecklist,
  PrepChecklistItem,
  Question,
  QuestionOption,
  QuestionType,
  RecurrenceType,
  ReviewRating,
  ReviewSchedule,
  SafeUserSettings,
  ScheduleException,
  Semester,
  SessionType,
  StudyDocument,
  StudyGoal,
  StudyGuide,
  StudyGuideSource,
  StudyGuideTopic,
  StudySession,
  StudyTimerMode,
  StudyTimerPhase,
  ThemeMode,
  UserSettings,
  WeekParity,
  ExceptionType,
} from "@/types/database";

export type { DashboardScheduleItem };

export interface SessionUser {
  id: string;
  email: string | null;
  displayName: string | null;
  isDemo: boolean;
}

export interface UpdateUserSettingsInput {
  display_name?: string | null;
  student_id?: string | null;
  major?: string | null;
  school?: string | null;
  academic_year?: string | null;
  bio?: string | null;
  avatar_emoji?: string | null;
  profile_completed?: boolean;
  theme?: ThemeMode;
  ai_model?: string;
  push_enabled?: boolean;
  prep_reminder_time?: string;
  class_reminder_enabled?: boolean;
  class_reminder_offsets_minutes?: number[];
  exam_reminder_enabled?: boolean;
  exam_reminder_offsets_minutes?: number[];
}

export interface CreateSemesterInput {
  name: string;
  start_date: string;
  end_date: string;
  is_active?: boolean;
}

export interface UpdateSemesterInput {
  name?: string;
  start_date?: string;
  end_date?: string;
  is_active?: boolean;
}

export interface CreateCourseInput {
  semester_id: string;
  code?: string | null;
  name: string;
  credits?: number;
  category: CourseCategory;
  color_token?: ColorToken;
  emoji?: string;
  instructor_name?: string | null;
  target_grade?: string | null;
  archived_at?: string | null;
}

export interface UpdateCourseInput {
  semester_id?: string;
  code?: string | null;
  name?: string;
  credits?: number;
  category?: CourseCategory;
  color_token?: ColorToken;
  emoji?: string;
  instructor_name?: string | null;
  target_grade?: string | null;
  archived_at?: string | null;
}

export interface CreateChapterInput {
  course_id: string;
  title: string;
  description?: string | null;
  order_index?: number;
  status?: ChapterStatus;
}

export interface UpdateChapterInput {
  title?: string;
  description?: string | null;
  order_index?: number;
  status?: ChapterStatus;
  completed_at?: string | null;
}

export interface CreateClassScheduleInput {
  course_id: string;
  session_type: SessionType;
  day_of_week?: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  start_time: string;
  end_time: string;
  room?: string | null;
  instructor?: string | null;
  start_week?: number;
  end_week?: number;
  week_parity?: WeekParity;
  recurrence_type?: RecurrenceType;
  start_date?: string | null;
  repeat_until?: string | null;
  repeat_days?: Array<1 | 2 | 3 | 4 | 5 | 6 | 7> | null;
  delivery_mode?: DeliveryMode;
  meeting_url?: string | null;
  meeting_platform?: string | null;
}

export interface UpdateClassScheduleInput {
  course_id?: string;
  session_type?: SessionType;
  day_of_week?: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  start_time?: string;
  end_time?: string;
  room?: string | null;
  instructor?: string | null;
  start_week?: number;
  end_week?: number;
  week_parity?: WeekParity;
  recurrence_type?: RecurrenceType;
  start_date?: string | null;
  repeat_until?: string | null;
  repeat_days?: Array<1 | 2 | 3 | 4 | 5 | 6 | 7> | null;
  delivery_mode?: DeliveryMode;
  meeting_url?: string | null;
  meeting_platform?: string | null;
}

export interface CreateScheduleExceptionInput {
  schedule_id: string;
  exception_date: string;
  exception_type: ExceptionType;
  new_date?: string | null;
  new_start_time?: string | null;
  new_end_time?: string | null;
  new_room?: string | null;
  new_delivery_mode?: DeliveryMode | null;
  new_meeting_url?: string | null;
  note?: string | null;
}

export type SyncState = "cloud" | "offline" | "demo";

export interface CreateDocumentFolderInput {
  course_id: string;
  parent_folder_id?: string | null;
  name: string;
  order_index?: number;
}

export interface UpdateDocumentFolderInput {
  name?: string;
  parent_folder_id?: string | null;
  order_index?: number;
}

export interface CreateDocumentInput {
  course_id: string;
  chapter_id?: string | null;
  folder_id?: string | null;
  title: string;
  file_type: DocumentFileType;
  mime_type: string;
  drive_file_id: string;
  file_size_bytes: number;
  page_count?: number | null;
  last_read_page?: number;
  is_snapshot?: boolean;
  linked_document_id?: string | null;
  external_url?: string | null;
  link_tag?: string | null;
}

export interface UpdateDocumentInput {
  title?: string;
  chapter_id?: string | null;
  folder_id?: string | null;
  page_count?: number | null;
  last_read_page?: number;
  linked_document_id?: string | null;
  external_url?: string | null;
  link_tag?: string | null;
}

export interface CreatePdfAnnotationInput {
  document_id: string;
  page_number: number;
  annotation_type: AnnotationType;
  color?: string;
  selected_text?: string | null;
  note_content?: string | null;
  position_data: PdfAnnotationPosition;
}

export interface ChapterWorkspaceData {
  course: Course;
  chapter: Chapter;
  documents: StudyDocument[];
  notes: Note[];
  canvasBoards: CanvasBoard[];
  clarifyItems: ClarifyItem[];
}

export interface CreateClarifyInput {
  course_id: string;
  chapter_id?: string | null;
  document_id?: string | null;
  page_number?: number | null;
  snapshot_drive_file_id?: string | null;
  title: string;
  detail_markdown?: string | null;
  priority?: ClarifyPriority;
}

export interface UpdateClarifyInput {
  title?: string;
  detail_markdown?: string | null;
  priority?: ClarifyPriority;
  status?: ClarifyStatus;
  resolution_note?: string | null;
  chapter_id?: string | null;
  document_id?: string | null;
  page_number?: number | null;
}

export interface ClarifyFilters {
  courseId?: string;
  status?: ClarifyStatus | "all";
  priority?: ClarifyPriority | "all";
  chapterId?: string;
}

export interface ClarifyItemListEntry {
  item: ClarifyItem;
  course: Course | null;
  chapter: Chapter | null;
  document: StudyDocument | null;
}

export interface StudyGuideTopicInput {
  id?: string;
  topic: string;
  summary_md: string;
  key_formulas?: string[];
  common_traps?: string | null;
  mastered?: boolean;
}

export interface CreateStudyGuideInput {
  course_id: string;
  chapter_id?: string | null;
  title: string;
  outline_json?: StudyGuideTopicInput[];
  source?: StudyGuideSource;
}

export interface UpdateStudyGuideInput {
  chapter_id?: string | null;
  title?: string;
  outline_json?: StudyGuideTopicInput[];
  source?: StudyGuideSource;
}

export interface QuestionFilters {
  courseId?: string;
  chapterId?: string;
  difficulty?: Difficulty | "all";
  questionType?: QuestionType | "all";
  mistakesOnly?: boolean;
}

export interface CreateQuestionInput {
  course_id: string;
  chapter_id?: string | null;
  question_type: QuestionType;
  difficulty?: Difficulty;
  prompt_md: string;
  options: QuestionOption[];
  correct_option_ids: string[];
  explanation_md?: string | null;
  source_page?: string | null;
}

export interface UpdateQuestionInput {
  chapter_id?: string | null;
  question_type?: QuestionType;
  difficulty?: Difficulty;
  prompt_md?: string;
  options?: QuestionOption[];
  correct_option_ids?: string[];
  explanation_md?: string | null;
  source_page?: string | null;
  wrong_count?: number;
  consecutive_correct?: number;
}

export interface CreateExamSessionInput {
  course_id: string;
  title?: string;
  mode: ExamMode;
  chapter_ids?: string[];
  mistakes_only?: boolean;
  count: number;
  difficulty?: Difficulty | "all";
  shuffle_questions?: boolean;
  shuffle_options?: boolean;
  duration_minutes?: number | null;
}

export interface ExamSessionDetail {
  session: ExamSession;
  course: Course;
  chapters: Chapter[];
  questions: Question[];
}

export interface SaveExamProgressInput {
  answers_json?: ExamAnswerRecord[];
  tab_switch_count?: number;
}

export interface CourseListItem {
  course: Course;
  chapters: Chapter[];
  openClarifyCount: number;
  documentCount: number;
}

export interface CourseHubData {
  course: Course;
  semester: Semester | null;
  chapters: Chapter[];
  schedules: ClassSchedule[];
  exceptions: ScheduleException[];
  documents: StudyDocument[];
  trashedDocuments: StudyDocument[];
  folders: DocumentFolder[];
  notes: Note[];
  clarifyItems: ClarifyItem[];
  openClarifyCount: number;
  latestExam: ExamSession | null;
  stats: {
    completedChapters: number;
    totalChapters: number;
    documentCount: number;
    noteCount: number;
    openClarifyCount: number;
  };
}

export interface TimetableData {
  semesters: Semester[];
  activeSemester: Semester | null;
  selectedSemester: Semester | null;
  courses: Course[];
  schedules: ClassSchedule[];
  exceptions: ScheduleException[];
  milestones: CourseMilestone[];
}

export interface CreateMilestoneInput {
  course_id: string;
  title: string;
  milestone_type: MilestoneType;
  due_at: string;
  location?: string | null;
  note?: string | null;
  is_done?: boolean;
}

export interface UpdateMilestoneInput {
  course_id?: string;
  title?: string;
  milestone_type?: MilestoneType;
  due_at?: string;
  location?: string | null;
  note?: string | null;
  is_done?: boolean;
}

export interface DashboardReviewItem {
  review: ReviewSchedule;
  chapter: Chapter;
  course: Course;
  isOverdue: boolean;
  isExamCompressed?: boolean;
  daysUntilExam?: number;
  upcomingExamTitle?: string;
}

export interface DashboardSummary {
  todayDate: string;
  tomorrowDate: string;
  activeSemester: Semester | null;
  todayClasses: DashboardScheduleItem[];
  tomorrowClasses: DashboardScheduleItem[];
  dueReviews: DashboardReviewItem[];
  upcomingMilestones: Array<{
    milestone: CourseMilestone;
    course: Course;
    daysUntil: number;
  }>;
  overdueReviewCount: number;
  openClarifyCount: number;
  recentClarifyItems: Array<{ item: ClarifyItem; course: Course | null }>;
  tomorrowPrepChecklists: Array<{ checklist: PrepChecklist; course: Course }>;
  courses: Course[];
  stats: {
    totalCourses: number;
    completedChapters: number;
    totalChapters: number;
    totalQuestions: number;
    mistakeCount: number;
  };
}

export interface StudyOSRepository {
  readonly mode: "demo" | "supabase";
  getCurrentSessionUser(): Promise<SessionUser | null>;
  getUserSettings(): Promise<SafeUserSettings | null>;
  updateUserSettings(patch: UpdateUserSettingsInput): Promise<SafeUserSettings>;
  signOut(): Promise<void>;
  getOpenClarifyCount(): Promise<number>;
  getDashboardSummary(): Promise<DashboardSummary>;

  // Phase 2: Semesters
  listSemesters(): Promise<Semester[]>;
  createSemester(input: CreateSemesterInput): Promise<Semester>;
  updateSemester(id: string, patch: UpdateSemesterInput): Promise<Semester>;
  deleteSemester(id: string): Promise<void>;

  // Phase 2: Courses & Course Hub
  listCourses(semesterId?: string): Promise<CourseListItem[]>;
  createCourse(input: CreateCourseInput): Promise<Course>;
  updateCourse(id: string, patch: UpdateCourseInput): Promise<Course>;
  setCourseArchived(
    id: string,
    archived: boolean
  ): Promise<{ course: Course; completedMilestonesCount: number }>;
  deleteCourse(id: string): Promise<void>;
  getCourseHubData(courseId: string): Promise<CourseHubData | null>;

  // Phase 2: Chapters
  listChapters(courseId: string): Promise<Chapter[]>;
  createChapter(input: CreateChapterInput): Promise<Chapter>;
  updateChapter(id: string, patch: UpdateChapterInput): Promise<Chapter>;
  reorderChapters(courseId: string, orderedChapterIds: string[]): Promise<Chapter[]>;
  deleteChapter(id: string): Promise<void>;

  // Phase 2: Credit Timetable & Schedule Exceptions
  getTimetableData(semesterId?: string): Promise<TimetableData>;
  createClassSchedule(input: CreateClassScheduleInput): Promise<ClassSchedule>;
  updateClassSchedule(
    id: string,
    patch: UpdateClassScheduleInput
  ): Promise<ClassSchedule>;
  deleteClassSchedule(id: string): Promise<void>;
  createScheduleException(
    input: CreateScheduleExceptionInput
  ): Promise<ScheduleException>;
  deleteScheduleException(id: string): Promise<void>;

  // Phase 2: Tomorrow Prep Checklists
  ensureTomorrowPrepChecklists(): Promise<
    Array<{ checklist: PrepChecklist; course: Course }>
  >;
  togglePrepChecklistItem(
    checklistId: string,
    itemId: string,
    done: boolean
  ): Promise<PrepChecklist>;
  addPrepChecklistItem(checklistId: string, text: string): Promise<PrepChecklist>;
  deletePrepChecklistItem(
    checklistId: string,
    itemId: string
  ): Promise<PrepChecklist>;

  // Phase 3: Library Documents, Folders, PDF Annotations, Chapter Workspace, Offline Sync & Clarify
  listDocumentFolders(courseId: string): Promise<DocumentFolder[]>;
  createDocumentFolder(input: CreateDocumentFolderInput): Promise<DocumentFolder>;
  updateDocumentFolder(
    id: string,
    patch: UpdateDocumentFolderInput
  ): Promise<DocumentFolder>;
  deleteDocumentFolder(id: string): Promise<void>;

  listDocuments(
    courseId?: string,
    includeSnapshots?: boolean
  ): Promise<StudyDocument[]>;
  listTrashedDocuments(courseId?: string): Promise<StudyDocument[]>;
  getDocument(documentId: string): Promise<StudyDocument | null>;
  createDocument(input: CreateDocumentInput): Promise<StudyDocument>;
  updateDocument(id: string, patch: UpdateDocumentInput): Promise<StudyDocument>;
  softDeleteDocument(id: string): Promise<StudyDocument>;
  restoreDocument(id: string): Promise<StudyDocument>;
  deleteDocument(id: string): Promise<void>;

  listPdfAnnotations(documentId: string): Promise<PdfAnnotation[]>;
  createPdfAnnotation(input: CreatePdfAnnotationInput): Promise<PdfAnnotation>;
  updatePdfAnnotation(
    id: string,
    patch: {
      note_content?: string | null;
      color?: string;
      position_data?: PdfAnnotationPosition;
    }
  ): Promise<PdfAnnotation>;
  deletePdfAnnotation(id: string): Promise<void>;

  getChapterWorkspaceData(
    courseId: string,
    chapterId: string
  ): Promise<ChapterWorkspaceData | null>;
  createNote(input: {
    course_id: string;
    chapter_id?: string | null;
    title: string;
    content_json?: Record<string, unknown>;
    content_text?: string | null;
  }): Promise<Note>;
  saveNote(
    noteId: string,
    patch: {
      title?: string;
      content_json: Record<string, unknown>;
      content_text: string;
    }
  ): Promise<{ note: Note; syncState: SyncState }>;
  updateNoteChapter(noteId: string, chapterId: string | null): Promise<Note>;
  deleteNote(id: string): Promise<void>;
  listCanvasBoards(courseId: string, chapterId: string | null): Promise<CanvasBoard[]>;
  createCanvasBoard(input: {
    course_id: string;
    chapter_id?: string | null;
    title: string;
  }): Promise<CanvasBoard>;
  saveCanvasBoard(
    canvasId: string,
    patch: { title?: string; scene_json: Record<string, unknown> }
  ): Promise<{ canvas: CanvasBoard; syncState: SyncState }>;
  deleteCanvasBoard(id: string): Promise<void>;
  flushOfflineSyncQueue(): Promise<{ syncedCount: number }>;
  createClarifyItem(input: CreateClarifyInput): Promise<ClarifyItem>;

  // Phase 4: Ebbinghaus Spaced Repetition & Clarify Issue Tracker
  listClarifyItems(filters?: ClarifyFilters): Promise<ClarifyItemListEntry[]>;
  updateClarifyItem(id: string, patch: UpdateClarifyInput): Promise<ClarifyItem>;
  deleteClarifyItem(id: string): Promise<void>;
  appendClarifyResolutionToChapterNote(
    clarifyItemId: string
  ): Promise<{ note: Note; clarifyItem: ClarifyItem }>;
  listReviewSchedules(courseId?: string): Promise<ReviewSchedule[]>;
  activateChapterEbbinghaus(
    courseId: string,
    chapterId: string
  ): Promise<ReviewSchedule>;
  submitReviewRating(
    reviewId: string,
    rating: ReviewRating
  ): Promise<ReviewSchedule>;
  scheduleWeakChaptersForTomorrow(
    courseId: string,
    chapterIds: string[]
  ): Promise<ReviewSchedule[]>;
  listChapterQuestions(chapterId: string, limit?: number): Promise<Question[]>;

  // Phase 5: Study Guides, Question Bank & Exam History
  listStudyGuides(courseId?: string): Promise<StudyGuide[]>;
  createStudyGuide(input: CreateStudyGuideInput): Promise<StudyGuide>;
  updateStudyGuide(
    id: string,
    patch: UpdateStudyGuideInput
  ): Promise<StudyGuide>;
  deleteStudyGuide(id: string): Promise<void>;
  listQuestions(filters?: QuestionFilters): Promise<Question[]>;
  createQuestion(input: CreateQuestionInput): Promise<Question>;
  createQuestionsBatch(inputs: CreateQuestionInput[]): Promise<Question[]>;
  updateQuestion(id: string, patch: UpdateQuestionInput): Promise<Question>;
  deleteQuestion(id: string): Promise<void>;
  listExamSessions(courseId?: string): Promise<ExamSession[]>;

  // Phase 6: Exam Simulator Engine & Grading
  createExamSession(input: CreateExamSessionInput): Promise<ExamSession>;
  getExamSession(sessionId: string): Promise<ExamSessionDetail | null>;
  saveExamProgress(
    sessionId: string,
    patch: SaveExamProgressInput
  ): Promise<ExamSession>;
  submitExamSession(
    sessionId: string,
    finalAnswers: ExamAnswerRecord[],
    tabSwitchCount?: number
  ): Promise<ExamSessionDetail>;

  // StudyOS v1.1 Nursing Edition: Global Search, Milestones & Catch-Up Spread
  searchAll(query: string): Promise<GlobalSearchResult>;
  listMilestones(courseId?: string): Promise<CourseMilestone[]>;
  createMilestone(input: CreateMilestoneInput): Promise<CourseMilestone>;
  updateMilestone(
    id: string,
    patch: UpdateMilestoneInput
  ): Promise<CourseMilestone>;
  deleteMilestone(id: string): Promise<void>;
  spreadOverdueReviews(spreadDays?: number): Promise<ReviewSchedule[]>;

  // Study Timer / Pomodoro & Daily Course Goals
  listStudySessions(fromDate: string, toDate: string): Promise<StudySession[]>;
  createStudySession(input: CreateStudySessionInput): Promise<StudySession>;
  listStudyGoals(dateStr: string): Promise<StudyGoal[]>;
  upsertStudyGoal(input: UpsertStudyGoalInput): Promise<StudyGoal>;
  deleteStudyGoal(id: string): Promise<void>;
}

export interface CreateStudySessionInput {
  course_id: string;
  mode: StudyTimerMode;
  phase: StudyTimerPhase;
  planned_seconds: number;
  actual_seconds: number;
  started_at: string;
  ended_at: string;
  study_date: string;
  completed: boolean;
}

export interface UpsertStudyGoalInput {
  id?: string;
  course_id: string;
  target_date: string;
  repeat_daily: boolean;
  target_minutes: number;
}

// ============================================================================
// Shared Validation & Normalization Helpers
// ============================================================================

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

export function normalizeTimeString(value: string): string {
  const trimmed = value.trim();
  const match = timeRegex.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid time format (expected HH:MM or HH:MM:SS): "${value}"`);
  }
  return `${match[1]}:${match[2]}:${match[3] ?? "00"}`;
}

export function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const courseCategorySchema = z.enum([
  "general",
  "foundation",
  "major",
  "elective",
  "other",
]);

const colorTokenSchema = z.enum([
  "lavender",
  "mint",
  "peach",
  "sky",
  "rose",
  "butter",
  "sage",
  "slate",
]);

const chapterStatusSchema = z.enum(["not_started", "in_progress", "completed"]);
const sessionTypeSchema = z.enum(["lecture", "lab", "seminar"]);
const weekParitySchema = z.enum(["all", "odd", "even"]);
const recurrenceTypeSchema = z.enum(["once", "weekly"]);
const deliveryModeSchema = z.enum(["offline", "online"]);
const exceptionTypeSchema = z.enum([
  "cancelled",
  "rescheduled",
  "room_changed",
  "switched_online",
]);
const dayOfWeekSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
]);

export const updateUserSettingsSchema = z.object({
  display_name: z.string().trim().max(120).nullable().optional(),
  student_id: z.string().trim().max(40).nullable().optional(),
  major: z.string().trim().max(120).nullable().optional(),
  school: z.string().trim().max(160).nullable().optional(),
  academic_year: z.string().trim().max(40).nullable().optional(),
  bio: z.string().trim().max(500).nullable().optional(),
  avatar_emoji: z.string().trim().max(16).nullable().optional(),
  profile_completed: z.boolean().optional(),
  theme: z.enum(["light", "dark", "system"]).optional(),
  ai_model: z.string().trim().min(1).max(120).optional(),
  push_enabled: z.boolean().optional(),
  prep_reminder_time: z.string().trim().min(1).max(32).optional(),
  class_reminder_enabled: z.boolean().optional(),
  class_reminder_offsets_minutes: z
    .array(
      z
        .number()
        .int()
        .min(MIN_REMINDER_OFFSET_MINUTES)
        .max(MAX_REMINDER_OFFSET_MINUTES)
    )
    .max(MAX_REMINDER_OFFSETS)
    .optional(),
  exam_reminder_enabled: z.boolean().optional(),
  exam_reminder_offsets_minutes: z
    .array(
      z
        .number()
        .int()
        .min(MIN_REMINDER_OFFSET_MINUTES)
        .max(MAX_REMINDER_OFFSET_MINUTES)
    )
    .max(MAX_REMINDER_OFFSETS)
    .optional(),
});

export const createSemesterSchema = z
  .object({
    name: z.string().trim().min(1, "Tên học kỳ không được để trống"),
    start_date: z.string().regex(dateRegex, "Ngày bắt đầu không hợp lệ"),
    end_date: z.string().regex(dateRegex, "Ngày kết thúc không hợp lệ"),
    is_active: z.boolean().optional(),
  })
  .refine((data) => data.start_date <= data.end_date, {
    message: "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu",
    path: ["end_date"],
  });

export const updateSemesterSchema = z.object({
  name: z.string().trim().min(1, "Tên học kỳ không được để trống").optional(),
  start_date: z.string().regex(dateRegex, "Ngày bắt đầu không hợp lệ").optional(),
  end_date: z.string().regex(dateRegex, "Ngày kết thúc không hợp lệ").optional(),
  is_active: z.boolean().optional(),
});

export const createCourseSchema = z.object({
  semester_id: z.string().trim().min(1, "Thiếu semester_id"),
  code: z.string().trim().max(32).nullable().optional(),
  name: z.string().trim().min(1, "Tên môn học không được để trống"),
  credits: z.number().int().min(0).max(30).optional(),
  category: courseCategorySchema,
  color_token: colorTokenSchema.optional(),
  emoji: z.string().trim().min(1).max(16).optional(),
  instructor_name: z.string().trim().max(120).nullable().optional(),
  target_grade: z.string().trim().max(16).nullable().optional(),
  archived_at: z.string().datetime().nullable().optional(),
});

export const updateCourseSchema = z.object({
  semester_id: z.string().trim().min(1).optional(),
  code: z.string().trim().max(32).nullable().optional(),
  name: z.string().trim().min(1, "Tên môn học không được để trống").optional(),
  credits: z.number().int().min(0).max(30).optional(),
  category: courseCategorySchema.optional(),
  color_token: colorTokenSchema.optional(),
  emoji: z.string().trim().min(1).max(16).optional(),
  instructor_name: z.string().trim().max(120).nullable().optional(),
  target_grade: z.string().trim().max(16).nullable().optional(),
  archived_at: z.string().datetime().nullable().optional(),
});

export const createChapterSchema = z.object({
  course_id: z.string().trim().min(1, "Thiếu course_id"),
  title: z.string().trim().min(1, "Tên chương không được để trống"),
  description: z.string().trim().nullable().optional(),
  order_index: z.number().int().min(0).optional(),
  status: chapterStatusSchema.optional(),
});

export const updateChapterSchema = z.object({
  title: z.string().trim().min(1, "Tên chương không được để trống").optional(),
  description: z.string().trim().nullable().optional(),
  order_index: z.number().int().min(0).optional(),
  status: chapterStatusSchema.optional(),
  completed_at: z.string().nullable().optional(),
});

export const createClassScheduleSchema = z.object({
  course_id: z.string().trim().min(1, "Thiếu course_id"),
  session_type: sessionTypeSchema,
  day_of_week: dayOfWeekSchema.optional(),
  start_time: z.string().min(1),
  end_time: z.string().min(1),
  room: z.string().trim().max(64).nullable().optional(),
  instructor: z.string().trim().max(120).nullable().optional(),
  start_week: z.number().int().min(1).max(52).optional(),
  end_week: z.number().int().min(1).max(52).optional(),
  week_parity: weekParitySchema.optional(),
  recurrence_type: recurrenceTypeSchema.optional(),
  start_date: z.string().regex(dateRegex, "Ngày bắt đầu không hợp lệ").nullable().optional(),
  repeat_until: z.string().regex(dateRegex, "Ngày kết thúc lặp không hợp lệ").nullable().optional(),
  repeat_days: z.array(dayOfWeekSchema).min(1).max(7).nullable().optional(),
  delivery_mode: deliveryModeSchema.optional(),
  meeting_url: z.string().trim().max(500).nullable().optional(),
  meeting_platform: z.string().trim().max(64).nullable().optional(),
});

export const updateClassScheduleSchema = createClassScheduleSchema.partial();

export const createScheduleExceptionSchema = z.object({
  schedule_id: z.string().trim().min(1, "Thiếu schedule_id"),
  exception_date: z.string().regex(dateRegex, "Ngày ngoại lệ không hợp lệ"),
  exception_type: exceptionTypeSchema,
  new_date: z.string().regex(dateRegex, "Ngày học bù không hợp lệ").nullable().optional(),
  new_start_time: z.string().nullable().optional(),
  new_end_time: z.string().nullable().optional(),
  new_room: z.string().trim().max(64).nullable().optional(),
  new_delivery_mode: deliveryModeSchema.nullable().optional(),
  new_meeting_url: z.string().trim().max(500).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
});

export function validateScheduleTimesAndWeeks(
  startTimeRaw: string,
  endTimeRaw: string,
  startWeek: number,
  endWeek: number
): { start_time: string; end_time: string } {
  const start_time = normalizeTimeString(startTimeRaw);
  const end_time = normalizeTimeString(endTimeRaw);
  if (start_time >= end_time) {
    throw new Error("Giờ kết thúc phải sau giờ bắt đầu");
  }
  if (endWeek < startWeek) {
    throw new Error("Tuần kết thúc phải lớn hơn hoặc bằng tuần bắt đầu");
  }
  return { start_time, end_time };
}

export function normalizeScheduleRecurrenceAndDelivery(params: {
  day_of_week?: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  recurrence_type?: RecurrenceType;
  start_date?: string | null;
  repeat_until?: string | null;
  repeat_days?: Array<1 | 2 | 3 | 4 | 5 | 6 | 7> | null;
  delivery_mode?: DeliveryMode;
  meeting_url?: string | null;
  meeting_platform?: string | null;
}): {
  day_of_week: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  recurrence_type: RecurrenceType;
  start_date: string | null;
  repeat_until: string | null;
  repeat_days: Array<1 | 2 | 3 | 4 | 5 | 6 | 7> | null;
  delivery_mode: DeliveryMode;
  meeting_url: string | null;
  meeting_platform: string | null;
} {
  const recurrence_type: RecurrenceType = params.recurrence_type ?? "weekly";
  const start_date = params.start_date ?? null;
  const repeat_until = params.repeat_until ?? null;

  if (recurrence_type === "once" && !start_date) {
    throw new Error("Lịch học 1 buổi bắt buộc phải có ngày học");
  }
  if (start_date && repeat_until && repeat_until < start_date) {
    throw new Error("Ngày kết thúc lặp phải sau hoặc bằng ngày bắt đầu");
  }

  const repeat_days =
    params.repeat_days && params.repeat_days.length > 0
      ? (Array.from(new Set(params.repeat_days)).sort(
          (a, b) => a - b
        ) as Array<1 | 2 | 3 | 4 | 5 | 6 | 7>)
      : null;

  const day_of_week =
    params.day_of_week ??
    (repeat_days && repeat_days.length > 0
      ? repeat_days[0]
      : start_date
        ? getVnDayOfWeekFromDate(start_date)
        : undefined);

  if (!day_of_week) {
    throw new Error("Vui lòng chọn thứ trong tuần hoặc ngày học");
  }

  const delivery_mode: DeliveryMode = params.delivery_mode ?? "offline";
  const meeting_url =
    params.meeting_url && params.meeting_url.trim().length > 0
      ? params.meeting_url.trim()
      : null;
  const meeting_platform =
    params.meeting_platform && params.meeting_platform.trim().length > 0
      ? params.meeting_platform.trim()
      : null;

  return {
    day_of_week,
    recurrence_type,
    start_date,
    repeat_until,
    repeat_days,
    delivery_mode,
    meeting_url,
    meeting_platform,
  };
}

export function validateExceptionPayload(
  parsed: z.infer<typeof createScheduleExceptionSchema>
): CreateScheduleExceptionInput {
  const new_start_time = parsed.new_start_time
    ? normalizeTimeString(parsed.new_start_time)
    : null;
  const new_end_time = parsed.new_end_time
    ? normalizeTimeString(parsed.new_end_time)
    : null;

  if (new_start_time && new_end_time && new_start_time >= new_end_time) {
    throw new Error("Giờ học bù kết thúc phải sau giờ bắt đầu");
  }

  if (parsed.exception_type === "rescheduled" && !parsed.new_date) {
    throw new Error("Lịch học bù bắt buộc phải có ngày mới");
  }
  if (
    parsed.exception_type === "room_changed" &&
    (!parsed.new_room || parsed.new_room.trim().length === 0)
  ) {
    throw new Error("Đổi phòng bắt buộc phải nhập tên phòng mới");
  }

  const new_delivery_mode =
    parsed.exception_type === "switched_online"
      ? (parsed.new_delivery_mode ?? "online")
      : (parsed.new_delivery_mode ?? null);
  const new_meeting_url =
    parsed.new_meeting_url && parsed.new_meeting_url.trim().length > 0
      ? parsed.new_meeting_url.trim()
      : null;

  return {
    schedule_id: parsed.schedule_id,
    exception_date: parsed.exception_date,
    exception_type: parsed.exception_type,
    new_date: parsed.new_date ?? null,
    new_start_time,
    new_end_time,
    new_room: parsed.new_room ? parsed.new_room.trim() : null,
    new_delivery_mode,
    new_meeting_url,
    note: parsed.note ? parsed.note.trim() : null,
  };
}

// Phase 3 Validation Schemas

export const createDocumentFolderSchema = z.object({
  course_id: z.string().trim().min(1, "Thiếu course_id"),
  parent_folder_id: z.string().trim().nullable().optional(),
  name: z
    .string()
    .trim()
    .min(1, "Tên thư mục không được để trống")
    .max(80, "Tên thư mục tối đa 80 ký tự"),
  order_index: z.number().int().min(0).optional(),
});

export const updateDocumentFolderSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Tên thư mục không được để trống")
    .max(80, "Tên thư mục tối đa 80 ký tự")
    .optional(),
  parent_folder_id: z.string().trim().nullable().optional(),
  order_index: z.number().int().min(0).optional(),
});

export const createDocumentSchema = z.object({
  course_id: z.string().trim().min(1, "Thiếu course_id"),
  chapter_id: z.string().trim().nullable().optional(),
  folder_id: z.string().trim().nullable().optional(),
  title: z.string().trim().min(1, "Tên tài liệu không được để trống"),
  file_type: z.enum([
    "pdf",
    "image",
    "word",
    "powerpoint",
    "excel",
    "video",
    "audio",
    "text",
    "archive",
    "link",
  ]),
  mime_type: z.string().trim().min(1, "Thiếu mime_type"),
  drive_file_id: z.string().trim().min(1, "Thiếu drive_file_id"),
  file_size_bytes: z.number().nonnegative("Kích thước tệp không hợp lệ"),
  page_count: z.number().int().positive().nullable().optional(),
  last_read_page: z.number().int().min(1).optional(),
  is_snapshot: z.boolean().optional(),
  linked_document_id: z.string().trim().nullable().optional(),
  external_url: z
    .string()
    .trim()
    .refine(
      (val) => {
        try {
          const u = new URL(val);
          return u.protocol === "http:" || u.protocol === "https:";
        } catch {
          return false;
        }
      },
      "Đường dẫn web phải bắt đầu bằng http:// hoặc https://"
    )
    .nullable()
    .optional(),
  link_tag: z.string().trim().max(60).nullable().optional(),
});

export const updateDocumentSchema = z.object({
  title: z.string().trim().min(1, "Tên tài liệu không được để trống").optional(),
  chapter_id: z.string().trim().nullable().optional(),
  folder_id: z.string().trim().nullable().optional(),
  page_count: z.number().int().positive().nullable().optional(),
  last_read_page: z.number().int().min(1).optional(),
  linked_document_id: z.string().trim().nullable().optional(),
  external_url: z.string().trim().nullable().optional(),
  link_tag: z.string().trim().max(60).nullable().optional(),
});

const highlightRectSchema = z.object({
  x_pct: z.number().min(0).max(100),
  y_pct: z.number().min(0).max(100),
  w_pct: z.number().min(0).max(100),
  h_pct: z.number().min(0).max(100),
});

const inkPointSchema = z.object({
  x_pct: z.number().min(0).max(100),
  y_pct: z.number().min(0).max(100),
  p: z.number().min(0).max(1).optional(),
});

const inkStrokeSchema = z.object({
  id: z.string().min(1),
  tool: z.enum(["pen", "highlighter"]),
  color: z.string().min(1),
  size: z.number().positive(),
  points: z.array(inkPointSchema).min(1),
});

const pdfInkLayerPositionSchema = z.object({
  kind: z.literal("ink_layer"),
  version: z.literal(1),
  strokes: z.array(inkStrokeSchema),
});

const pdfAnnotationPositionSchema = z.union([
  z.object({
    rects: z.array(highlightRectSchema).min(1),
  }),
  z.object({
    x_pct: z.number().min(0).max(100),
    y_pct: z.number().min(0).max(100),
  }),
  pdfInkLayerPositionSchema,
]);

export const createPdfAnnotationSchema = z.object({
  document_id: z.string().trim().min(1, "Thiếu document_id"),
  page_number: z.number().int().min(1, "Số trang phải >= 1"),
  annotation_type: z.enum(["highlight", "pin"]),
  color: z.string().trim().min(1).optional(),
  selected_text: z.string().nullable().optional(),
  note_content: z.string().nullable().optional(),
  position_data: pdfAnnotationPositionSchema,
});

export const updatePdfAnnotationSchema = z.object({
  note_content: z.string().nullable().optional(),
  color: z.string().trim().min(1).optional(),
  position_data: pdfAnnotationPositionSchema.optional(),
});

export const createNoteSchema = z.object({
  course_id: z.string().trim().min(1, "Thiếu course_id"),
  chapter_id: z.string().trim().nullable().optional(),
  title: z.string().trim().min(1, "Tiêu đề ghi chú không được để trống"),
  content_json: z.record(z.unknown()).optional(),
  content_text: z.string().nullable().optional(),
});

export const saveNotePatchSchema = z.object({
  title: z.string().trim().min(1, "Tiêu đề ghi chú không được để trống").optional(),
  content_json: z.record(z.unknown()),
  content_text: z.string(),
});

export const createCanvasBoardSchema = z.object({
  course_id: z.string().trim().min(1, "Thiếu course_id"),
  chapter_id: z.string().trim().nullable().optional(),
  title: z.string().trim().min(1, "Tiêu đề bảng vẽ không được để trống"),
});

export const saveCanvasBoardPatchSchema = z.object({
  title: z.string().trim().min(1, "Tiêu đề bảng vẽ không được để trống").optional(),
  scene_json: z.record(z.unknown()),
});

export const createClarifyItemSchema = z.object({
  course_id: z.string().trim().min(1, "Thiếu course_id"),
  chapter_id: z.string().trim().nullable().optional(),
  document_id: z.string().trim().nullable().optional(),
  page_number: z.number().int().min(1).nullable().optional(),
  snapshot_drive_file_id: z.string().trim().nullable().optional(),
  title: z.string().trim().min(1, "Nội dung cần làm rõ không được để trống"),
  detail_markdown: z.string().nullable().optional(),
  priority: z.enum(["normal", "urgent"]).optional(),
});

// Phase 4 Validation Schemas

export const updateClarifyItemSchema = z.object({
  title: z.string().trim().min(1, "Nội dung cần làm rõ không được để trống").optional(),
  detail_markdown: z.string().nullable().optional(),
  priority: z.enum(["normal", "urgent"]).optional(),
  status: z.enum(["open", "in_progress", "resolved"]).optional(),
  resolution_note: z.string().nullable().optional(),
  chapter_id: z.string().trim().nullable().optional(),
  document_id: z.string().trim().nullable().optional(),
  page_number: z.number().int().min(1).nullable().optional(),
});

export const reviewRatingSchema = z.enum(["forgot", "hard", "good", "easy"]);

// Phase 5 Validation Schemas

export const studyGuideTopicInputSchema = z.object({
  id: z.string().trim().min(1).optional(),
  topic: z.string().trim().min(1, "Tên chủ đề không được để trống"),
  summary_md: z.string().trim().min(1, "Nội dung tóm tắt không được để trống"),
  key_formulas: z.array(z.string().trim()).optional(),
  common_traps: z.string().trim().nullable().optional(),
  mastered: z.boolean().optional(),
});

export const createStudyGuideSchema = z.object({
  course_id: z.string().trim().min(1, "Thiếu course_id"),
  chapter_id: z.string().trim().nullable().optional(),
  title: z.string().trim().min(1, "Tiêu đề đề cương không được để trống"),
  outline_json: z.array(studyGuideTopicInputSchema).optional(),
  source: z.enum(["manual", "ai_api", "ai_bridge"]).optional(),
});

export const updateStudyGuideSchema = z.object({
  chapter_id: z.string().trim().nullable().optional(),
  title: z.string().trim().min(1, "Tiêu đề đề cương không được để trống").optional(),
  outline_json: z.array(studyGuideTopicInputSchema).optional(),
  source: z.enum(["manual", "ai_api", "ai_bridge"]).optional(),
});

export const createQuestionSchema = z
  .object({
    course_id: z.string().trim().min(1, "Thiếu course_id"),
    chapter_id: z.string().trim().nullable().optional(),
    question_type: z.enum([
      "single_choice",
      "multi_choice",
      "true_false",
      "open_ended",
    ]),
    difficulty: z.enum(["easy", "medium", "hard"]).optional(),
    prompt_md: z.string().trim().min(1, "Nội dung câu hỏi không được để trống"),
    options: z
      .array(
        z.object({
          id: z.string().trim().min(1, "Mã phương án không được để trống"),
          text_md: z.string().trim().min(1, "Nội dung phương án không được để trống"),
        })
      )
      .default([]),
    correct_option_ids: z.array(z.string().trim().min(1)).default([]),
    explanation_md: z.string().trim().nullable().optional(),
    source_page: z.string().trim().nullable().optional(),
  })
  .superRefine((val, ctx) => {
    const validated = QuizImportQuestionSchema.safeParse({
      question_type: val.question_type,
      difficulty: val.difficulty ?? "medium",
      prompt_md: val.prompt_md,
      options: val.options,
      correct_option_ids: val.correct_option_ids,
      explanation_md: val.explanation_md ?? null,
      source_page: val.source_page ?? null,
    });
    if (!validated.success) {
      for (const issue of validated.error.issues) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: issue.path,
          message: issue.message,
        });
      }
    }
  });

export const updateQuestionSchema = z.object({
  chapter_id: z.string().trim().nullable().optional(),
  question_type: z
    .enum(["single_choice", "multi_choice", "true_false", "open_ended"])
    .optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).optional(),
  prompt_md: z.string().trim().min(1, "Nội dung câu hỏi không được để trống").optional(),
  options: z
    .array(
      z.object({
        id: z.string().trim().min(1),
        text_md: z.string().trim().min(1),
      })
    )
    .optional(),
  correct_option_ids: z.array(z.string().trim().min(1)).optional(),
  explanation_md: z.string().trim().nullable().optional(),
  source_page: z.string().trim().nullable().optional(),
  wrong_count: z.number().int().min(0).optional(),
  consecutive_correct: z.number().int().min(0).optional(),
});

// Phase 6 & v1.1 Validation Schemas

export const examAnswerRecordSchema = z.object({
  question_id: z.string().trim().min(1),
  selected_ids: z.array(z.string()),
  is_correct: z.boolean().default(false),
  flagged: z.boolean().default(false),
  option_order: z.array(z.string()).optional(),
  checked: z.boolean().optional(),
  self_grade: z.enum(["correct", "partial", "wrong"]).optional(),
  open_answer_text: z.string().optional(),
});

const milestoneTypeSchema = z.enum([
  "theory_exam",
  "practical_exam",
  "clinical_rotation",
  "assignment_deadline",
]);

export const createMilestoneSchema = z.object({
  course_id: z.string().trim().min(1, "Thiếu course_id"),
  title: z.string().trim().min(1, "Tiêu đề cột mốc không được để trống"),
  milestone_type: milestoneTypeSchema,
  due_at: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), {
      message: "Thời gian due_at không hợp lệ",
    }),
  location: z.string().trim().max(200).nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
  is_done: z.boolean().optional(),
});

export const updateMilestoneSchema = z.object({
  course_id: z.string().trim().min(1, "Thiếu course_id").optional(),
  title: z.string().trim().min(1, "Tiêu đề cột mốc không được để trống").optional(),
  milestone_type: milestoneTypeSchema.optional(),
  due_at: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), {
      message: "Thời gian due_at không hợp lệ",
    })
    .optional(),
  location: z.string().trim().max(200).nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
  is_done: z.boolean().optional(),
});

export const createExamSessionSchema = z.object({
  course_id: z.string().trim().min(1, "Thiếu course_id"),
  title: z.string().trim().max(200).optional(),
  mode: z.enum(["exam", "practice"]),
  chapter_ids: z.array(z.string().trim().min(1)).optional(),
  mistakes_only: z.boolean().optional(),
  count: z.number().int().min(1, "Số lượng câu hỏi phải >= 1").max(1000),
  difficulty: z.enum(["easy", "medium", "hard", "all"]).optional(),
  shuffle_questions: z.boolean().optional(),
  shuffle_options: z.boolean().optional(),
  duration_minutes: z.number().int().min(0).max(360).nullable().optional(),
});

export const saveExamProgressSchema = z.object({
  answers_json: z.array(examAnswerRecordSchema).optional(),
  tab_switch_count: z.number().int().min(0).optional(),
});

// ============================================================================
// Shared Builders
// ============================================================================

export function syncPrepChecklistItemsWithGenerated(
  existingItems: PrepChecklistItem[],
  generatedItems: PrepChecklistItem[]
): { items: PrepChecklistItem[]; changed: boolean } {
  const mergedResult = mergePrepChecklistItems(existingItems, generatedItems);
  const generatedClarifyMap = new Map<string, PrepChecklistItem>();
  for (const gen of generatedItems) {
    if (gen.id.startsWith("prep-clarify-")) {
      generatedClarifyMap.set(gen.id, gen);
    }
  }

  let changed = mergedResult.changed;
  const reconciled: PrepChecklistItem[] = [];

  for (const item of mergedResult.items) {
    if (!item.id.startsWith("prep-clarify-")) {
      reconciled.push(item);
      continue;
    }

    const gen = generatedClarifyMap.get(item.id);
    if (!gen) {
      // Clarify item was resolved, deleted, or moved out of active status
      changed = true;
      continue;
    }

    const nextLinkedChapter = gen.linked_chapter_id ?? null;
    const nextLinkedDoc = gen.linked_doc_id ?? null;
    if (
      item.text !== gen.text ||
      (item.linked_chapter_id ?? null) !== nextLinkedChapter ||
      (item.linked_doc_id ?? null) !== nextLinkedDoc
    ) {
      reconciled.push({
        ...item,
        text: gen.text,
        linked_chapter_id: nextLinkedChapter,
        linked_doc_id: nextLinkedDoc,
      });
      changed = true;
    } else {
      reconciled.push(item);
    }
  }

  return { items: reconciled, changed };
}

export function prunePrepChecklistClarifyItems(
  existingItems: PrepChecklistItem[],
  courseId: string,
  clarifyItems: ClarifyItem[]
): { items: PrepChecklistItem[]; changed: boolean } {
  const activeClarifyById = new Map<string, ClarifyItem>();
  for (const item of clarifyItems) {
    if (
      item.course_id === courseId &&
      (item.status === "open" || item.status === "in_progress")
    ) {
      activeClarifyById.set(item.id, item);
    }
  }

  let changed = false;
  const nextItems: PrepChecklistItem[] = [];

  for (const item of existingItems) {
    if (!item.id.startsWith("prep-clarify-")) {
      nextItems.push(item);
      continue;
    }

    const clarifyId = item.id.slice("prep-clarify-".length);
    const active = activeClarifyById.get(clarifyId);
    if (!active) {
      changed = true;
      continue;
    }

    const expectedText = `Câu hỏi cần hỏi GV: ${active.title}`;
    const expectedChapter = active.chapter_id ?? null;
    const expectedDoc = active.document_id ?? null;

    if (
      item.text !== expectedText ||
      (item.linked_chapter_id ?? null) !== expectedChapter ||
      (item.linked_doc_id ?? null) !== expectedDoc
    ) {
      nextItems.push({
        ...item,
        text: expectedText,
        linked_chapter_id: expectedChapter,
        linked_doc_id: expectedDoc,
      });
      changed = true;
    } else {
      nextItems.push(item);
    }
  }

  return { items: nextItems, changed };
}

export function buildClarifyItemListEntries(params: {
  clarifyItems: ClarifyItem[];
  courses: Course[];
  chapters: Chapter[];
  documents: StudyDocument[];
  filters?: ClarifyFilters;
}): ClarifyItemListEntry[] {
  const courseMap = new Map(params.courses.map((c) => [c.id, c]));
  const chapterMap = new Map(params.chapters.map((ch) => [ch.id, ch]));
  const documentMap = new Map(params.documents.map((doc) => [doc.id, doc]));
  const filters = params.filters ?? {};

  const statusRank = (status: ClarifyStatus): number => {
    if (status === "open") return 0;
    if (status === "in_progress") return 1;
    return 2;
  };

  return params.clarifyItems
    .filter((item) => {
      if (filters.courseId && item.course_id !== filters.courseId) return false;
      if (filters.chapterId && item.chapter_id !== filters.chapterId) return false;
      if (filters.status && filters.status !== "all" && item.status !== filters.status) {
        return false;
      }
      if (
        filters.priority &&
        filters.priority !== "all" &&
        item.priority !== filters.priority
      ) {
        return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => {
      const aResolved = a.status === "resolved" ? 1 : 0;
      const bResolved = b.status === "resolved" ? 1 : 0;
      if (aResolved !== bResolved) return aResolved - bResolved;

      if (a.priority !== b.priority) {
        return a.priority === "urgent" ? -1 : 1;
      }

      const aStatusRank = statusRank(a.status);
      const bStatusRank = statusRank(b.status);
      if (aStatusRank !== bStatusRank) return aStatusRank - bStatusRank;

      return b.created_at.localeCompare(a.created_at);
    })
    .map((item) => ({
      item,
      course: courseMap.get(item.course_id) ?? null,
      chapter: item.chapter_id ? (chapterMap.get(item.chapter_id) ?? null) : null,
      document: item.document_id ? (documentMap.get(item.document_id) ?? null) : null,
    }));
}

export function sortReviewSchedules(
  schedules: ReviewSchedule[]
): ReviewSchedule[] {
  return schedules.slice().sort((a, b) => {
    if (a.is_mastered !== b.is_mastered) {
      return a.is_mastered ? 1 : -1;
    }
    return a.next_review_date.localeCompare(b.next_review_date);
  });
}

export function selectChapterQuestions(
  questions: Question[],
  chapterId: string,
  limit = 5
): Question[] {
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.trunc(limit) : 5;
  return questions
    .filter((q) => q.chapter_id === chapterId)
    .slice()
    .sort((a, b) => {
      if (a.wrong_count !== b.wrong_count) {
        return b.wrong_count - a.wrong_count;
      }
      if (a.consecutive_correct !== b.consecutive_correct) {
        return a.consecutive_correct - b.consecutive_correct;
      }
      return a.created_at.localeCompare(b.created_at);
    })
    .slice(0, safeLimit);
}

export function normalizeStudyGuideTopics(
  topics: StudyGuideTopicInput[] = []
): StudyGuideTopic[] {
  return topics.map((item) => ({
    id: item.id?.trim() || generateUuid(),
    topic: item.topic.trim(),
    summary_md: item.summary_md.trim(),
    key_formulas: (item.key_formulas ?? []).map((f) => f.trim()).filter(Boolean),
    ...(item.common_traps && item.common_traps.trim().length > 0
      ? { common_traps: item.common_traps.trim() }
      : {}),
    mastered: Boolean(item.mastered),
  }));
}

export function sortStudyGuides(guides: StudyGuide[]): StudyGuide[] {
  return guides.slice().sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export function filterQuestionsList(
  questions: Question[],
  filters?: QuestionFilters
): Question[] {
  const f = filters ?? {};
  return questions
    .filter((q) => {
      if (f.courseId && q.course_id !== f.courseId) return false;
      if (f.chapterId && q.chapter_id !== f.chapterId) return false;
      if (f.difficulty && f.difficulty !== "all" && q.difficulty !== f.difficulty) {
        return false;
      }
      if (
        f.questionType &&
        f.questionType !== "all" &&
        q.question_type !== f.questionType
      ) {
        return false;
      }
      if (f.mistakesOnly && !(q.wrong_count > 0 && q.consecutive_correct < 2)) {
        return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function sortExamSessions(sessions: ExamSession[]): ExamSession[] {
  return sessions
    .slice()
    .sort((a, b) => b.started_at.localeCompare(a.started_at));
}

export function orderQuestionsBySession(
  questions: Question[],
  session: Pick<ExamSession, "question_order" | "answers_json">
): Question[] {
  const questionById = new Map(questions.map((q) => [q.id, q]));
  const orderIds =
    Array.isArray(session.question_order) && session.question_order.length > 0
      ? session.question_order
      : (session.answers_json ?? []).map((a) => a.question_id);

  const ordered: Question[] = [];
  const seen = new Set<string>();
  for (const qId of orderIds) {
    if (seen.has(qId)) continue;
    const found = questionById.get(qId);
    if (found) {
      ordered.push(found);
      seen.add(qId);
    }
  }
  return ordered;
}

export function validateMergedQuestionConsistency(question: {
  question_type: QuestionType;
  difficulty: Difficulty;
  prompt_md: string;
  options: QuestionOption[];
  correct_option_ids: string[];
  explanation_md?: string | null;
  source_page?: string | null;
}): void {
  const result = QuizImportQuestionSchema.safeParse({
    question_type: question.question_type,
    difficulty: question.difficulty,
    prompt_md: question.prompt_md,
    options: question.options,
    correct_option_ids: question.correct_option_ids,
    explanation_md: question.explanation_md ?? null,
    source_page: question.source_page ?? null,
  });
  if (!result.success) {
    throw new Error(
      result.error.issues[0]?.message ?? "Dữ liệu câu hỏi không hợp lệ."
    );
  }
}

export function toSafeUserSettings(settings: UserSettings): SafeUserSettings {
  return {
    user_id: settings.user_id,
    display_name: settings.display_name,
    student_id: settings.student_id ?? null,
    major: settings.major ?? null,
    school: settings.school ?? null,
    academic_year: settings.academic_year ?? null,
    bio: settings.bio ?? null,
    avatar_emoji: settings.avatar_emoji ?? "🎓",
    profile_completed: Boolean(settings.profile_completed),
    theme: settings.theme,
    ai_model: settings.ai_model,
    has_gemini_key: Boolean(settings.encrypted_gemini_key),
    has_google_drive_connected: Boolean(settings.encrypted_google_refresh_token),
    google_drive_folder_id: settings.google_drive_folder_id,
    push_enabled: settings.push_enabled,
    prep_reminder_time: settings.prep_reminder_time,
    class_reminder_enabled:
      settings.class_reminder_enabled !== undefined
        ? Boolean(settings.class_reminder_enabled)
        : true,
    class_reminder_offsets_minutes: normalizeReminderOffsets(
      settings.class_reminder_offsets_minutes,
      DEFAULT_REMINDER_OFFSETS_MINUTES
    ),
    exam_reminder_enabled:
      settings.exam_reminder_enabled !== undefined
        ? Boolean(settings.exam_reminder_enabled)
        : true,
    exam_reminder_offsets_minutes: normalizeReminderOffsets(
      settings.exam_reminder_offsets_minutes,
      DEFAULT_REMINDER_OFFSETS_MINUTES
    ),
    updated_at: settings.updated_at,
  };
}

export function resolveClassesForDate(
  targetDate: string,
  activeSemester: Semester | null,
  schedules: ClassSchedule[],
  exceptions: ScheduleException[],
  courseMap: Map<string, Course>
): DashboardScheduleItem[] {
  return expandClassesForDate(
    targetDate,
    activeSemester,
    schedules,
    exceptions,
    courseMap
  );
}

export function buildCourseListItems(
  courses: Course[],
  chapters: Chapter[],
  clarifyItems: ClarifyItem[],
  documents: StudyDocument[],
  semesterId?: string
): CourseListItem[] {
  const filteredCourses = semesterId
    ? courses.filter((c) => c.semester_id === semesterId)
    : courses;

  return filteredCourses
    .slice()
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((course) => {
      const courseChapters = chapters
        .filter((ch) => ch.course_id === course.id)
        .slice()
        .sort((a, b) => a.order_index - b.order_index);

      const openClarifyCount = clarifyItems.filter(
        (item) =>
          item.course_id === course.id &&
          (item.status === "open" || item.status === "in_progress")
      ).length;

      const documentCount = documents.filter(
        (doc) => doc.course_id === course.id && !doc.is_snapshot && !doc.deleted_at
      ).length;

      return {
        course,
        chapters: courseChapters,
        openClarifyCount,
        documentCount,
      };
    });
}

export function buildCourseHubDataFromData(params: {
  course: Course | null;
  semesters: Semester[];
  chapters: Chapter[];
  schedules: ClassSchedule[];
  exceptions: ScheduleException[];
  documents: StudyDocument[];
  folders?: DocumentFolder[];
  notes: Note[];
  clarifyItems: ClarifyItem[];
  examSessions: ExamSession[];
}): CourseHubData | null {
  if (!params.course) return null;
  const courseId = params.course.id;

  const semester =
    params.semesters.find((s) => s.id === params.course!.semester_id) ?? null;

  const chapters = params.chapters
    .filter((ch) => ch.course_id === courseId)
    .slice()
    .sort((a, b) => a.order_index - b.order_index);

  const schedules = params.schedules
    .filter((sc) => sc.course_id === courseId)
    .slice()
    .sort((a, b) => {
      if (a.day_of_week !== b.day_of_week) return a.day_of_week - b.day_of_week;
      return a.start_time.localeCompare(b.start_time);
    });

  const scheduleIdSet = new Set(schedules.map((s) => s.id));
  const exceptions = params.exceptions
    .filter((ex) => scheduleIdSet.has(ex.schedule_id))
    .slice()
    .sort((a, b) => b.exception_date.localeCompare(a.exception_date));

  const documents = params.documents
    .filter((doc) => doc.course_id === courseId && !doc.is_snapshot && !doc.deleted_at)
    .slice()
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  const trashedDocuments = params.documents
    .filter((doc) => doc.course_id === courseId && !doc.is_snapshot && Boolean(doc.deleted_at))
    .slice()
    .sort((a, b) => (b.deleted_at ?? b.updated_at).localeCompare(a.deleted_at ?? a.updated_at));

  const folders = (params.folders ?? [])
    .filter((folder) => folder.course_id === courseId)
    .slice()
    .sort((a, b) => {
      if (a.order_index !== b.order_index) return a.order_index - b.order_index;
      return a.name.localeCompare(b.name, "vi");
    });

  const notes = params.notes
    .filter((note) => note.course_id === courseId)
    .slice()
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  const clarifyItems = params.clarifyItems
    .filter((item) => item.course_id === courseId)
    .slice()
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const openClarifyCount = clarifyItems.filter(
    (item) => item.status === "open" || item.status === "in_progress"
  ).length;

  const completedExams = params.examSessions
    .filter((ex) => ex.course_id === courseId && ex.submitted_at !== null)
    .slice()
    .sort((a, b) =>
      (b.submitted_at ?? b.started_at).localeCompare(
        a.submitted_at ?? a.started_at
      )
    );

  const latestExam = completedExams[0] ?? null;
  const completedChapters = chapters.filter(
    (ch) => ch.status === "completed"
  ).length;

  return {
    course: params.course,
    semester,
    chapters,
    schedules,
    exceptions,
    documents,
    trashedDocuments,
    folders,
    notes,
    clarifyItems,
    openClarifyCount,
    latestExam,
    stats: {
      completedChapters,
      totalChapters: chapters.length,
      documentCount: documents.length,
      noteCount: notes.length,
      openClarifyCount,
    },
  };
}

export function buildTimetableDataFromData(params: {
  semesters: Semester[];
  courses: Course[];
  schedules: ClassSchedule[];
  exceptions: ScheduleException[];
  milestones?: CourseMilestone[];
  semesterId?: string;
}): TimetableData {
  const sortedSemesters = params.semesters
    .slice()
    .sort((a, b) => b.start_date.localeCompare(a.start_date));

  const activeSemester =
    sortedSemesters.find((s) => s.is_active) ?? sortedSemesters[0] ?? null;

  const selectedSemester = params.semesterId
    ? sortedSemesters.find((s) => s.id === params.semesterId) ?? activeSemester
    : activeSemester;

  const courses = selectedSemester
    ? params.courses.filter((c) => c.semester_id === selectedSemester.id)
    : params.courses;

  const courseIdSet = new Set(courses.map((c) => c.id));
  const schedules = params.schedules.filter((s) => courseIdSet.has(s.course_id));
  const scheduleIdSet = new Set(schedules.map((s) => s.id));
  const exceptions = params.exceptions.filter((ex) =>
    scheduleIdSet.has(ex.schedule_id)
  );
  const milestones = sortCourseMilestones(
    (params.milestones ?? []).filter((m) => courseIdSet.has(m.course_id))
  );

  return {
    semesters: sortedSemesters,
    activeSemester,
    selectedSemester,
    courses,
    schedules,
    exceptions,
    milestones,
  };
}

export interface DashboardBuildInput {
  semesters: Semester[];
  courses: Course[];
  chapters: Chapter[];
  classSchedules: ClassSchedule[];
  scheduleExceptions: ScheduleException[];
  prepChecklists: PrepChecklist[];
  clarifyItems: ClarifyItem[];
  reviewSchedules: ReviewSchedule[];
  questions: Pick<Question, "id" | "wrong_count" | "consecutive_correct">[];
  documents?: StudyDocument[];
  milestones?: CourseMilestone[];
}

function stripVietnameseDiacritics(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();
}

function matchSearchScore(text: string, lowerQuery: string, foldedQuery: string): number {
  if (!text) return 0;
  const lowerText = text.toLowerCase();
  if (lowerText.includes(lowerQuery)) return 2;
  if (foldedQuery.length >= 2 && stripVietnameseDiacritics(text).includes(foldedQuery)) {
    return 1;
  }
  return 0;
}

function buildSearchSnippet(rawText: string, lowerQuery: string, maxLen = 140): string {
  const cleaned = rawText.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  if (cleaned.length <= maxLen) return cleaned;

  const idx = cleaned.toLowerCase().indexOf(lowerQuery);
  if (idx === -1) {
    return `${cleaned.slice(0, maxLen - 1)}…`;
  }
  const start = Math.max(0, idx - 40);
  const end = Math.min(cleaned.length, start + maxLen);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < cleaned.length ? "…" : "";
  return `${prefix}${cleaned.slice(start, end)}${suffix}`;
}

export function buildGlobalSearchResult(params: {
  query: string;
  courses: Course[];
  documents: StudyDocument[];
  notes: Note[];
  pdfAnnotations: PdfAnnotation[];
  clarifyItems: ClarifyItem[];
  studyGuides: StudyGuide[];
  questions: Question[];
}): GlobalSearchResult {
  const trimmedQuery = params.query.trim();
  const emptyCounts: Record<GlobalSearchCategory, number> = {
    note: 0,
    highlight: 0,
    clarify: 0,
    study_guide: 0,
    question: 0,
  };

  if (!trimmedQuery) {
    return {
      query: "",
      total: 0,
      hits: [],
      counts: emptyCounts,
    };
  }

  const lowerQuery = trimmedQuery.toLowerCase();
  const foldedQuery = stripVietnameseDiacritics(trimmedQuery);
  const courseById = new Map(params.courses.map((c) => [c.id, c]));
  const docById = new Map(
    params.documents.filter((d) => !d.deleted_at).map((d) => [d.id, d])
  );

  const scoredHits: Array<{ score: number; hit: GlobalSearchHit }> = [];

  for (const note of params.notes) {
    const titleScore = matchSearchScore(note.title, lowerQuery, foldedQuery);
    const bodyText = note.content_text ?? "";
    const bodyScore = matchSearchScore(bodyText, lowerQuery, foldedQuery);
    const score = Math.max(titleScore * 2, bodyScore);
    if (score > 0) {
      const course = courseById.get(note.course_id) ?? null;
      scoredHits.push({
        score,
        hit: {
          id: note.id,
          category: "note",
          title: note.title,
          snippet: buildSearchSnippet(bodyText || note.title, lowerQuery),
          course_id: note.course_id,
          course_name: course?.name ?? null,
          chapter_id: note.chapter_id,
          href: note.chapter_id
            ? `/courses/${note.course_id}/workspace/${note.chapter_id}`
            : `/courses/${note.course_id}`,
          updated_at: note.updated_at,
        },
      });
    }
  }

  for (const ann of params.pdfAnnotations) {
    const doc = docById.get(ann.document_id);
    if (!doc) continue;
    const selText = ann.selected_text ?? "";
    const noteText = ann.note_content ?? "";
    const score = Math.max(
      matchSearchScore(selText, lowerQuery, foldedQuery),
      matchSearchScore(noteText, lowerQuery, foldedQuery)
    );
    if (score > 0) {
      const course = courseById.get(doc.course_id) ?? null;
      const combined = [selText, noteText].filter(Boolean).join(" — ");
      scoredHits.push({
        score,
        hit: {
          id: ann.id,
          category: "highlight",
          title: `${doc.title} (Trang ${ann.page_number})`,
          snippet: buildSearchSnippet(combined, lowerQuery),
          course_id: doc.course_id,
          course_name: course?.name ?? null,
          chapter_id: doc.chapter_id,
          document_id: doc.id,
          page_number: ann.page_number,
          href: doc.chapter_id
            ? `/courses/${doc.course_id}/workspace/${doc.chapter_id}?doc=${doc.id}&page=${ann.page_number}`
            : `/courses/${doc.course_id}`,
          updated_at: ann.created_at,
        },
      });
    }
  }

  for (const clarify of params.clarifyItems) {
    const combinedDetail = [clarify.detail_markdown, clarify.resolution_note]
      .filter(Boolean)
      .join(" — ");
    const score = Math.max(
      matchSearchScore(clarify.title, lowerQuery, foldedQuery) * 2,
      matchSearchScore(combinedDetail, lowerQuery, foldedQuery)
    );
    if (score > 0) {
      const course = courseById.get(clarify.course_id) ?? null;
      scoredHits.push({
        score,
        hit: {
          id: clarify.id,
          category: "clarify",
          title: clarify.title,
          snippet: buildSearchSnippet(combinedDetail || clarify.title, lowerQuery),
          course_id: clarify.course_id,
          course_name: course?.name ?? null,
          chapter_id: clarify.chapter_id,
          document_id: clarify.document_id,
          page_number: clarify.page_number,
          href: `/courses/${clarify.course_id}?tab=clarify`,
          updated_at: clarify.created_at,
        },
      });
    }
  }

  for (const guide of params.studyGuides) {
    const topicsText = guide.outline_json
      .map((t) =>
        [t.topic, t.summary_md, t.common_traps, ...(t.key_formulas ?? [])]
          .filter(Boolean)
          .join(" ")
      )
      .join(" | ");
    const score = Math.max(
      matchSearchScore(guide.title, lowerQuery, foldedQuery) * 2,
      matchSearchScore(topicsText, lowerQuery, foldedQuery)
    );
    if (score > 0) {
      const course = courseById.get(guide.course_id) ?? null;
      scoredHits.push({
        score,
        hit: {
          id: guide.id,
          category: "study_guide",
          title: guide.title,
          snippet: buildSearchSnippet(topicsText || guide.title, lowerQuery),
          course_id: guide.course_id,
          course_name: course?.name ?? null,
          chapter_id: guide.chapter_id,
          href: `/exams?tab=guides&courseId=${guide.course_id}`,
          updated_at: guide.updated_at,
        },
      });
    }
  }

  for (const q of params.questions) {
    const optionsText = q.options.map((o) => o.text_md).join(" ");
    const extraText = [optionsText, q.explanation_md].filter(Boolean).join(" ");
    const score = Math.max(
      matchSearchScore(q.prompt_md, lowerQuery, foldedQuery) * 2,
      matchSearchScore(extraText, lowerQuery, foldedQuery)
    );
    if (score > 0) {
      const course = courseById.get(q.course_id) ?? null;
      scoredHits.push({
        score,
        hit: {
          id: q.id,
          category: "question",
          title: buildSearchSnippet(q.prompt_md, lowerQuery, 100),
          snippet: buildSearchSnippet(q.explanation_md || q.prompt_md, lowerQuery),
          course_id: q.course_id,
          course_name: course?.name ?? null,
          chapter_id: q.chapter_id,
          href: `/exams?tab=questions&courseId=${q.course_id}`,
          updated_at: q.created_at,
        },
      });
    }
  }

  scoredHits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (b.hit.updated_at ?? "").localeCompare(a.hit.updated_at ?? "");
  });

  const hits = scoredHits.map((entry) => {
    emptyCounts[entry.hit.category] += 1;
    return entry.hit;
  });

  return {
    query: trimmedQuery,
    total: hits.length,
    hits,
    counts: emptyCounts,
  };
}

export function sortCourseMilestones(
  milestones: CourseMilestone[]
): CourseMilestone[] {
  return milestones.slice().sort((a, b) => {
    if (a.is_done !== b.is_done) {
      return a.is_done ? 1 : -1;
    }
    return a.due_at.localeCompare(b.due_at);
  });
}

export function buildDashboardSummaryFromData(
  input: DashboardBuildInput,
  now = new Date()
): DashboardSummary {
  const todayDate = getVnDateString(0, now);
  const tomorrowDate = getVnDateString(1, now);

  const activeSemester =
    input.semesters.find((s) => s.is_active) ?? input.semesters[0] ?? null;

  const courseMap = new Map<string, Course>();
  for (const c of input.courses) {
    courseMap.set(c.id, c);
  }
  const isCourseArchived = (courseId: string) =>
    Boolean(courseMap.get(courseId)?.archived_at);

  const chapterMap = new Map<string, Chapter>();
  for (const ch of input.chapters) {
    chapterMap.set(ch.id, ch);
  }

  const todayClasses = resolveClassesForDate(
    todayDate,
    activeSemester,
    input.classSchedules,
    input.scheduleExceptions,
    courseMap
  );

  const tomorrowClasses = resolveClassesForDate(
    tomorrowDate,
    activeSemester,
    input.classSchedules,
    input.scheduleExceptions,
    courseMap
  );

  const milestones = input.milestones ?? [];

  const overdueReviewCount = input.reviewSchedules.filter(
    (r) =>
      !r.is_mastered &&
      !isCourseArchived(r.course_id) &&
      r.next_review_date < todayDate
  ).length;

  const candidateReviewItems: DashboardReviewItem[] = input.reviewSchedules
    .filter((r) => !r.is_mastered)
    .map((review) => {
      const chapter = chapterMap.get(review.chapter_id);
      const course = courseMap.get(review.course_id);
      if (!chapter || !course || course.archived_at) return null;
      return {
        review,
        chapter,
        course,
        isOverdue: review.next_review_date < todayDate,
      };
    })
    .filter((item): item is DashboardReviewItem => item !== null);

  const dueReviews = compressReviewsForUpcomingExams(
    candidateReviewItems,
    milestones,
    todayDate
  );

  const upcomingMilestones = milestones
    .filter((m) => !m.is_done)
    .map((milestone) => {
      const course = courseMap.get(milestone.course_id);
      if (!course || course.archived_at) return null;
      const parsedDue = new Date(milestone.due_at);
      if (Number.isNaN(parsedDue.getTime())) return null;
      const milestoneVnDate = getVnDateString(0, parsedDue);
      const daysUntil = diffDaysVn(todayDate, milestoneVnDate);
      if (daysUntil < 0) return null;
      return {
        milestone,
        course,
        daysUntil,
      };
    })
    .filter(
      (
        entry
      ): entry is {
        milestone: CourseMilestone;
        course: Course;
        daysUntil: number;
      } => entry !== null
    )
    .sort((a, b) => a.milestone.due_at.localeCompare(b.milestone.due_at));

  const openClarifyItems = input.clarifyItems.filter(
    (item) =>
      (item.status === "open" || item.status === "in_progress") &&
      !isCourseArchived(item.course_id)
  );

  const recentClarifyItems = openClarifyItems
    .slice()
    .sort((a, b) => {
      if (a.priority !== b.priority) {
        return a.priority === "urgent" ? -1 : 1;
      }
      return b.created_at.localeCompare(a.created_at);
    })
    .slice(0, 5)
    .map((item) => ({
      item,
      course: courseMap.get(item.course_id) ?? null,
    }));

  // Ensure tomorrow's prep checklists are represented for all non-cancelled tomorrow classes
  const docs = (input.documents ?? []).filter((doc) => !doc.deleted_at);
  const existingTomorrowByCourse = new Map<string, PrepChecklist>();
  for (const checklist of input.prepChecklists) {
    if (checklist.target_date === tomorrowDate) {
      existingTomorrowByCourse.set(checklist.course_id, checklist);
    }
  }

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

  const tomorrowPrepChecklists: Array<{ checklist: PrepChecklist; course: Course }> =
    [];
  const includedCourseIds = new Set<string>();

  for (const courseId of tomorrowCourseIds) {
    const course = courseMap.get(courseId);
    if (!course) continue;
    includedCourseIds.add(courseId);

    const existing = existingTomorrowByCourse.get(courseId);
    const generated = buildTomorrowPrepItems(
      courseId,
      input.chapters,
      docs,
      input.clarifyItems,
      {
        sessionTypes: tomorrowSessionTypesByCourse.get(courseId),
        milestones,
        todayVnDate: todayDate,
      }
    );

    if (existing) {
      const { items } = syncPrepChecklistItemsWithGenerated(
        existing.items,
        generated
      );
      tomorrowPrepChecklists.push({
        checklist: { ...existing, items },
        course,
      });
    } else {
      tomorrowPrepChecklists.push({
        checklist: {
          id: `prep-${courseId}-${tomorrowDate}`,
          user_id: course.user_id,
          course_id: courseId,
          target_date: tomorrowDate,
          items: generated,
          created_at: now.toISOString(),
        },
        course,
      });
    }
  }

  // Also include any pre-existing tomorrow checklists whose course might not have an active class
  for (const [courseId, checklist] of existingTomorrowByCourse.entries()) {
    if (includedCourseIds.has(courseId)) continue;
    const course = courseMap.get(courseId);
    if (course && !course.archived_at) {
      tomorrowPrepChecklists.push({ checklist, course });
    }
  }

  const completedChapters = input.chapters.filter(
    (ch) => ch.status === "completed"
  ).length;

  const mistakeCount = input.questions.filter(
    (q) => q.wrong_count > 0 && q.consecutive_correct < 2
  ).length;

  return {
    todayDate,
    tomorrowDate,
    activeSemester,
    todayClasses,
    tomorrowClasses,
    dueReviews,
    upcomingMilestones,
    overdueReviewCount,
    openClarifyCount: openClarifyItems.length,
    recentClarifyItems,
    tomorrowPrepChecklists,
    courses: input.courses,
    stats: {
      totalCourses: input.courses.length,
      completedChapters,
      totalChapters: input.chapters.length,
      totalQuestions: input.questions.length,
      mistakeCount,
    },
  };
}

export async function resolveClientRepository(): Promise<StudyOSRepository> {
  const { isDemoCookieSetClient, isDemoModeEnv, isSupabaseConfigured } =
    await import("@/lib/supabase/client");

  const useDemo =
    isDemoCookieSetClient() || (!isSupabaseConfigured() && isDemoModeEnv());

  if (useDemo || !isSupabaseConfigured()) {
    const { createDemoRepository } = await import("./demo-repository");
    return createDemoRepository();
  }

  const { createSupabaseRepository } = await import("./supabase-repository");
  return createSupabaseRepository();
}
