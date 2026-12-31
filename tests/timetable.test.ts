import { describe, expect, it } from "vitest";
import { DemoRepository } from "@/lib/data/demo-repository";
import {
  buildDashboardSummaryFromData,
  buildTimetableDataFromData,
} from "@/lib/data/repository";
import {
  addDaysVn,
  buildCompactWeekAxis,
  buildTomorrowPrepItems,
  expandClassesForDate,
  expandClassesForWeek,
  getAcademicWeekNumber,
  getVnDateAndTimeFromIso,
  getVnDateString,
  getVnDayOfWeek,
  getWeekDates,
  getWeekParityLabel,
  mergePrepChecklistItems,
} from "@/lib/timetable";
import type {
  Chapter,
  ClarifyItem,
  ClassSchedule,
  Course,
  CourseMilestone,
  PrepChecklist,
  ScheduleException,
  Semester,
  StudyDocument,
} from "@/types/database";

const USER_ID = "user-1";

const semester: Semester = {
  id: "sem-1",
  user_id: USER_ID,
  name: "HK1 2026-2027",
  start_date: "2026-09-07", // Monday, Week 1
  end_date: "2026-12-27",
  is_active: true,
  created_at: "2026-09-01T00:00:00Z",
};

const courseCalc: Course = {
  id: "course-anat",
  user_id: USER_ID,
  semester_id: semester.id,
  code: null,
  name: "Giải phẫu học",
  credits: 4,
  category: "general",
  color_token: "rose",
  emoji: "🩺",
  instructor_name: "PGS. TS. Nguyễn Văn Hùng",
  target_grade: "A",
  created_at: "2026-09-01T00:00:00Z",
};

const courseCs: Course = {
  id: "course-nursing",
  user_id: USER_ID,
  semester_id: semester.id,
  code: null,
  name: "Điều dưỡng cơ bản",
  credits: 4,
  category: "major",
  color_token: "peach",
  emoji: "💉",
  instructor_name: "ThS. ĐDCKI. Lê Thị Mai",
  target_grade: "A+",
  created_at: "2026-09-01T00:00:00Z",
};

const courseMap = new Map<string, Course>([
  [courseCalc.id, courseCalc],
  [courseCs.id, courseCs],
]);

describe("timetable UTC+7 helpers & academic weeks", () => {
  it("computes VN date and weekday accurately across UTC midnight boundary", () => {
    // 2026-09-06 18:00:00 UTC == 2026-09-07 01:00:00 UTC+7 (Monday)
    const utcEvening = new Date("2026-09-06T18:00:00.000Z");
    expect(getVnDateString(0, utcEvening)).toBe("2026-09-07");
    expect(getVnDateString(1, utcEvening)).toBe("2026-09-08");
    expect(getVnDayOfWeek(0, utcEvening)).toBe(1);
    expect(getVnDayOfWeek(6, utcEvening)).toBe(7);
  });

  it("shifts dates and builds Monday..Sunday week dates from any anchor date", () => {
    expect(addDaysVn("2026-09-07", 7)).toBe("2026-09-14");
    expect(addDaysVn("2026-09-07", -1)).toBe("2026-09-06");

    // Wednesday 2026-09-09 and Sunday 2026-09-13 both resolve to Mon 2026-09-07 .. Sun 2026-09-13
    const expectedWeek = [
      "2026-09-07",
      "2026-09-08",
      "2026-09-09",
      "2026-09-10",
      "2026-09-11",
      "2026-09-12",
      "2026-09-13",
    ];
    expect(getWeekDates("2026-09-09")).toEqual(expectedWeek);
    expect(getWeekDates("2026-09-13")).toEqual(expectedWeek);
  });

  it("calculates academic week numbers and odd/even parity labels", () => {
    expect(getAcademicWeekNumber("2026-09-07", "2026-09-06")).toBe(0);
    expect(getAcademicWeekNumber("2026-09-07", "2026-09-07")).toBe(1);
    expect(getAcademicWeekNumber("2026-09-07", "2026-09-13")).toBe(1);
    expect(getAcademicWeekNumber("2026-09-07", "2026-09-14")).toBe(2);
    expect(getAcademicWeekNumber("2026-09-07", "2026-09-21")).toBe(3);

    expect(getWeekParityLabel(1)).toBe("odd");
    expect(getWeekParityLabel(2)).toBe("even");
    expect(getWeekParityLabel(15)).toBe("odd");
  });
});

describe("expandClassesForDate & expandClassesForWeek", () => {
  const schedLectureAll: ClassSchedule = {
    id: "sched-calc-wed",
    user_id: USER_ID,
    course_id: courseCalc.id,
    session_type: "lecture",
    day_of_week: 3, // Wednesday
    start_time: "07:30:00",
    end_time: "09:20:00",
    room: "D9-301",
    instructor: "TS. Nguyễn Văn Hùng",
    start_week: 1,
    end_week: 15,
    week_parity: "all",
    created_at: "2026-09-01T00:00:00Z",
  };

  const schedLabOdd: ClassSchedule = {
    id: "sched-calc-lab-odd",
    user_id: USER_ID,
    course_id: courseCalc.id,
    session_type: "lab",
    day_of_week: 5, // Friday
    start_time: "13:30:00",
    end_time: "15:20:00",
    room: "C7-204",
    instructor: "ThS. Phạm Quốc Bảo",
    start_week: 2,
    end_week: 10,
    week_parity: "odd",
    created_at: "2026-09-01T00:00:00Z",
  };

  const schedCsEven: ClassSchedule = {
    id: "sched-cs-even",
    user_id: USER_ID,
    course_id: courseCs.id,
    session_type: "seminar",
    day_of_week: 5, // Friday
    start_time: "09:30:00",
    end_time: "11:20:00",
    room: "TC-308",
    instructor: "PGS. TS. Trần Minh Tuấn",
    start_week: 2,
    end_week: 10,
    week_parity: "even",
    created_at: "2026-09-01T00:00:00Z",
  };

  it("filters out-of-range weeks (< start_week or > end_week) and odd/even parity", () => {
    const schedules = [schedLectureAll, schedLabOdd, schedCsEven];

    // Before semester start (Week 0, Wed 2026-09-02) -> empty
    expect(
      expandClassesForDate("2026-09-02", semester, schedules, [], courseMap)
    ).toHaveLength(0);

    // Week 1 Friday (2026-09-11): schedLabOdd starts at week 2, schedCsEven is even -> empty
    expect(
      expandClassesForDate("2026-09-11", semester, schedules, [], courseMap)
    ).toHaveLength(0);

    // Week 2 Friday (2026-09-18, even): only schedCsEven appears
    const week2Fri = expandClassesForDate(
      "2026-09-18",
      semester,
      schedules,
      [],
      courseMap
    );
    expect(week2Fri).toHaveLength(1);
    expect(week2Fri[0].schedule.id).toBe(schedCsEven.id);

    // Week 3 Friday (2026-09-25, odd): only schedLabOdd appears
    const week3Fri = expandClassesForDate(
      "2026-09-25",
      semester,
      schedules,
      [],
      courseMap
    );
    expect(week3Fri).toHaveLength(1);
    expect(week3Fri[0].schedule.id).toBe(schedLabOdd.id);

    // Week 16 Wednesday (2026-12-23): > end_week (15) -> empty
    expect(
      expandClassesForDate("2026-12-23", semester, schedules, [], courseMap)
    ).toHaveLength(0);
  });

  it("applies room_changed ONLY on exception_date while other weeks keep original room", () => {
    const roomChange: ScheduleException = {
      id: "ex-room-1",
      user_id: USER_ID,
      schedule_id: schedLectureAll.id,
      exception_date: "2026-09-16", // Week 2 Wednesday
      exception_type: "room_changed",
      new_date: null,
      new_start_time: null,
      new_end_time: null,
      new_room: "D9-405",
      note: "Bảo trì máy chiếu",
      created_at: "2026-09-10T00:00:00Z",
    };

    const week1Wed = expandClassesForDate(
      "2026-09-09",
      semester,
      [schedLectureAll],
      [roomChange],
      courseMap
    );
    expect(week1Wed).toHaveLength(1);
    expect(week1Wed[0].effectiveRoom).toBe("D9-301");
    expect(week1Wed[0].isCancelled).toBe(false);
    expect(week1Wed[0].exception).toBeNull();

    const week2Wed = expandClassesForDate(
      "2026-09-16",
      semester,
      [schedLectureAll],
      [roomChange],
      courseMap
    );
    expect(week2Wed).toHaveLength(1);
    expect(week2Wed[0].effectiveRoom).toBe("D9-405");
    expect(week2Wed[0].isCancelled).toBe(false);
    expect(week2Wed[0].exception?.id).toBe(roomChange.id);

    const week3Wed = expandClassesForDate(
      "2026-09-23",
      semester,
      [schedLectureAll],
      [roomChange],
      courseMap
    );
    expect(week3Wed).toHaveLength(1);
    expect(week3Wed[0].effectiveRoom).toBe("D9-301");
  });

  it("marks cancelled ONLY on exception_date", () => {
    const cancelEx: ScheduleException = {
      id: "ex-cancel-1",
      user_id: USER_ID,
      schedule_id: schedLectureAll.id,
      exception_date: "2026-09-23", // Week 3 Wednesday
      exception_type: "cancelled",
      new_date: null,
      new_start_time: null,
      new_end_time: null,
      new_room: null,
      note: "Nghỉ lễ",
      created_at: "2026-09-10T00:00:00Z",
    };

    const week3Wed = expandClassesForDate(
      "2026-09-23",
      semester,
      [schedLectureAll],
      [cancelEx],
      courseMap
    );
    expect(week3Wed).toHaveLength(1);
    expect(week3Wed[0].isCancelled).toBe(true);
    expect(week3Wed[0].exception?.id).toBe(cancelEx.id);

    const week4Wed = expandClassesForDate(
      "2026-09-30",
      semester,
      [schedLectureAll],
      [cancelEx],
      courseMap
    );
    expect(week4Wed).toHaveLength(1);
    expect(week4Wed[0].isCancelled).toBe(false);
  });

  it("moves rescheduled sessions out of exception_date and onto new_date with overridden time/room", () => {
    const rescheduleEx: ScheduleException = {
      id: "ex-resched-1",
      user_id: USER_ID,
      schedule_id: schedLectureAll.id,
      exception_date: "2026-09-16", // Week 2 Wednesday
      exception_type: "rescheduled",
      new_date: "2026-09-19", // Week 2 Saturday
      new_start_time: "14:00:00",
      new_end_time: "16:00:00",
      new_room: "B1-101",
      note: "Học bù thứ 7",
      created_at: "2026-09-10T00:00:00Z",
    };

    // Removed from original Wednesday
    const wedClasses = expandClassesForDate(
      "2026-09-16",
      semester,
      [schedLectureAll],
      [rescheduleEx],
      courseMap
    );
    expect(wedClasses).toHaveLength(0);

    // Appears on Saturday with new time and room
    const satClasses = expandClassesForDate(
      "2026-09-19",
      semester,
      [schedLectureAll],
      [rescheduleEx],
      courseMap
    );
    expect(satClasses).toHaveLength(1);
    expect(satClasses[0].effectiveStartTime).toBe("14:00:00");
    expect(satClasses[0].effectiveEndTime).toBe("16:00:00");
    expect(satClasses[0].effectiveRoom).toBe("B1-101");
    expect(satClasses[0].isCancelled).toBe(false);

    // Check 7-day week expansion for Week 2
    const week2 = expandClassesForWeek(
      "2026-09-14",
      semester,
      [schedLectureAll],
      [rescheduleEx],
      courseMap
    );
    expect(week2).toHaveLength(7);
    expect(week2[2].date).toBe("2026-09-16");
    expect(week2[2].dayOfWeek).toBe(3);
    expect(week2[2].weekNumber).toBe(2);
    expect(week2[2].items).toHaveLength(0);
    expect(week2[5].date).toBe("2026-09-19");
    expect(week2[5].dayOfWeek).toBe(6);
    expect(week2[5].items).toHaveLength(1);
  });
});

describe("buildTomorrowPrepItems & dashboard prep checklists", () => {
  const chapters: Chapter[] = [
    {
      id: "ch-1",
      user_id: USER_ID,
      course_id: courseCalc.id,
      title: "Chương 1: Giới hạn",
      description: null,
      order_index: 1,
      status: "completed",
      completed_at: "2026-09-08T00:00:00Z",
      created_at: "2026-09-01T00:00:00Z",
    },
    {
      id: "ch-2",
      user_id: USER_ID,
      course_id: courseCalc.id,
      title: "Chương 2: Đạo hàm & Vi phân",
      description: null,
      order_index: 2,
      status: "in_progress",
      completed_at: null,
      created_at: "2026-09-01T00:00:00Z",
    },
    {
      id: "ch-3",
      user_id: USER_ID,
      course_id: courseCalc.id,
      title: "Chương 3: Tích phân",
      description: null,
      order_index: 3,
      status: "not_started",
      completed_at: null,
      created_at: "2026-09-01T00:00:00Z",
    },
  ];

  const documents: StudyDocument[] = [
    {
      id: "doc-snap",
      user_id: USER_ID,
      course_id: courseCalc.id,
      chapter_id: "ch-2",
      title: "Snapshot câu hỏi",
      file_type: "image",
      mime_type: "image/png",
      drive_file_id: "snap-1",
      file_size_bytes: 1024,
      page_count: null,
      last_read_page: 1,
      is_snapshot: true,
      created_at: "2026-09-01T00:00:00Z",
      updated_at: "2026-09-01T00:00:00Z",
    },
    {
      id: "doc-pdf-2",
      user_id: USER_ID,
      course_id: courseCalc.id,
      chapter_id: "ch-2",
      title: "Slide Chương 2",
      file_type: "pdf",
      mime_type: "application/pdf",
      drive_file_id: "drive-pdf-2",
      file_size_bytes: 20480,
      page_count: 30,
      last_read_page: 4,
      is_snapshot: false,
      created_at: "2026-09-01T00:00:00Z",
      updated_at: "2026-09-01T00:00:00Z",
    },
  ];

  const clarifyItems: ClarifyItem[] = [
    {
      id: "cl-open",
      user_id: USER_ID,
      course_id: courseCalc.id,
      chapter_id: "ch-2",
      document_id: "doc-pdf-2",
      page_number: 5,
      snapshot_drive_file_id: null,
      title: "Điều kiện áp dụng L'Hôpital",
      detail_markdown: null,
      priority: "urgent",
      status: "open",
      resolution_note: null,
      created_at: "2026-09-08T10:00:00Z",
      resolved_at: null,
    },
    {
      id: "cl-in-prog",
      user_id: USER_ID,
      course_id: courseCalc.id,
      chapter_id: "ch-2",
      document_id: null,
      page_number: null,
      snapshot_drive_file_id: null,
      title: "Phản ví dụ |x| tại x = 0",
      detail_markdown: null,
      priority: "normal",
      status: "in_progress",
      resolution_note: null,
      created_at: "2026-09-08T09:00:00Z",
      resolved_at: null,
    },
    {
      id: "cl-resolved",
      user_id: USER_ID,
      course_id: courseCalc.id,
      chapter_id: "ch-1",
      document_id: null,
      page_number: null,
      snapshot_drive_file_id: null,
      title: "Định lý kẹp đã hiểu",
      detail_markdown: null,
      priority: "normal",
      status: "resolved",
      resolution_note: "Đã hỏi trợ giảng",
      created_at: "2026-09-07T09:00:00Z",
      resolved_at: "2026-09-08T09:00:00Z",
    },
  ];

  it("builds prep items with next chapter + PDF link + open/in_progress clarify items (ignoring resolved)", () => {
    const items = buildTomorrowPrepItems(
      courseCalc.id,
      chapters,
      documents,
      clarifyItems
    );

    expect(items).toHaveLength(3);
    expect(items[0]).toEqual({
      id: "prep-chapter-ch-2",
      text: "Đọc trước Chương 2: Đạo hàm & Vi phân",
      done: false,
      linked_chapter_id: "ch-2",
      linked_doc_id: "doc-pdf-2",
    });
    expect(items[1].text).toBe("Câu hỏi cần hỏi GV: Điều kiện áp dụng L'Hôpital");
    expect(items[1].linked_doc_id).toBe("doc-pdf-2");
    expect(items[2].text).toBe("Câu hỏi cần hỏi GV: Phản ví dụ |x| tại x = 0");
    expect(items.some((i) => i.text.includes("Định lý kẹp đã hiểu"))).toBe(false);
  });

  it("falls back to first not_started chapter when no chapter is in_progress", () => {
    const allNotStarted = chapters.map((ch) =>
      ch.id === "ch-2" ? { ...ch, status: "completed" as const } : ch
    );
    const items = buildTomorrowPrepItems(
      courseCalc.id,
      allNotStarted,
      documents,
      []
    );
    expect(items).toHaveLength(1);
    expect(items[0].linked_chapter_id).toBe("ch-3");
    expect(items[0].text).toBe("Đọc trước Chương 3: Tích phân");
    expect(items[0].linked_doc_id).toBe("doc-pdf-2");
  });

  it("merges new clarify items without overwriting existing checked states", () => {
    const existing: PrepChecklist = {
      id: "prep-1",
      user_id: USER_ID,
      course_id: courseCalc.id,
      target_date: "2026-09-09",
      items: [
        {
          id: "prep-chapter-ch-2",
          text: "Đọc trước Chương 2: Đạo hàm & Vi phân",
          done: true,
          linked_chapter_id: "ch-2",
          linked_doc_id: null,
        },
        {
          id: "manual-1",
          text: "Mang máy tính bỏ túi",
          done: true,
          linked_chapter_id: null,
          linked_doc_id: null,
        },
      ],
      created_at: "2026-09-08T11:00:00Z",
    };

    const generated = buildTomorrowPrepItems(
      courseCalc.id,
      chapters,
      documents,
      clarifyItems
    );
    const merged = mergePrepChecklistItems(existing.items, generated);

    expect(merged.changed).toBe(true);
    expect(merged.items).toHaveLength(4);
    expect(merged.items[0].done).toBe(true); // preserved!
    expect(merged.items[0].linked_doc_id).toBe("doc-pdf-2"); // backfilled!
    expect(merged.items[1].text).toBe("Mang máy tính bỏ túi");
    expect(merged.items[1].done).toBe(true);
    expect(merged.items[2].text).toBe(
      "Câu hỏi cần hỏi GV: Điều kiện áp dụng L'Hôpital"
    );
    expect(merged.items[2].done).toBe(false);
  });

  it("includes generated tomorrow prep checklists in buildDashboardSummaryFromData and skips cancelled classes", () => {
    // Now: 2026-09-08 (Tuesday) -> tomorrow is 2026-09-09 (Wednesday, Week 1)
    const now = new Date("2026-09-08T11:00:00.000Z"); // 18:00 VN
    const wedCalc: ClassSchedule = {
      id: "sched-wed-calc",
      user_id: USER_ID,
      course_id: courseCalc.id,
      session_type: "lecture",
      day_of_week: 3,
      start_time: "07:30:00",
      end_time: "09:20:00",
      room: "D9-301",
      instructor: null,
      start_week: 1,
      end_week: 15,
      week_parity: "all",
      created_at: "2026-09-01T00:00:00Z",
    };
    const wedCsCancelled: ClassSchedule = {
      id: "sched-wed-cs",
      user_id: USER_ID,
      course_id: courseCs.id,
      session_type: "lecture",
      day_of_week: 3,
      start_time: "09:30:00",
      end_time: "11:20:00",
      room: "B1-202",
      instructor: null,
      start_week: 1,
      end_week: 15,
      week_parity: "all",
      created_at: "2026-09-01T00:00:00Z",
    };
    const csCancelledEx: ScheduleException = {
      id: "ex-wed-cs-cancel",
      user_id: USER_ID,
      schedule_id: wedCsCancelled.id,
      exception_date: "2026-09-09",
      exception_type: "cancelled",
      new_date: null,
      new_start_time: null,
      new_end_time: null,
      new_room: null,
      note: null,
      created_at: "2026-09-08T00:00:00Z",
    };

    const summary = buildDashboardSummaryFromData(
      {
        semesters: [semester],
        courses: [courseCalc, courseCs],
        chapters,
        classSchedules: [wedCalc, wedCsCancelled],
        scheduleExceptions: [csCancelledEx],
        prepChecklists: [],
        clarifyItems,
        reviewSchedules: [],
        questions: [],
        documents,
      },
      now
    );

    expect(summary.tomorrowDate).toBe("2026-09-09");
    expect(summary.tomorrowClasses).toHaveLength(2);
    expect(summary.tomorrowPrepChecklists).toHaveLength(1);
    expect(summary.tomorrowPrepChecklists[0].course.id).toBe(courseCalc.id);
    expect(summary.tomorrowPrepChecklists[0].checklist.items).toHaveLength(3);
  });
});

describe("timetable milestones integration", () => {
  it("extracts VN date and time accurately across UTC midnight and handles invalid input", () => {
    // 2026-09-09T18:30:00Z === 2026-09-10 01:30 UTC+7
    expect(getVnDateAndTimeFromIso("2026-09-09T18:30:00.000Z")).toEqual({
      date: "2026-09-10",
      time: "01:30",
    });
    expect(getVnDateAndTimeFromIso(null)).toBeNull();
    expect(getVnDateAndTimeFromIso("not-a-date")).toBeNull();
  });

  it("filters milestones to selected semester courses and sorts by due_at", () => {
    const otherSemester: Semester = {
      ...semester,
      id: "sem-2",
      name: "HK2 2026-2027",
      start_date: "2027-01-10",
      end_date: "2027-05-10",
      is_active: false,
    };
    const otherCourse: Course = {
      ...courseCs,
      id: "course-other-sem",
      semester_id: otherSemester.id,
      name: "Dược lý",
    };

    const milestones: CourseMilestone[] = [
      {
        id: "m-late",
        user_id: USER_ID,
        course_id: courseCalc.id,
        title: "Thi cuối kỳ Giải phẫu",
        milestone_type: "theory_exam",
        due_at: "2026-12-20T01:00:00.000Z",
        location: "P.302",
        note: null,
        is_done: false,
        created_at: "2026-09-01T00:00:00Z",
      },
      {
        id: "m-early",
        user_id: USER_ID,
        course_id: courseCs.id,
        title: "Thi chạy trạm Điều dưỡng",
        milestone_type: "practical_exam",
        due_at: "2026-11-15T00:30:00.000Z",
        location: "P.201",
        note: null,
        is_done: false,
        created_at: "2026-09-01T00:00:00Z",
      },
      {
        id: "m-other-sem",
        user_id: USER_ID,
        course_id: otherCourse.id,
        title: "Thi Dược lý",
        milestone_type: "theory_exam",
        due_at: "2027-03-01T01:00:00.000Z",
        location: null,
        note: null,
        is_done: false,
        created_at: "2026-09-01T00:00:00Z",
      },
    ];

    const data = buildTimetableDataFromData({
      semesters: [semester, otherSemester],
      courses: [courseCalc, courseCs, otherCourse],
      schedules: [],
      exceptions: [],
      milestones,
      semesterId: semester.id,
    });

    expect(data.milestones.map((m) => m.id)).toEqual(["m-early", "m-late"]);
  });

  it("includes newly created milestones in DemoRepository.getTimetableData()", async () => {
    const repo = new DemoRepository();
    const initial = await repo.getTimetableData();
    const targetCourse = initial.courses[0];
    expect(targetCourse).toBeTruthy();

    const created = await repo.createMilestone({
      course_id: targetCourse!.id,
      title: "Kiểm tra giữa kỳ từ TKB",
      milestone_type: "theory_exam",
      due_at: "2026-12-22T01:00:00.000Z",
      location: "Phòng A101",
      note: null,
    });

    const refreshed = await repo.getTimetableData();
    expect(refreshed.milestones.some((m) => m.id === created.id)).toBe(true);
  });
});

describe("buildCompactWeekAxis", () => {
  const makeSessionItem = (startTime: string, endTime: string) => ({
    schedule: {
      id: `sch-${startTime}-${endTime}`,
      user_id: USER_ID,
      course_id: courseCalc.id,
      session_type: "lecture" as const,
      day_of_week: 1 as const,
      start_time: startTime,
      end_time: endTime,
      room: "A101",
      instructor: null,
      start_week: 1,
      end_week: 10,
      week_parity: "all" as const,
      created_at: "2026-09-01T00:00:00Z",
    },
    course: courseCalc,
    exception: null,
    effectiveRoom: "A101",
    effectiveStartTime: startTime,
    effectiveEndTime: endTime,
    isCancelled: false,
    effectiveDeliveryMode: "offline" as const,
    effectiveMeetingUrl: null,
    effectiveMeetingPlatform: null,
  });

  const makeEmptyWeek = () =>
    getWeekDates("2026-09-07").map((date, idx) => ({
      date,
      dayOfWeek: (idx + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7,
      weekNumber: 1,
      items: [] as ReturnType<typeof makeSessionItem>[],
    }));

  it("trims unused morning/evening hours and collapses >=60m lunch gap", () => {
    const week = makeEmptyWeek();
    week[0].items = [makeSessionItem("07:00", "11:00")];
    week[2].items = [makeSessionItem("13:30", "16:30")];

    const axis = buildCompactWeekAxis(week);
    expect(axis.axisStartMin).toBe(420); // 07:00
    expect(axis.axisEndMin).toBe(990); // 16:30
    expect(axis.segments).toHaveLength(3);
    expect(axis.segments[0]?.kind).toBe("active");
    expect(axis.segments[1]).toMatchObject({
      kind: "gap",
      startMin: 660,
      endMin: 810,
      heightPx: 26,
    });
    expect(axis.segments[2]?.kind).toBe("active");
    // 7h active * 46px + 26px gap = 348px (< 420px)
    expect(axis.totalHeightPx).toBe(348);
  });

  it("merges short gaps (<60m) into one continuous active segment", () => {
    const week = makeEmptyWeek();
    week[0].items = [
      makeSessionItem("09:00", "10:30"),
      makeSessionItem("10:45", "12:00"),
    ];

    const axis = buildCompactWeekAxis(week);
    expect(axis.segments).toHaveLength(1);
    expect(axis.segments[0]).toMatchObject({
      kind: "active",
      startMin: 540,
      endMin: 720,
    });
  });

  it("keeps mapMinutesToPx strictly monotonic across active + gap + active segments", () => {
    const week = makeEmptyWeek();
    week[0].items = [makeSessionItem("07:00", "11:00")];
    week[1].items = [makeSessionItem("13:30", "16:30")];

    const axis = buildCompactWeekAxis(week);
    const probes = [420, 480, 600, 660, 720, 810, 900, 990];
    const yValues = probes.map((m) => axis.mapMinutesToPx(m));
    for (let i = 1; i < yValues.length; i += 1) {
      expect(yValues[i]).toBeGreaterThan(yValues[i - 1]!);
    }
  });
});
