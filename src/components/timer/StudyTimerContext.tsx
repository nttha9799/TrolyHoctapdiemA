"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { useMascot } from "@/components/mascot/MascotContext";
import { resolveClientRepository } from "@/lib/data/repository";
import { playSfx, unlockAudioContext } from "@/lib/sfx";
import { getVnDateString } from "@/lib/timetable";
import type { StudyTimerMode, StudyTimerPhase } from "@/types/database";

export type StudyTimerStatus = "idle" | "running" | "paused" | "awaiting_action";

const TIMER_STORAGE_KEY = "tha_study_timer_state_v1";

export interface StudyTimerState {
  mode: StudyTimerMode;
  phase: StudyTimerPhase;
  status: StudyTimerStatus;
  courseId: string;
  courseName: string;
  pomodoroFocusMin: number;
  pomodoroShortBreakMin: number;
  pomodoroLongBreakMin: number;
  pomodoroCycleCount: number;
  countdownMinutes: number;
  plannedSeconds: number;
  endTimestampMs: number | null;
  remainingSeconds: number;
  elapsedSeconds: number;
  stopwatchStartMs: number | null;
  startedAtIso: string | null;
  bellMuted: boolean;
}

const DEFAULT_TIMER_STATE: StudyTimerState = {
  mode: "pomodoro",
  phase: "focus",
  status: "idle",
  courseId: "",
  courseName: "",
  pomodoroFocusMin: 25,
  pomodoroShortBreakMin: 5,
  pomodoroLongBreakMin: 15,
  pomodoroCycleCount: 0,
  countdownMinutes: 45,
  plannedSeconds: 25 * 60,
  endTimestampMs: null,
  remainingSeconds: 25 * 60,
  elapsedSeconds: 0,
  stopwatchStartMs: null,
  startedAtIso: null,
  bellMuted: false,
};

function readPersistedState(): StudyTimerState {
  if (typeof window === "undefined") return DEFAULT_TIMER_STATE;
  try {
    const raw = window.localStorage.getItem(TIMER_STORAGE_KEY);
    if (!raw) return DEFAULT_TIMER_STATE;
    const parsed = JSON.parse(raw) as Partial<StudyTimerState>;
    return {
      ...DEFAULT_TIMER_STATE,
      ...parsed,
    };
  } catch {
    return DEFAULT_TIMER_STATE;
  }
}

const TIMER_CLAIMED_SESSION_KEY = "tha_timer_claimed_session";

function claimTimerSessionCompletion(startedAtIso: string | null): boolean {
  if (typeof window === "undefined" || !startedAtIso) return true;
  try {
    const existing = window.localStorage.getItem(TIMER_CLAIMED_SESSION_KEY);
    if (existing === startedAtIso) return false;
    window.localStorage.setItem(TIMER_CLAIMED_SESSION_KEY, startedAtIso);
    return true;
  } catch {
    return true;
  }
}

function writePersistedState(state: StudyTimerState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

function getPlannedSecForConfig(
  mode: StudyTimerMode,
  phase: StudyTimerPhase,
  focusMin: number,
  shortMin: number,
  longMin: number,
  countdownMin: number
): number {
  if (mode === "stopwatch") return 0;
  if (mode === "countdown") return Math.max(1, countdownMin) * 60;
  if (phase === "short_break") return Math.max(1, shortMin) * 60;
  if (phase === "long_break") return Math.max(1, longMin) * 60;
  return Math.max(1, focusMin) * 60;
}

function sendTimerNotification(title: string, body: string): void {
  if (typeof window === "undefined" || typeof Notification === "undefined") return;
  if (Notification.permission !== "granted") return;
  try {
    new Notification(title, {
      body,
      icon: "/icons/icon-192.png",
    });
  } catch {
    // Notifications not supported in current browser context
  }
}

interface StudyTimerContextValue {
  state: StudyTimerState;
  setCourse: (courseId: string, courseName: string) => void;
  setMode: (mode: StudyTimerMode) => void;
  setPomodoroDurations: (focusMin: number, shortBreakMin: number, longBreakMin: number) => void;
  setCountdownMinutes: (minutes: number) => void;
  setBellMuted: (muted: boolean) => void;
  startTimer: () => void;
  pauseTimer: () => void;
  resumeTimer: () => void;
  startBreakPhase: (useLongBreak?: boolean) => void;
  startNextFocusPhase: () => void;
  stopTimer: (savePartial: boolean) => Promise<void>;
  dismissAwaitingAction: () => void;
}

const StudyTimerContext = createContext<StudyTimerContextValue | null>(null);

export function StudyTimerProvider({ children }: { children: React.ReactNode }) {
  const { awardAction } = useMascot();
  const [state, setState] = useState<StudyTimerState>(DEFAULT_TIMER_STATE);
  const stateRef = useRef<StudyTimerState>(state);
  const completingRef = useRef(false);
  const hasHydratedRef = useRef(false);

  useEffect(() => {
    const persisted = readPersistedState();
    hasHydratedRef.current = true;
    stateRef.current = persisted;
    setState(persisted);
  }, []);

  useEffect(() => {
    stateRef.current = state;
    if (hasHydratedRef.current) {
      writePersistedState(state);
    }
  }, [state]);

  // Sync timer state across sibling browser tabs so only one tab claims completion
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== TIMER_STORAGE_KEY || !event.newValue) return;
      try {
        const parsed = JSON.parse(event.newValue) as Partial<StudyTimerState>;
        setState((prev) => ({
          ...prev,
          ...parsed,
        }));
      } catch {
        // Ignore malformed cross-tab state
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const recordFocusSession = useCallback(
    async (params: {
      courseId: string;
      courseName: string;
      mode: StudyTimerMode;
      phase: StudyTimerPhase;
      plannedSeconds: number;
      actualSeconds: number;
      startedAtIso: string | null;
      completed: boolean;
    }): Promise<boolean> => {
      if (!params.courseId || params.actualSeconds < 60) return false;

      const endedAtIso = new Date().toISOString();
      const startedAtIso =
        params.startedAtIso ??
        new Date(Date.now() - params.actualSeconds * 1000).toISOString();
      const studyDate = getVnDateString(0);

      try {
        const repo = await resolveClientRepository();
        await repo.createStudySession({
          course_id: params.courseId,
          mode: params.mode,
          phase: params.phase,
          planned_seconds: params.plannedSeconds,
          actual_seconds: params.actualSeconds,
          started_at: startedAtIso,
          ended_at: endedAtIso,
          study_date: studyDate,
          completed: params.completed,
        });

        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("tha:study-stats-updated"));
        }

        // Award XP ONLY when daily course StudyGoal (>= 30 min) reaches 100% (15 XP per 30m)
        const [todaySessions, todayGoals] = await Promise.all([
          repo.listStudySessions(studyDate, studyDate),
          repo.listStudyGoals(studyDate),
        ]);
        const goal = todayGoals.find((g) => g.course_id === params.courseId);
        if (goal) {
          const totalCourseSecAfter = todaySessions
            .filter((s) => s.course_id === params.courseId && s.phase === "focus")
            .reduce((sum, s) => sum + s.actual_seconds, 0);
          const totalCourseSecBefore = Math.max(0, totalCourseSecAfter - params.actualSeconds);
          const goalSec = goal.target_minutes * 60;
          if (totalCourseSecBefore < goalSec && totalCourseSecAfter >= goalSec) {
            if (!stateRef.current.bellMuted) {
              window.setTimeout(() => playSfx("bell_goal"), 650);
            }
            if (goal.target_minutes >= 30) {
              void awardAction({
                actionType: "timer_goal_reached",
                entityId: `${params.courseId}:${studyDate}`,
                targetMinutes: goal.target_minutes,
              }).catch(() => undefined);
            }
            toast.success(
              `Chúc mừng! Bạn đã đạt mục tiêu ${goal.target_minutes} phút hôm nay cho môn ${params.courseName || "này"}!`
            );
          }
        }
        return true;
      } catch {
        toast.error("Không thể lưu phiên học vào thống kê.");
        return false;
      }
    },
    [awardAction]
  );

  // Wall-clock tick loop (drift-free across background tabs / mobile screen lock)
  useEffect(() => {
    if (state.status !== "running") return;

    const tick = () => {
      const curr = stateRef.current;
      if (curr.status !== "running") return;
      const now = Date.now();

      if (curr.mode === "stopwatch") {
        if (curr.stopwatchStartMs) {
          const nextElapsed = Math.max(0, Math.floor((now - curr.stopwatchStartMs) / 1000));
          if (nextElapsed !== curr.elapsedSeconds) {
            setState((prev) => ({ ...prev, elapsedSeconds: nextElapsed }));
          }
        }
        return;
      }

      if (!curr.endTimestampMs) return;
      const remaining = Math.max(0, Math.ceil((curr.endTimestampMs - now) / 1000));
      const elapsed = Math.max(0, curr.plannedSeconds - remaining);

      if (remaining > 0) {
        if (remaining !== curr.remainingSeconds) {
          setState((prev) => ({
            ...prev,
            remainingSeconds: remaining,
            elapsedSeconds: elapsed,
          }));
        }
        return;
      }

      // Countdown reached 0 -> transition once to awaiting_action & ring bell
      if (completingRef.current) return;
      completingRef.current = true;

      const isFocus = curr.phase === "focus";
      const nextCycles = isFocus ? curr.pomodoroCycleCount + 1 : curr.pomodoroCycleCount;

      if (!curr.bellMuted) {
        playSfx(isFocus ? "bell_break" : "bell_resume");
      }

      if (isFocus && claimTimerSessionCompletion(curr.startedAtIso)) {
        sendTimerNotification(
          "Hết giờ học rồi!",
          `Bạn vừa hoàn thành phiên học${curr.courseName ? ` môn ${curr.courseName}` : ""}. Hãy nghỉ giải lao nhé!`
        );
        void recordFocusSession({
          courseId: curr.courseId,
          courseName: curr.courseName,
          mode: curr.mode,
          phase: curr.phase,
          plannedSeconds: curr.plannedSeconds,
          actualSeconds: curr.plannedSeconds,
          startedAtIso: curr.startedAtIso,
          completed: true,
        });
      } else if (!isFocus) {
        sendTimerNotification(
          "Hết giờ nghỉ giải lao!",
          "Đã đến lúc bắt đầu phiên học mới."
        );
      }

      setState((prev) => ({
        ...prev,
        status: "awaiting_action",
        endTimestampMs: null,
        remainingSeconds: 0,
        elapsedSeconds: curr.plannedSeconds,
        pomodoroCycleCount: nextCycles,
      }));

      window.setTimeout(() => {
        completingRef.current = false;
      }, 250);
    };

    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [state.status, recordFocusSession]);

  const setCourse = useCallback((courseId: string, courseName: string) => {
    setState((prev) => ({ ...prev, courseId, courseName }));
  }, []);

  const setMode = useCallback((mode: StudyTimerMode) => {
    setState((prev) => {
      if (prev.status === "running" || prev.status === "paused") return prev;
      const planned = getPlannedSecForConfig(
        mode,
        "focus",
        prev.pomodoroFocusMin,
        prev.pomodoroShortBreakMin,
        prev.pomodoroLongBreakMin,
        prev.countdownMinutes
      );
      return {
        ...prev,
        mode,
        phase: "focus",
        status: "idle",
        plannedSeconds: planned,
        remainingSeconds: planned,
        elapsedSeconds: 0,
        endTimestampMs: null,
        stopwatchStartMs: null,
        startedAtIso: null,
      };
    });
  }, []);

  const setPomodoroDurations = useCallback(
    (focusMin: number, shortBreakMin: number, longBreakMin: number) => {
      setState((prev) => {
        const nextFocus = Math.max(1, Math.min(180, focusMin));
        const nextShort = Math.max(1, Math.min(60, shortBreakMin));
        const nextLong = Math.max(1, Math.min(90, longBreakMin));
        const planned =
          prev.status === "idle" && prev.mode === "pomodoro"
            ? getPlannedSecForConfig("pomodoro", "focus", nextFocus, nextShort, nextLong, prev.countdownMinutes)
            : prev.plannedSeconds;
        return {
          ...prev,
          pomodoroFocusMin: nextFocus,
          pomodoroShortBreakMin: nextShort,
          pomodoroLongBreakMin: nextLong,
          ...(prev.status === "idle" && prev.mode === "pomodoro"
            ? { plannedSeconds: planned, remainingSeconds: planned }
            : {}),
        };
      });
    },
    []
  );

  const setCountdownMinutes = useCallback((minutes: number) => {
    setState((prev) => {
      const nextMin = Math.max(1, Math.min(360, minutes));
      const planned =
        prev.status === "idle" && prev.mode === "countdown"
          ? nextMin * 60
          : prev.plannedSeconds;
      return {
        ...prev,
        countdownMinutes: nextMin,
        ...(prev.status === "idle" && prev.mode === "countdown"
          ? { plannedSeconds: planned, remainingSeconds: planned }
          : {}),
      };
    });
  }, []);

  const setBellMuted = useCallback((bellMuted: boolean) => {
    setState((prev) => ({ ...prev, bellMuted }));
  }, []);

  const startTimer = useCallback(() => {
    unlockAudioContext();
    playSfx("tap");
    const curr = stateRef.current;
    if (!curr.courseId) {
      toast.error("Hãy chọn môn học trước khi bắt đầu.");
      return;
    }

    const planned = getPlannedSecForConfig(
      curr.mode,
      "focus",
      curr.pomodoroFocusMin,
      curr.pomodoroShortBreakMin,
      curr.pomodoroLongBreakMin,
      curr.countdownMinutes
    );
    const now = Date.now();
    setState((prev) => ({
      ...prev,
      phase: "focus",
      status: "running",
      plannedSeconds: planned,
      remainingSeconds: planned,
      elapsedSeconds: 0,
      endTimestampMs: prev.mode === "stopwatch" ? null : now + planned * 1000,
      stopwatchStartMs: prev.mode === "stopwatch" ? now : null,
      startedAtIso: new Date(now).toISOString(),
    }));
  }, []);

  const pauseTimer = useCallback(() => {
    playSfx("tap");
    const now = Date.now();
    setState((prev) => {
      if (prev.status !== "running") return prev;
      if (prev.mode === "stopwatch") {
        const elapsed = prev.stopwatchStartMs
          ? Math.max(0, Math.floor((now - prev.stopwatchStartMs) / 1000))
          : prev.elapsedSeconds;
        return {
          ...prev,
          status: "paused",
          elapsedSeconds: elapsed,
          stopwatchStartMs: null,
        };
      }
      const remaining = prev.endTimestampMs
        ? Math.max(0, Math.ceil((prev.endTimestampMs - now) / 1000))
        : prev.remainingSeconds;
      return {
        ...prev,
        status: "paused",
        remainingSeconds: remaining,
        elapsedSeconds: Math.max(0, prev.plannedSeconds - remaining),
        endTimestampMs: null,
      };
    });
  }, []);

  const resumeTimer = useCallback(() => {
    unlockAudioContext();
    playSfx("tap");
    const now = Date.now();
    setState((prev) => {
      if (prev.status !== "paused") return prev;
      if (prev.mode === "stopwatch") {
        return {
          ...prev,
          status: "running",
          stopwatchStartMs: now - prev.elapsedSeconds * 1000,
        };
      }
      return {
        ...prev,
        status: "running",
        endTimestampMs: now + prev.remainingSeconds * 1000,
      };
    });
  }, []);

  const startBreakPhase = useCallback((useLongBreak?: boolean) => {
    unlockAudioContext();
    playSfx("tap");
    const curr = stateRef.current;
    const isLong =
      useLongBreak !== undefined
        ? useLongBreak
        : curr.pomodoroCycleCount > 0 && curr.pomodoroCycleCount % 4 === 0;
    const nextPhase: StudyTimerPhase = isLong ? "long_break" : "short_break";
    const planned =
      (isLong ? curr.pomodoroLongBreakMin : curr.pomodoroShortBreakMin) * 60;
    const now = Date.now();

    setState((prev) => ({
      ...prev,
      mode: "pomodoro",
      phase: nextPhase,
      status: "running",
      plannedSeconds: planned,
      remainingSeconds: planned,
      elapsedSeconds: 0,
      endTimestampMs: now + planned * 1000,
      stopwatchStartMs: null,
      startedAtIso: new Date(now).toISOString(),
    }));
  }, []);

  const startNextFocusPhase = useCallback(() => {
    unlockAudioContext();
    playSfx("tap");
    const curr = stateRef.current;
    const targetMode = curr.mode === "stopwatch" ? "pomodoro" : curr.mode;
    const planned = getPlannedSecForConfig(
      targetMode,
      "focus",
      curr.pomodoroFocusMin,
      curr.pomodoroShortBreakMin,
      curr.pomodoroLongBreakMin,
      curr.countdownMinutes
    );
    const now = Date.now();

    setState((prev) => ({
      ...prev,
      mode: targetMode,
      phase: "focus",
      status: "running",
      plannedSeconds: planned,
      remainingSeconds: planned,
      elapsedSeconds: 0,
      endTimestampMs: now + planned * 1000,
      stopwatchStartMs: null,
      startedAtIso: new Date(now).toISOString(),
    }));
  }, []);

  const stopTimer = useCallback(
    async (savePartial: boolean) => {
      playSfx("tap");
      const curr = stateRef.current;
      const now = Date.now();
      let actualSec = curr.elapsedSeconds;

      if (curr.status === "running") {
        if (curr.mode === "stopwatch" && curr.stopwatchStartMs) {
          actualSec = Math.max(0, Math.floor((now - curr.stopwatchStartMs) / 1000));
        } else if (curr.endTimestampMs) {
          const rem = Math.max(0, Math.ceil((curr.endTimestampMs - now) / 1000));
          actualSec = Math.max(0, curr.plannedSeconds - rem);
        }
      }

      if (savePartial && curr.phase === "focus" && actualSec >= 60) {
        const saved = await recordFocusSession({
          courseId: curr.courseId,
          courseName: curr.courseName,
          mode: curr.mode,
          phase: "focus",
          plannedSeconds: curr.mode === "stopwatch" ? actualSec : curr.plannedSeconds,
          actualSeconds: actualSec,
          startedAtIso: curr.startedAtIso,
          completed: curr.mode === "stopwatch",
        });
        if (saved) {
          toast.success(`Đã lưu ${Math.max(1, Math.round(actualSec / 60))} phút học vào thống kê.`);
        }
      }

      setState((prev) => {
        const planned = getPlannedSecForConfig(
          prev.mode,
          "focus",
          prev.pomodoroFocusMin,
          prev.pomodoroShortBreakMin,
          prev.pomodoroLongBreakMin,
          prev.countdownMinutes
        );
        return {
          ...prev,
          phase: "focus",
          status: "idle",
          plannedSeconds: planned,
          remainingSeconds: planned,
          elapsedSeconds: 0,
          endTimestampMs: null,
          stopwatchStartMs: null,
          startedAtIso: null,
        };
      });
    },
    [recordFocusSession]
  );

  const dismissAwaitingAction = useCallback(() => {
    void stopTimer(false);
  }, [stopTimer]);

  const value = useMemo<StudyTimerContextValue>(
    () => ({
      state,
      setCourse,
      setMode,
      setPomodoroDurations,
      setCountdownMinutes,
      setBellMuted,
      startTimer,
      pauseTimer,
      resumeTimer,
      startBreakPhase,
      startNextFocusPhase,
      stopTimer,
      dismissAwaitingAction,
    }),
    [
      state,
      setCourse,
      setMode,
      setPomodoroDurations,
      setCountdownMinutes,
      setBellMuted,
      startTimer,
      pauseTimer,
      resumeTimer,
      startBreakPhase,
      startNextFocusPhase,
      stopTimer,
      dismissAwaitingAction,
    ]
  );

  return (
    <StudyTimerContext.Provider value={value}>
      {children}
    </StudyTimerContext.Provider>
  );
}

export function useStudyTimer(): StudyTimerContextValue {
  const ctx = useContext(StudyTimerContext);
  if (!ctx) {
    throw new Error("useStudyTimer must be used within StudyTimerProvider");
  }
  return ctx;
}
