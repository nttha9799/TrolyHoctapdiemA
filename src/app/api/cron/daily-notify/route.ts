import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import * as webpush from "web-push";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { syncPrepChecklistItemsWithGenerated } from "@/lib/data/repository";
import {
  buildTomorrowPrepItems,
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

function buildDailyEbbinghausMessage(dueReviewCount: number): {
  title: string;
  body: string;
} {
  return {
    title: "THA — Nhắc ôn tập Ebbinghaus",
    body: `Hôm nay có ${dueReviewCount} chương đến hạn ôn tập Ebbinghaus. Hãy dành vài phút ôn lại nhé!`,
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

  // 2. Load academic, schedule, review, checklist, settings & push subscription data (paginated beyond PostgREST 1,000-row cap)
  const PAGE_SIZE = 1000;
  async function fetchAllRows<T>(
    table: string,
    select: string,
    applyFilter?: (q: ReturnType<ReturnType<typeof supabase.from>["select"]>) => typeof q
  ): Promise<{ data: T[]; error: { message: string } | null }> {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      let query = supabase.from(table).select(select);
      if (applyFilter) {
        query = applyFilter(query as never) as typeof query;
      }
      const { data, error } = await query.range(from, from + PAGE_SIZE - 1);
      if (error) {
        return { data: [], error };
      }
      const batch = (data ?? []) as T[];
      rows.push(...batch);
      if (batch.length < PAGE_SIZE) break;
    }
    return { data: rows, error: null };
  }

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
    dailyDispatchRes,
  ] = await Promise.all([
    fetchAllRows<{ user_id: string; push_enabled: boolean | null }>(
      "user_settings",
      "user_id, push_enabled"
    ),
    fetchAllRows<Semester>("semesters", "*"),
    fetchAllRows<Course>("courses", "*"),
    fetchAllRows<Chapter>("chapters", "*"),
    fetchAllRows<StudyDocument>("documents", "*", (q) => q.eq("is_snapshot", false)),
    fetchAllRows<ClarifyItem>("clarify_items", "*"),
    fetchAllRows<ClassSchedule>("class_schedules", "*"),
    fetchAllRows<ScheduleException>("schedule_exceptions", "*"),
    fetchAllRows<ReviewSchedule>("review_schedules", "*", (q) =>
      q.eq("is_mastered", false).lte("next_review_date", todayVn)
    ),
    fetchAllRows<PrepChecklist>("prep_checklists", "*", (q) =>
      q.eq("target_date", tomorrowVn)
    ),
    fetchAllRows<{
      id: string;
      user_id: string;
      endpoint: string;
      p256dh: string;
      auth: string;
    }>("push_subscriptions", "*"),
    fetchAllRows<CourseMilestone>("course_milestones", "*", (q) =>
      q.eq("is_done", false)
    ),
    supabase
      .from("push_notification_dispatches")
      .select("user_id, dispatch_key")
      .eq("dispatch_key", `daily_review:${todayVn}`),
  ]);

  const dailyDispatchAvailable = !dailyDispatchRes.error;
  const dailySentUserIds = new Set<string>(
    dailyDispatchAvailable
      ? ((dailyDispatchRes.data ?? []) as Array<{ user_id: string }>).map(
          (r) => r.user_id
        )
      : []
  );
  const prepUpsertBatch: Array<{
    user_id: string;
    course_id: string;
    target_date: string;
    items: unknown;
  }> = [];
  const dailyDispatchBatch: Array<{
    user_id: string;
    dispatch_key: string;
    event_type: string;
    scheduled_for: string;
  }> = [];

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
    const userDueReviews = (dueReviewsByUser.get(userId) ?? []).filter(
      (review) => !courseMap.get(review.course_id)?.archived_at
    );
    const userMilestones = milestonesByUser.get(userId) ?? [];
    const userPrepChecklists = prepByUser.get(userId) ?? [];
    const existingPrepByCourse = new Map(
      userPrepChecklists.map((pc) => [pc.course_id, pc])
    );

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
          prepUpsertBatch.push({
            user_id: userId,
            course_id: courseId,
            target_date: tomorrowVn,
            items: merged.items,
          });
        }
        checklistsEnsured += 1;
      } else {
        prepUpsertBatch.push({
          user_id: userId,
          course_id: courseId,
          target_date: tomorrowVn,
          items: generated,
        });
        checklistsEnsured += 1;
      }
    }

    // 5. Send daily 18:00 Web Push ONLY for Ebbinghaus due reviews (class/milestone reminders are handled by /api/cron/schedule-reminders)
    const userSubs = pushSubsByUser.get(userId) ?? [];
    const isPushEnabled = pushEnabledByUser.get(userId) !== false;
    const hasDueReviews = userDueReviews.length > 0;
    const alreadySentDaily = dailySentUserIds.has(userId);

    if (canSendPush && isPushEnabled && hasDueReviews && userSubs.length > 0 && !alreadySentDaily) {
      const { title, body } = buildDailyEbbinghausMessage(userDueReviews.length);

      const payload = JSON.stringify({
        title,
        body,
        url: "/review",
        tag: `studyos-daily-ebbinghaus-${todayVn}`,
      });

      let deliveredAny = false;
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
            deliveredAny = true;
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

      if (deliveredAny && dailyDispatchAvailable) {
        dailySentUserIds.add(userId);
        dailyDispatchBatch.push({
          user_id: userId,
          dispatch_key: `daily_review:${todayVn}`,
          event_type: "daily_review",
          scheduled_for: now.toISOString(),
        });
      }
    }
  }

  // Batch upsert changed prep checklists in chunks of 100
  for (let i = 0; i < prepUpsertBatch.length; i += 100) {
    const chunk = prepUpsertBatch.slice(i, i + 100);
    const { error: prepErr } = await supabase
      .from("prep_checklists")
      .upsert(chunk, { onConflict: "user_id,course_id,target_date" });
    if (prepErr) {
      console.error("[cron/daily-notify] Failed to batch upsert prep_checklists:", prepErr.message);
    }
  }

  if (dailyDispatchAvailable && dailyDispatchBatch.length > 0) {
    const { error: dailyLogErr } = await supabase
      .from("push_notification_dispatches")
      .upsert(dailyDispatchBatch, {
        onConflict: "user_id,dispatch_key",
        ignoreDuplicates: true,
      });
    if (dailyLogErr) {
      console.error("[cron/daily-notify] Failed to record daily_review dispatches:", dailyLogErr.message);
    }
  }

  if (expiredSubIds.length > 0) {
    await supabase.from("push_subscriptions").delete().in("id", expiredSubIds);
  }

  // Prune push dispatch dedup logs older than 14 days (tolerate missing table before migration)
  const retentionCutoffIso = new Date(
    now.getTime() - 14 * 24 * 60 * 60 * 1000
  ).toISOString();
  await supabase
    .from("push_notification_dispatches")
    .delete()
    .lt("sent_at", retentionCutoffIso);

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
