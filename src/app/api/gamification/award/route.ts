import { NextResponse } from "next/server";
import { z } from "zod";
import {
  computeTimerGoalBaseXp,
  GAMIFICATION_RULES,
  getVietnamStudyDate,
  type AwardXpResponse,
  type GamificationActionType,
} from "@/lib/gamification";
import {
  buildPendingMigrationSnapshot,
  isMissingMigrationError,
  loadServerMascotSnapshot,
} from "@/lib/gamification-server";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";

export const runtime = "nodejs";

const AwardRequestSchema = z.object({
  actionType: z.enum([
    "exam_mode_submit",
    "practice_mode_complete",
    "spaced_review_done",
    "clarify_resolved",
    "wrong_book_retry",
    "lesson_prep_done",
    "online_checkin_3m",
    "timer_goal_reached",
  ]),
  entityId: z.string().trim().min(1).max(200),
  dueDate: z.string().trim().max(32).nullable().optional(),
  targetMinutes: z.number().int().min(1).max(1440).optional(),
});

interface RpcAwardPayload {
  status?: string;
  awarded_xp?: number;
  base_xp?: number;
  multiplier?: number;
  total_xp?: number;
  level?: number;
  stage?: number;
  previous_stage?: number;
  leveled_up?: boolean;
  evolved?: boolean;
  checked_in_now?: boolean;
  freeze_consumed?: boolean;
  current_streak?: number;
  streak_freezes?: number;
}

async function callAwardRpc(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  userId: string,
  params: {
    actionType: GamificationActionType;
    sourceKey: string;
    requestedBaseXp: number;
    dailyLimit: number;
    metadata?: Record<string, unknown>;
  }
): Promise<{ data: RpcAwardPayload | null; migrationPending: boolean; error: string | null }> {
  const { data, error } = await admin.rpc("award_study_xp", {
    p_user_id: userId,
    p_action_type: params.actionType,
    p_source_key: params.sourceKey,
    p_requested_base_xp: params.requestedBaseXp,
    p_action_daily_limit: params.dailyLimit,
    p_metadata: params.metadata ?? {},
  });

  if (error) {
    if (isMissingMigrationError(error)) {
      return { data: null, migrationPending: true, error: null };
    }
    return { data: null, migrationPending: false, error: error.message };
  }

  return {
    data: (data ?? null) as RpcAwardPayload | null,
    migrationPending: false,
    error: null,
  };
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase chưa được cấu hình." },
      { status: 503 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: z.infer<typeof AwardRequestSchema>;
  try {
    const json = await request.json();
    body = AwardRequestSchema.parse(json);
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu yêu cầu cộng EXP không hợp lệ." },
      { status: 400 }
    );
  }

  const admin = createSupabaseAdminClient();
  const studyDate = getVietnamStudyDate();

  try {
    let primaryParams: {
      actionType: GamificationActionType;
      sourceKey: string;
      requestedBaseXp: number;
      dailyLimit: number;
      metadata?: Record<string, unknown>;
    } | null = null;
    let bonusParams: {
      actionType: GamificationActionType;
      sourceKey: string;
      requestedBaseXp: number;
      dailyLimit: number;
      metadata?: Record<string, unknown>;
    } | null = null;
    let gateFailureMessage: string | null = null;

    switch (body.actionType) {
      case "exam_mode_submit": {
        const { data: session, error } = await admin
          .from("exam_sessions")
          .select("id, mode, total_questions, started_at, submitted_at, score_10")
          .eq("id", body.entityId)
          .eq("user_id", user.id)
          .maybeSingle();

        if (error || !session || !session.submitted_at || session.mode !== "exam") {
          gateFailureMessage = "Không tìm thấy bài thi đã nộp hợp lệ.";
          break;
        }

        const totalQ = Number(session.total_questions ?? 0);
        const startedMs = session.started_at ? Date.parse(session.started_at) : 0;
        const submittedMs = session.submitted_at ? Date.parse(session.submitted_at) : 0;
        const elapsedSec = startedMs > 0 && submittedMs >= startedMs ? (submittedMs - startedMs) / 1000 : 0;

        if (totalQ < 5 || elapsedSec < totalQ * 5) {
          gateFailureMessage =
            totalQ < 5
              ? "Đề thi cần tối thiểu 5 câu để nhận EXP."
              : "Thời gian làm bài chưa đạt ngưỡng tối thiểu để tính EXP.";
          break;
        }

        const score10 = Number(session.score_10 ?? 0);
        primaryParams = {
          actionType: "exam_mode_submit",
          sourceKey: `exam_attempt:${session.id}`,
          requestedBaseXp: 40,
          dailyLimit: 2,
          metadata: { score10, total_questions: totalQ },
        };

        if (score10 >= 8) {
          bonusParams = {
            actionType: "exam_high_score_bonus",
            sourceKey: `exam_bonus:${session.id}`,
            requestedBaseXp: 15,
            dailyLimit: 2,
            metadata: { score10 },
          };
        }
        break;
      }

      case "practice_mode_complete": {
        const { data: session, error } = await admin
          .from("exam_sessions")
          .select("id, mode, submitted_at, answers_json")
          .eq("id", body.entityId)
          .eq("user_id", user.id)
          .maybeSingle();

        if (error || !session || !session.submitted_at || session.mode !== "practice") {
          gateFailureMessage = "Không tìm thấy phiên ôn luyện đã hoàn thành.";
          break;
        }

        const answers = Array.isArray(session.answers_json) ? session.answers_json : [];
        const answeredCount = answers.filter((a: Record<string, unknown>) => {
          const selected = Array.isArray(a?.selected_ids) ? a.selected_ids : [];
          return (
            selected.length > 0 ||
            Boolean(a?.self_grade) ||
            (typeof a?.open_answer_text === "string" && a.open_answer_text.trim().length > 0)
          );
        }).length;

        if (answeredCount < 5) {
          gateFailureMessage = "Hoàn thành tối thiểu 5 câu trong phiên ôn luyện để nhận EXP.";
          break;
        }

        primaryParams = {
          actionType: "practice_mode_complete",
          sourceKey: `practice_session:${session.id}`,
          requestedBaseXp: 20,
          dailyLimit: 3,
          metadata: { answered_count: answeredCount },
        };
        break;
      }

      case "wrong_book_retry": {
        const { data: session, error } = await admin
          .from("exam_sessions")
          .select("id, submitted_at, total_questions, correct_count, question_order")
          .eq("id", body.entityId)
          .eq("user_id", user.id)
          .maybeSingle();

        if (error || !session || !session.submitted_at) {
          gateFailureMessage = "Không tìm thấy phiên luyện câu sai hợp lệ.";
          break;
        }

        const totalQ = Number(session.total_questions ?? 0);
        const correctCount = Number(session.correct_count ?? 0);
        const accuracy = totalQ > 0 ? correctCount / totalQ : 0;
        const qIds = Array.isArray(session.question_order)
          ? session.question_order.filter((id): id is string => typeof id === "string")
          : [];

        if (totalQ < 5 || accuracy < 0.8 || qIds.length < 5) {
          gateFailureMessage =
            "Cần làm tối thiểu 5 câu sai và đạt đúng ≥ 80% để nhận thưởng Sổ tay câu sai.";
          break;
        }

        const { count: mistakeCount } = await admin
          .from("questions")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .in("id", qIds)
          .gt("wrong_count", 0);

        if ((mistakeCount ?? 0) < 5) {
          gateFailureMessage =
            "Batch chưa đủ tối thiểu 5 câu từng làm sai để tính thưởng Sổ tay câu sai.";
          break;
        }

        primaryParams = {
          actionType: "wrong_book_retry",
          sourceKey: `wrong_retry:${session.id}`,
          requestedBaseXp: 15,
          dailyLimit: 2,
          metadata: { total_questions: totalQ, correct_count: correctCount },
        };
        break;
      }

      case "spaced_review_done": {
        const { data: review, error } = await admin
          .from("review_schedules")
          .select("id, last_reviewed_at, next_review_date")
          .eq("id", body.entityId)
          .eq("user_id", user.id)
          .maybeSingle();

        if (error || !review || !review.last_reviewed_at) {
          gateFailureMessage = "Không tìm thấy lượt ôn tập Ebbinghaus hợp lệ.";
          break;
        }

        const reviewedMs = Date.parse(review.last_reviewed_at);
        const recentlyReviewed = !Number.isNaN(reviewedMs) && Date.now() - reviewedMs <= 15 * 60 * 1000;

        if (!recentlyReviewed || (body.dueDate && body.dueDate > studyDate)) {
          gateFailureMessage = "Bài ôn này chưa đến hạn hoặc không có lượt chấm mới.";
          break;
        }

        primaryParams = {
          actionType: "spaced_review_done",
          sourceKey: `ebbinghaus:${review.id}:${studyDate}`,
          requestedBaseXp: 20,
          dailyLimit: 3,
          metadata: { due_date: studyDate },
        };
        break;
      }

      case "clarify_resolved": {
        const { data: item, error } = await admin
          .from("clarify_items")
          .select("id, status, resolution_note, created_at")
          .eq("id", body.entityId)
          .eq("user_id", user.id)
          .maybeSingle();

        if (error || !item || item.status !== "resolved") {
          gateFailureMessage = "Thắc mắc chưa ở trạng thái Đã thông.";
          break;
        }

        const trimmedNote = (item.resolution_note ?? "").trim();
        const createdMs = item.created_at ? Date.parse(item.created_at) : 0;
        const ageMinutes = createdMs > 0 ? (Date.now() - createdMs) / 60000 : 0;

        if (trimmedNote.length < GAMIFICATION_RULES.clarifyMinNoteLength) {
          gateFailureMessage = `Đã chuyển Đã thông! Cần ghi chú giải đáp ≥ ${GAMIFICATION_RULES.clarifyMinNoteLength} ký tự để nhận EXP.`;
          break;
        }
        if (ageMinutes < GAMIFICATION_RULES.clarifyMinAgeMinutes) {
          gateFailureMessage = `Đã chuyển Đã thông! Mục mới tạo chưa đủ ${GAMIFICATION_RULES.clarifyMinAgeMinutes} phút nên chưa cộng EXP.`;
          break;
        }

        primaryParams = {
          actionType: "clarify_resolved",
          sourceKey: `clarify_resolved:${item.id}`,
          requestedBaseXp: 20,
          dailyLimit: 3,
          metadata: { note_length: trimmedNote.length },
        };
        break;
      }

      case "lesson_prep_done": {
        const { data: checklist, error } = await admin
          .from("prep_checklists")
          .select("id, target_date, items")
          .eq("id", body.entityId)
          .eq("user_id", user.id)
          .maybeSingle();

        if (error || !checklist) {
          gateFailureMessage = "Không tìm thấy checklist chuẩn bị bài hợp lệ.";
          break;
        }

        const items = Array.isArray(checklist.items) ? checklist.items : [];
        const allDone =
          items.length > 0 &&
          items.every((entry: Record<string, unknown>) => Boolean(entry?.done));

        if (!allDone || (checklist.target_date && checklist.target_date < studyDate)) {
          gateFailureMessage = "Hoàn thành toàn bộ đầu việc chuẩn bị bài trước giờ học để nhận EXP.";
          break;
        }

        primaryParams = {
          actionType: "lesson_prep_done",
          sourceKey: `lesson_prep:${checklist.id}`,
          requestedBaseXp: 10,
          dailyLimit: 3,
          metadata: { target_date: checklist.target_date, items_count: items.length },
        };
        break;
      }

      case "online_checkin_3m": {
        primaryParams = {
          actionType: "online_checkin_3m",
          sourceKey: `online_checkin:${studyDate}`,
          requestedBaseXp: 15,
          dailyLimit: 1,
          metadata: { active_seconds: 180 },
        };
        break;
      }

      case "timer_goal_reached": {
        const [courseIdPart] = body.entityId.split(":");
        const targetCourseId = courseIdPart?.trim();
        if (!targetCourseId) {
          gateFailureMessage = "Không tìm thấy mục tiêu giờ học hợp lệ.";
          break;
        }

        const { data: goalsData, error: goalsErr } = await admin
          .from("study_goals")
          .select("id, course_id, target_minutes, goal_date, repeat_daily")
          .eq("user_id", user.id)
          .eq("course_id", targetCourseId);

        const matchedGoal =
          !goalsErr && Array.isArray(goalsData)
            ? (
                goalsData as Array<{
                  id: string;
                  course_id: string;
                  target_minutes: number;
                  goal_date: string | null;
                  repeat_daily: boolean;
                }>
              ).find(
                (g) => g.goal_date === studyDate || Boolean(g.repeat_daily)
              )
            : null;

        if (!matchedGoal) {
          gateFailureMessage = "Không tìm thấy mục tiêu giờ học đang áp dụng hôm nay.";
          break;
        }

        const targetMin = matchedGoal.target_minutes;
        const baseXp = computeTimerGoalBaseXp(targetMin);
        if (baseXp <= 0) {
          gateFailureMessage = "Mục tiêu tối thiểu 30 phút mới được tính thưởng EXP.";
          break;
        }

        const { data: sessionsData, error: sessionsErr } = await admin
          .from("study_sessions")
          .select("actual_seconds")
          .eq("user_id", user.id)
          .eq("course_id", targetCourseId)
          .eq("study_date", studyDate)
          .eq("phase", "focus");

        if (sessionsErr) {
          gateFailureMessage = "Không thể xác minh thời lượng học hôm nay.";
          break;
        }

        const totalSec = (sessionsData ?? []).reduce(
          (sum, row) => sum + Number((row as { actual_seconds?: number }).actual_seconds ?? 0),
          0
        );
        const studiedMin = Math.round(totalSec / 60);
        if (studiedMin < targetMin) {
          gateFailureMessage = `Chưa đạt mục tiêu ${targetMin} phút hôm nay (hiện tại ${studiedMin} phút).`;
          break;
        }

        primaryParams = {
          actionType: "timer_goal_reached",
          sourceKey: `timer_goal:${targetCourseId}:${studyDate}`,
          requestedBaseXp: baseXp,
          dailyLimit: 10,
          metadata: { target_minutes: targetMin, studied_minutes: studiedMin },
        };
        break;
      }
    }

    if (gateFailureMessage || !primaryParams) {
      const snapshot = await loadServerMascotSnapshot(admin, user.id);
      const resPayload: AwardXpResponse = {
        status: "quality_gate_failed",
        awarded_xp: 0,
        message: gateFailureMessage ?? "Chưa đủ điều kiện nhận EXP cho hành động này.",
        snapshot,
      };
      return NextResponse.json(resPayload);
    }

    const primaryRes = await callAwardRpc(admin, user.id, primaryParams);
    if (primaryRes.migrationPending) {
      return NextResponse.json({
        status: "not_migrated",
        awarded_xp: 0,
        migrationPending: true,
        snapshot: buildPendingMigrationSnapshot(),
      } satisfies AwardXpResponse);
    }
    if (primaryRes.error || !primaryRes.data) {
      return NextResponse.json(
        { error: primaryRes.error || "Không thể ghi nhận EXP." },
        { status: 500 }
      );
    }

    const rpcData = primaryRes.data;
    const responsePayload: AwardXpResponse = {
      status: (rpcData.status as AwardXpResponse["status"]) ?? "awarded",
      awarded_xp: Number(rpcData.awarded_xp ?? 0),
      base_xp: Number(rpcData.base_xp ?? 0),
      multiplier: Number(rpcData.multiplier ?? 1),
      total_xp: rpcData.total_xp !== undefined ? Number(rpcData.total_xp) : undefined,
      level: rpcData.level !== undefined ? Number(rpcData.level) : undefined,
      stage: rpcData.stage !== undefined ? Number(rpcData.stage) : undefined,
      previous_stage:
        rpcData.previous_stage !== undefined ? Number(rpcData.previous_stage) : undefined,
      leveled_up: Boolean(rpcData.leveled_up),
      evolved: Boolean(rpcData.evolved),
      checked_in_now: Boolean(rpcData.checked_in_now),
      freeze_consumed: Boolean(rpcData.freeze_consumed),
      current_streak:
        rpcData.current_streak !== undefined ? Number(rpcData.current_streak) : undefined,
      streak_freezes:
        rpcData.streak_freezes !== undefined ? Number(rpcData.streak_freezes) : undefined,
    };

    if (responsePayload.status === "daily_cap_reached") {
      responsePayload.message =
        "Hôm nay mèo đã no kiến thức (150/150 Base XP), giữ sức mai học tiếp nhé!";
    }

    if (responsePayload.status === "awarded" && bonusParams) {
      const bonusRes = await callAwardRpc(admin, user.id, bonusParams);
      if (bonusRes.data && bonusRes.data.status === "awarded") {
        const bonusXp = Number(bonusRes.data.awarded_xp ?? 0);
        responsePayload.awarded_xp += bonusXp;
        responsePayload.base_xp =
          (responsePayload.base_xp ?? 0) + Number(bonusRes.data.base_xp ?? 0);
        responsePayload.bonus_awarded_xp = bonusXp;
        responsePayload.total_xp = Number(
          bonusRes.data.total_xp ?? responsePayload.total_xp ?? 0
        );
        responsePayload.level = Number(bonusRes.data.level ?? responsePayload.level ?? 1);
        responsePayload.stage = Number(bonusRes.data.stage ?? responsePayload.stage ?? 1);
        responsePayload.leveled_up = Boolean(
          responsePayload.leveled_up || bonusRes.data.leveled_up
        );
        responsePayload.evolved = Boolean(
          responsePayload.evolved || bonusRes.data.evolved
        );
      }
    }

    responsePayload.snapshot = await loadServerMascotSnapshot(admin, user.id);
    return NextResponse.json(responsePayload);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to award study XP";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
