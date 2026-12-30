import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  DEMO_COOKIE_NAME,
  isDemoModeEnv,
  isSupabaseConfigured,
} from "./client";

const PUBLIC_EXACT_PATHS = new Set([
  "/login",
  "/auth/callback",
  "/icon.png",
  "/api/cron/daily-notify",
  "/admin/timetable",
  "/manifest.json",
  "/sw.js",
  "/sample-textbook.pdf",
  "/pdf.worker.min.mjs",
]);

const PUBLIC_PREFIXES = [
  "/icons/",
  "/mascots/",
  "/_next/",
  "/mathlive/",
  "/api/cron/",
  "/admin/timetable/",
  "/api/admin/timetable/",
];

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_EXACT_PATHS.has(pathname)) {
    return true;
  }
  return PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function unauthenticatedResponse(request: NextRequest): NextResponse {
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(loginUrl);
}

export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  const hasDemoCookie = request.cookies.get(DEMO_COOKIE_NAME)?.value === "1";
  const supabaseConfigured = isSupabaseConfigured();
  const isDemoActive =
    hasDemoCookie || (!supabaseConfigured && isDemoModeEnv());

  if (!supabaseConfigured) {
    if (!isDemoActive && !isPublicPath(pathname)) {
      return unauthenticatedResponse(request);
    }
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
          Object.entries(headers).forEach(([key, value]) => {
            response.headers.set(key, value);
          });
        },
      },
    }
  );

  // Refresh auth session if expired
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && !isDemoActive && !isPublicPath(pathname)) {
    return unauthenticatedResponse(request);
  }

  if (user && pathname === "/login") {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = "/";
    homeUrl.search = "";
    return NextResponse.redirect(homeUrl);
  }

  return response;
}
