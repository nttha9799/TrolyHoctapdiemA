import { beforeEach, describe, expect, it } from "vitest";
import {
  createDemoRepository,
  resetDemoData,
} from "@/lib/data/demo-repository";
import {
  expandClassesForDate,
  findCurrentAndNextSession,
  getCurrentVnTimeInfo,
} from "@/lib/timetable";
import type {
  ClassSchedule,
  Course,
  ScheduleException,
  Semester,
} from "@/types/database";

const USER_ID = "user-v12";

const semester: Semester = {
  id: "sem-v12",
  user_id: USER_ID,
  name: "HK1 2026-2027",
  start_date: "2026-09-07", // Monday
  end_date: "2026-12-27",
  is_active: true,
  created_at: "2026-09-01T00:00:00Z",
};

const courseAnat: Course = {
  id: "course-anat-v12",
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

const coursePhysio: Course = {
  id: "course-physio-v12",
  user_id: USER_ID,
  semester_id: semester.id,
  code: null,
  name: "Sinh lý học",
  credits: 3,
  category: "foundation",
  color_token: "lavender",
  emoji: "🫀",
  instructor_name: "TS. BS. Trần Minh Tuấn",
  target_grade: "A+",
  created_at: "2026-09-01T00:00:00Z",
};

const courseMap = new Map<string, Course>([
  [courseAnat.id, courseAnat],
  [coursePhysio.id, coursePhysio],
]);

describe("StudyOS v1.2 — Date-based recurrence & Online classes", () => {
  it("expands recurrence_type='once' strictly on start_date and supports rescheduling", () => {
    const onceSchedule: ClassSchedule = {
      id: "sched-once-1",
      user_id: USER_ID,
      course_id: courseAnat.id,
      session_type: "seminar",
      day_of_week: 4, // Thursday 2026-10-15
      start_time: "08:00:00",
      end_time: "10:00:00",
      room: "GĐ-A101",
      instructor: "PGS. TS. Nguyễn Văn Hùng",
      start_week: 1,
      end_week: 1, // deliberately narrow legacy week range to prove date-based mode ignores it
      week_parity: "even",
      recurrence_type: "once",
      start_date: "2026-10-15",
      repeat_until: null,
      repeat_days: null,
      delivery_mode: "offline",
      meeting_url: null,
      meeting_platform: null,
      created_at: "2026-09-01T00:00:00Z",
    };

    // Matches on 2026-10-15
    const onDate = expandClassesForDate(
      "2026-10-15",
      semester,
      [onceSchedule],
      [],
      courseMap
    );
    expect(onDate).toHaveLength(1);
    expect(onDate[0].schedule.id).toBe(onceSchedule.id);
    expect(onDate[0].effectiveDeliveryMode).toBe("offline");

    // Does NOT repeat next Thursday 2026-10-22 or previous Thursday 2026-10-08
    expect(
      expandClassesForDate("2026-10-08", semester, [onceSchedule], [], courseMap)
    ).toHaveLength(0);
    expect(
      expandClassesForDate("2026-10-22", semester, [onceSchedule], [], courseMap)
    ).toHaveLength(0);

    // Rescheduled away to Saturday 2026-10-17
    const reschedEx: ScheduleException = {
      id: "ex-once-resched",
      user_id: USER_ID,
      schedule_id: onceSchedule.id,
      exception_date: "2026-10-15",
      exception_type: "rescheduled",
      new_date: "2026-10-17",
      new_start_time: "09:00:00",
      new_end_time: "11:00:00",
      new_room: "GĐ-B202",
      new_delivery_mode: null,
      new_meeting_url: null,
      note: "Dời buổi chuyên đề",
      created_at: "2026-10-10T00:00:00Z",
    };

    expect(
      expandClassesForDate(
        "2026-10-15",
        semester,
        [onceSchedule],
        [reschedEx],
        courseMap
      )
    ).toHaveLength(0);

    const movedDay = expandClassesForDate(
      "2026-10-17",
      semester,
      [onceSchedule],
      [reschedEx],
      courseMap
    );
    expect(movedDay).toHaveLength(1);
    expect(movedDay[0].effectiveRoom).toBe("GĐ-B202");
    expect(movedDay[0].effectiveStartTime).toBe("09:00:00");
  });

  it("expands weekly multi-day (repeat_days) within [start_date, repeat_until] boundaries", () => {
    // Runs on Monday (1) and Thursday (4) from 2026-09-14 to 2026-09-24
    // Legacy week fields intentionally set to start_week=10, end_week=10, parity='even' to confirm date-based precedence
    const multiDaySchedule: ClassSchedule = {
      id: "sched-multi-1",
      user_id: USER_ID,
      course_id: coursePhysio.id,
      session_type: "lecture",
      day_of_week: 1,
      start_time: "13:30:00",
      end_time: "15:20:00",
      room: "GĐ-B104",
      instructor: "TS. BS. Trần Minh Tuấn",
      start_week: 10,
      end_week: 10,
      week_parity: "even",
      recurrence_type: "weekly",
      start_date: "2026-09-14", // Monday
      repeat_until: "2026-09-24", // Thursday
      repeat_days: [1, 4],
      delivery_mode: "offline",
      meeting_url: null,
      meeting_platform: null,
      created_at: "2026-09-01T00:00:00Z",
    };

    // Before start_date (Thu 2026-09-10) -> empty
    expect(
      expandClassesForDate("2026-09-10", semester, [multiDaySchedule], [], courseMap)
    ).toHaveLength(0);

    // Mon 2026-09-14 (boundary start_date) -> matches
    expect(
      expandClassesForDate("2026-09-14", semester, [multiDaySchedule], [], courseMap)
    ).toHaveLength(1);

    // Tue 2026-09-15 (not in repeat_days) -> empty
    expect(
      expandClassesForDate("2026-09-15", semester, [multiDaySchedule], [], courseMap)
    ).toHaveLength(0);

    // Thu 2026-09-17 -> matches
    expect(
      expandClassesForDate("2026-09-17", semester, [multiDaySchedule], [], courseMap)
    ).toHaveLength(1);

    // Mon 2026-09-21 -> matches
    expect(
      expandClassesForDate("2026-09-21", semester, [multiDaySchedule], [], courseMap)
    ).toHaveLength(1);

    // Thu 2026-09-24 (boundary repeat_until) -> matches
    expect(
      expandClassesForDate("2026-09-24", semester, [multiDaySchedule], [], courseMap)
    ).toHaveLength(1);

    // Mon 2026-09-28 (after repeat_until) -> empty
    expect(
      expandClassesForDate("2026-09-28", semester, [multiDaySchedule], [], courseMap)
    ).toHaveLength(0);
  });

  it("handles online delivery_mode and switched_online exceptions with effectiveDeliveryMode & effectiveMeetingUrl", () => {
    const onlineSchedule: ClassSchedule = {
      id: "sched-online-1",
      user_id: USER_ID,
      course_id: coursePhysio.id,
      session_type: "lecture",
      day_of_week: 2, // Tuesday
      start_time: "09:30:00",
      end_time: "11:20:00",
      room: null,
      instructor: "TS. BS. Trần Minh Tuấn",
      start_week: 1,
      end_week: 16,
      week_parity: "all",
      recurrence_type: "weekly",
      start_date: "2026-09-07",
      repeat_until: "2026-12-27",
      repeat_days: [2],
      delivery_mode: "online",
      meeting_url: "https://meet.google.com/physio-room",
      meeting_platform: "Google Meet",
      created_at: "2026-09-01T00:00:00Z",
    };

    const offlineSchedule: ClassSchedule = {
      id: "sched-offline-1",
      user_id: USER_ID,
      course_id: courseAnat.id,
      session_type: "lecture",
      day_of_week: 2, // Tuesday
      start_time: "13:30:00",
      end_time: "15:20:00",
      room: "GĐ-A201",
      instructor: "PGS. TS. Nguyễn Văn Hùng",
      start_week: 1,
      end_week: 16,
      week_parity: "all",
      recurrence_type: "weekly",
      start_date: "2026-09-07",
      repeat_until: "2026-12-27",
      repeat_days: [2],
      delivery_mode: "offline",
      meeting_url: null,
      meeting_platform: null,
      created_at: "2026-09-01T00:00:00Z",
    };

    const switchOnlineEx: ScheduleException = {
      id: "ex-switch-online",
      user_id: USER_ID,
      schedule_id: offlineSchedule.id,
      exception_date: "2026-09-15",
      exception_type: "switched_online",
      new_date: null,
      new_start_time: null,
      new_end_time: null,
      new_room: null,
      new_delivery_mode: "online",
      new_meeting_url: "https://zoom.us/j/999888777",
      note: "Giảng viên công tác, học online buổi này",
      created_at: "2026-09-14T00:00:00Z",
    };

    // On exception date 2026-09-15: offlineSchedule is overridden to online
    const tue15 = expandClassesForDate(
      "2026-09-15",
      semester,
      [onlineSchedule, offlineSchedule],
      [switchOnlineEx],
      courseMap
    );
    expect(tue15).toHaveLength(2);
    expect(tue15[0].effectiveDeliveryMode).toBe("online");
    expect(tue15[0].effectiveMeetingUrl).toBe("https://meet.google.com/physio-room");
    expect(tue15[0].effectiveMeetingPlatform).toBe("Google Meet");

    expect(tue15[1].schedule.id).toBe(offlineSchedule.id);
    expect(tue15[1].effectiveDeliveryMode).toBe("online");
    expect(tue15[1].effectiveMeetingUrl).toBe("https://zoom.us/j/999888777");
    expect(tue15[1].isCancelled).toBe(false);

    // Next Tuesday 2026-09-22: offlineSchedule reverts to offline
    const tue22 = expandClassesForDate(
      "2026-09-22",
      semester,
      [onlineSchedule, offlineSchedule],
      [switchOnlineEx],
      courseMap
    );
    expect(tue22[1].effectiveDeliveryMode).toBe("offline");
    expect(tue22[1].effectiveMeetingUrl).toBeNull();
  });

  it("computes getCurrentVnTimeInfo and findCurrentAndNextSession accurately", () => {
    // 2026-09-07T01:05:00Z == 08:05:00 UTC+7
    const vnInfo = getCurrentVnTimeInfo(new Date("2026-09-07T01:05:00.000Z"));
    expect(vnInfo).toEqual({
      dateStr: "2026-09-07",
      hours: 8,
      minutes: 5,
      totalMinutes: 485,
      timeLabel: "08:05",
    });

    const schedules: ClassSchedule[] = [
      {
        id: "s-morning",
        user_id: USER_ID,
        course_id: courseAnat.id,
        session_type: "lecture",
        day_of_week: 1,
        start_time: "07:30:00",
        end_time: "09:20:00",
        room: "GĐ-A201",
        instructor: null,
        start_week: 1,
        end_week: 15,
        week_parity: "all",
        created_at: "2026-09-01T00:00:00Z",
      },
      {
        id: "s-cancelled-noon",
        user_id: USER_ID,
        course_id: coursePhysio.id,
        session_type: "lab",
        day_of_week: 1,
        start_time: "10:00:00",
        end_time: "11:30:00",
        room: "Lab 1",
        instructor: null,
        start_week: 1,
        end_week: 15,
        week_parity: "all",
        created_at: "2026-09-01T00:00:00Z",
      },
      {
        id: "s-afternoon",
        user_id: USER_ID,
        course_id: coursePhysio.id,
        session_type: "lecture",
        day_of_week: 1,
        start_time: "13:30:00",
        end_time: "15:20:00",
        room: null,
        instructor: null,
        start_week: 1,
        end_week: 15,
        week_parity: "all",
        delivery_mode: "online",
        meeting_url: "https://meet.google.com/demo",
        meeting_platform: "Google Meet",
        created_at: "2026-09-01T00:00:00Z",
      },
    ];

    const cancelEx: ScheduleException = {
      id: "ex-noon-cancel",
      user_id: USER_ID,
      schedule_id: "s-cancelled-noon",
      exception_date: "2026-09-07",
      exception_type: "cancelled",
      new_date: null,
      new_start_time: null,
      new_end_time: null,
      new_room: null,
      note: null,
      created_at: "2026-09-06T00:00:00Z",
    };

    const todayItems = expandClassesForDate(
      "2026-09-07",
      semester,
      schedules,
      [cancelEx],
      courseMap
    );

    // At 08:05 (485 mins): s-morning is current, s-cancelled-noon is ignored, s-afternoon (13:30 = 810 mins) is next
    const midMorning = findCurrentAndNextSession(todayItems, 485);
    expect(midMorning.currentSession?.schedule.id).toBe("s-morning");
    expect(midMorning.nextSession?.schedule.id).toBe("s-afternoon");
    expect(midMorning.minutesUntilNext).toBe(810 - 485);

    // At 10:30 (630 mins, during cancelled class): currentSession is null, next is s-afternoon
    const duringCancelled = findCurrentAndNextSession(todayItems, 630);
    expect(duringCancelled.currentSession).toBeNull();
    expect(duringCancelled.nextSession?.schedule.id).toBe("s-afternoon");
    expect(duringCancelled.minutesUntilNext).toBe(180);

    // At 16:00 (960 mins): both null
    const afterAll = findCurrentAndNextSession(todayItems, 960);
    expect(afterAll).toEqual({
      currentSession: null,
      nextSession: null,
      minutesUntilNext: null,
    });
  });
});

describe("StudyOS v1.2 — DemoRepository seed & profile/schedule persistence", () => {
  beforeEach(async () => {
    await resetDemoData();
  });

  it("seeds Nguyễn Thị Thái Hà profile, HK1 2026-2027 semester, and online demo class", async () => {
    const repo = createDemoRepository();

    const sessionUser = await repo.getCurrentSessionUser();
    expect(sessionUser.displayName).toBe("Nguyễn Thị Thái Hà");

    const settings = await repo.getUserSettings();
    expect(settings.display_name).toBe("Nguyễn Thị Thái Hà");
    expect(settings.student_id).toBe("DD260148");
    expect(settings.major).toBe("Cử nhân Điều dưỡng");
    expect(settings.school).toBe("Đại học Y Dược");
    expect(settings.academic_year).toBe("2026 - 2030");
    expect(settings.avatar_emoji).toBe("🩺");
    expect(settings.profile_completed).toBe(true);

    const semesters = await repo.listSemesters();
    expect(semesters[0].name).toBe("HK1 2026-2027");

    const dashboard = await repo.getDashboardSummary();
    const onlineToday = dashboard.todayClasses.find(
      (c) => c.effectiveDeliveryMode === "online"
    );
    expect(onlineToday).toBeDefined();
    expect(onlineToday?.effectiveMeetingPlatform).toBe("Google Meet");
    expect(onlineToday?.effectiveMeetingUrl).toBe(
      "https://meet.google.com/h-study-demo"
    );
  });

  it("updates student profile fields and creates date-recurrent/online schedules & switched_online exceptions", async () => {
    const repo = createDemoRepository();

    const updated = await repo.updateUserSettings({
      display_name: "Nguyễn Thị Thái Hà",
      student_id: "DD269999",
      major: "Điều dưỡng đa khoa",
      school: "ĐH Y Hà Nội",
      academic_year: "2026 - 2030",
      bio: "Mục tiêu 3.8 GPA",
      avatar_emoji: "👩‍⚕️",
      profile_completed: true,
    });

    expect(updated.student_id).toBe("DD269999");
    expect(updated.major).toBe("Điều dưỡng đa khoa");
    expect(updated.school).toBe("ĐH Y Hà Nội");
    expect(updated.avatar_emoji).toBe("👩‍⚕️");

    const reloaded = await repo.getUserSettings();
    expect(reloaded.student_id).toBe("DD269999");
    expect(reloaded.bio).toBe("Mục tiêu 3.8 GPA");

    const courses = await repo.listCourses();
    const targetCourseId = courses[0].course.id;

    // Create schedule using repeat_days without explicit day_of_week
    const createdSchedule = await repo.createClassSchedule({
      course_id: targetCourseId,
      session_type: "lecture",
      start_time: "18:30",
      end_time: "20:00",
      recurrence_type: "weekly",
      start_date: "2026-10-01",
      repeat_until: "2026-11-30",
      repeat_days: [5, 2],
      delivery_mode: "online",
      meeting_platform: "Zoom",
      meeting_url: "https://zoom.us/j/123456",
    });

    expect(createdSchedule.repeat_days).toEqual([2, 5]);
    expect(createdSchedule.day_of_week).toBe(2);
    expect(createdSchedule.start_week).toBe(1);
    expect(createdSchedule.end_week).toBe(16);
    expect(createdSchedule.week_parity).toBe("all");
    expect(createdSchedule.delivery_mode).toBe("online");
    expect(createdSchedule.meeting_url).toBe("https://zoom.us/j/123456");

    // Create switched_online exception on an offline schedule
    const timetable = await repo.getTimetableData();
    const offlineSched = timetable.schedules.find(
      (s) => s.delivery_mode !== "online"
    )!;
    const ex = await repo.createScheduleException({
      schedule_id: offlineSched.id,
      exception_date: "2026-10-12",
      exception_type: "switched_online",
      new_meeting_url: "https://meet.google.com/switch-test",
      note: "Chuyển sang Google Meet",
    });

    expect(ex.exception_type).toBe("switched_online");
    expect(ex.new_delivery_mode).toBe("online");
    expect(ex.new_meeting_url).toBe("https://meet.google.com/switch-test");
  });
});
