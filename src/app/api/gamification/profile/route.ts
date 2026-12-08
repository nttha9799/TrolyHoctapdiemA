import { NextResponse } from "next/server";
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

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase chưa được cấu hình." },
      { status: 503 }
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const admin = createSupabaseAdminClient();
    const snapshot = await loadServerMascotSnapshot(admin, user.id);
    return NextResponse.json(snapshot);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load mascot profile";
    if (isMissingMigrationError({ message })) {
      return NextResponse.json(buildPendingMigrationSnapshot());
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
