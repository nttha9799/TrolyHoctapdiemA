import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import * as webpush from "web-push";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import {
  buildUpcomingClassReminderCandidates,
  buildUpcomingMilestoneReminderCandidates,
  DEFAULT_REMINDER_OFFSETS_MINUTES,
  normalizeReminderOffsets,
  type ReminderNotificationCandidate,
} from "@/lib/push-reminders";
import type {
  ClassSchedule,
  Course,
  CourseMilestone,
  PushSubscriptionRow,
  ScheduleException,
  Semester,
} from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface UserReminderPrefs {
  user_id: string;
  push_enabled: boolean;
  class_reminder_enabled?: boolean;
  class_reminder_offsets_minutes?: number[] | null;
  exam_reminder_enabled?: boolean;
  exam_reminder_offsets_minutes?: number[] | null;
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

export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json(
      {
        ok: true,
        status: "supabase_not_configured",
        checkedUsers: 0,
        candidatesFound: 0,
        notificationsSent: 0,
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

  // 1. Fetch active push subscriptions first; exit early if no users subscribed
  const { data: subsData, error: subsError } = await supabase
    .from("push_subscriptions")
    .select("*");

  if (subsError) {
    return NextResponse.json(
      { error: `Failed to fetch push_subscriptions: ${subsError.message}` },
      { status: 500 }
    );
  }

  const pushSubs = (subsData ?? []) as PushSubscriptionRow[];
  if (pushSubs.length === 0) {
    return NextResponse.json(
      {
        ok: true,
        checkedUsers: 0,
        candidatesFound: 0,
        notificationsSent: 0,
        skippedAlreadySent: 0,
        expiredCleaned: 0,
      },
      { status: 200 }
    );
  }

  const pushSubsByUser = groupByUserId(pushSubs);
  const subscribedUserIds = Array.from(pushSubsByUser.keys());

  // 2. Fetch reminder preferences (tolerate legacy DB schema without 0012 columns)
  let settingsRes = await supabase
    .from("user_settings")
    .select(
      "user_id, push_enabled, class_reminder_enabled, class_reminder_offsets_minutes, exam_reminder_enabled, exam_reminder_offsets_minutes"
    )
    .in("user_id", subscribedUserIds);

  if (settingsRes.error) {
    const legacy = await supabase
      .from("user_settings")
      .select("user_id, push_enabled")
      .in("user_id", subscribedUserIds);
    settingsRes = legacy as unknown as typeof settingsRes;
  }

  if (settingsRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch user_settings: ${settingsRes.error.message}` },
      { status: 500 }
    );
  }

  const prefsByUser = new Map<string, UserReminderPrefs>();
  for (const row of (settingsRes.data ?? []) as UserReminderPrefs[]) {
    prefsByUser.set(row.user_id, row);
  }

  const activeUserIds = subscribedUserIds.filter((userId) => {
    const prefs = prefsByUser.get(userId);
    return prefs ? prefs.push_enabled !== false : true;
  });

  if (activeUserIds.length === 0) {
    return NextResponse.json(
      {
        ok: true,
        checkedUsers: 0,
        candidatesFound: 0,
        notificationsSent: 0,
        skippedAlreadySent: 0,
        expiredCleaned: 0,
      },
      { status: 200 }
    );
  }

  // 3. Load academic schedule & milestone records for active users
  const [semestersRes, coursesRes, schedulesRes, exceptionsRes, milestonesRes] =
    await Promise.all([
      supabase.from("semesters").select("*").in("user_id", activeUserIds),
      supabase.from("courses").select("*").in("user_id", activeUserIds),
      supabase.from("class_schedules").select("*").in("user_id", activeUserIds),
      supabase.from("schedule_exceptions").select("*").in("user_id", activeUserIds),
      supabase
        .from("course_milestones")
        .select("*")
        .in("user_id", activeUserIds)
        .eq("is_done", false),
    ]);

  const queryErrors = [
    semestersRes.error,
    coursesRes.error,
    schedulesRes.error,
    exceptionsRes.error,
    milestonesRes.error,
  ].filter(Boolean);

  if (queryErrors.length > 0) {
    return NextResponse.json(
      {
        error: `Failed to fetch reminder schedule data: ${queryErrors[0]?.message ?? "Unknown error"}`,
      },
      { status: 500 }
    );
  }

  const semestersByUser = groupByUserId((semestersRes.data ?? []) as Semester[]);
  const coursesByUser = groupByUserId((coursesRes.data ?? []) as Course[]);
  const schedulesByUser = groupByUserId((schedulesRes.data ?? []) as ClassSchedule[]);
  const exceptionsByUser = groupByUserId(
    (exceptionsRes.data ?? []) as ScheduleException[]
  );
  const milestonesByUser = groupByUserId(
    (milestonesRes.data ?? []) as CourseMilestone[]
  );

  const now = new Date();
  const candidatesByUser = new Map<string, ReminderNotificationCandidate[]>();
  const allCandidateKeys: string[] = [];

  for (const userId of activeUserIds) {
    const prefs = prefsByUser.get(userId);
    const classEnabled = prefs?.class_reminder_enabled !== false;
    const examEnabled = prefs?.exam_reminder_enabled !== false;
    const classOffsets = normalizeReminderOffsets(
      prefs?.class_reminder_offsets_minutes,
      DEFAULT_REMINDER_OFFSETS_MINUTES
    );
    const examOffsets = normalizeReminderOffsets(
      prefs?.exam_reminder_offsets_minutes,
      DEFAULT_REMINDER_OFFSETS_MINUTES
    );

    const userSemesters = semestersByUser.get(userId) ?? [];
    const activeSemester =
      userSemesters.find((s) => s.is_active) ?? userSemesters[0] ?? null;
    const userCourses = coursesByUser.get(userId) ?? [];
    const courseMap = new Map(userCourses.map((c) => [c.id, c]));

    const userCandidates: ReminderNotificationCandidate[] = [];

    if (classEnabled) {
      userCandidates.push(
        ...buildUpcomingClassReminderCandidates({
          now,
          activeSemester,
          schedules: schedulesByUser.get(userId) ?? [],
          exceptions: exceptionsByUser.get(userId) ?? [],
          courseMap,
          offsetsMinutes: classOffsets,
        })
      );
    }

    if (examEnabled) {
      userCandidates.push(
        ...buildUpcomingMilestoneReminderCandidates({
          now,
          milestones: milestonesByUser.get(userId) ?? [],
          courseMap,
          offsetsMinutes: examOffsets,
        })
      );
    }

    if (userCandidates.length > 0) {
      candidatesByUser.set(userId, userCandidates);
      for (const c of userCandidates) {
        allCandidateKeys.push(c.dispatchKey);
      }
    }
  }

  const candidatesFound = allCandidateKeys.length;
  if (candidatesFound === 0) {
    return NextResponse.json(
      {
        ok: true,
        checkedUsers: activeUserIds.length,
        candidatesFound: 0,
        notificationsSent: 0,
        skippedAlreadySent: 0,
        expiredCleaned: 0,
      },
      { status: 200 }
    );
  }

  // 4. Deduplicate against push_notification_dispatches (tolerant if migration 0012 not applied yet)
  // Filter by time window instead of passing a huge dispatch_key list on the GET query string (avoids HTTP 414).
  const sentKeySet = new Set<string>();
  let dispatchLogAvailable = true;
  const dedupLookbackIso = new Date(
    now.getTime() - 24 * 60 * 60 * 1000
  ).toISOString();

  const { data: dispatchRows, error: dispatchError } = await supabase
    .from("push_notification_dispatches")
    .select("user_id, dispatch_key")
    .in("user_id", activeUserIds)
    .gte("sent_at", dedupLookbackIso);

  if (dispatchError) {
    dispatchLogAvailable = false;
  } else {
    for (const row of (dispatchRows ?? []) as Array<{
      user_id: string;
      dispatch_key: string;
    }>) {
      sentKeySet.add(`${row.user_id}::${row.dispatch_key}`);
    }
  }

  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const vapidSubject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:studyos@example.com";
  const canSendPush = Boolean(vapidPublicKey && vapidPrivateKey);

  if (canSendPush && vapidPublicKey && vapidPrivateKey) {
    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  }

  let notificationsSent = 0;
  let skippedAlreadySent = 0;
  let expiredCleaned = 0;
  const expiredSubIds: string[] = [];
  const candidateEntries = Array.from(candidatesByUser.entries());
  const BATCH_SIZE = 10;

  for (let i = 0; i < candidateEntries.length; i += BATCH_SIZE) {
    const batch = candidateEntries.slice(i, i + BATCH_SIZE);
    const batchDispatchRecords: Array<{
      user_id: string;
      dispatch_key: string;
      event_type: "class" | "milestone";
      scheduled_for: string;
    }> = [];

    await Promise.all(
      batch.map(async ([userId, userCandidates]) => {
        const userSubs = pushSubsByUser.get(userId) ?? [];
        if (userSubs.length === 0) return;

        for (const candidate of userCandidates) {
          const compositeKey = `${userId}::${candidate.dispatchKey}`;
          if (sentKeySet.has(compositeKey)) {
            skippedAlreadySent += 1;
            continue;
          }

          if (!canSendPush) continue;

          const payload = JSON.stringify({
            title: candidate.title,
            body: candidate.body,
            url: candidate.url,
            tag: candidate.tag,
          });

          let deliveredToAnyDevice = false;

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
                deliveredToAnyDevice = true;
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

          if (deliveredToAnyDevice) {
            sentKeySet.add(compositeKey);
            batchDispatchRecords.push({
              user_id: userId,
              dispatch_key: candidate.dispatchKey,
              event_type: candidate.eventType,
              scheduled_for: candidate.scheduledForIso,
            });
          }
        }
      })
    );

    // Persist dedup logs immediately after each batch so mid-run timeouts never double-send.
    if (dispatchLogAvailable && batchDispatchRecords.length > 0) {
      const { error: upsertErr } = await supabase
        .from("push_notification_dispatches")
        .upsert(batchDispatchRecords, {
          onConflict: "user_id,dispatch_key",
          ignoreDuplicates: true,
        });
      if (upsertErr) {
        console.error(
          "[cron/schedule-reminders] Failed to persist dispatch logs:",
          upsertErr.message
        );
      }
    }
  }

  if (expiredSubIds.length > 0) {
    await supabase.from("push_subscriptions").delete().in("id", expiredSubIds);
  }

  return NextResponse.json(
    {
      ok: true,
      checkedUsers: activeUserIds.length,
      candidatesFound,
      notificationsSent,
      skippedAlreadySent,
      expiredCleaned,
    },
    { status: 200 }
  );
}
