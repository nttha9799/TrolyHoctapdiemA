import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminViewerSessionFromCookies } from "@/lib/admin-viewer-auth";
import { buildTimetableDataFromData } from "@/lib/data/repository";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type {
  ClassSchedule,
  Course,
  CourseMilestone,
  ScheduleException,
  Semester,
} from "@/types/database";

export async function GET(request: Request) {
  const session = await getAdminViewerSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const rawUserId = searchParams.get("userId")?.trim() ?? "";
  const semesterId = searchParams.get("semesterId")?.trim() || undefined;

  const userIdParsed = z.string().uuid("userId không hợp lệ.").safeParse(rawUserId);
  if (!userIdParsed.success) {
    return NextResponse.json(
      { error: userIdParsed.error.issues[0]?.message ?? "Thiếu hoặc sai tham số userId." },
      { status: 400 }
    );
  }
  const userId = userIdParsed.data;

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  ) {
    return NextResponse.json(
      { error: "Máy chủ chưa cấu hình SUPABASE_SERVICE_ROLE_KEY." },
      { status: 503 }
    );
  }

  try {
    const supabase = createSupabaseAdminClient();
    const [
      semestersRes,
      coursesRes,
      schedulesRes,
      exceptionsRes,
      milestonesRes,
    ] = await Promise.all([
      supabase.from("semesters").select("*").eq("user_id", userId),
      supabase.from("courses").select("*").eq("user_id", userId),
      supabase.from("class_schedules").select("*").eq("user_id", userId),
      supabase.from("schedule_exceptions").select("*").eq("user_id", userId),
      supabase.from("course_milestones").select("*").eq("user_id", userId),
    ]);

    if (semestersRes.error) {
      throw new Error(`Không thể tải học kỳ: ${semestersRes.error.message}`);
    }
    if (coursesRes.error) {
      throw new Error(`Không thể tải môn học: ${coursesRes.error.message}`);
    }
    if (schedulesRes.error) {
      throw new Error(`Không thể tải lịch học: ${schedulesRes.error.message}`);
    }
    if (exceptionsRes.error) {
      throw new Error(
        `Không thể tải ngoại lệ lịch học: ${exceptionsRes.error.message}`
      );
    }

    const data = buildTimetableDataFromData({
      semesters: (semestersRes.data ?? []) as Semester[],
      courses: (coursesRes.data ?? []) as Course[],
      schedules: (schedulesRes.data ?? []) as ClassSchedule[],
      exceptions: (exceptionsRes.data ?? []) as ScheduleException[],
      milestones: milestonesRes.error
        ? []
        : ((milestonesRes.data ?? []) as CourseMilestone[]),
      semesterId,
    });

    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Lỗi khi tải thời khóa biểu của tài khoản.",
      },
      { status: 500 }
    );
  }
}
