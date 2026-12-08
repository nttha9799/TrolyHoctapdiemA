import { NextResponse, type NextRequest } from "next/server";
import { DEMO_COOKIE_NAME } from "@/lib/supabase/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function sanitizeNextPath(rawNext: string | null): string {
  if (!rawNext) return "/profile?setup=1&from=google";
  if (rawNext.startsWith("/") && !rawNext.startsWith("//")) {
    return rawNext;
  }
  return "/profile?setup=1&from=google";
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const safeNext = sanitizeNextPath(searchParams.get("next"));

  if (code) {
    try {
      const supabase = await createSupabaseServerClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        const response = NextResponse.redirect(`${origin}${safeNext}`);
        response.cookies.set(DEMO_COOKIE_NAME, "", {
          maxAge: 0,
          path: "/",
        });
        return response;
      }
    } catch {
      // Fall through to oauth_failed redirect
    }
  }

  return NextResponse.redirect(`${origin}/login?error=oauth_failed`);
}
