"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AlertTriangle, BookmarkCheck, Loader2, Play, Send } from "lucide-react";
import { Toaster, toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { suppressNextOverlayHistoryBack } from "@/hooks/useMobileBackDismiss";

export type ThemeMode = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

const THEME_STORAGE_KEY = "studyos-theme";

interface ThemeContextValue {
  theme: ThemeMode;
  resolvedTheme: ResolvedTheme;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export interface ActiveExamState {
  sessionId: string;
  title: string;
  mode: "exam" | "practice";
  unansweredCount: number;
  onSaveProgress: () => Promise<void>;
  onSubmitExam: () => Promise<void>;
}

export interface PausedExamState {
  sessionId: string;
  title: string;
}

interface ExamGuardContextValue {
  activeExam: ActiveExamState | null;
  setActiveExam: React.Dispatch<React.SetStateAction<ActiveExamState | null>>;
  pausedExam: PausedExamState | null;
  setPausedExam: React.Dispatch<React.SetStateAction<PausedExamState | null>>;
  isExamActive: boolean;
  guardedNavigate: (href: string) => void;
}

const ExamGuardContext = createContext<ExamGuardContextValue | null>(null);

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyThemeToDom(mode: ThemeMode, resolved: ResolvedTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.add("theme-switching");
  root.classList.toggle("dark", resolved === "dark");
  root.classList.toggle("light", mode === "light" || (mode === "system" && resolved === "light"));

  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", resolved);
  }

  void root.offsetHeight;
  window.requestAnimationFrame(() => {
    root.classList.remove("theme-switching");
  });
}

export function ExamGuardProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [activeExam, setActiveExam] = useState<ActiveExamState | null>(null);
  const [pausedExam, setPausedExam] = useState<PausedExamState | null>(null);
  const [guardOpen, setGuardOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<"save" | "submit" | null>(null);

  const isExamActive = Boolean(activeExam);

  const guardedNavigate = useCallback(
    (href: string) => {
      if (activeExam && href !== `/exams/session/${activeExam.sessionId}`) {
        setPendingHref(href);
        setGuardOpen(true);
        return;
      }
      router.push(href);
    },
    [activeExam, router]
  );

  const handleStay = () => {
    if (busyAction) return;
    setGuardOpen(false);
    setPendingHref(null);
  };

  const handleSaveAndLeave = async () => {
    if (!activeExam || busyAction) return;
    setBusyAction("save");
    const targetHref = pendingHref;
    const savedMeta: PausedExamState = {
      sessionId: activeExam.sessionId,
      title: activeExam.title,
    };

    try {
      await activeExam.onSaveProgress();
      setPausedExam(savedMeta);
      setActiveExam(null);
      suppressNextOverlayHistoryBack();
      setGuardOpen(false);
      setPendingHref(null);
      toast.success("Đã lưu tạm tiến độ bài làm.");
      if (targetHref) {
        router.push(targetHref);
      }
    } catch {
      toast.error("Không thể lưu tạm bài làm. Vui lòng thử lại.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitNow = async () => {
    if (!activeExam || busyAction) return;
    setBusyAction("submit");
    try {
      await activeExam.onSubmitExam();
      setActiveExam(null);
      setPausedExam(null);
      setGuardOpen(false);
      setPendingHref(null);
    } catch {
      toast.error("Không thể nộp bài lúc này. Vui lòng thử lại.");
    } finally {
      setBusyAction(null);
    }
  };

  const value = useMemo(
    () => ({
      activeExam,
      setActiveExam,
      pausedExam,
      setPausedExam,
      isExamActive,
      guardedNavigate,
    }),
    [activeExam, pausedExam, isExamActive, guardedNavigate]
  );

  return (
    <ExamGuardContext.Provider value={value}>
      {children}

      <Dialog
        open={guardOpen}
        onOpenChange={(nextOpen) => {
          if (!busyAction) {
            setGuardOpen(nextOpen);
            if (!nextOpen) {
              setPendingHref(null);
            }
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300">
                <AlertTriangle className="h-5 w-5" />
              </span>
              Bạn đang làm bài chưa nộp
            </DialogTitle>
            <DialogDescription>
              Để tránh mất bài làm hoặc bị tính thoát phòng thi, hãy chọn cách xử lý trước khi chuyển trang.
            </DialogDescription>
          </DialogHeader>

          {activeExam && (
            <div className="mt-4 space-y-2.5 rounded-2xl border border-border bg-muted/40 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={activeExam.mode === "exam" ? "default" : "secondary"}>
                  {activeExam.mode === "exam" ? "Thi thật" : "Ôn luyện"}
                </Badge>
                <span className="text-[13px] font-medium text-muted-foreground">
                  Còn{" "}
                  <strong className="font-mono text-foreground tabular-nums">
                    {activeExam.unansweredCount}
                  </strong>{" "}
                  câu chưa trả lời
                </span>
              </div>
              <p className="font-heading text-[15px] font-bold text-foreground">
                {activeExam.title}
              </p>
            </div>
          )}

          <DialogFooter className="mt-6 flex-col gap-2 sm:flex-col">
            <Button
              type="button"
              autoFocus
              disabled={Boolean(busyAction)}
              onClick={handleStay}
              className="min-h-[44px] w-full justify-center"
            >
              <Play className="h-4 w-4" />
              Tiếp tục làm bài
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={Boolean(busyAction)}
              onClick={() => void handleSaveAndLeave()}
              className="min-h-[44px] w-full justify-center"
            >
              {busyAction === "save" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <BookmarkCheck className="h-4 w-4 text-primary" />
              )}
              Lưu tạm &amp; Rời đi
            </Button>

            <Button
              type="button"
              variant="destructive"
              disabled={Boolean(busyAction)}
              onClick={() => void handleSubmitNow()}
              className="min-h-[44px] w-full justify-center"
            >
              {busyAction === "submit" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Nộp bài ngay
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ExamGuardContext.Provider>
  );
}

/**
 * Access active exam navigation guard state and safe navigation helper.
 */
export function useExamGuard(): ExamGuardContextValue {
  const ctx = useContext(ExamGuardContext);
  if (!ctx) {
    throw new Error("useExamGuard must be used within ExamGuardProvider");
  }
  return ctx;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  const [theme, setThemeState] = useState<ThemeMode>("system");
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("light");

  useEffect(() => {
    let initial: ThemeMode = "system";
    try {
      const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === "light" || stored === "dark" || stored === "system") {
        initial = stored;
      }
    } catch {
      // Ignore storage access errors in restricted contexts
    }

    const nextResolved = initial === "system" ? getSystemTheme() : initial;
    setThemeState(initial);
    setResolvedTheme(nextResolved);
    applyThemeToDom(initial, nextResolved);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");

    const handleChange = () => {
      if (theme === "system") {
        const nextResolved = media.matches ? "dark" : "light";
        setResolvedTheme(nextResolved);
        applyThemeToDom("system", nextResolved);
      }
    };

    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, [theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    const nextResolved = next === "system" ? getSystemTheme() : next;
    setResolvedTheme(nextResolved);
    applyThemeToDom(next, nextResolved);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    const next: ThemeMode = resolvedTheme === "dark" ? "light" : "dark";
    setTheme(next);
  }, [resolvedTheme, setTheme]);

  const value = useMemo(
    () => ({
      theme,
      resolvedTheme,
      setTheme,
      toggleTheme,
    }),
    [theme, resolvedTheme, setTheme, toggleTheme]
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeContext.Provider value={value}>
        <ExamGuardProvider>
          {children}
          <Toaster richColors position="top-right" theme={resolvedTheme} />
        </ExamGuardProvider>
      </ThemeContext.Provider>
    </QueryClientProvider>
  );
}

/**
 * Access current StudyOS theme state and controls.
 */
export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within Providers");
  }
  return ctx;
}
