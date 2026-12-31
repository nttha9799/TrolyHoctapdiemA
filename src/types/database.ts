// StudyOS Database Types, Unions, and JSONB Payload Contracts
// Aligned with supabase/migrations/0001_initial_schema.sql and StudyOS SRS v2.

export type ThemeMode = "light" | "dark" | "system";

export type CourseCategory =
  | "general"
  | "foundation"
  | "major"
  | "elective"
  | "other";

export type ColorToken =
  | "lavender"
  | "mint"
  | "peach"
  | "sky"
  | "rose"
  | "butter"
  | "sage"
  | "slate";

export type ChapterStatus = "not_started" | "in_progress" | "completed";

export type SessionType = "lecture" | "lab" | "seminar";

export type WeekParity = "all" | "odd" | "even";

export type DeliveryMode = "offline" | "online";

export type RecurrenceType = "once" | "weekly";

export type ExceptionType =
  | "cancelled"
  | "rescheduled"
  | "room_changed"
  | "switched_online";

export type DocumentFileType =
  | "pdf"
  | "image"
  | "word"
  | "powerpoint"
  | "excel"
  | "video"
  | "audio"
  | "text"
  | "archive"
  | "link";

export type AnnotationType = "highlight" | "pin";

export type ClarifyPriority = "normal" | "urgent";

export type ClarifyStatus = "open" | "in_progress" | "resolved";

export type ReviewRating = "forgot" | "hard" | "good" | "easy";

export type StudyGuideSource = "manual" | "ai_api" | "ai_bridge";

export type QuestionType =
  | "single_choice"
  | "multi_choice"
  | "true_false"
  | "open_ended";

export type SelfGradeStatus = "correct" | "partial" | "wrong";

export type MilestoneType =
  | "theory_exam"
  | "practical_exam"
  | "clinical_rotation"
  | "assignment_deadline";

export type GlobalSearchCategory =
  | "note"
  | "highlight"
  | "clarify"
  | "study_guide"
  | "question";

export type Difficulty = "easy" | "medium" | "hard";

export type ExamMode = "exam" | "practice";

// ============================================================================
// JSONB Payload Types
// ============================================================================

export interface PrepChecklistItem {
  id: string;
  text: string;
  done: boolean;
  linked_chapter_id?: string | null;
  linked_doc_id?: string | null;
}

export interface PdfHighlightRect {
  x_pct: number;
  y_pct: number;
  w_pct: number;
  h_pct: number;
}

export interface PdfHighlightPosition {
  rects: PdfHighlightRect[];
}

export interface PdfPinPosition {
  x_pct: number;
  y_pct: number;
}

export type PdfInkTool = "pen" | "highlighter";

export interface PdfInkPoint {
  x_pct: number;
  y_pct: number;
  p?: number;
}

export interface PdfInkStroke {
  id: string;
  tool: PdfInkTool;
  color: string;
  size: number;
  points: PdfInkPoint[];
}

export interface PdfInkLayerPosition {
  kind: "ink_layer";
  version: 1;
  strokes: PdfInkStroke[];
}

export type PdfAnnotationPosition =
  | PdfHighlightPosition
  | PdfPinPosition
  | PdfInkLayerPosition;

export interface CanvasFileMapEntry {
  id: string;
  mimeType: string;
  dataURL?: string;
  drive_file_id?: string;
  created?: number;
  lastRetrieved?: number;
}

export interface CanvasSceneJson {
  elements: Record<string, unknown>[];
  appState: Record<string, unknown>;
  files?: Record<string, CanvasFileMapEntry>;
}

export interface StudyGuideTopic {
  id: string;
  topic: string;
  summary_md: string;
  key_formulas: string[];
  common_traps?: string;
  mastered: boolean;
}

export interface QuestionOption {
  id: string;
  text_md: string;
}

export interface ExamAnswerRecord {
  question_id: string;
  selected_ids: string[];
  is_correct: boolean;
  flagged: boolean;
  option_order?: string[];
  checked?: boolean;
  self_grade?: SelfGradeStatus;
  open_answer_text?: string;
}

export interface ChapterBreakdownEntry {
  total: number;
  correct: number;
  accuracy_pct: number;
}

// ============================================================================
// 17 Database Table Interfaces
// ============================================================================

/** 1. user_settings */
export interface UserSettings {
  user_id: string;
  display_name: string | null;
  student_id: string | null;
  major: string | null;
  school: string | null;
  academic_year: string | null;
  bio: string | null;
  avatar_emoji: string | null;
  profile_completed: boolean;
  theme: ThemeMode;
  ai_model: string;
  encrypted_gemini_key: string | null;
  encrypted_google_refresh_token: string | null;
  google_drive_folder_id: string | null;
  push_enabled: boolean;
  prep_reminder_time: string;
  class_reminder_enabled: boolean;
  class_reminder_offsets_minutes: number[];
  exam_reminder_enabled: boolean;
  exam_reminder_offsets_minutes: number[];
  updated_at: string;
}

/** Client-safe view of user_settings (never exposes encrypted secrets) */
export interface SafeUserSettings {
  user_id: string;
  display_name: string | null;
  student_id: string | null;
  major: string | null;
  school: string | null;
  academic_year: string | null;
  bio: string | null;
  avatar_emoji: string | null;
  profile_completed: boolean;
  theme: ThemeMode;
  ai_model: string;
  has_gemini_key: boolean;
  has_google_drive_connected: boolean;
  google_drive_folder_id: string | null;
  push_enabled: boolean;
  prep_reminder_time: string;
  class_reminder_enabled: boolean;
  class_reminder_offsets_minutes: number[];
  exam_reminder_enabled: boolean;
  exam_reminder_offsets_minutes: number[];
  updated_at: string;
}

/** 2. push_subscriptions */
export interface PushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  device_label: string | null;
  created_at: string;
}
export type PushSubscriptionRecord = PushSubscriptionRow;

/** 3. semesters */
export interface Semester {
  id: string;
  user_id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
  created_at: string;
}

/** 4. courses */
export interface Course {
  id: string;
  user_id: string;
  semester_id: string;
  code: string | null;
  name: string;
  credits: number;
  category: CourseCategory;
  color_token: ColorToken;
  emoji: string;
  instructor_name: string | null;
  target_grade: string | null;
  archived_at?: string | null;
  created_at: string;
}

/** 5. chapters */
export interface Chapter {
  id: string;
  user_id: string;
  course_id: string;
  title: string;
  description: string | null;
  order_index: number;
  status: ChapterStatus;
  completed_at: string | null;
  created_at: string;
}

/** 6. class_schedules */
export interface ClassSchedule {
  id: string;
  user_id: string;
  course_id: string;
  session_type: SessionType;
  day_of_week: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  start_time: string;
  end_time: string;
  room: string | null;
  instructor: string | null;
  start_week: number;
  end_week: number;
  week_parity: WeekParity;
  recurrence_type?: RecurrenceType;
  start_date?: string | null;
  repeat_until?: string | null;
  repeat_days?: Array<1 | 2 | 3 | 4 | 5 | 6 | 7> | null;
  delivery_mode?: DeliveryMode;
  meeting_url?: string | null;
  meeting_platform?: string | null;
  created_at: string;
}

/** 7. schedule_exceptions */
export interface ScheduleException {
  id: string;
  user_id: string;
  schedule_id: string;
  exception_date: string;
  exception_type: ExceptionType;
  new_date: string | null;
  new_start_time: string | null;
  new_end_time: string | null;
  new_room: string | null;
  new_delivery_mode?: DeliveryMode | null;
  new_meeting_url?: string | null;
  note: string | null;
  created_at: string;
}

/** 8. prep_checklists */
export interface PrepChecklist {
  id: string;
  user_id: string;
  course_id: string;
  target_date: string;
  items: PrepChecklistItem[];
  created_at: string;
}

/** 9. documents & document_folders */
export interface DocumentFolder {
  id: string;
  user_id: string;
  course_id: string;
  parent_folder_id: string | null;
  name: string;
  order_index: number;
  created_at: string;
  updated_at: string;
}

export interface StudyDocument {
  id: string;
  user_id: string;
  course_id: string;
  chapter_id: string | null;
  folder_id?: string | null;
  title: string;
  file_type: DocumentFileType;
  mime_type: string;
  drive_file_id: string;
  file_size_bytes: number;
  page_count: number | null;
  last_read_page: number;
  is_snapshot: boolean;
  linked_document_id?: string | null;
  external_url?: string | null;
  link_tag?: string | null;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}
export type DocumentRecord = StudyDocument;

/** 10. pdf_annotations */
export interface PdfAnnotation {
  id: string;
  user_id: string;
  document_id: string;
  page_number: number;
  annotation_type: AnnotationType;
  color: string;
  selected_text: string | null;
  note_content: string | null;
  position_data: PdfAnnotationPosition;
  created_at: string;
}

/** 11. notes */
export interface Note {
  id: string;
  user_id: string;
  course_id: string;
  chapter_id: string | null;
  title: string;
  content_json: Record<string, unknown>;
  content_text: string | null;
  updated_at: string;
  created_at: string;
}

/** 12. canvas_boards */
export interface CanvasBoard {
  id: string;
  user_id: string;
  course_id: string;
  chapter_id: string | null;
  title: string;
  scene_json: CanvasSceneJson;
  updated_at: string;
  created_at: string;
}

/** 13. clarify_items */
export interface ClarifyItem {
  id: string;
  user_id: string;
  course_id: string;
  chapter_id: string | null;
  document_id: string | null;
  page_number: number | null;
  snapshot_drive_file_id: string | null;
  title: string;
  detail_markdown: string | null;
  priority: ClarifyPriority;
  status: ClarifyStatus;
  resolution_note: string | null;
  created_at: string;
  resolved_at: string | null;
}

/** 14. review_schedules */
export interface ReviewSchedule {
  id: string;
  user_id: string;
  course_id: string;
  chapter_id: string;
  stage_index: number;
  next_review_date: string;
  last_reviewed_at: string | null;
  is_mastered: boolean;
}

/** 15. study_guides */
export interface StudyGuide {
  id: string;
  user_id: string;
  course_id: string;
  chapter_id: string | null;
  title: string;
  outline_json: StudyGuideTopic[];
  source: StudyGuideSource;
  updated_at: string;
  created_at: string;
}

/** 16. questions */
export interface Question {
  id: string;
  user_id: string;
  course_id: string;
  chapter_id: string | null;
  question_type: QuestionType;
  difficulty: Difficulty;
  prompt_md: string;
  options: QuestionOption[];
  correct_option_ids: string[];
  explanation_md: string | null;
  source_page: string | null;
  wrong_count: number;
  consecutive_correct: number;
  created_at: string;
}

/** 17. exam_sessions */
export interface ExamSession {
  id: string;
  user_id: string;
  course_id: string;
  title: string;
  mode: ExamMode;
  chapter_ids: string[];
  duration_minutes: number | null;
  started_at: string;
  expires_at: string | null;
  submitted_at: string | null;
  tab_switch_count: number;
  total_questions: number;
  correct_count: number;
  score_10: number | null;
  question_order: string[];
  chapter_breakdown: Record<string, ChapterBreakdownEntry>;
  answers_json: ExamAnswerRecord[];
}

/** 18. course_milestones (StudyOS v1.1 Nursing Edition) */
export interface CourseMilestone {
  id: string;
  user_id: string;
  course_id: string;
  title: string;
  milestone_type: MilestoneType;
  due_at: string;
  location: string | null;
  note: string | null;
  is_done: boolean;
  created_at: string;
}

export interface GlobalSearchHit {
  id: string;
  category: GlobalSearchCategory;
  title: string;
  snippet: string;
  course_id: string;
  course_name: string | null;
  chapter_id: string | null;
  document_id?: string | null;
  page_number?: number | null;
  href: string;
  updated_at?: string;
}

export interface GlobalSearchResult {
  query: string;
  total: number;
  hits: GlobalSearchHit[];
  counts: Record<GlobalSearchCategory, number>;
}

/** 19. study_sessions & study_goals (Study Timer / Pomodoro + Analytics) */
export type StudyTimerMode = "pomodoro" | "countdown" | "stopwatch";
export type StudyTimerPhase = "focus" | "short_break" | "long_break";

export interface StudySession {
  id: string;
  user_id: string;
  course_id: string;
  mode: StudyTimerMode;
  phase: StudyTimerPhase;
  planned_seconds: number;
  actual_seconds: number;
  started_at: string;
  ended_at: string;
  study_date: string;
  completed: boolean;
  created_at: string;
}

export interface StudyGoal {
  id: string;
  user_id: string;
  course_id: string;
  target_date: string;
  repeat_daily: boolean;
  target_minutes: number;
  created_at: string;
  updated_at: string;
}
