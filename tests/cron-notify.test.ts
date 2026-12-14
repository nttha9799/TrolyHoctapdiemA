import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET as dailyNotifyGet } from "@/app/api/cron/daily-notify/route";
import { GET as scheduleRemindersGet } from "@/app/api/cron/schedule-reminders/route";
import {
  DELETE as pushDelete,
  POST as pushSubscribePost,
} from "@/app/api/push/subscribe/route";
import { POST as pushTestPost } from "@/app/api/push/test/route";
import {
  buildUpcomingClassReminderCandidates,
  buildUpcomingMilestoneReminderCandidates,
  convertCustomReminderToMinutes,
  formatReminderOffsetLabel,
  normalizeReminderOffsets,
} from "@/lib/push-reminders";
import type {
  ClassSchedule,
  Course,
  CourseMilestone,
  ScheduleException,
  Semester,
} from "@/types/database";

describe("Phase 6: Vercel Cron Daily Notify & Web Push Subscribe Routes", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.CRON_SECRET;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("returns 401 when CRON_SECRET is set and Authorization header is missing or invalid", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token";

    const missingAuthReq = new Request("http://localhost/api/cron/daily-notify");
    const resMissing = await dailyNotifyGet(missingAuthReq);
    expect(resMissing.status).toBe(401);

    const wrongAuthReq = new Request("http://localhost/api/cron/daily-notify", {
      headers: {
        authorization: "Bearer wrong-token",
      },
    });
    const resWrong = await dailyNotifyGet(wrongAuthReq);
    expect(resWrong.status).toBe(401);
  });

  it("fails closed (401) when SUPABASE_SERVICE_ROLE_KEY is set without CRON_SECRET", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret";
    delete process.env.CRON_SECRET;

    const req = new Request("http://localhost/api/cron/daily-notify");
    const res = await dailyNotifyGet(req);
    expect(res.status).toBe(401);
  });

  it("returns 200 OK with valid Bearer CRON_SECRET when Supabase env vars are not configured", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token";

    const validReq = new Request("http://localhost/api/cron/daily-notify", {
      headers: {
        authorization: "Bearer super-secret-cron-token",
      },
    });
    const res = await dailyNotifyGet(validReq);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json).toEqual({
      ok: true,
      status: "supabase_not_configured",
      notifiedUsers: 0,
    });
  });

  it("handles POST and DELETE /api/push/subscribe gracefully in demo mode", async () => {
    const postRes = await pushSubscribePost(
      new Request("http://localhost/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          subscription: {
            endpoint: "https://fcm.googleapis.com/fcm/send/demo-endpoint",
            keys: {
              p256dh: "demo-p256dh-key",
              auth: "demo-auth-secret",
            },
          },
          deviceLabel: "iPad Mini 7",
        }),
      })
    );
    expect(postRes.status).toBe(200);
    expect(await postRes.json()).toEqual({ ok: true, mode: "demo" });

    const invalidPostRes = await pushSubscribePost(
      new Request("http://localhost/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subscription: { endpoint: "not-a-url" } }),
      })
    );
    expect(invalidPostRes.status).toBe(400);

    const deleteRes = await pushDelete(
      new Request("http://localhost/api/push/subscribe", {
        method: "DELETE",
      })
    );
    expect(deleteRes.status).toBe(200);
    expect(await deleteRes.json()).toEqual({ ok: true, mode: "demo" });
  });

  it("validates schedule-reminders auth/no-op and /api/push/test demo mode", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token";

    const unauth = await scheduleRemindersGet(
      new Request("http://localhost/api/cron/schedule-reminders")
    );
    expect(unauth.status).toBe(401);

    const valid = await scheduleRemindersGet(
      new Request("http://localhost/api/cron/schedule-reminders", {
        headers: { authorization: "Bearer super-secret-cron-token" },
      })
    );
    expect(valid.status).toBe(200);
    const validJson = await valid.json();
    expect(validJson).toMatchObject({
      ok: true,
      status: "supabase_not_configured",
      notificationsSent: 0,
    });

    const testPushRes = await pushTestPost(
      new NextRequest("http://localhost/api/push/test", { method: "POST" })
    );
    expect(testPushRes.status).toBe(200);
    expect(await testPushRes.json()).toEqual({
      ok: true,
      mode: "demo",
      sentCount: 1,
    });
  });

  it("normalizes custom reminder offsets and converts units accurately", () => {
    expect(normalizeReminderOffsets(undefined)).toEqual([1440]);
    expect(normalizeReminderOffsets([30, 1440, 30, 2, 50000, 60, 4320])).toEqual([
      4320, 1440, 60,
    ]);
    expect(convertCustomReminderToMinutes(45, "minutes")).toBe(45);
    expect(convertCustomReminderToMinutes(2, "hours")).toBe(120);
    expect(convertCustomReminderToMinutes(3, "days")).toBe(4320);
    expect(convertCustomReminderToMinutes(1, "minutes")).toBeNull();
    expect(convertCustomReminderToMinutes(40, "days")).toBeNull();
    expect(formatReminderOffsetLabel(30)).toBe("30 phút");
    expect(formatReminderOffsetLabel(120)).toBe("2 giờ");
    expect(formatReminderOffsetLabel(1440)).toBe("1 ngày");
    expect(formatReminderOffsetLabel(1500)).toBe("1 ngày 1 giờ");
  });

  it("builds class reminder candidates honoring reschedules, cancellations, online mode, and 15-min trigger window", () => {
    const semester: Semester = {
      id: "sem-1",
      user_id: "u1",
      name: "HK1",
      start_date: "2026-12-07",
      end_date: "2027-04-01",
      is_active: true,
      created_at: "2026-12-01T00:00:00.000Z",
    };

    const courseMap = new Map<string, Course>([
      [
        "c-anat",
        {
          id: "c-anat",
          user_id: "u1",
          semester_id: "sem-1",
          code: "GP1",
          name: "Giải phẫu học",
          credits: 3,
          category: "foundation",
          color_token: "lavender",
          emoji: "🩺",
          instructor_name: null,
          target_grade: null,
          created_at: "2026-12-01T00:00:00.000Z",
        },
      ],
    ]);

    const schedules: ClassSchedule[] = [
      // Tuesday regular class 08:00-10:00 (2026-12-15 is Tuesday)
      {
        id: "sched-tue",
        user_id: "u1",
        course_id: "c-anat",
        session_type: "lecture",
        day_of_week: 2,
        start_time: "08:00",
        end_time: "10:00",
        room: "B204",
        instructor: null,
        start_week: 1,
        end_week: 15,
        week_parity: "all",
        created_at: "2026-12-01T00:00:00.000Z",
      },
      // Cancelled Monday session 09:00 on 2026-12-14
      {
        id: "sched-cancelled",
        user_id: "u1",
        course_id: "c-anat",
        session_type: "lab",
        day_of_week: 1,
        start_time: "09:00",
        end_time: "11:00",
        room: "Lab 1",
        instructor: null,
        start_week: 1,
        end_week: 15,
        week_parity: "all",
        created_at: "2026-12-01T00:00:00.000Z",
      },
      // Online rescheduled session moved to 2026-12-14 15:00
      {
        id: "sched-resched",
        user_id: "u1",
        course_id: "c-anat",
        session_type: "seminar",
        day_of_week: 5,
        start_time: "14:00",
        end_time: "15:30",
        room: null,
        instructor: null,
        start_week: 1,
        end_week: 15,
        week_parity: "all",
        delivery_mode: "online",
        meeting_platform: "Zoom",
        created_at: "2026-12-01T00:00:00.000Z",
      },
    ];

    const exceptions: ScheduleException[] = [
      {
        id: "ex-cancel",
        user_id: "u1",
        schedule_id: "sched-cancelled",
        exception_date: "2026-12-14",
        exception_type: "cancelled",
        new_date: null,
        new_start_time: null,
        new_end_time: null,
        new_room: null,
        note: null,
        created_at: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "ex-move",
        user_id: "u1",
        schedule_id: "sched-resched",
        exception_date: "2026-12-18",
        exception_type: "rescheduled",
        new_date: "2026-12-14",
        new_start_time: "15:00",
        new_end_time: "16:30",
        new_room: null,
        note: "Đổi bù",
        created_at: "2026-12-01T00:00:00.000Z",
      },
    ];

    // Now = 2026-12-14 08:03 VN (UTC+7 -> 01:03Z): 1-day trigger for Tuesday 08:00 was 08:00 VN (inside 15m window!)
    // Cancelled 09:00 with 60m offset would have been 08:00 VN too, but MUST be skipped!
    const morningNow = new Date("2026-12-14T01:03:00.000Z");
    const morningCandidates = buildUpcomingClassReminderCandidates({
      now: morningNow,
      activeSemester: semester,
      schedules,
      exceptions,
      courseMap,
      offsetsMinutes: [1440, 60],
    });
    expect(morningCandidates).toHaveLength(1);
    expect(morningCandidates[0]).toMatchObject({
      dispatchKey: "class:sched-tue:2026-12-15:08:00:1440",
      eventType: "class",
      title: "📚 Giải phẫu học · Ngày mai 08:00",
      body: "08:00–10:00 · Phòng B204",
      url: "/timetable",
    });

    // Now = 2026-12-14 14:32 VN (07:32Z): 30m trigger for rescheduled 15:00 Online session
    // Meanwhile 1-day (1440m) trigger is long past its 15m window and MUST NOT fire!
    const afternoonNow = new Date("2026-12-14T07:32:00.000Z");
    const afternoonCandidates = buildUpcomingClassReminderCandidates({
      now: afternoonNow,
      activeSemester: semester,
      schedules,
      exceptions,
      courseMap,
      offsetsMinutes: [1440, 30],
    });
    expect(afternoonCandidates).toHaveLength(1);
    expect(afternoonCandidates[0]).toMatchObject({
      dispatchKey: "class:sched-resched:2026-12-14:15:00:30",
      title: "📚 Giải phẫu học · Sau 30 phút",
      body: "15:00–16:30 · Online · Zoom (Lịch đổi)",
      url: "/timetable",
    });
  });

  it("builds milestone/exam reminder candidates and skips completed items", () => {
    const courseMap = new Map<string, Course>([
      [
        "c-pharm",
        {
          id: "c-pharm",
          user_id: "u1",
          semester_id: "sem-1",
          code: "DL1",
          name: "Dược lý học",
          credits: 3,
          category: "major",
          color_token: "rose",
          emoji: "💊",
          instructor_name: null,
          target_grade: null,
          created_at: "2026-12-01T00:00:00.000Z",
        },
      ],
    ]);

    const milestones: CourseMilestone[] = [
      {
        id: "ms-exam",
        user_id: "u1",
        course_id: "c-pharm",
        title: "Thi giữa kỳ Dược lý",
        milestone_type: "theory_exam",
        due_at: "2026-12-15T01:00:00.000Z", // 08:00 VN 15/12
        location: "Giảng đường A1",
        note: null,
        is_done: false,
        created_at: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "ms-done",
        user_id: "u1",
        course_id: "c-pharm",
        title: "Nộp báo cáo ca bệnh",
        milestone_type: "assignment_deadline",
        due_at: "2026-12-15T01:00:00.000Z",
        location: null,
        note: null,
        is_done: true,
        created_at: "2026-12-01T00:00:00.000Z",
      },
    ];

    const now = new Date("2026-12-14T01:04:00.000Z"); // 08:04 VN 14/12
    const candidates = buildUpcomingMilestoneReminderCandidates({
      now,
      milestones,
      courseMap,
      offsetsMinutes: [1440],
    });

    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      dispatchKey: "milestone:ms-exam:2026-12-15T01:00:00.000Z:1440",
      eventType: "milestone",
      title: "📝 [Lịch thi] Thi giữa kỳ Dược lý",
      body: "Dược lý học · 08:00 ngày 15/12 · Giảng đường A1",
      url: "/courses/c-pharm",
    });
  });
});
