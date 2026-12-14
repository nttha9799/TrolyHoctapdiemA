import type {
  CanvasBoard,
  Chapter,
  ClarifyItem,
  ClassSchedule,
  Course,
  CourseMilestone,
  DocumentFolder,
  ExamSession,
  Note,
  PdfAnnotation,
  PrepChecklist,
  Question,
  ReviewSchedule,
  ScheduleException,
  Semester,
  StudyDocument,
  StudyGoal,
  StudyGuide,
  StudySession,
  UserSettings,
} from "@/types/database";

export const DEMO_USER_ID = "00000000-0000-4000-8000-000000000001";

export interface DemoDataset {
  version: number;
  userSettings: UserSettings;
  semesters: Semester[];
  courses: Course[];
  chapters: Chapter[];
  classSchedules: ClassSchedule[];
  scheduleExceptions: ScheduleException[];
  prepChecklists: PrepChecklist[];
  documents: StudyDocument[];
  documentFolders?: DocumentFolder[];
  pdfAnnotations: PdfAnnotation[];
  notes: Note[];
  canvasBoards: CanvasBoard[];
  clarifyItems: ClarifyItem[];
  reviewSchedules: ReviewSchedule[];
  studyGuides: StudyGuide[];
  questions: Question[];
  examSessions: ExamSession[];
  courseMilestones: CourseMilestone[];
  studySessions?: StudySession[];
  studyGoals?: StudyGoal[];
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Returns a YYYY-MM-DD string in Asia/Ho_Chi_Minh (UTC+7) shifted by `offsetDays`.
 */
export function getVnDateString(offsetDays = 0, baseDate = new Date()): string {
  const vnTime = new Date(
    baseDate.getTime() + VN_OFFSET_MS + offsetDays * 86_400_000
  );
  const year = vnTime.getUTCFullYear();
  const month = String(vnTime.getUTCMonth() + 1).padStart(2, "0");
  const day = String(vnTime.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns ISO weekday 1 (Monday) .. 7 (Sunday) in Asia/Ho_Chi_Minh (UTC+7).
 */
export function getVnDayOfWeek(
  offsetDays = 0,
  baseDate = new Date()
): 1 | 2 | 3 | 4 | 5 | 6 | 7 {
  const vnTime = new Date(
    baseDate.getTime() + VN_OFFSET_MS + offsetDays * 86_400_000
  );
  const jsDay = vnTime.getUTCDay(); // 0 = Sun, 1 = Mon .. 6 = Sat
  return (jsDay === 0 ? 7 : jsDay) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

function getVnIsoAtHour(
  offsetDays: number,
  hourVn: number,
  minuteVn: number,
  baseDate: Date
): string {
  const vnDate = getVnDateString(offsetDays, baseDate);
  const hh = String(hourVn).padStart(2, "0");
  const mm = String(minuteVn).padStart(2, "0");
  return new Date(`${vnDate}T${hh}:${mm}:00+07:00`).toISOString();
}

export function createDemoSeedDataset(now = new Date()): DemoDataset {
  const nowIso = now.toISOString();
  const todayDate = getVnDateString(0, now);
  const tomorrowDate = getVnDateString(1, now);
  const inThreeDaysDate = getVnDateString(3, now);
  const yesterdayIso = new Date(now.getTime() - 86_400_000).toISOString();
  const twoDaysAgoIso = new Date(now.getTime() - 2 * 86_400_000).toISOString();

  // Anchor semester start 21 days before today (week ~4 active)
  const semesterStartDate = getVnDateString(-21, now);
  const semesterEndDate = getVnDateString(84, now);

  const todayDow = getVnDayOfWeek(0, now);
  const tomorrowDow = getVnDayOfWeek(1, now);
  const dayAfterDow = getVnDayOfWeek(2, now);

  const semId = "10000000-0000-4000-8000-000000000001";

  const courseAnatId = "20000000-0000-4000-8000-000000000001";
  const coursePhysioId = "20000000-0000-4000-8000-000000000002";
  const courseNursingId = "20000000-0000-4000-8000-000000000003";

  const chAnat1 = "30000000-0000-4000-8000-000000000001";
  const chAnat2 = "30000000-0000-4000-8000-000000000002";
  const chAnat3 = "30000000-0000-4000-8000-000000000003";
  const chPhysio1 = "30000000-0000-4000-8000-000000000004";
  const chPhysio2 = "30000000-0000-4000-8000-000000000005";
  const chNursing1 = "30000000-0000-4000-8000-000000000006";
  const chNursing2 = "30000000-0000-4000-8000-000000000007";

  const schedAnatToday = "40000000-0000-4000-8000-000000000001";
  const schedPhysioToday = "40000000-0000-4000-8000-000000000002";
  const schedNursingTomorrow = "40000000-0000-4000-8000-000000000003";
  const schedNursingLabTomorrow = "40000000-0000-4000-8000-000000000004";
  const schedNursingClinical = "40000000-0000-4000-8000-000000000005";

  const sampleDocId = "50000000-0000-4000-8000-000000000001";

  return {
    version: 3,
    userSettings: {
      user_id: DEMO_USER_ID,
      display_name: "Nguyễn Thị Thái Hà",
      student_id: "DD260148",
      major: "Cử nhân Điều dưỡng",
      school: "Đại học Y Dược",
      academic_year: "2026 - 2030",
      bio: "Học chắc lý thuyết, vững vàng thực hành lâm sàng.",
      avatar_emoji: "🩺",
      profile_completed: true,
      theme: "system",
      ai_model: "gemini-2.5-flash",
      encrypted_gemini_key: null,
      encrypted_google_refresh_token: null,
      google_drive_folder_id: null,
      push_enabled: false,
      prep_reminder_time: "18:00:00",
      class_reminder_enabled: true,
      class_reminder_offsets_minutes: [1440],
      exam_reminder_enabled: true,
      exam_reminder_offsets_minutes: [1440],
      updated_at: nowIso,
    },
    semesters: [
      {
        id: semId,
        user_id: DEMO_USER_ID,
        name: "HK1 2026-2027",
        start_date: semesterStartDate,
        end_date: semesterEndDate,
        is_active: true,
        created_at: twoDaysAgoIso,
      },
    ],
    courses: [
      {
        id: courseAnatId,
        user_id: DEMO_USER_ID,
        semester_id: semId,
        code: null,
        name: "Giải phẫu học",
        credits: 4,
        category: "general",
        color_token: "rose",
        emoji: "🩺",
        instructor_name: "PGS. TS. Nguyễn Văn Hùng",
        target_grade: "A",
        created_at: twoDaysAgoIso,
      },
      {
        id: coursePhysioId,
        user_id: DEMO_USER_ID,
        semester_id: semId,
        code: null,
        name: "Sinh lý học",
        credits: 3,
        category: "foundation",
        color_token: "lavender",
        emoji: "🫀",
        instructor_name: "TS. BS. Trần Minh Tuấn",
        target_grade: "A+",
        created_at: twoDaysAgoIso,
      },
      {
        id: courseNursingId,
        user_id: DEMO_USER_ID,
        semester_id: semId,
        code: null,
        name: "Điều dưỡng cơ bản",
        credits: 4,
        category: "major",
        color_token: "peach",
        emoji: "💉",
        instructor_name: "ThS. ĐDCKI. Lê Thị Mai",
        target_grade: "A",
        created_at: twoDaysAgoIso,
      },
    ],
    chapters: [
      {
        id: chAnat1,
        user_id: DEMO_USER_ID,
        course_id: courseAnatId,
        title: "Chương 1: Đại cương Giải phẫu & Hệ Xương - Khớp",
        description:
          "Mặt phẳng định hướng giải phẫu, cấu trúc xương trục, xương chi và các khớp hoạt dịch.",
        order_index: 1,
        status: "completed",
        completed_at: yesterdayIso,
        created_at: twoDaysAgoIso,
      },
      {
        id: chAnat2,
        user_id: DEMO_USER_ID,
        course_id: courseAnatId,
        title: "Chương 2: Giải phẫu Hệ Tuần hoàn & Hô hấp",
        description:
          "Hình thể ngoài và trong của tim, mạch vành, vòng tuần hoàn lớn/nhỏ và cây phế quản.",
        order_index: 2,
        status: "in_progress",
        completed_at: null,
        created_at: twoDaysAgoIso,
      },
      {
        id: chAnat3,
        user_id: DEMO_USER_ID,
        course_id: courseAnatId,
        title: "Chương 3: Giải phẫu Hệ Tiêu hóa & Tiết niệu",
        description:
          "Ống tiêu hóa, gan - mật, vị trí giải phẫu thận, niệu quản và bàng quang.",
        order_index: 3,
        status: "not_started",
        completed_at: null,
        created_at: twoDaysAgoIso,
      },
      {
        id: chPhysio1,
        user_id: DEMO_USER_ID,
        course_id: coursePhysioId,
        title: "Chương 1: Sinh lý Máu & Tuần hoàn",
        description:
          "Nhóm máu ABO/Rh, chu chuyển tim, cung lượng tim và điều hòa huyết áp động mạch.",
        order_index: 1,
        status: "completed",
        completed_at: twoDaysAgoIso,
        created_at: twoDaysAgoIso,
      },
      {
        id: chPhysio2,
        user_id: DEMO_USER_ID,
        course_id: coursePhysioId,
        title: "Chương 2: Sinh lý Hô hấp & Thận - Tiết niệu",
        description:
          "Trao đổi khí qua màng phế nang - mao mạch, độ lọc cầu thận (GFR) và cân bằng kiềm toan.",
        order_index: 2,
        status: "in_progress",
        completed_at: null,
        created_at: twoDaysAgoIso,
      },
      {
        id: chNursing1,
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        title: "Chương 1: Kiểm soát nhiễm khuẩn & Quy trình điều dưỡng",
        description:
          "5 thời điểm vệ sinh tay WHO, kỹ thuật vô khuẩn, 5 bước quy trình điều dưỡng (ADPIE).",
        order_index: 1,
        status: "in_progress",
        completed_at: null,
        created_at: twoDaysAgoIso,
      },
      {
        id: chNursing2,
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        title: "Chương 2: Dấu hiệu sinh tồn, Tiêm bắp & Truyền dịch",
        description:
          "Đo mạch, nhiệt độ, huyết áp, nhịp thở, SpO2; bảng kiểm OSCE tiêm bắp và truyền dịch tĩnh mạch.",
        order_index: 2,
        status: "not_started",
        completed_at: null,
        created_at: twoDaysAgoIso,
      },
    ],
    classSchedules: [
      {
        id: schedAnatToday,
        user_id: DEMO_USER_ID,
        course_id: courseAnatId,
        session_type: "lecture",
        day_of_week: todayDow,
        start_time: "07:30:00",
        end_time: "09:20:00",
        room: "GĐ-A201",
        instructor: "PGS. TS. Nguyễn Văn Hùng",
        start_week: 1,
        end_week: 15,
        week_parity: "all",
        recurrence_type: "weekly",
        start_date: semesterStartDate,
        repeat_until: semesterEndDate,
        repeat_days: [todayDow],
        delivery_mode: "offline",
        meeting_url: null,
        meeting_platform: null,
        created_at: twoDaysAgoIso,
      },
      {
        id: schedPhysioToday,
        user_id: DEMO_USER_ID,
        course_id: coursePhysioId,
        session_type: "lecture",
        day_of_week: todayDow,
        start_time: "13:30:00",
        end_time: "15:20:00",
        room: null,
        instructor: "TS. BS. Trần Minh Tuấn",
        start_week: 1,
        end_week: 15,
        week_parity: "all",
        recurrence_type: "weekly",
        start_date: semesterStartDate,
        repeat_until: semesterEndDate,
        repeat_days: [todayDow],
        delivery_mode: "online",
        meeting_url: "https://meet.google.com/h-study-demo",
        meeting_platform: "Google Meet",
        created_at: twoDaysAgoIso,
      },
      {
        id: schedNursingTomorrow,
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        session_type: "lecture",
        day_of_week: tomorrowDow,
        start_time: "09:30:00",
        end_time: "11:20:00",
        room: "GĐ-C302",
        instructor: "ThS. ĐDCKI. Lê Thị Mai",
        start_week: 1,
        end_week: 15,
        week_parity: "all",
        recurrence_type: "weekly",
        start_date: semesterStartDate,
        repeat_until: semesterEndDate,
        repeat_days: [tomorrowDow],
        delivery_mode: "offline",
        meeting_url: null,
        meeting_platform: null,
        created_at: twoDaysAgoIso,
      },
      {
        id: schedNursingLabTomorrow,
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        session_type: "lab",
        day_of_week: tomorrowDow,
        start_time: "14:00:00",
        end_time: "16:30:00",
        room: "Lab Tiền lâm sàng P.204",
        instructor: "CN. ĐD. Phạm Quốc Bảo",
        start_week: 1,
        end_week: 15,
        week_parity: "all",
        recurrence_type: "weekly",
        start_date: semesterStartDate,
        repeat_until: semesterEndDate,
        repeat_days: [tomorrowDow],
        delivery_mode: "offline",
        meeting_url: null,
        meeting_platform: null,
        created_at: twoDaysAgoIso,
      },
      {
        id: schedNursingClinical,
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        session_type: "seminar",
        day_of_week: dayAfterDow,
        start_time: "07:00:00",
        end_time: "11:30:00",
        room: "Khoa Nội tổng hợp - BV Đa khoa",
        instructor: "ThS. ĐDCKI. Lê Thị Mai",
        start_week: 1,
        end_week: 15,
        week_parity: "all",
        recurrence_type: "weekly",
        start_date: semesterStartDate,
        repeat_until: semesterEndDate,
        repeat_days: [dayAfterDow],
        delivery_mode: "offline",
        meeting_url: null,
        meeting_platform: null,
        created_at: twoDaysAgoIso,
      },
    ],
    scheduleExceptions: [
      {
        id: "45000000-0000-4000-8000-000000000001",
        user_id: DEMO_USER_ID,
        schedule_id: schedAnatToday,
        exception_date: todayDate,
        exception_type: "room_changed",
        new_date: null,
        new_start_time: null,
        new_end_time: null,
        new_room: "GĐ-A305",
        new_delivery_mode: null,
        new_meeting_url: null,
        note: "Đổi sang giảng đường A305 để dùng mô hình tim - phổi 3D.",
        created_at: yesterdayIso,
      },
    ],
    prepChecklists: [
      {
        id: "48000000-0000-4000-8000-000000000001",
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        target_date: tomorrowDate,
        items: [
          {
            id: "prep-1",
            text: "Ôn lại bảng kiểm 22 bước tiêm bắp an toàn (vùng 1/4 trên ngoài mông)",
            done: false,
            linked_chapter_id: chNursing2,
            linked_doc_id: null,
          },
          {
            id: "prep-2",
            text: "Chuẩn bị bảng kiểm quy trình & dụng cụ thực hành",
            done: true,
            linked_chapter_id: null,
            linked_doc_id: null,
          },
        ],
        created_at: nowIso,
      },
    ],
    documents: [
      {
        id: sampleDocId,
        user_id: DEMO_USER_ID,
        course_id: courseAnatId,
        chapter_id: chAnat2,
        title: "Atlas & Giáo trình Giải phẫu Hệ Tuần hoàn — Hô hấp",
        file_type: "pdf",
        mime_type: "application/pdf",
        drive_file_id: "/sample-textbook.pdf",
        file_size_bytes: 24576,
        page_count: 6,
        last_read_page: 2,
        is_snapshot: false,
        created_at: twoDaysAgoIso,
        updated_at: yesterdayIso,
      },
    ],
    pdfAnnotations: [
      {
        id: "55000000-0000-4000-8000-000000000001",
        user_id: DEMO_USER_ID,
        document_id: sampleDocId,
        page_number: 1,
        annotation_type: "highlight",
        color: "yellow",
        selected_text:
          "Van hai lá (van nhĩ thất trái) ngăn cách tâm nhĩ trái và tâm thất trái; van ba lá ngăn cách tâm nhĩ phải và tâm thất phải.",
        note_content: "Trọng tâm thi chạy trạm mô hình tim",
        position_data: {
          rects: [{ x_pct: 12, y_pct: 28, w_pct: 72, h_pct: 3.5 }],
        },
        created_at: yesterdayIso,
      },
      {
        id: "55000000-0000-4000-8000-000000000002",
        user_id: DEMO_USER_ID,
        document_id: sampleDocId,
        page_number: 2,
        annotation_type: "highlight",
        color: "pink",
        selected_text:
          "Động mạch vành trái chia thành nhánh gian thất trước (LAD) và nhánh mũ (LCx) cấp máu cho phần lớn cơ tâm thất trái.",
        note_content: "Liên hệ lâm sàng nhồi máu cơ tim thành trước",
        position_data: {
          rects: [{ x_pct: 12, y_pct: 42, w_pct: 76, h_pct: 3.5 }],
        },
        created_at: yesterdayIso,
      },
      {
        id: "55000000-0000-4000-8000-000000000003",
        user_id: DEMO_USER_ID,
        document_id: sampleDocId,
        page_number: 2,
        annotation_type: "pin",
        color: "blue",
        selected_text: null,
        note_content:
          "Chú ý phế quản chính phải ngắn, rộng và dốc hơn phế quản chính trái nên dị vật đường thở dễ rơi vào phổi phải.",
        position_data: { x_pct: 68, y_pct: 55 },
        created_at: nowIso,
      },
    ],
    notes: [
      {
        id: "60000000-0000-4000-8000-000000000001",
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        chapter_id: chNursing2,
        title: "Bảng kiểm OSCE: Truyền dịch tĩnh mạch & Tính tốc độ truyền",
        content_json: {
          type: "doc",
          content: [
            {
              type: "heading",
              attrs: { level: 2 },
              content: [{ type: "text", text: "Công thức tính tốc độ truyền dịch" }],
            },
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "Với dây truyền chuẩn 20 giọt/mL, công thức tính tốc độ truyền (giọt/phút) là: $$\\text{Tốc độ truyền} = \\frac{V \\times 20}{t \\times 60}$$",
                },
              ],
            },
            {
              type: "heading",
              attrs: { level: 3 },
              content: [{ type: "text", text: "Checklist OSCE Truyền dịch tĩnh mạch" }],
            },
            {
              type: "bulletList",
              content: [
                {
                  type: "listItem",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        {
                          type: "text",
                          text: "1. Thực hiện 5 đúng (đúng người bệnh, thuốc/dịch, liều, đường dùng, thời gian) & kiểm tra hạn dùng, độ trong chai dịch.",
                        },
                      ],
                    },
                  ],
                },
                {
                  type: "listItem",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        {
                          type: "text",
                          text: "2. Vệ sinh tay, đuổi khí hoàn toàn trong dây truyền trước khi nối vào kim luồn.",
                        },
                      ],
                    },
                  ],
                },
                {
                  type: "listItem",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        {
                          type: "text",
                          text: "3. Sát khuẩn vị trí chọc tĩnh mạch theo hình xoắn ốc từ trong ra ngoài, cố định kim chắc chắn và điều chỉnh số giọt theo y lệnh.",
                        },
                      ],
                    },
                  ],
                },
                {
                  type: "listItem",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        {
                          type: "text",
                          text: "4. Theo dõi phản vệ, thoát mạch, sưng nề và dặn người bệnh không tự ý vặn khóa dây truyền.",
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        content_text:
          "Công thức tính tốc độ truyền dịch: $$\\text{Tốc độ truyền} = \\frac{V \\times 20}{t \\times 60}$$. Checklist OSCE Truyền dịch tĩnh mạch: 1. Thực hiện 5 đúng; 2. Vệ sinh tay, đuổi khí hoàn toàn; 3. Sát khuẩn xoắn ốc từ trong ra ngoài, điều chỉnh giọt; 4. Theo dõi phản vệ và thoát mạch.",
        updated_at: nowIso,
        created_at: yesterdayIso,
      },
      {
        id: "60000000-0000-4000-8000-000000000002",
        user_id: DEMO_USER_ID,
        course_id: courseAnatId,
        chapter_id: chAnat2,
        title: "Tóm tắt Giải phẫu Tim & Hệ thống Van tim",
        content_json: {
          type: "doc",
          content: [
            {
              type: "heading",
              attrs: { level: 2 },
              content: [{ type: "text", text: "Vị trí nghe các ổ van tim trên lồng ngực" }],
            },
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "Ổ van hai lá: mỏm tim (khoang liên sườn V đường trung đòn trái). Ổ van ba lá: bờ trái xương ức (khoang liên sườn IV-V). Ổ van động mạch chủ: khoang liên sườn II bờ phải xương ức.",
                },
              ],
            },
          ],
        },
        content_text:
          "Vị trí nghe các ổ van tim trên lồng ngực: Ổ van hai lá ở mỏm tim KLS V đường trung đòn trái; Ổ van ba lá bờ trái xương ức KLS IV-V; Ổ van động mạch chủ KLS II bờ phải xương ức.",
        updated_at: yesterdayIso,
        created_at: twoDaysAgoIso,
      },
    ],
    canvasBoards: [
      {
        id: "65000000-0000-4000-8000-000000000001",
        user_id: DEMO_USER_ID,
        course_id: courseAnatId,
        chapter_id: chAnat2,
        title: "Sơ đồ 4 buồng tim & vòng tuần hoàn",
        scene_json: { elements: [], appState: {} },
        updated_at: nowIso,
        created_at: yesterdayIso,
      },
      {
        id: "65000000-0000-4000-8000-000000000002",
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        chapter_id: chNursing2,
        title: "Sơ đồ xác định vị trí tiêm bắp cơ mông & cơ delta",
        scene_json: { elements: [], appState: {} },
        updated_at: nowIso,
        created_at: twoDaysAgoIso,
      },
    ],
    clarifyItems: [
      {
        id: "70000000-0000-4000-8000-000000000001",
        user_id: DEMO_USER_ID,
        course_id: courseAnatId,
        chapter_id: chAnat2,
        document_id: sampleDocId,
        page_number: 2,
        snapshot_drive_file_id: null,
        title:
          "Tại sao tĩnh mạch phổi mang máu giàu oxy còn động mạch phổi lại mang máu nghèo oxy?",
        detail_markdown:
          "Cần phân biệt quy ước gọi tên **động mạch** (mạch máu đi ra khỏi tim) và **tĩnh mạch** (mạch máu đổ về tim) trong vòng tuần hoàn nhỏ so với vòng tuần hoàn lớn.",
        priority: "urgent",
        status: "open",
        resolution_note: null,
        created_at: yesterdayIso,
        resolved_at: null,
      },
      {
        id: "70000000-0000-4000-8000-000000000002",
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        chapter_id: chNursing1,
        document_id: null,
        page_number: null,
        snapshot_drive_file_id: null,
        title:
          "Phân biệt thứ tự xử trí khi bị phơi nhiễm kim tiêm tại khoa lâm sàng",
        detail_markdown:
          "Khi không may bị kim tiêm dính máu đâm vào tay, có được nặn máu hay không và rửa dưới vòi nước sạch trong bao nhiêu phút trước khi báo cáo?",
        priority: "normal",
        status: "in_progress",
        resolution_note: null,
        created_at: yesterdayIso,
        resolved_at: null,
      },
    ],
    reviewSchedules: [
      {
        id: "75000000-0000-4000-8000-000000000001",
        user_id: DEMO_USER_ID,
        course_id: courseAnatId,
        chapter_id: chAnat1,
        stage_index: 0,
        next_review_date: todayDate,
        last_reviewed_at: yesterdayIso,
        is_mastered: false,
      },
      {
        id: "75000000-0000-4000-8000-000000000002",
        user_id: DEMO_USER_ID,
        course_id: coursePhysioId,
        chapter_id: chPhysio1,
        stage_index: 1,
        next_review_date: tomorrowDate,
        last_reviewed_at: twoDaysAgoIso,
        is_mastered: false,
      },
      {
        id: "75000000-0000-4000-8000-000000000003",
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        chapter_id: chNursing1,
        stage_index: 0,
        next_review_date: inThreeDaysDate,
        last_reviewed_at: yesterdayIso,
        is_mastered: false,
      },
    ],
    courseMilestones: [
      {
        id: "78000000-0000-4000-8000-000000000001",
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        title: "Đi lâm sàng Khoa Nội",
        milestone_type: "clinical_rotation",
        due_at: getVnIsoAtHour(2, 7, 0, now),
        location: "Khoa Nội tổng hợp - BV Đa khoa",
        note: "Mang áo blouse trắng, ống nghe, đồng hồ bấm giây và sổ tay bệnh án.",
        is_done: false,
        created_at: twoDaysAgoIso,
      },
      {
        id: "78000000-0000-4000-8000-000000000002",
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        title: "Thi thực hành Tiêm bắp & Truyền dịch",
        milestone_type: "practical_exam",
        due_at: getVnIsoAtHour(5, 13, 30, now),
        location: "Phòng Tiền lâm sàng 204",
        note: "Thi chạy trạm OSCE 10 phút/trạm, chú ý bước sát khuẩn và xử lý rác thải y tế.",
        is_done: false,
        created_at: twoDaysAgoIso,
      },
      {
        id: "78000000-0000-4000-8000-000000000003",
        user_id: DEMO_USER_ID,
        course_id: courseAnatId,
        title: "Thi lý thuyết Giải phẫu học",
        milestone_type: "theory_exam",
        due_at: getVnIsoAtHour(11, 8, 0, now),
        location: "Giảng đường A1",
        note: "Ôn kỹ Hệ xương - khớp và Hệ tuần hoàn - hô hấp.",
        is_done: false,
        created_at: yesterdayIso,
      },
    ],
    studyGuides: [
      {
        id: "80000000-0000-4000-8000-000000000001",
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        chapter_id: chNursing2,
        title: "Chương 2: Dấu hiệu sinh tồn & Truyền dịch",
        outline_json: [
          {
            id: "sg-topic-1",
            topic: "Ngưỡng bình thường các dấu hiệu sinh tồn ở người lớn",
            summary_md:
              "Mạch: $60–100$ lần/phút; Nhịp thở: $16–20$ lần/phút; Huyết áp bình thường $< 120/80\\text{ mmHg}$; Nhiệt độ nách $36.5–37.2^\\circ\\text{C}$; $\\text{SpO}_2 \\ge 95\\%$.",
            key_formulas: [
              "$$\\text{MAP} = \\frac{\\text{HATT} + 2 \\times \\text{HATTr}}{3}$$",
            ],
            common_traps:
              "Đo huyết áp khi bệnh nhân vừa vận động hoặc dùng băng đo không đúng kích cỡ cánh tay.",
            mastered: true,
          },
          {
            id: "sg-topic-2",
            topic: "Tính tốc độ truyền dịch tĩnh mạch an toàn",
            summary_md:
              "Quy đổi tổng thể tích dịch truyền $V$ (mL) và thời gian $t$ (giờ) theo hệ số giọt của dây truyền (thường là $20$ giọt/mL; vi giọt là $60$ giọt/mL).",
            key_formulas: [
              "$$\\text{Tốc độ truyền} = \\frac{V \\times 20}{t \\times 60}$$",
            ],
            common_traps:
              "Quên đổi giờ sang phút hoặc nhầm hệ số 20 giọt/mL với dây truyền nhi 60 giọt/mL.",
            mastered: false,
          },
          {
            id: "sg-topic-3",
            topic: "Kỹ thuật tiêm bắp an toàn & phòng ngừa biến chứng",
            summary_md:
              "Xác định đúng vị trí tiêm (cơ delta dưới mỏm cùng vai 5 cm hoặc 1/4 trên ngoài mông), góc kim $90^\\circ$, kiểm tra không có máu trước khi bơm thuốc chậm.",
            key_formulas: [],
            common_traps:
              "Tiêm sai vị trí vùng mông dễ gây tổn thương dây thần kinh tọa.",
            mastered: false,
          },
        ],
        source: "manual",
        updated_at: nowIso,
        created_at: yesterdayIso,
      },
    ],
    questions: [
      // Giải phẫu học (4 câu: 1 single_choice, 1 multi_choice, 1 true_false, 1 open_ended)
      {
        id: "90000000-0000-4000-8000-000000000001",
        user_id: DEMO_USER_ID,
        course_id: courseAnatId,
        chapter_id: chAnat1,
        question_type: "single_choice",
        difficulty: "easy",
        prompt_md:
          "Đốt sống cổ thứ nhất (đốt đội - *Atlas*, C1) có đặc điểm giải phẫu đặc biệt nào sau đây?",
        options: [
          { id: "A", text_md: "Có mỏm nha nhô lên khớp với C2" },
          { id: "B", text_md: "Không có thân đốt sống và không có mỏm gai" },
          { id: "C", text_md: "Là đốt sống cổ có mỏm gai dài nhất, dễ sờ thấy dưới da" },
          { id: "D", text_md: "Không có lỗ mỏm ngang" },
        ],
        correct_option_ids: ["B"],
        explanation_md:
          "Đốt đội (C1) không có thân đốt sống và mỏm gai, gồm cung trước, cung sau và hai khối bên; mỏm nha thuộc về đốt trục (C2), còn mỏm gai dài nhất là C7.",
        source_page: "Trang 4",
        wrong_count: 0,
        consecutive_correct: 1,
        created_at: twoDaysAgoIso,
      },
      {
        id: "90000000-0000-4000-8000-000000000002",
        user_id: DEMO_USER_ID,
        course_id: courseAnatId,
        chapter_id: chAnat2,
        question_type: "multi_choice",
        difficulty: "medium",
        prompt_md:
          "Chọn **tất cả** các mạch máu đổ trực tiếp vào **tâm nhĩ phải** của tim:",
        options: [
          { id: "A", text_md: "Tĩnh mạch chủ trên" },
          { id: "B", text_md: "Tĩnh mạch chủ dưới" },
          { id: "C", text_md: "Xoang tĩnh mạch vành" },
          { id: "D", text_md: "Bốn tĩnh mạch phổi" },
        ],
        correct_option_ids: ["A", "B", "C"],
        explanation_md:
          "Tâm nhĩ phải nhận máu tĩnh mạch hệ thống từ tĩnh mạch chủ trên, tĩnh mạch chủ dưới và xoang tĩnh mạch vành. Bốn tĩnh mạch phổi đổ vào tâm nhĩ trái.",
        source_page: "Trang 12",
        wrong_count: 1,
        consecutive_correct: 0,
        created_at: twoDaysAgoIso,
      },
      {
        id: "90000000-0000-4000-8000-000000000003",
        user_id: DEMO_USER_ID,
        course_id: courseAnatId,
        chapter_id: chAnat2,
        question_type: "true_false",
        difficulty: "easy",
        prompt_md:
          "Nhận định sau đúng hay sai: *Phế quản chính phải ngắn hơn, rộng hơn và đi dốc hơn so với phế quản chính trái.*",
        options: [
          { id: "A", text_md: "Đúng" },
          { id: "B", text_md: "Sai" },
        ],
        correct_option_ids: ["A"],
        explanation_md:
          "Đúng. Vì đặc điểm giải phẫu này nên dị vật đường thở hoặc đặt ống nội khí quản quá sâu thường đi vào phế quản chính phải.",
        source_page: "Trang 19",
        wrong_count: 0,
        consecutive_correct: 0,
        created_at: twoDaysAgoIso,
      },
      {
        id: "90000000-0000-4000-8000-000000000004",
        user_id: DEMO_USER_ID,
        course_id: courseAnatId,
        chapter_id: chAnat2,
        question_type: "open_ended",
        difficulty: "hard",
        prompt_md:
          "Tình huống lâm sàng: Khi thực hiện kỹ thuật tiêm bắp sâu vùng mông ở bệnh nhân người lớn, điều dưỡng cần xác định vị trí tiêm như thế nào theo mốc giải phẫu để tránh tổn thương thần kinh tọa?",
        options: [],
        correct_option_ids: [],
        explanation_md:
          "Barêm đáp án (3 ý chính): (1) Chia một bên mông thành 4 phần bằng đường ngang qua khe liên mông/gai chậu sau trên và đường dọc giữa mông; (2) Chọn vị trí **1/4 trên ngoài** (vùng mông trên ngoài); (3) Tránh vùng 1/4 dưới trong và vùng trung tâm nơi dây thần kinh tọa (thần kinh ngồi) đi qua.",
        source_page: "Trang 26",
        wrong_count: 1,
        consecutive_correct: 1,
        created_at: twoDaysAgoIso,
      },

      // Sinh lý học (4 câu: 1 single_choice, 1 multi_choice, 1 true_false, 1 open_ended)
      {
        id: "90000000-0000-4000-8000-000000000005",
        user_id: DEMO_USER_ID,
        course_id: coursePhysioId,
        chapter_id: chPhysio1,
        question_type: "single_choice",
        difficulty: "easy",
        prompt_md:
          "Nút tạo nhịp sinh lý chính (chủ nhịp) phát xung động khởi phát chu chuyển tim bình thường ở người là:",
        options: [
          { id: "A", text_md: "Nút nhĩ - thất (Aschoff-Tawara)" },
          { id: "B", text_md: "Nút xoang (Keith-Flack)" },
          { id: "C", text_md: "Bó His" },
          { id: "D", text_md: "Mạng lưới Purkinje" },
        ],
        correct_option_ids: ["B"],
        explanation_md:
          "Nút xoang nằm ở thành tâm nhĩ phải có tần số phát nhịp cao nhất ($70–80$ lần/phút), giữ vai trò chủ nhịp bình thường của tim.",
        source_page: "Trang 8",
        wrong_count: 0,
        consecutive_correct: 0,
        created_at: twoDaysAgoIso,
      },
      {
        id: "90000000-0000-4000-8000-000000000006",
        user_id: DEMO_USER_ID,
        course_id: coursePhysioId,
        chapter_id: chPhysio1,
        question_type: "single_choice",
        difficulty: "medium",
        prompt_md:
          "Một bệnh nhân có huyết áp đo được là $120/75\\text{ mmHg}$. Huyết áp động mạch trung bình ($\\text{MAP}$) của bệnh nhân là bao nhiêu?",
        options: [
          { id: "A", text_md: "$85\\text{ mmHg}$" },
          { id: "B", text_md: "$90\\text{ mmHg}$" },
          { id: "C", text_md: "$97.5\\text{ mmHg}$" },
          { id: "D", text_md: "$105\\text{ mmHg}$" },
        ],
        correct_option_ids: ["B"],
        explanation_md:
          "Áp dụng công thức $\\text{MAP} = \\frac{\\text{HATT} + 2 \\times \\text{HATTr}}{3} = \\frac{120 + 2 \\times 75}{3} = \\frac{270}{3} = 90\\text{ mmHg}$.",
        source_page: "Trang 15",
        wrong_count: 1,
        consecutive_correct: 0,
        created_at: twoDaysAgoIso,
      },
      {
        id: "90000000-0000-4000-8000-000000000007",
        user_id: DEMO_USER_ID,
        course_id: coursePhysioId,
        chapter_id: chPhysio2,
        question_type: "multi_choice",
        difficulty: "medium",
        prompt_md:
          "Những yếu tố nào sau đây làm đường cong phân ly Oxy - Hemoglobin dịch chuyển **sang phải** (tăng giải phóng $\\text{O}_2$ cho mô)?",
        options: [
          { id: "A", text_md: "Tăng $\\text{PaCO}_2$" },
          { id: "B", text_md: "Giảm pH máu (toan máu)" },
          { id: "C", text_md: "Tăng nhiệt độ cơ thể (sốt)" },
          { id: "D", text_md: "Giảm $2,3$-DPG trong hồng cầu" },
        ],
        correct_option_ids: ["A", "B", "C"],
        explanation_md:
          "Tăng $\\text{CO}_2$, giảm pH (hiệu ứng Bohr), tăng nhiệt độ và tăng $2,3$-DPG đều làm đường cong dịch chuyển sang phải. Giảm $2,3$-DPG làm dịch chuyển sang trái.",
        source_page: "Trang 29",
        wrong_count: 0,
        consecutive_correct: 0,
        created_at: twoDaysAgoIso,
      },
      {
        id: "90000000-0000-4000-8000-000000000008",
        user_id: DEMO_USER_ID,
        course_id: coursePhysioId,
        chapter_id: chPhysio2,
        question_type: "open_ended",
        difficulty: "hard",
        prompt_md:
          "Ca lâm sàng Sinh lý Hô hấp: Bệnh nhân COPD mạn tính có $\\text{PaCO}_2$ tăng mạn tính. Giải thích ngắn gọn tại sao không nên cho bệnh nhân này thở oxy lưu lượng cao kéo dài không kiểm soát?",
        options: [],
        correct_option_ids: [],
        explanation_md:
          "Barêm đáp án: (1) Ở bệnh nhân COPD mạn tính tăng $\\text{CO}_2$ kéo dài, trung tâm hô hấp bị trơ với kích thích $\\text{CO}_2$ và chủ yếu dựa vào **thiếu oxy máu ($\\text{PaO}_2$ thấp)** để duy trì nhịp thở; (2) Thở oxy lưu lượng cao đột ngột làm mất kích thích thiếu oxy (hypoxic drive) và làm nặng thêm rối loạn thông khí/tưới máu (V/Q mismatch), dẫn đến ứ $\\text{CO}_2$ nặng hơn và toan hô hấp/ngừng thở.",
        source_page: "Trang 34",
        wrong_count: 0,
        consecutive_correct: 0,
        created_at: twoDaysAgoIso,
      },

      // Điều dưỡng cơ bản (4 câu: 1 single_choice, 1 multi_choice, 1 true_false, 1 open_ended)
      {
        id: "90000000-0000-4000-8000-000000000009",
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        chapter_id: chNursing2,
        question_type: "single_choice",
        difficulty: "medium",
        prompt_md:
          "Bệnh nhân được y lệnh truyền tĩnh mạch $500\\text{ mL}$ dung dịch Ringer Lactate trong $4$ giờ bằng dây truyền chuẩn ($20$ giọt/mL). Điều dưỡng cần điều chỉnh tốc độ truyền là bao nhiêu?",
        options: [
          { id: "A", text_md: "$21$ giọt/phút" },
          { id: "B", text_md: "$42$ giọt/phút" },
          { id: "C", text_md: "$63$ giọt/phút" },
          { id: "D", text_md: "$83$ giọt/phút" },
        ],
        correct_option_ids: ["B"],
        explanation_md:
          "$$\\text{Tốc độ truyền} = \\frac{500 \\times 20}{4 \\times 60} = \\frac{10000}{240} \\approx 41.7 \\approx 42\\text{ giọt/phút}.$$",
        source_page: "Trang 41",
        wrong_count: 0,
        consecutive_correct: 0,
        created_at: twoDaysAgoIso,
      },
      {
        id: "90000000-0000-4000-8000-000000000010",
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        chapter_id: chNursing1,
        question_type: "multi_choice",
        difficulty: "easy",
        prompt_md:
          "Theo khuyến cáo của Tổ chức Y tế Thế giới (WHO), chọn các thời điểm **bắt buộc vệ sinh tay** khi chăm sóc người bệnh:",
        options: [
          { id: "A", text_md: "Trước khi tiếp xúc với người bệnh" },
          { id: "B", text_md: "Trước khi làm thủ thuật sạch/vô khuẩn" },
          { id: "C", text_md: "Sau khi có nguy cơ tiếp xúc dịch cơ thể" },
          { id: "D", text_md: "Sau khi chạm vào vùng xung quanh người bệnh" },
        ],
        correct_option_ids: ["A", "B", "C", "D"],
        explanation_md:
          "5 thời điểm vệ sinh tay của WHO gồm: (1) Trước khi tiếp xúc NB; (2) Trước thủ thuật sạch/vô khuẩn; (3) Sau nguy cơ phơi nhiễm dịch cơ thể; (4) Sau khi tiếp xúc NB; (5) Sau khi chạm vào đồ vật xung quanh NB.",
        source_page: "Trang 11",
        wrong_count: 0,
        consecutive_correct: 0,
        created_at: twoDaysAgoIso,
      },
      {
        id: "90000000-0000-4000-8000-000000000011",
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        chapter_id: chNursing2,
        question_type: "true_false",
        difficulty: "easy",
        prompt_md:
          "Nhận định sau đúng hay sai: *Khi đo huyết áp cho người bệnh, nếu bao cuốn quá chật hoặc quá nhỏ so với chu vi cánh tay sẽ làm kết quả đo thấp hơn thực tế.*",
        options: [
          { id: "A", text_md: "Đúng" },
          { id: "B", text_md: "Sai" },
        ],
        correct_option_ids: ["B"],
        explanation_md:
          "Sai. Bao cuốn quá nhỏ hoặc quá chật sẽ làm chỉ số huyết áp đo được **cao giả tạo** hơn thực tế; ngược lại bao cuốn quá rộng cho kết quả thấp hơn.",
        source_page: "Trang 20",
        wrong_count: 0,
        consecutive_correct: 0,
        created_at: twoDaysAgoIso,
      },
      {
        id: "90000000-0000-4000-8000-000000000012",
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        chapter_id: chNursing2,
        question_type: "open_ended",
        difficulty: "hard",
        prompt_md:
          "Tình huống lâm sàng Điều dưỡng: Bệnh nhân nữ 54 tuổi đang truyền kháng sinh Ceftriaxone đường tĩnh mạch phút thứ 5 thì than chóng mặt, khó thở, nổi mẩn đỏ ngứa toàn thân, mạch $118$ lần/phút, huyết áp tụt còn $80/50\\text{ mmHg}$. Hãy trình bày 4 xử trí điều dưỡng ưu tiên theo phác đồ phản vệ.",
        options: [],
        correct_option_ids: [],
        explanation_md:
          "Barêm đáp án (4 ý chính): (1) **Ngừng ngay** đường truyền kháng sinh đang nghi ngờ gây phản vệ, giữ đường truyền bằng dung dịch NaCl $0.9\\%$; (2) Cho bệnh nhân nằm đầu thấp, nâng cao hai chân (nếu không khó thở nhiều hoặc tư thế phù hợp) và **tiêm bắp Adrenalin** $1\\text{ mg/mL}$ ($0.5\\text{ mL}$ cho người lớn) ngay lập tức; (3) Gọi bác sĩ/kíp trực cấp cứu hỗ trợ, cho thở oxy qua mask/gọng kính; (4) Theo dõi dấu hiệu sinh tồn (mạch, HA, nhịp thở, $\\text{SpO}_2$) liên tục mỗi 3–5 phút và chuẩn bị sẵn bóng Ambu, dịch truyền chống sốc.",
        source_page: "Trang 48",
        wrong_count: 0,
        consecutive_correct: 0,
        created_at: twoDaysAgoIso,
      },
    ],
    examSessions: [],
    studySessions: [
      {
        id: "91000000-0000-4000-8000-000000000001",
        user_id: DEMO_USER_ID,
        course_id: courseAnatId,
        mode: "pomodoro",
        phase: "focus",
        planned_seconds: 1500,
        actual_seconds: 1500,
        started_at: getVnIsoAtHour(-3, 20, 0, now),
        ended_at: getVnIsoAtHour(-3, 20, 25, now),
        study_date: getVnDateString(-3, now),
        completed: true,
        created_at: twoDaysAgoIso,
      },
      {
        id: "91000000-0000-4000-8000-000000000002",
        user_id: DEMO_USER_ID,
        course_id: coursePhysioId,
        mode: "countdown",
        phase: "focus",
        planned_seconds: 2700,
        actual_seconds: 2700,
        started_at: getVnIsoAtHour(-2, 19, 30, now),
        ended_at: getVnIsoAtHour(-2, 20, 15, now),
        study_date: getVnDateString(-2, now),
        completed: true,
        created_at: twoDaysAgoIso,
      },
      {
        id: "91000000-0000-4000-8000-000000000003",
        user_id: DEMO_USER_ID,
        course_id: courseAnatId,
        mode: "pomodoro",
        phase: "focus",
        planned_seconds: 3000,
        actual_seconds: 3000,
        started_at: getVnIsoAtHour(-1, 20, 0, now),
        ended_at: getVnIsoAtHour(-1, 20, 50, now),
        study_date: getVnDateString(-1, now),
        completed: true,
        created_at: yesterdayIso,
      },
      {
        id: "91000000-0000-4000-8000-000000000004",
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        mode: "pomodoro",
        phase: "focus",
        planned_seconds: 1500,
        actual_seconds: 1500,
        started_at: getVnIsoAtHour(0, 8, 30, now),
        ended_at: getVnIsoAtHour(0, 8, 55, now),
        study_date: todayDate,
        completed: true,
        created_at: nowIso,
      },
    ],
    studyGoals: [
      {
        id: "92000000-0000-4000-8000-000000000001",
        user_id: DEMO_USER_ID,
        course_id: courseAnatId,
        target_date: todayDate,
        repeat_daily: true,
        target_minutes: 60,
        created_at: twoDaysAgoIso,
        updated_at: twoDaysAgoIso,
      },
      {
        id: "92000000-0000-4000-8000-000000000002",
        user_id: DEMO_USER_ID,
        course_id: courseNursingId,
        target_date: todayDate,
        repeat_daily: false,
        target_minutes: 45,
        created_at: nowIso,
        updated_at: nowIso,
      },
    ],
  };
}
