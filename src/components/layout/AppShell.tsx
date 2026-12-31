"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  Camera,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Play,
  Search,
  Settings,
  Sparkles,
  Sun,
  Timer,
  UserRound,
  Wand2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { QuickCaptureModal } from "@/components/academic/QuickCaptureModal";
import { GlobalSearchModal } from "@/components/layout/GlobalSearchModal";
import { MiniMascotPill } from "@/components/mascot/MiniMascotPill";
import { NoelMiniTree, NoelSantaHat } from "@/components/shared/NoelDecorations";
import { MiniTimerBar } from "@/components/timer/MiniTimerBar";
import { useExamGuard, useTheme } from "@/components/providers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { suppressNextOverlayHistoryBack } from "@/hooks/useMobileBackDismiss";
import { clearLastWorkspace } from "@/lib/last-workspace";
import {
  createSupabaseBrowserClient,
  isDemoCookieSetClient,
  isDemoModeEnv,
  isSupabaseConfigured,
  setDemoCookieClient,
} from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPrefix?: boolean;
}

const PRIMARY_NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Hôm nay", icon: LayoutDashboard, matchPrefix: false },
  { href: "/timetable", label: "Lịch học", icon: CalendarDays, matchPrefix: true },
  { href: "/courses", label: "Phòng học", icon: BookOpen, matchPrefix: true },
  { href: "/exams", label: "Ôn thi", icon: GraduationCap, matchPrefix: true },
];

const TIMER_NAV_ITEM: NavItem = {
  href: "/timer",
  label: "Hẹn giờ học",
  icon: Timer,
  matchPrefix: true,
};

export interface AppShellProps {
  children: React.ReactNode;
  openClarifyCount?: number;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { isExamActive, pausedExam, setPausedExam, guardedNavigate } = useExamGuard();

  const [sidebarPinned, setSidebarPinned] = useState(false);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const isExpanded = sidebarPinned || sidebarHovered;
  const collapsed = !isExpanded;
  const [workspaceFullWidth, setWorkspaceFullWidth] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [chromeHidden, setChromeHidden] = useState(false);
  const lastScrollYRef = useRef(0);
  const scrollAccumRef = useRef(0);

  const ROOT_TAB_PATHS = new Set(["/", "/timetable", "/courses", "/exams", "/timer"]);
  const showMobileBack = !ROOT_TAB_PATHS.has(pathname);

  const handleLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string
  ) => {
    if (isExamActive) {
      e.preventDefault();
      guardedNavigate(href);
    }
  };

  const handleMobileBack = () => {
    if (isExamActive) {
      guardedNavigate("/exams");
      return;
    }
    const workspaceMatch = pathname.match(/^\/courses\/([^/]+)\/workspace\/[^/]+/);
    if (workspaceMatch?.[1]) {
      router.push(`/courses/${workspaceMatch[1]}?tab=materials`);
      return;
    }
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    if (pathname.startsWith("/courses/")) {
      router.push("/courses");
      return;
    }
    if (pathname.startsWith("/exams/")) {
      router.push("/exams");
      return;
    }
    router.push("/");
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onToggleFullWidth = (event: Event) => {
      const custom = event as CustomEvent<{ fullWidth?: boolean }>;
      setWorkspaceFullWidth(Boolean(custom.detail?.fullWidth));
    };
    window.addEventListener("hstudy:workspace-fullwidth", onToggleFullWidth);
    return () => {
      window.removeEventListener("hstudy:workspace-fullwidth", onToggleFullWidth);
    };
  }, []);

  // Reveal chrome when route changes or overlay modals open
  useEffect(() => {
    if (!pathname.includes("/workspace/")) {
      setWorkspaceFullWidth(false);
    }
    setSidebarHovered(false);
    setChromeHidden(false);
    scrollAccumRef.current = 0;
    if (typeof window !== "undefined") {
      lastScrollYRef.current = Math.max(0, window.scrollY);
    }
  }, [pathname, searchOpen, quickCaptureOpen, moreMenuOpen]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.dataset.thaChromeHidden = chromeHidden ? "true" : "false";
    return () => {
      delete document.documentElement.dataset.thaChromeHidden;
    };
  }, [chromeHidden]);

  // Mobile/Tablet header & bottom bar: hide on downward scroll (swipe-up), reveal on upward scroll (swipe-down)
  useEffect(() => {
    if (typeof window === "undefined") return;

    let rafId = 0;
    const containerStates = new WeakMap<EventTarget, { lastY: number; accum: number }>();

    const getWindowY = () =>
      Math.max(
        0,
        window.scrollY ||
          document.documentElement.scrollTop ||
          document.body?.scrollTop ||
          0
      );

    lastScrollYRef.current = getWindowY();

    const applyDelta = (currentY: number, maxScroll: number, lastY: number, accum: number) => {
      if (currentY <= 16) {
        setChromeHidden(false);
        return { lastY: currentY, accum: 0 };
      }

      if (maxScroll > 0 && currentY >= maxScroll - 6) {
        return { lastY: currentY, accum };
      }

      const dy = currentY - lastY;
      if (Math.abs(dy) < 2) {
        return { lastY, accum };
      }

      const nextAccum =
        (dy > 0 && accum < 0) || (dy < 0 && accum > 0) ? dy : accum + dy;

      if (nextAccum >= 14 && currentY > 40) {
        setChromeHidden(true);
        return { lastY: currentY, accum: 0 };
      }
      if (nextAccum <= -10) {
        setChromeHidden(false);
        return { lastY: currentY, accum: 0 };
      }
      return { lastY: currentY, accum: nextAccum };
    };

    const onWindowScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        if (window.innerWidth >= 1024 || searchOpen || quickCaptureOpen || moreMenuOpen) {
          setChromeHidden(false);
          return;
        }
        const currentY = getWindowY();
        const docHeight = document.documentElement.scrollHeight;
        const maxScroll = docHeight - window.innerHeight;
        const next = applyDelta(
          currentY,
          maxScroll,
          lastScrollYRef.current,
          scrollAccumRef.current
        );
        lastScrollYRef.current = next.lastY;
        scrollAccumRef.current = next.accum;
      });
    };

    const onCaptureScroll = (event: Event) => {
      if (window.innerWidth >= 1024 || searchOpen || quickCaptureOpen || moreMenuOpen) {
        return;
      }
      const target = event.target;
      if (!target || target === document || target === document.documentElement || target === window) {
        onWindowScroll();
        return;
      }
      if (!(target instanceof HTMLElement)) return;
      if (target.closest("dialog")) return;
      if (target.scrollHeight <= target.clientHeight + 24) return;

      const prev = containerStates.get(target) ?? { lastY: target.scrollTop, accum: 0 };
      const maxScroll = target.scrollHeight - target.clientHeight;
      const next = applyDelta(target.scrollTop, maxScroll, prev.lastY, prev.accum);
      containerStates.set(target, next);
    };

    const onResize = () => {
      if (window.innerWidth >= 1024) {
        setChromeHidden(false);
      }
    };

    window.addEventListener("scroll", onWindowScroll, { passive: true });
    document.addEventListener("scroll", onCaptureScroll, { passive: true, capture: true });
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onWindowScroll);
      document.removeEventListener("scroll", onCaptureScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [pathname, searchOpen, quickCaptureOpen, moreMenuOpen]);

  // Cmd/Ctrl + K global shortcut for Global Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    let active = true;

    const demoFlag =
      isDemoCookieSetClient() ||
      (typeof window !== "undefined" && window.localStorage.getItem("studyos_demo") === "1") ||
      (!isSupabaseConfigured() && isDemoModeEnv());
    setIsDemoMode(demoFlag);

    if (isSupabaseConfigured()) {
      try {
        const supabase = createSupabaseBrowserClient();
        supabase.auth
          .getUser()
          .then(({ data }) => {
            if (!active) return;
            if (data.user?.email) {
              setUserEmail(data.user.email);
            }
          })
          .catch(() => {
            // Ignore transient auth check failures
          });
      } catch {
        // Ignore when Supabase client cannot initialize
      }
    }

    return () => {
      active = false;
    };
  }, [pathname]);

  const isRouteActive = (item: NavItem) => {
    if (item.matchPrefix) {
      return pathname === item.href || pathname.startsWith(`${item.href}/`);
    }
    return pathname === item.href;
  };

  const handleLogout = async () => {
    if (isExamActive) {
      if (moreMenuOpen) {
        suppressNextOverlayHistoryBack();
        setMoreMenuOpen(false);
      }
      guardedNavigate("/login");
      return;
    }

    setSigningOut(true);
    try {
      setDemoCookieClient(false);
      if (typeof window !== "undefined") {
        window.localStorage.removeItem("studyos_demo");
      }

      if (isSupabaseConfigured()) {
        const supabase = createSupabaseBrowserClient();
        await supabase.auth.signOut();
      }
      queryClient.clear();
      clearLastWorkspace();

      if (moreMenuOpen) {
        suppressNextOverlayHistoryBack();
        setMoreMenuOpen(false);
      }

      toast.success(isDemoMode ? "Đã thoát chế độ dùng thử." : "Đã đăng xuất tài khoản.");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Không thể đăng xuất lúc này. Vui lòng thử lại.");
    } finally {
      setSigningOut(false);
    }
  };

  const handleMoreMenuNavigate = (href: string) => {
    suppressNextOverlayHistoryBack();
    setMoreMenuOpen(false);
    guardedNavigate(href);
  };

  const ThemeIcon = resolvedTheme === "dark" ? Sun : Moon;
  const themeActionLabel =
    resolvedTheme === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối";
  const isMoreRouteActive =
    moreMenuOpen ||
    pathname.startsWith("/profile") ||
    pathname.startsWith("/settings") ||
    pathname.startsWith("/exams/generate");

  const showPausedBanner =
    Boolean(pausedExam) &&
    pathname !== `/exams/session/${pausedExam?.sessionId}`;

  return (
    <div className="flex min-h-screen w-full bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-xl focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-lg"
      >
        Bỏ qua tới nội dung chính
      </a>
      {/* Desktop Auto-Collapse Icon Rail with Hover Expand & Pin (>= 1024px) */}
      <div
        className={cn(
          "relative hidden shrink-0 transition-[width] duration-200 lg:block",
          sidebarPinned ? "w-[256px]" : "w-[68px]"
        )}
      >
        <aside
          aria-label="Điều hướng chính"
          onMouseEnter={() => setSidebarHovered(true)}
          onMouseLeave={() => setSidebarHovered(false)}
          onFocus={() => setSidebarHovered(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setSidebarHovered(false);
            }
          }}
          className={cn(
            "fixed left-0 top-0 z-40 hidden h-screen flex-col border-r border-border bg-card transition-[width,box-shadow] duration-200 lg:flex",
            isExpanded ? "w-[256px]" : "w-[68px]",
            !sidebarPinned && sidebarHovered && "shadow-xl"
          )}
        >
          {/* Sidebar Header */}
          <div
            className={cn(
              "flex h-16 items-center border-b border-border px-3",
              collapsed ? "justify-center" : "justify-between px-4"
            )}
          >
            {collapsed ? (
              <Link
                href="/"
                onClick={(e) => handleLinkClick(e, "/")}
                title="THA - Thietbi Hotro diemA"
                aria-label="Trang chủ THA"
                className="relative flex h-10 w-10 items-center justify-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <img
                  src="/icons/icon-192.png"
                  alt="Logo THA"
                  width={36}
                  height={36}
                  className="h-9 w-9 shrink-0 rounded-xl object-cover shadow-sm"
                />
                <NoelSantaHat className="absolute -left-2 -top-3 h-7 w-8 -rotate-[18deg]" />
              </Link>
            ) : (
              <>
                <Link
                  href="/"
                  onClick={(e) => handleLinkClick(e, "/")}
                  className="flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="relative shrink-0">
                    <img
                      src="/icons/icon-192.png"
                      alt="Logo THA"
                      width={36}
                      height={36}
                      className="h-9 w-9 shrink-0 rounded-xl object-cover shadow-sm"
                    />
                    <NoelSantaHat className="absolute -left-2 -top-3 h-7 w-8 -rotate-[18deg]" />
                  </span>
                  <div className="leading-tight">
                    <span className="font-heading text-base font-extrabold tracking-tight text-foreground">
                      THA
                    </span>
                    <span className="block text-[12px] font-medium text-muted-foreground">
                      Thietbi Hotro diemA
                    </span>
                  </div>
                </Link>

                <button
                  type="button"
                  onClick={() => setSidebarPinned((prev) => !prev)}
                  title={sidebarPinned ? "Tự động thu gọn" : "Ghim mở rộng menu"}
                  aria-label={
                    sidebarPinned
                      ? "Tự động thu gọn thanh điều hướng"
                      : "Ghim mở rộng thanh điều hướng"
                  }
                  aria-pressed={sidebarPinned}
                  className={cn(
                    "inline-flex h-10 w-10 min-h-[40px] min-w-[40px] items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    sidebarPinned
                      ? "bg-primary/12 text-primary hover:bg-primary/20"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  {sidebarPinned ? (
                    <ChevronsLeft className="h-5 w-5" />
                  ) : (
                    <ChevronsRight className="h-5 w-5" />
                  )}
                </button>
              </>
            )}
          </div>

          {/* Quick Search & Camera Capture in Sidebar */}
          <div className={cn("space-y-2 px-2.5 pt-3", collapsed && "flex flex-col items-center")}>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              title={collapsed ? "Tìm bài học (⌘K)" : undefined}
              aria-label="Tìm kiếm toàn bộ bài học"
              className={cn(
                "flex min-h-[44px] w-full items-center gap-2.5 rounded-xl border border-border bg-secondary/50 px-3 py-2 text-[14px] font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                collapsed && "w-11 justify-center px-0"
              )}
            >
              <Search className="h-4 w-4 shrink-0 text-primary" />
              {!collapsed && (
                <>
                  <span className="flex-1 text-left truncate">Tìm bài học...</span>
                  <kbd className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[12px] text-muted-foreground">
                    ⌘K
                  </kbd>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setQuickCaptureOpen(true)}
              title={collapsed ? "Chụp nhanh bài giảng" : undefined}
              aria-label="Chụp nhanh bài giảng"
              className={cn(
                "flex min-h-[44px] w-full items-center gap-2.5 rounded-xl bg-primary/12 px-3 py-2 text-[14px] font-semibold text-primary transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-primary/20",
                collapsed && "w-11 justify-center px-0"
              )}
            >
              <Camera className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="truncate">Chụp nhanh bài giảng</span>}
            </button>
          </div>

          {/* Trial Mode Banner */}
          {isDemoMode && (
            <div className={cn("px-2.5 pt-2.5", collapsed && "flex justify-center")}>
              {collapsed ? (
                <span
                  aria-label="Đang ở chế độ dùng thử"
                  title="Đang ở chế độ dùng thử"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                >
                  <Sparkles className="h-4 w-4" />
                </span>
              ) : (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[13px] text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    Chế độ dùng thử
                  </span>
                  <span className="rounded-full bg-amber-200/70 px-2 py-0.5 text-[12px] font-semibold dark:bg-amber-900/70">
                    Trên máy
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Sidebar Links: 4 Primary Routes Only */}
          <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const active = isRouteActive(item);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={(e) => handleLinkClick(e, item.href)}
                  title={collapsed ? item.label : undefined}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group relative flex min-h-[46px] items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    collapsed && "justify-center px-2",
                    active
                      ? "bg-primary/12 text-primary font-bold dark:bg-primary/20"
                      : "text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                  )}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                </Link>
              );
            })}
          </nav>

          {/* Sidebar Footer: Mascot Pill, Hẹn giờ học, Compact 3-Icon Row & Account */}
          <div className="relative space-y-1.5 border-t border-border p-2">
            {!collapsed && (
              <NoelMiniTree className="absolute -top-8 right-2 h-8 w-7 opacity-90" />
            )}
            <MiniMascotPill variant="sidebar" collapsed={collapsed} />

            {/* Hẹn giờ học pinned directly below mascot */}
            {(() => {
              const timerActive = isRouteActive(TIMER_NAV_ITEM);
              const TimerIcon = TIMER_NAV_ITEM.icon;
              return (
                <Link
                  href={TIMER_NAV_ITEM.href}
                  onClick={(e) => handleLinkClick(e, TIMER_NAV_ITEM.href)}
                  title={collapsed ? TIMER_NAV_ITEM.label : undefined}
                  aria-label={TIMER_NAV_ITEM.label}
                  aria-current={timerActive ? "page" : undefined}
                  className={cn(
                    "flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 py-2 text-[14px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    collapsed && "justify-center px-2",
                    timerActive
                      ? "bg-primary/12 text-primary font-bold dark:bg-primary/20"
                      : "text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                  )}
                >
                  <TimerIcon className="h-5 w-5 shrink-0" />
                  {!collapsed && <span className="flex-1 truncate">{TIMER_NAV_ITEM.label}</span>}
                </Link>
              );
            })()}

            {/* Minimalist icon-only utility row: Dark/Light · Settings · More */}
            <div
              className={cn(
                collapsed ? "flex flex-col items-center gap-1" : "grid grid-cols-3 gap-1"
              )}
            >
              <button
                type="button"
                onClick={toggleTheme}
                title={themeActionLabel}
                aria-label={themeActionLabel}
                className="flex h-10 w-full items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted/80 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ThemeIcon className="h-5 w-5 shrink-0" />
              </button>

              <Link
                href="/settings"
                onClick={(e) => handleLinkClick(e, "/settings")}
                title="Cài đặt"
                aria-label="Cài đặt"
                aria-current={pathname.startsWith("/settings") ? "page" : undefined}
                className={cn(
                  "flex h-10 w-full items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  pathname.startsWith("/settings")
                    ? "bg-primary/12 text-primary dark:bg-primary/20"
                    : "text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                )}
              >
                <Settings className="h-5 w-5 shrink-0" />
              </Link>

              <button
                type="button"
                onClick={() => setMoreMenuOpen(true)}
                title="Thêm chức năng"
                aria-label="Thêm chức năng"
                aria-expanded={moreMenuOpen}
                className={cn(
                  "flex h-10 w-full items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  moreMenuOpen
                    ? "bg-primary/12 text-primary dark:bg-primary/20"
                    : "text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                )}
              >
                <Menu className="h-5 w-5 shrink-0" />
              </button>
            </div>

            {collapsed ? (
              <Link
                href="/profile"
                onClick={(e) => handleLinkClick(e, "/profile")}
                aria-label="Hồ sơ cá nhân"
                title="Hồ sơ cá nhân"
                className={cn(
                  "flex min-h-[44px] w-full items-center justify-center rounded-xl px-2 py-2 text-muted-foreground transition-colors hover:bg-muted/80 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  pathname.startsWith("/profile") && "bg-primary/12 text-primary"
                )}
              >
                <UserRound className="h-5 w-5 shrink-0" />
              </Link>
            ) : (
              <Link
                href="/profile"
                onClick={(e) => handleLinkClick(e, "/profile")}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-xl border border-border bg-background/70 px-3 py-2 transition-colors hover:border-primary/40 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  pathname.startsWith("/profile") && "border-primary/50 bg-primary/10"
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold text-foreground">
                    {userEmail ?? (isDemoMode ? "Tài khoản dùng thử" : "Góc học tập")}
                  </p>
                  <p className="truncate text-[13px] text-muted-foreground">
                    {userEmail
                      ? "Hồ sơ cá nhân · Đám mây"
                      : isDemoMode
                        ? "Hồ sơ cá nhân · Trên máy"
                        : "Hồ sơ cá nhân"}
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            )}

            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={signingOut}
              title={collapsed ? (isDemoMode && !userEmail ? "Thoát dùng thử" : "Đăng xuất") : undefined}
              aria-label={isDemoMode && !userEmail ? "Thoát chế độ dùng thử" : "Đăng xuất"}
              className={cn(
                "flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-[15px] font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                collapsed && "justify-center px-2"
              )}
            >
              <LogOut className="h-5 w-5 shrink-0" />
              {!collapsed && (
                <span className="truncate">
                  {isDemoMode && !userEmail ? "Thoát dùng thử" : "Đăng xuất"}
                </span>
              )}
            </button>
          </div>
        </aside>
      </div>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile & iPad Mini 7 Compact Top Header (< 1024px) — Facebook-style auto-hide/show */}
        <header
          data-chrome-hidden={chromeHidden ? "true" : "false"}
          className={cn(
            "fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-card/95 px-3 backdrop-blur-md transition-transform duration-200 ease-out motion-reduce:transition-none sm:px-4 lg:hidden",
            chromeHidden ? "-translate-y-full pointer-events-none" : "translate-y-0"
          )}
        >
          <div className="flex min-w-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setMoreMenuOpen(true)}
              aria-label="Mở menu chức năng"
              title="Menu chức năng"
              aria-expanded={moreMenuOpen}
              className={cn(
                "inline-flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isMoreRouteActive
                  ? "bg-primary/15 text-primary"
                  : "text-foreground hover:bg-muted"
              )}
            >
              <Menu className="h-5 w-5" />
            </button>
            {showMobileBack && (
              <button
                type="button"
                onClick={handleMobileBack}
                aria-label="Quay lại trang trước"
                className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}
            <Link
              href="/"
              onClick={(e) => handleLinkClick(e, "/")}
              className="flex items-center gap-2 rounded-xl py-1 pr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="relative shrink-0">
                <img
                  src="/icons/icon-192.png"
                  alt="Logo THA"
                  width={32}
                  height={32}
                  className="h-8 w-8 shrink-0 rounded-xl object-cover shadow-sm"
                />
                <NoelSantaHat className="absolute -left-1.5 -top-2.5 h-6 w-7 -rotate-[18deg]" />
              </span>
              <div className="leading-tight">
                <span className="block font-heading text-base font-extrabold tracking-tight text-foreground">
                  THA
                </span>
                <span className="hidden text-xs font-medium text-muted-foreground sm:block">
                  Thietbi Hotro diemA
                </span>
              </div>
            </Link>
            {isDemoMode && !showMobileBack && (
              <Badge variant="warning" className="shrink-0 text-[12px]">
                Dùng thử
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-1">
            <MiniMascotPill variant="topbar" />
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Tìm kiếm toàn bộ bài học"
              className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Search className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setQuickCaptureOpen(true)}
              aria-label="Chụp nhanh bài giảng"
              className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Camera className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={themeActionLabel}
              className="hidden h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex"
            >
              <ThemeIcon className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Main Bento Workspace */}
        <main
          id="main-content"
          className={cn(
            "mx-auto w-full flex-1 px-4 pt-[4.5rem] sm:px-6 lg:py-7 lg:pb-10",
            workspaceFullWidth
              ? "pb-3"
              : "pb-[calc(6rem+env(safe-area-inset-bottom,0px))]",
            workspaceFullWidth || pathname.includes("/workspace/")
              ? "max-w-none lg:px-4"
              : "max-w-7xl lg:px-8"
          )}
        >
          {showPausedBanner && pausedExam && (
            <div
              role="region"
              aria-label="Bài thi đang tạm dừng"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-amber-950 shadow-sm dark:border-amber-700/70 dark:bg-amber-950/45 dark:text-amber-100"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                  Bài làm đang tạm dừng
                </p>
                <p className="truncate font-heading text-[15px] font-bold">
                  {pausedExam.title}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => router.push(`/exams/session/${pausedExam.sessionId}`)}
                  className="min-h-[40px]"
                >
                  <Play className="h-3.5 w-3.5" />
                  Tiếp tục làm bài
                </Button>
                <button
                  type="button"
                  onClick={() => setPausedExam(null)}
                  aria-label="Ẩn thông báo bài làm tạm dừng"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-amber-800 transition-colors hover:bg-amber-200/60 dark:text-amber-200 dark:hover:bg-amber-900/60"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          <div
            key={pathname}
            className={cn(
              "animate-tha-page-in",
              pathname.includes("/workspace/") && "h-full"
            )}
          >
            {children}
          </div>
        </main>
      </div>

      {/* iOS 26 Split Liquid Glass Bottom Dock (< 1024px) */}
      {(() => {
        const splitPillItems = PRIMARY_NAV_ITEMS;
        const timerOrbItem = TIMER_NAV_ITEM;
        const activePillIndex = splitPillItems.findIndex((item) =>
          isRouteActive(item)
        );
        const timerActive = isRouteActive(timerOrbItem);
        const TimerOrbIcon = timerOrbItem.icon;

        return (
          <nav
            aria-label="Thanh điều hướng nhanh"
            data-chrome-hidden={chromeHidden ? "true" : "false"}
            className={cn(
              "tha-liquid-dock-scrim pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-transform duration-200 ease-out motion-reduce:transition-none lg:hidden",
              workspaceFullWidth && "hidden",
              chromeHidden
                ? "translate-y-[calc(100%+2.5rem)]"
                : "translate-y-0"
            )}
          >
            <div
              className={cn(
                "mx-auto flex max-w-md items-center gap-2.5",
                chromeHidden ? "pointer-events-none" : "pointer-events-auto"
              )}
            >
              {/* Main 4-tab Liquid Glass Pill with spring-sliding active droplet */}
              <div className="tha-liquid-glass-surface relative flex-1 rounded-full p-1.5">
                <div className="relative grid grid-cols-4 items-center">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 grid grid-cols-4"
                  >
                    <div
                      className="tha-liquid-droplet h-full w-full rounded-full"
                      style={{
                        opacity: activePillIndex >= 0 ? 1 : 0,
                        transform: `translateX(${Math.max(0, activePillIndex) * 100}%)`,
                      }}
                    />
                  </div>
                  {splitPillItems.map((item) => {
                    const active = isRouteActive(item);
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={(e) => handleLinkClick(e, item.href)}
                        aria-label={item.label}
                        title={item.label}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "relative z-10 inline-flex min-h-[44px] items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          active
                            ? "text-white dark:text-[#1A1418]"
                            : "text-[#5D3647] hover:text-[#2E1A23] dark:text-[#E8CEDB] dark:hover:text-white"
                        )}
                      >
                        <Icon className="h-5 w-5 shrink-0" />
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Detached Circular Liquid Glass Orb for Quick Study Timer */}
              <Link
                href={timerOrbItem.href}
                onClick={(e) => handleLinkClick(e, timerOrbItem.href)}
                aria-label={timerOrbItem.label}
                title={timerOrbItem.label}
                aria-current={timerActive ? "page" : undefined}
                className={cn(
                  "flex h-[56px] w-[56px] shrink-0 items-center justify-center rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  timerActive
                    ? "tha-liquid-orb-active text-white dark:text-[#1A1418]"
                    : "tha-liquid-glass-surface text-[#5D3647] hover:text-[#2E1A23] dark:text-[#E8CEDB] dark:hover:text-white"
                )}
              >
                <TimerOrbIcon className="h-5 w-5 shrink-0" />
              </Link>
            </div>
          </nav>
        );
      })()}

      {/* More Menu Drawer (≡) */}
      <Dialog open={moreMenuOpen} onOpenChange={setMoreMenuOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Menu className="h-5 w-5 text-primary" />
              Menu
            </DialogTitle>
            <DialogDescription className="sr-only">
              Menu điều hướng
            </DialogDescription>
          </DialogHeader>

          <div className="mt-5 space-y-5">
            {/* Account Summary Card */}
            <button
              type="button"
              onClick={() => handleMoreMenuNavigate("/profile")}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-muted/35 p-3.5 text-left transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                  <UserRound className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="truncate font-heading text-[15px] font-bold text-foreground">
                    {userEmail ?? (isDemoMode ? "Tài khoản dùng thử" : "Góc học tập")}
                  </p>
                  <p className="truncate text-[13px] text-muted-foreground">
                    Hồ sơ cá nhân
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>

            {/* Primary & Extra Navigation Tools */}
            <div className="space-y-2">
              <p className="px-1 text-[12px] font-bold uppercase tracking-wider text-muted-foreground">
                Học tập
              </p>

              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => handleMoreMenuNavigate("/profile")}
                  className={cn(
                    "flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left text-[15px] font-semibold transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    pathname.startsWith("/profile") && "border-primary/50 bg-primary/10 text-primary"
                  )}
                >
                  <span className="flex items-center gap-3">
                    <UserRound className="h-5 w-5 text-primary" />
                    Hồ sơ cá nhân
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>

                <button
                  type="button"
                  onClick={() => handleMoreMenuNavigate("/exams/generate")}
                  className={cn(
                    "flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left text-[15px] font-semibold transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    pathname.startsWith("/exams/generate") &&
                      "border-primary/50 bg-primary/10 text-primary"
                  )}
                >
                  <span className="flex items-center gap-3">
                    <Wand2 className="h-5 w-5 text-primary" />
                    Tạo đề AI
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    suppressNextOverlayHistoryBack();
                    setMoreMenuOpen(false);
                    setSearchOpen(true);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left text-[15px] font-semibold transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex items-center gap-3">
                    <Search className="h-5 w-5 text-primary" />
                    Tìm kiếm bài học
                  </span>
                  <kbd className="rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-[12px] text-muted-foreground">
                    ⌘K
                  </kbd>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    suppressNextOverlayHistoryBack();
                    setMoreMenuOpen(false);
                    setQuickCaptureOpen(true);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left text-[15px] font-semibold transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex items-center gap-3">
                    <Camera className="h-5 w-5 text-primary" />
                    Chụp nhanh
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>
              </div>
            </div>

            {/* Preferences & Account Actions */}
            <div className="space-y-2 border-t border-border pt-4">
              <p className="px-1 text-[12px] font-bold uppercase tracking-wider text-muted-foreground">
                Hệ thống
              </p>

              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => handleMoreMenuNavigate("/settings")}
                  className={cn(
                    "flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left text-[15px] font-semibold transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    pathname.startsWith("/settings") &&
                      "border-primary/50 bg-primary/10 text-primary"
                  )}
                >
                  <span className="flex items-center gap-3">
                    <Settings className="h-5 w-5 text-muted-foreground" />
                    Cài đặt
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={themeActionLabel}
                  className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left text-[15px] font-semibold transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex items-center gap-3">
                    <ThemeIcon className="h-5 w-5 text-primary" />
                    Chuyển Sáng/Tối
                  </span>
                  <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[12px] font-semibold text-secondary-foreground">
                    {resolvedTheme === "dark" ? "Đang tối" : "Đang sáng"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  disabled={signingOut}
                  className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-left text-[15px] font-semibold text-destructive transition-colors hover:bg-destructive/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                >
                  <span className="flex items-center gap-3">
                    <LogOut className="h-5 w-5" />
                    {isDemoMode && !userEmail ? "Thoát dùng thử" : "Đăng xuất"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Global Search, Quick Camera Capture & Floating Mini-Timer */}
      <GlobalSearchModal open={searchOpen} onOpenChange={setSearchOpen} />
      <QuickCaptureModal open={quickCaptureOpen} onOpenChange={setQuickCaptureOpen} />
      <MiniTimerBar />
    </div>
  );
}
