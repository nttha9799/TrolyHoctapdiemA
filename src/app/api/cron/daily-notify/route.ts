import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import * as webpush from "web-push";
import { syncPrepChecklistItemsWithGenerated } from "@/lib/data/repository";
import {
  buildTomorrowPrepItems,
  diffDaysVn,
  expandClassesForDate,
  getVnDateString,
} from "@/lib/timetable";
import type {
  Chapter,
  ClarifyItem,
  ClassSchedule,
  Course,
  CourseMilestone,
  PrepChecklist,
  PushSubscriptionRow,
  ReviewSchedule,
  ScheduleException,
  Semester,
  SessionType,
  StudyDocument,
} from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isAuthorizedCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    // Fail closed in production or whenever service-role credentials exist
    if (
      process.env.NODE_ENV === "production" ||
      Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim())
    ) {
      return false;
    }
    return true;
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const authBuf = Buffer.from(authHeader, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");

  if (authBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(authBuf, expectedBuf);
}

function groupByUserId<T extends { user_id: string }>(
  rows: T[]
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const list = map.get(row.user_id);
    if (list) {
      list.push(row);
    } else {
      map.set(row.user_id, [row]);
    }
  }
  return map;
}

function buildDailyNotificationMessage(params: {
  tomorrowVn: string;
  tomorrowClassCount: number;
  tomorrowCourseCount: number;
  dueReviewCount: number;
  upcomingMilestoneCount?: number;
  nextMilestoneTitle?: string | null;
}): { title: string; body: string } {
  const {
    tomorrowVn,
    tomorrowClassCount,
    tomorrowCourseCount,
    dueReviewCount,
    upcomingMilestoneCount = 0,
    nextMilestoneTitle = null,
  } = params;

  const milestoneSuffix =
    upcomingMilestoneCount > 0
      ? upcomingMilestoneCount === 1 && nextMilestoneTitle
        ? ` Sắp tới trong 3 ngày: "${nextMilestoneTitle}".`
        : ` Có ${upcomingMilestoneCount} cột mốc thi/lâm sàng sắp tới trong 3 ngày.`
      : "";

  if (tomorrowClassCount > 0 && dueReviewCount > 0) {
    return {
      title: "H-Study — Nhắc học & Chuẩn bị ngày mai",
      body: `Ngày mai (${tomorrowVn}) có ${tomorrowClassCount} buổi học (${tomorrowCourseCount} môn) và hôm nay có ${dueReviewCount} chương đến hạn ôn tập Ebbinghaus.${milestoneSuffix}`,
    };
  }

  if (tomorrowClassCount > 0) {
    return {
      title: "H-Study — Chuẩn bị bài ngày mai",
      body: `Ngày mai (${tomorrowVn}) có ${tomorrowClassCount} buổi học (${tomorrowCourseCount} môn). Checklist chuẩn bị bài đã sẵn sàng!${milestoneSuffix}`,
    };
  }

  if (dueReviewCount > 0) {
    return {
      title: "H-Study — Nhắc ôn tập Ebbinghaus",
      body: `Hôm nay có ${dueReviewCount} chương đến hạn ôn tập Ebbinghaus. Hãy dành vài phút ôn lại nhé!${milestoneSuffix}`,
    };
  }

  return {
    title: "H-Study — Cột mốc học tập sắp tới",
    body: nextMilestoneTitle
      ? `Nhắc lịch Điều dưỡng: "${nextMilestoneTitle}" sẽ diễn ra trong vòng 3 ngày tới.`
      : `Bạn có ${upcomingMilestoneCount} cột mốc thi / đi lâm sàng trong vòng 3 ngày tới.`,
  };
}

export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    // Safe no-op keep-alive check when Supabase env vars are not configured
    return NextResponse.json(
      {
        ok: true,
        status: "supabase_not_configured",
        notifiedUsers: 0,
      },
      { status: 200 }
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  // 1. Ping Supabase (SELECT count on user_settings) as 7-day keep-alive
  const { error: pingError } = await supabase
    .from("user_settings")
    .select("user_id", { count: "exact", head: true });

  if (pingError) {
    return NextResponse.json(
      { error: `Supabase keep-alive ping failed: ${pingError.message}` },
      { status: 500 }
    );
  }

  const now = new Date();
  const todayVn = getVnDateString(0, now);
  const tomorrowVn = getVnDateString(1, now);

  // 2. Load academic, schedule, review, checklist, settings & push subscription data
  const [
    userSettingsRes,
    semestersRes,
    coursesRes,
    chaptersRes,
    documentsRes,
    clarifyRes,
    schedulesRes,
    exceptionsRes,
    reviewsRes,
    prepChecklistsRes,
    pushSubsRes,
    milestonesRes,
  ] = await Promise.all([
    supabase.from("user_settings").select("user_id, push_enabled"),
    supabase.from("semesters").select("*"),
    supabase.from("courses").select("*"),
    supabase.from("chapters").select("*"),
    supabase.from("documents").select("*").eq("is_snapshot", false),
    supabase.from("clarify_items").select("*"),
    supabase.from("class_schedules").select("*"),
    supabase.from("schedule_exceptions").select("*"),
    supabase
      .from("review_schedules")
      .select("*")
      .eq("is_mastered", false)
      .lte("next_review_date", todayVn),
    supabase
      .from("prep_checklists")
      .select("*")
      .eq("target_date", tomorrowVn),
    supabase.from("push_subscriptions").select("*"),
    supabase
      .from("course_milestones")
      .select("*")
      .eq("is_done", false),
  ]);

  const queryErrors = [
    userSettingsRes.error,
    semestersRes.error,
    coursesRes.error,
    chaptersRes.error,
    documentsRes.error,
    clarifyRes.error,
    schedulesRes.error,
    exceptionsRes.error,
    reviewsRes.error,
    prepChecklistsRes.error,
    pushSubsRes.error,
  ].filter(Boolean);

  if (queryErrors.length > 0) {
    return NextResponse.json(
      {
        error: `Failed to load daily notify data: ${queryErrors[0]?.message ?? "Unknown error"}`,
      },
      { status: 500 }
    );
  }

  const pushEnabledByUser = new Map<string, boolean>();
  for (const row of (userSettingsRes.data ?? []) as Array<{
    user_id: string;
    push_enabled: boolean;
  }>) {
    pushEnabledByUser.set(row.user_id, row.push_enabled);
  }

  const semestersByUser = groupByUserId((semestersRes.data ?? []) as Semester[]);
  const coursesByUser = groupByUserId((coursesRes.data ?? []) as Course[]);
  const chaptersByUser = groupByUserId((chaptersRes.data ?? []) as Chapter[]);
  const documentsByUser = groupByUserId(
    (documentsRes.data ?? []) as StudyDocument[]
  );
  const clarifyByUser = groupByUserId(
    (clarifyRes.data ?? []) as ClarifyItem[]
  );
  const schedulesByUser = groupByUserId(
    (schedulesRes.data ?? []) as ClassSchedule[]
  );
  const exceptionsByUser = groupByUserId(
    (exceptionsRes.data ?? []) as ScheduleException[]
  );
  const dueReviewsByUser = groupByUserId(
    (reviewsRes.data ?? []) as ReviewSchedule[]
  );
  const prepByUser = groupByUserId(
    (prepChecklistsRes.data ?? []) as PrepChecklist[]
  );
  const pushSubsByUser = groupByUserId(
    (pushSubsRes.data ?? []) as PushSubscriptionRow[]
  );
  const milestonesByUser = groupByUserId(
    milestonesRes.error ? [] : ((milestonesRes.data ?? []) as CourseMilestone[])
  );

  const userIds = new Set<string>([
    ...coursesByUser.keys(),
    ...dueReviewsByUser.keys(),
    ...pushSubsByUser.keys(),
    ...milestonesByUser.keys(),
  ]);

  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const vapidSubject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:studyos@example.com";
  const canSendPush = Boolean(vapidPublicKey && vapidPrivateKey);

  if (canSendPush && vapidPublicKey && vapidPrivateKey) {
    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  }

  let checklistsEnsured = 0;
  let notificationsSent = 0;
  let expiredCleaned = 0;
  const expiredSubIds: string[] = [];

  for (const userId of userIds) {
    const userSemesters = semestersByUser.get(userId) ?? [];
    const activeSemester =
      userSemesters.find((s) => s.is_active) ?? userSemesters[0] ?? null;

    const userCourses = coursesByUser.get(userId) ?? [];
    const courseMap = new Map(userCourses.map((c) => [c.id, c]));

    const userSchedules = schedulesByUser.get(userId) ?? [];
    const userExceptions = exceptionsByUser.get(userId) ?? [];
    const userChapters = chaptersByUser.get(userId) ?? [];
    const userDocs = documentsByUser.get(userId) ?? [];
    const userClarify = clarifyByUser.get(userId) ?? [];
    const userDueReviews = dueReviewsByUser.get(userId) ?? [];
    const userMilestones = milestonesByUser.get(userId) ?? [];
    const userPrepChecklists = prepByUser.get(userId) ?? [];
    const existingPrepByCourse = new Map(
      userPrepChecklists.map((pc) => [pc.course_id, pc])
    );

    const upcomingMilestonesWithin3Days = userMilestones
      .filter((m) => {
        if (m.is_done) return false;
        const d = new Date(m.due_at);
        if (Number.isNaN(d.getTime())) return false;
        const days = diffDaysVn(todayVn, getVnDateString(0, d));
        return days >= 0 && days <= 3;
      })
      .slice()
      .sort((a, b) => a.due_at.localeCompare(b.due_at));

    // 3. Compute tomorrow's VN classes & active courses
    const tomorrowClasses = expandClassesForDate(
      tomorrowVn,
      activeSemester,
      userSchedules,
      userExceptions,
      courseMap
    ).filter((cls) => !cls.isCancelled);

    const tomorrowCourseIds: string[] = [];
    const tomorrowSessionTypesByCourse = new Map<string, SessionType[]>();
    for (const cls of tomorrowClasses) {
      if (!tomorrowCourseIds.includes(cls.course.id)) {
        tomorrowCourseIds.push(cls.course.id);
      }
      const types = tomorrowSessionTypesByCourse.get(cls.course.id) ?? [];
      if (!types.includes(cls.schedule.session_type)) {
        types.push(cls.schedule.session_type);
        tomorrowSessionTypesByCourse.set(cls.course.id, types);
      }
    }

    // 4. Upsert prep_checklists for tomorrow's classes
    for (const courseId of tomorrowCourseIds) {
      const generated = buildTomorrowPrepItems(
        courseId,
        userChapters,
        userDocs,
        userClarify,
        {
          sessionTypes: tomorrowSessionTypesByCourse.get(courseId),
          milestones: userMilestones,
          todayVnDate: todayVn,
        }
      );
      const existing = existingPrepByCourse.get(courseId);

      if (existing) {
        const merged = syncPrepChecklistItemsWithGenerated(
          existing.items,
          generated
        );
        if (merged.changed) {
          const { error: updateErr } = await supabase
            .from("prep_checklists")
            .update({ items: merged.items })
            .eq("id", existing.id);
          if (!updateErr) {
            checklistsEnsured += 1;
          }
        } else {
          checklistsEnsured += 1;
        }
      } else {
        const { error: upsertErr } = await supabase
          .from("prep_checklists")
          .upsert(
            {
              user_id: userId,
              course_id: courseId,
              target_date: tomorrowVn,
              items: generated,
            },
            { onConflict: "user_id,course_id,target_date" }
          );
        if (!upsertErr) {
          checklistsEnsured += 1;
        }
      }
    }

    // 5. Send Web Push notification if VAPID configured & user has subscriptions
    const userSubs = pushSubsByUser.get(userId) ?? [];
    const isPushEnabled = pushEnabledByUser.get(userId) !== false;
    const hasActivity =
      tomorrowClasses.length > 0 ||
      userDueReviews.length > 0 ||
      upcomingMilestonesWithin3Days.length > 0;

    if (canSendPush && isPushEnabled && hasActivity && userSubs.length > 0) {
      const { title, body } = buildDailyNotificationMessage({
        tomorrowVn,
        tomorrowClassCount: tomorrowClasses.length,
        tomorrowCourseCount: tomorrowCourseIds.length,
        dueReviewCount: userDueReviews.length,
        upcomingMilestoneCount: upcomingMilestonesWithin3Days.length,
        nextMilestoneTitle: upcomingMilestonesWithin3Days[0]?.title ?? null,
      });

      const payload = JSON.stringify({
        title,
        body,
        url: "/",
        tag: `studyos-daily-${todayVn}`,
      });

      await Promise.all(
        userSubs.map(async (sub) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: {
                  p256dh: sub.p256dh,
                  auth: sub.auth,
                },
              },
              payload
            );
            notificationsSent += 1;
          } catch (err) {
            const statusCode =
              typeof err === "object" &&
              err !== null &&
              "statusCode" in err &&
              typeof (err as { statusCode: unknown }).statusCode === "number"
                ? (err as { statusCode: number }).statusCode
                : null;

            if (statusCode === 410 || statusCode === 404) {
              expiredSubIds.push(sub.id);
              expiredCleaned += 1;
            }
          }
        })
      );
    }
  }

  if (expiredSubIds.length > 0) {
    await supabase.from("push_subscriptions").delete().in("id", expiredSubIds);
  }

  return NextResponse.json(
    {
      ok: true,
      todayVn,
      tomorrowVn,
      checklistsEnsured,
      notificationsSent,
      expiredCleaned,
    },
    { status: 200 }
  );
}
