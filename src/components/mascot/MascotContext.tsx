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
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { EvolutionCelebrationModal } from "@/components/mascot/EvolutionCelebrationModal";
import { MascotProfileDrawer } from "@/components/mascot/MascotProfileDrawer";
import {
  createDefaultMascotProfile,
  getStageMeta,
  getVietnamStudyDate,
  type AwardActionPayload,
  type AwardXpResponse,
  type DemoActionContext,
  type MascotSnapshot,
} from "@/lib/gamification";
import {
  awardDemoAction,
  demoAdvanceNextEvolution,
  demoGrantTestXp,
  demoResetMascot,
  loadDemoMascotSnapshot,
} from "@/lib/gamification-demo";
import { playSfx } from "@/lib/sfx";
import { isDemoCookieSetClient, isSupabaseConfigured } from "@/lib/supabase/client";

interface EvolutionEventState {
  previousStage: number;
  newStage: number;
  newLevel: number;
}

interface MascotContextValue {
  snapshot: MascotSnapshot;
  loading: boolean;
  isDemoMode: boolean;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  refreshSnapshot: () => Promise<void>;
  awardAction: (
    payload: AwardActionPayload,
    demoContext?: DemoActionContext
  ) => Promise<AwardXpResponse | null>;
  demoTestGrantXp: (amount: number) => void;
  demoTestEvolveNext: () => void;
  demoTestReset: () => void;
}

const MascotContext = createContext<MascotContextValue | null>(null);

function createFallbackSnapshot(): MascotSnapshot {
  return {
    profile: createDefaultMascotProfile(),
    studyDate: getVietnamStudyDate(),
    todayBaseXp: 0,
    todayAwardedXp: 0,
    checkedInToday: false,
    todayTransactions: [],
  };
}

export function MascotProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [snapshot, setSnapshot] = useState<MascotSnapshot>(createFallbackSnapshot);
  const [loading, setLoading] = useState(true);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [evolutionEvent, setEvolutionEvent] = useState<EvolutionEventState | null>(null);
  const awardActionRef = useRef<
    ((payload: AwardActionPayload, demoContext?: DemoActionContext) => Promise<AwardXpResponse | null>) | null
  >(null);

  const detectDemoMode = useCallback(() => {
    const demo = isDemoCookieSetClient() || !isSupabaseConfigured();
    setIsDemoMode(demo);
    return demo;
  }, []);

  // Auto check-in (+15 Base XP) after 3 minutes (180s) of visible active usage today
  useEffect(() => {
    if (typeof window === "undefined" || loading || pathname === "/login") return;
    if (snapshot.checkedInToday) return;

    const studyDate = getVietnamStudyDate();
    const secKey = `tha_online_sec_${studyDate}`;
    const firedKey = `tha_online_checkin_fired_${studyDate}`;
    if (window.localStorage.getItem(firedKey) === "1") return;

    const tick = () => {
      if (document.visibilityState !== "visible") return;
      if (window.localStorage.getItem(firedKey) === "1") return;
      const prevSec = Number.parseInt(window.localStorage.getItem(secKey) || "0", 10) || 0;
      const nextSec = prevSec + 5;
      try {
        window.localStorage.setItem(secKey, String(nextSec));
      } catch {
        // ignore storage quota errors
      }
      if (nextSec >= 180) {
        try {
          window.localStorage.setItem(firedKey, "1");
        } catch {
          // ignore
        }
        void awardActionRef.current?.({
          actionType: "online_checkin_3m",
          entityId: studyDate,
        });
      }
    };

    const intervalId = window.setInterval(tick, 5000);
    return () => window.clearInterval(intervalId);
  }, [loading, pathname, snapshot.checkedInToday]);

  const refreshSnapshot = useCallback(async () => {
    const demo = detectDemoMode();
    if (pathname === "/login") {
      setLoading(false);
      return;
    }

    if (demo) {
      setSnapshot(loadDemoMascotSnapshot());
      setLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/gamification/profile", {
        method: "GET",
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as MascotSnapshot;
        setSnapshot(data);
      }
    } catch {
      // Non-blocking: keep existing snapshot on transient network hiccup
    } finally {
      setLoading(false);
    }
  }, [detectDemoMode, pathname]);

  useEffect(() => {
    void refreshSnapshot();
  }, [refreshSnapshot]);

  const handleAwardOutcome = useCallback((result: AwardXpResponse) => {
    if (result.snapshot) {
      setSnapshot(result.snapshot);
    }

    if (result.status === "awarded" && result.awarded_xp > 0) {
      const basePart = result.base_xp ?? result.awarded_xp;
      const multPart = result.multiplier ?? 1;
      const multText = multPart > 1 ? ` × ${multPart} Streak` : "";
      const title = `+${result.awarded_xp} XP (${basePart} Base${multText})`;

      const subParts: string[] = [];
      if (result.checked_in_now) {
        subParts.push(`Đã điểm danh hôm nay (Chuỗi ${result.current_streak ?? 1} ngày)`);
      }
      if (result.freeze_consumed) {
        subParts.push("Đã tự động dùng 1 lá chắn bảo vệ chuỗi");
      }
      if (result.leveled_up && !result.evolved) {
        subParts.push(`Thăng cấp Lv. ${result.level}!`);
      }

      toast.success(title, {
        description: subParts.length > 0 ? subParts.join(" · ") : undefined,
      });

      if (result.evolved && result.stage) {
        playSfx("evolve");
        setEvolutionEvent({
          previousStage: result.previous_stage ?? Math.max(1, result.stage - 1),
          newStage: result.stage,
          newLevel: result.level ?? getStageMeta(result.stage).minLevel,
        });
      } else {
        playSfx("xp");
      }
      return;
    }

    if (result.status === "daily_cap_reached") {
      toast.info(
        result.message ||
          "Hôm nay mèo đã no kiến thức (150/150 Base XP), giữ sức mai học tiếp nhé!"
      );
      return;
    }

    if (result.status === "quality_gate_failed" && result.message) {
      toast.info(result.message);
    }
  }, []);

  const awardAction = useCallback(
    async (
      payload: AwardActionPayload,
      demoContext?: DemoActionContext
    ): Promise<AwardXpResponse | null> => {
      const demo = detectDemoMode();

      if (demo) {
        const res = awardDemoAction(payload, demoContext);
        handleAwardOutcome(res);
        return res;
      }

      try {
        const res = await fetch("/api/gamification/award", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as AwardXpResponse;
        handleAwardOutcome(data);
        return data;
      } catch {
        return null;
      }
    },
    [detectDemoMode, handleAwardOutcome]
  );

  useEffect(() => {
    awardActionRef.current = awardAction;
  }, [awardAction]);

  const demoTestGrantXp = useCallback(
    (amount: number) => {
      if (!detectDemoMode()) return;
      const res = demoGrantTestXp(amount);
      handleAwardOutcome(res);
    },
    [detectDemoMode, handleAwardOutcome]
  );

  const demoTestEvolveNext = useCallback(() => {
    if (!detectDemoMode()) return;
    const res = demoAdvanceNextEvolution();
    if (res.status === "awarded") {
      handleAwardOutcome(res);
    } else if (res.message) {
      toast.info(res.message);
    }
  }, [detectDemoMode, handleAwardOutcome]);

  const demoTestReset = useCallback(() => {
    if (!detectDemoMode()) return;
    const next = demoResetMascot();
    setSnapshot(next);
    setEvolutionEvent(null);
    toast.success("Đã đặt lại Linh vật về Lv. 1 (Demo Mode).");
  }, [detectDemoMode]);

  const value = useMemo<MascotContextValue>(
    () => ({
      snapshot,
      loading,
      isDemoMode,
      drawerOpen,
      setDrawerOpen,
      refreshSnapshot,
      awardAction,
      demoTestGrantXp,
      demoTestEvolveNext,
      demoTestReset,
    }),
    [
      snapshot,
      loading,
      isDemoMode,
      drawerOpen,
      refreshSnapshot,
      awardAction,
      demoTestGrantXp,
      demoTestEvolveNext,
      demoTestReset,
    ]
  );

  return (
    <MascotContext.Provider value={value}>
      {children}
      {pathname !== "/login" && (
        <>
          <MascotProfileDrawer
            open={drawerOpen}
            onOpenChange={setDrawerOpen}
            snapshot={snapshot}
          />
          <EvolutionCelebrationModal
            event={evolutionEvent}
            onClose={() => setEvolutionEvent(null)}
          />
        </>
      )}
    </MascotContext.Provider>
  );
}

export function useMascot(): MascotContextValue {
  const ctx = useContext(MascotContext);
  if (!ctx) {
    throw new Error("useMascot must be used within MascotProvider");
  }
  return ctx;
}
