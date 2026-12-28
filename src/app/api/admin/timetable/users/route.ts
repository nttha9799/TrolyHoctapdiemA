import { NextResponse } from "next/server";
import { getAdminViewerSessionFromCookies } from "@/lib/admin-viewer-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export interface AdminTimetableUser {
  id: string;
  email: string | null;
  displayName: string;
  studentId: string | null;
  major: string | null;
  lastSignInAt: string | null;
}

interface SettingsRow {
  user_id: string;
  display_name: string | null;
  student_id: string | null;
  major: string | null;
}

const PER_PAGE = 200;
const MAX_PAGES = 5;

export async function GET() {
  const session = await getAdminViewerSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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
    const authUsers = [];

    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const { data, error } = await supabase.auth.admin.listUsers({
        page,
        perPage: PER_PAGE,
      });
      if (error) {
        return NextResponse.json(
          { error: `Không thể tải danh sách tài khoản: ${error.message}` },
          { status: 500 }
        );
      }
      const batch = data?.users ?? [];
      authUsers.push(...batch);
      if (batch.length < PER_PAGE) break;
    }

    const { data: settingsData, error: settingsError } = await supabase
      .from("user_settings")
      .select("user_id, display_name, student_id, major");

    const settingsByUser = new Map<string, SettingsRow>();
    if (!settingsError && Array.isArray(settingsData)) {
      for (const row of settingsData as SettingsRow[]) {
        settingsByUser.set(row.user_id, row);
      }
    }

    const users: AdminTimetableUser[] = authUsers.map((u) => {
      const settings = settingsByUser.get(u.id);
      const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
      const metaName =
        typeof meta.full_name === "string" && meta.full_name.trim()
          ? meta.full_name.trim()
          : typeof meta.name === "string" && meta.name.trim()
            ? meta.name.trim()
            : null;
      const emailPrefix = u.email ? u.email.split("@")[0]?.trim() || null : null;
      const displayName =
        settings?.display_name?.trim() || metaName || emailPrefix || "Tài khoản";

      return {
        id: u.id,
        email: u.email ?? null,
        displayName,
        studentId: settings?.student_id ?? null,
        major: settings?.major ?? null,
        lastSignInAt: u.last_sign_in_at ?? null,
      };
    });

    users.sort((a, b) => a.displayName.localeCompare(b.displayName, "vi"));

    return NextResponse.json({ users });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Lỗi khi tải danh sách tài khoản.",
      },
      { status: 500 }
    );
  }
}
