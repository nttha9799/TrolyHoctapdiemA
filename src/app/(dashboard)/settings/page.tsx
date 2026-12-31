"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Bell,
  BellOff,
  Bot,
  CheckCircle2,
  Cloud,
  ExternalLink,
  Eye,
  EyeOff,
  FolderCheck,
  HardDrive,
  Info,
  KeyRound,
  Laptop,
  Loader2,
  Lock,
  LogOut,
  Moon,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Snowflake,
  Sparkles,
  Sun,
  Trash2,
  Unlink,
  UserCheck,
  UserPen,
  Volume2,
  VolumeX,
} from "lucide-react";
import { toast } from "sonner";
import {
  usePreferences,
  useTheme,
  type SeasonalTheme,
  type ThemeMode,
} from "@/components/providers";
import { NoelStocking } from "@/components/shared/NoelDecorations";
import { playSfx, type MotionPreference } from "@/lib/sfx";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { resolveClientRepository } from "@/lib/data/repository";
import { resetDemoData } from "@/lib/data/demo-repository";
import { clearPdfCache, getPdfCacheStats } from "@/lib/db/dexie";
import { clearLastWorkspace } from "@/lib/last-workspace";
import {
  convertCustomReminderToMinutes,
  DEFAULT_REMINDER_OFFSETS_MINUTES,
  formatReminderOffsetLabel,
  MAX_REMINDER_OFFSETS,
  normalizeReminderOffsets,
  REMINDER_OFFSET_PRESETS,
  type CustomReminderUnit,
} from "@/lib/push-reminders";
import {
  createSupabaseBrowserClient,
  isDemoCookieSetClient,
  isDemoModeEnv,
  isSupabaseConfigured,
  setDemoCookieClient,
} from "@/lib/supabase/client";
import { cn, formatBytes } from "@/lib/utils";

const PDF_CACHE_LIMIT_BYTES = 300 * 1024 * 1024; // 300 MB LRU limit
const LOCAL_GEMINI_KEY_LS = "studyos_gemini_api_key";
const LOCAL_GEMINI_MODE_LS = "studyos_gemini_storage_mode";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function detectPushDeviceLabel(): string {
  if (typeof navigator === "undefined") return "Thiết bị THA";
  const ua = navigator.userAgent;
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) {
    return "iPadOS Safari";
  }
  if (/iPhone/i.test(ua)) return "iPhone Safari";
  if (/Android/i.test(ua)) return "Android Browser";
  if (/Edg/i.test(ua)) return "Desktop Edge";
  if (/Chrome/i.test(ua)) return "Desktop Chrome";
  if (/Safari/i.test(ua)) return "macOS Safari";
  return "Trình duyệt Web";
}

const GEMINI_MODEL_PRESETS = [
  { value: "gemini-3.5-flash-lite", label: "gemini-3.5-flash-lite (Khuyên dùng · Nhanh & Ổn định)" },
  { value: "gemini-3.6-flash", label: "gemini-3.6-flash (Cân bằng · Tạo đề & Đề cương sâu)" },
  { value: "gemini-2.5-flash-lite", label: "gemini-2.5-flash-lite (Nhẹ · Tiết kiệm quota)" },
  { value: "gemini-2.5-flash", label: "gemini-2.5-flash (Tương thích cũ)" },
  { value: "gemini-2.5-pro", label: "gemini-2.5-pro (Suy luận sâu)" },
  { value: "__custom__", label: "Nhập tên model tùy chỉnh..." },
] as const;

type AiKeyStorageMode = "cloud" | "local";

interface CacheDisplayState {
  totalBytes: number;
  fileCount: number;
  limitBytes: number;
  loading: boolean;
}

const THEME_OPTIONS: Array<{
  value: ThemeMode;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    value: "light",
    label: "Sáng",
    description: "Nền hồng kem dịu mắt",
    icon: Sun,
  },
  {
    value: "dark",
    label: "Tối",
    description: "Nền tối êm mắt ban đêm",
    icon: Moon,
  },
  {
    value: "system",
    label: "Theo máy",
    description: "Tự động theo thiết bị",
    icon: Laptop,
  },
];

function SettingsPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { theme, resolvedTheme, setTheme, seasonalTheme, setSeasonalTheme } = useTheme();
  const {
    soundEnabled,
    setSoundEnabled,
    motionPreference,
    setMotionPreference,
    reduceMotion,
  } = usePreferences();

  const [isDemoMode, setIsDemoMode] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [profilePreview, setProfilePreview] = useState<{
    avatarEmoji: string;
    displayName: string | null;
    studentId: string | null;
    major: string | null;
    school: string | null;
  }>({
    avatarEmoji: "🩺",
    displayName: null,
    studentId: null,
    major: null,
    school: null,
  });
  const [pushSupported, setPushSupported] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | "unsupported">("default");
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushEnabledInSettings, setPushEnabledInSettings] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushStatus, setPushStatus] = useState<string>("Đang kiểm tra...");
  const [isStandalonePwa, setIsStandalonePwa] = useState(false);
  const [classReminderEnabled, setClassReminderEnabled] = useState(true);
  const [classReminderOffsets, setClassReminderOffsets] = useState<number[]>([
    ...DEFAULT_REMINDER_OFFSETS_MINUTES,
  ]);
  const [examReminderEnabled, setExamReminderEnabled] = useState(true);
  const [examReminderOffsets, setExamReminderOffsets] = useState<number[]>([
    ...DEFAULT_REMINDER_OFFSETS_MINUTES,
  ]);
  const [customClassAmount, setCustomClassAmount] = useState("45");
  const [customClassUnit, setCustomClassUnit] = useState<CustomReminderUnit>("minutes");
  const [customExamAmount, setCustomExamAmount] = useState("2");
  const [customExamUnit, setCustomExamUnit] = useState<CustomReminderUnit>("days");
  const [savingReminders, setSavingReminders] = useState(false);
  const [sendingTestPush, setSendingTestPush] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [driveLoading, setDriveLoading] = useState(true);
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveFolderId, setDriveFolderId] = useState<string | null>(null);
  const [disconnectingDrive, setDisconnectingDrive] = useState(false);

  // Phase 5: Gemini BYOK Settings
  const [aiLoading, setAiLoading] = useState(true);
  const [aiModelPreset, setAiModelPreset] = useState<string>("gemini-3.5-flash-lite");
  const [customAiModel, setCustomAiModel] = useState<string>("");
  const [savingModel, setSavingModel] = useState(false);
  const [keyStorageMode, setKeyStorageMode] = useState<AiKeyStorageMode>("cloud");
  const [cloudHasKey, setCloudHasKey] = useState(false);
  const [cloudLast4, setCloudLast4] = useState<string | null>(null);
  const [localHasKey, setLocalHasKey] = useState(false);
  const [localLast4, setLocalLast4] = useState<string | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [deletingKey, setDeletingKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [keyTestResult, setKeyTestResult] = useState<{
    ok: boolean;
    message: string;
    workingModel?: string;
  } | null>(null);

  const [cacheState, setCacheState] = useState<CacheDisplayState>({
    totalBytes: 0,
    fileCount: 0,
    limitBytes: PDF_CACHE_LIMIT_BYTES,
    loading: true,
  });

  const loadCacheStats = useCallback(async () => {
    setCacheState((prev) => ({ ...prev, loading: true }));
    try {
      const stats = (await getPdfCacheStats()) as {
        totalBytes?: number;
        count?: number;
        fileCount?: number;
        limitBytes?: number;
        maxBytes?: number;
      };
      setCacheState({
        totalBytes: typeof stats?.totalBytes === "number" ? stats.totalBytes : 0,
        fileCount:
          typeof stats?.count === "number"
            ? stats.count
            : typeof stats?.fileCount === "number"
              ? stats.fileCount
              : 0,
        limitBytes:
          typeof stats?.limitBytes === "number"
            ? stats.limitBytes
            : typeof stats?.maxBytes === "number"
              ? stats.maxBytes
              : PDF_CACHE_LIMIT_BYTES,
        loading: false,
      });
    } catch {
      setCacheState({
        totalBytes: 0,
        fileCount: 0,
        limitBytes: PDF_CACHE_LIMIT_BYTES,
        loading: false,
      });
    }
  }, []);

  const loadDriveSettings = useCallback(async () => {
    setDriveLoading(true);
    setAiLoading(true);
    try {
      const repo = await resolveClientRepository();
      const settings = await repo.getUserSettings();
      setDriveConnected(Boolean(settings?.has_google_drive_connected));
      setDriveFolderId(settings?.google_drive_folder_id ?? null);
      setPushEnabledInSettings(Boolean(settings?.push_enabled));
      setClassReminderEnabled(settings?.class_reminder_enabled !== false);
      setClassReminderOffsets(
        normalizeReminderOffsets(
          settings?.class_reminder_offsets_minutes,
          DEFAULT_REMINDER_OFFSETS_MINUTES
        )
      );
      setExamReminderEnabled(settings?.exam_reminder_enabled !== false);
      setExamReminderOffsets(
        normalizeReminderOffsets(
          settings?.exam_reminder_offsets_minutes,
          DEFAULT_REMINDER_OFFSETS_MINUTES
        )
      );
      setProfilePreview({
        avatarEmoji: settings?.avatar_emoji?.trim() || "🩺",
        displayName: settings?.display_name ?? null,
        studentId: settings?.student_id ?? null,
        major: settings?.major ?? null,
        school: settings?.school ?? null,
      });

      const rawSavedModel = settings?.ai_model?.trim() || "gemini-3.5-flash-lite";
      const savedModel =
        rawSavedModel === "gemini-2.0-flash" ? "gemini-3.5-flash-lite" : rawSavedModel;
      const matchesPreset = GEMINI_MODEL_PRESETS.some(
        (p) => p.value !== "__custom__" && p.value === savedModel
      );
      if (matchesPreset) {
        setAiModelPreset(savedModel);
        setCustomAiModel("");
      } else {
        setAiModelPreset("__custom__");
        setCustomAiModel(savedModel);
      }
    } catch {
      setDriveConnected(false);
      setDriveFolderId(null);
    } finally {
      setDriveLoading(false);
    }

    // Load localStorage key state & auto-choose storage mode (Cloud if signed in, local if trial)
    const hasCloudSession = Boolean(
      isSupabaseConfigured() &&
        (await createSupabaseBrowserClient()
          .auth.getUser()
          .then(({ data }) => data.user)
          .catch(() => null))
    );
    setKeyStorageMode(hasCloudSession ? "cloud" : "local");

    if (typeof window !== "undefined") {
      const localKey = window.localStorage.getItem(LOCAL_GEMINI_KEY_LS)?.trim() || "";
      setLocalHasKey(localKey.length > 0);
      setLocalLast4(localKey.length >= 4 ? localKey.slice(-4) : localKey || null);
      window.localStorage.setItem(LOCAL_GEMINI_MODE_LS, hasCloudSession ? "cloud" : "local");
    }

    // Load Cloud AES-256 key status
    try {
      const res = await fetch("/api/settings/gemini-key", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { hasKey?: boolean; last4?: string | null };
        setCloudHasKey(Boolean(data.hasKey));
        setCloudLast4(data.last4 ?? null);
      } else {
        setCloudHasKey(false);
        setCloudLast4(null);
      }
    } catch {
      setCloudHasKey(false);
      setCloudLast4(null);
    } finally {
      setAiLoading(false);
    }
  }, []);

  useEffect(() => {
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
            if (data.user?.email) {
              setUserEmail(data.user.email);
            }
          })
          .catch(() => {
            // Ignore auth lookup errors
          });
      } catch {
        // Ignore if client cannot initialize
      }
    }

    const checkPushSupport = async () => {
      if (typeof window === "undefined") return;
      const standalone =
        window.matchMedia?.("(display-mode: standalone)").matches ||
        Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
      setIsStandalonePwa(standalone);

      const supported =
        "Notification" in window &&
        "serviceWorker" in navigator &&
        "PushManager" in window;
      setPushSupported(supported);

      if (!supported) {
        setPushPermission("unsupported");
        setPushStatus("Trình duyệt hiện tại chưa hỗ trợ Web Push");
        return;
      }

      const perm = window.Notification.permission;
      setPushPermission(perm);

      try {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        setPushSubscribed(Boolean(sub));
        if (sub && perm === "granted") {
          setPushStatus("Đã đăng ký nhận thông báo trên thiết bị này");
        } else if (perm === "denied") {
          setPushStatus("Thông báo đang bị chặn trong cài đặt trình duyệt");
        } else if (perm === "granted") {
          setPushStatus("Đã cấp quyền, chưa đăng ký kênh Web Push");
        } else {
          setPushStatus("Chưa bật thông báo");
        }
      } catch {
        setPushStatus(perm === "granted" ? "Trình duyệt đã cấp quyền" : "Chưa bật thông báo");
      }
    };

    void checkPushSupport();

    void loadCacheStats();
    void loadDriveSettings();
  }, [loadCacheStats, loadDriveSettings]);

  useEffect(() => {
    const driveParam = searchParams.get("drive");
    const driveError = searchParams.get("drive_error");
    if (driveParam === "connected") {
      toast.success("Đã kết nối Google Drive và tạo thư mục StudyOS_Library!");
      void loadDriveSettings();
    } else if (driveError) {
      toast.error(`Kết nối Google Drive chưa hoàn tất: ${driveError}`);
    }
  }, [searchParams, loadDriveSettings]);

  const handleToggleWebPush = async (nextEnabled: boolean) => {
    if (typeof window === "undefined") return;

    if (!pushSupported) {
      toast.error("Trình duyệt này chưa hỗ trợ Web Push Notification.");
      return;
    }

    setPushBusy(true);
    try {
      if (nextEnabled) {
        const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
        if (!vapidPublicKey) {
          throw new Error(
            "Chưa cấu hình NEXT_PUBLIC_VAPID_PUBLIC_KEY trong biến môi trường."
          );
        }

        const permission =
          window.Notification.permission === "granted"
            ? "granted"
            : await window.Notification.requestPermission();
        setPushPermission(permission);

        if (permission !== "granted") {
          setPushStatus("Thông báo đang bị chặn hoặc chưa được cấp quyền");
          toast.error("Bạn cần cấp quyền Thông báo trên trình duyệt để kích hoạt.");
          return;
        }

        let registration = await navigator.serviceWorker.getRegistration();
        if (!registration) {
          registration = await navigator.serviceWorker.register("/sw.js");
        }
        await navigator.serviceWorker.ready;

        let subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
          subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
          });
        }

        const subJson = subscription.toJSON();
        const p256dh = subJson.keys?.p256dh ?? "";
        const auth = subJson.keys?.auth ?? "";
        if (!subscription.endpoint || !p256dh || !auth) {
          throw new Error("Không lấy được khóa mã hóa PushSubscription từ trình duyệt.");
        }

        const res = await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subscription: {
              endpoint: subscription.endpoint,
              keys: { p256dh, auth },
            },
            deviceLabel: detectPushDeviceLabel(),
          }),
        });

        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(
            errJson.error ||
              (res.status === 401
                ? "Tính năng Web Push cần đăng nhập Cloud (Supabase) để lưu đăng ký."
                : "Không thể lưu đăng ký Web Push lên máy chủ.")
          );
        }

        const repo = await resolveClientRepository();
        await repo.updateUserSettings({ push_enabled: true }).catch(() => undefined);

        setPushSubscribed(true);
        setPushEnabledInSettings(true);
        setPushStatus("Đã bật & đăng ký nhận thông báo trên thiết bị này");
        toast.success("Đã bật thông báo Web Push thành công!");
      } else {
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = registration
          ? await registration.pushManager.getSubscription()
          : null;
        const endpoint = subscription?.endpoint;

        if (subscription) {
          await subscription.unsubscribe().catch(() => undefined);
        }

        const res = await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(endpoint ? { endpoint } : {}),
        });

        if (!res.ok && res.status !== 401 && res.status !== 404) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || "Không thể hủy đăng ký Web Push.");
        }

        const repo = await resolveClientRepository();
        await repo.updateUserSettings({ push_enabled: false }).catch(() => undefined);

        setPushSubscribed(false);
        setPushEnabledInSettings(false);
        setPushStatus("Đã tắt thông báo Web Push trên thiết bị này");
        toast.success("Đã tắt thông báo Web Push.");
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể cập nhật cài đặt Web Push."
      );
    } finally {
      setPushBusy(false);
    }
  };

  const persistReminderPreferences = async (patch: {
    class_reminder_enabled?: boolean;
    class_reminder_offsets_minutes?: number[];
    exam_reminder_enabled?: boolean;
    exam_reminder_offsets_minutes?: number[];
  }) => {
    setSavingReminders(true);
    try {
      const repo = await resolveClientRepository();
      const updated = await repo.updateUserSettings(patch);
      setClassReminderEnabled(updated.class_reminder_enabled);
      setClassReminderOffsets(updated.class_reminder_offsets_minutes);
      setExamReminderEnabled(updated.exam_reminder_enabled);
      setExamReminderOffsets(updated.exam_reminder_offsets_minutes);
      toast.success("Đã cập nhật mốc nhắc lịch!");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể lưu cài đặt nhắc lịch."
      );
    } finally {
      setSavingReminders(false);
    }
  };

  const handleAddReminderOffset = async (
    kind: "class" | "exam",
    minutes: number
  ) => {
    const current = kind === "class" ? classReminderOffsets : examReminderOffsets;
    if (current.includes(minutes)) return;
    if (current.length >= MAX_REMINDER_OFFSETS) {
      toast.warning(`Tối đa ${MAX_REMINDER_OFFSETS} mốc nhắc mỗi loại.`);
      return;
    }
    const next = normalizeReminderOffsets([...current, minutes]);
    if (kind === "class") {
      setClassReminderOffsets(next);
      await persistReminderPreferences({ class_reminder_offsets_minutes: next });
    } else {
      setExamReminderOffsets(next);
      await persistReminderPreferences({ exam_reminder_offsets_minutes: next });
    }
  };

  const handleRemoveReminderOffset = async (
    kind: "class" | "exam",
    minutes: number
  ) => {
    const current = kind === "class" ? classReminderOffsets : examReminderOffsets;
    if (current.length <= 1) {
      toast.warning("Cần giữ ít nhất 1 mốc thời gian (hoặc tắt công tắc nếu không muốn nhắc).");
      return;
    }
    const next = current.filter((item) => item !== minutes);
    if (kind === "class") {
      setClassReminderOffsets(next);
      await persistReminderPreferences({ class_reminder_offsets_minutes: next });
    } else {
      setExamReminderOffsets(next);
      await persistReminderPreferences({ exam_reminder_offsets_minutes: next });
    }
  };

  const handleAddCustomReminder = async (kind: "class" | "exam") => {
    const rawAmount = kind === "class" ? customClassAmount : customExamAmount;
    const unit = kind === "class" ? customClassUnit : customExamUnit;
    const parsed = Number.parseFloat(rawAmount);
    const minutes = convertCustomReminderToMinutes(parsed, unit);
    if (minutes === null) {
      toast.error("Vui lòng nhập khoảng thời gian từ 5 phút đến 30 ngày.");
      return;
    }
    await handleAddReminderOffset(kind, minutes);
  };

  const handleSendTestPush = async () => {
    setSendingTestPush(true);
    try {
      const repo = await resolveClientRepository();
      if (repo.mode !== "demo") {
        const res = await fetch("/api/push/test", { method: "POST" });
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          mode?: string;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(json.error || "Không thể gửi thông báo thử lúc này.");
        }
        if (json.mode === "supabase") {
          toast.success("Đã gửi thông báo thử tới thiết bị đã bật!");
          return;
        }
      }

      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        window.Notification.permission === "granted"
      ) {
        const reg = await navigator.serviceWorker?.getRegistration().catch(() => null);
        if (reg && typeof reg.showNotification === "function") {
          await reg.showNotification("🔔 THA — Kiểm tra thông báo thành công!", {
            body: "Ví dụ: 📚 Giải phẫu học · Ngày mai 08:00 (Phòng B204)",
            icon: "/icons/icon-192.png",
            tag: `tha-demo-test-${Date.now()}`,
          });
        } else {
          new window.Notification("🔔 THA — Kiểm tra thông báo thành công!", {
            body: "Ví dụ: 📚 Giải phẫu học · Ngày mai 08:00 (Phòng B204)",
          });
        }
        toast.success("Đã gửi thông báo thử lên màn hình thiết bị!");
      } else {
        toast.success(
          "Xem trước thông báo: 📚 Giải phẫu học · Ngày mai 08:00 (Phòng B204)"
        );
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể gửi thông báo thử."
      );
    } finally {
      setSendingTestPush(false);
    }
  };

  const handleDisconnectDrive = async () => {
    setDisconnectingDrive(true);
    try {
      const res = await fetch("/api/drive/disconnect", { method: "POST" });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || "Không thể ngắt kết nối Google Drive.");
      }
      setDriveConnected(false);
      setDriveFolderId(null);
      toast.success("Đã ngắt kết nối Google Drive.");
      router.replace("/settings");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Ngắt kết nối Google Drive thất bại.");
    } finally {
      setDisconnectingDrive(false);
    }
  };

  const handleResetDemo = async () => {
    setResettingDemo(true);
    try {
      if (typeof window !== "undefined") {
        const keysToReset: string[] = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const key = window.localStorage.key(i);
          if (key && key.startsWith("studyos_demo_")) {
            keysToReset.push(key);
          }
        }
        keysToReset.forEach((key) => window.localStorage.removeItem(key));
        window.localStorage.setItem("studyos_demo", "1");
      }
      await resetDemoData();
      setDemoCookieClient(true);
      toast.success("Đã khôi phục dữ liệu dùng thử ngành Điều dưỡng về ban đầu.");
      router.refresh();
    } catch {
      toast.error("Không thể đặt lại dữ liệu dùng thử lúc này.");
    } finally {
      setResettingDemo(false);
    }
  };

  const handleSignOut = async () => {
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
      toast.success("Đã rời khỏi phiên hiện tại.");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Không thể đăng xuất lúc này.");
    }
  };

  const handleClearPdfCache = async () => {
    setClearingCache(true);
    try {
      await clearPdfCache();
      await loadCacheStats();
      toast.success("Đã dọn sạch bộ nhớ đệm PDF trên thiết bị này.");
    } catch {
      toast.error("Không thể dọn bộ nhớ đệm PDF trên trình duyệt này.");
    } finally {
      setClearingCache(false);
    }
  };

  const handleSaveAiModel = async () => {
    const resolvedModel =
      aiModelPreset === "__custom__" ? customAiModel.trim() : aiModelPreset;
    if (!resolvedModel) {
      toast.error("Vui lòng nhập tên model Gemini hợp lệ.");
      return;
    }
    setSavingModel(true);
    try {
      const repo = await resolveClientRepository();
      await repo.updateUserSettings({ ai_model: resolvedModel });
      toast.success(`Đã lưu model mặc định: ${resolvedModel}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu cấu hình model AI.");
    } finally {
      setSavingModel(false);
    }
  };

  const handleStorageModeChange = (mode: AiKeyStorageMode) => {
    setKeyStorageMode(mode);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(LOCAL_GEMINI_MODE_LS, mode);
    }
  };

  const handleSaveGeminiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      toast.error("Vui lòng dán Gemini API Key trước khi lưu.");
      return;
    }

    setSavingKey(true);
    try {
      if (keyStorageMode === "local") {
        if (typeof window !== "undefined") {
          window.localStorage.setItem(LOCAL_GEMINI_KEY_LS, trimmed);
          window.localStorage.setItem(LOCAL_GEMINI_MODE_LS, "local");
        }
        setLocalHasKey(true);
        setLocalLast4(trimmed.length >= 4 ? trimmed.slice(-4) : trimmed);
        setApiKeyInput("");
        toast.success("Đã lưu Gemini API Key trên thiết bị này.");
      } else {
        const res = await fetch("/api/settings/gemini-key", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ apiKey: trimmed }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          hasKey?: boolean;
          last4?: string | null;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || "Không thể lưu Gemini API Key.");
        }
        if (typeof window !== "undefined") {
          window.localStorage.setItem(LOCAL_GEMINI_MODE_LS, "cloud");
        }
        setCloudHasKey(Boolean(data.hasKey ?? true));
        setCloudLast4(data.last4 ?? (trimmed.length >= 4 ? trimmed.slice(-4) : trimmed));
        setApiKeyInput("");
        toast.success("Đã lưu và đồng bộ Gemini API Key.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lưu API Key thất bại.");
    } finally {
      setSavingKey(false);
    }
  };

  const handleDeleteGeminiKey = async () => {
    setDeletingKey(true);
    try {
      if (keyStorageMode === "local") {
        if (typeof window !== "undefined") {
          window.localStorage.removeItem(LOCAL_GEMINI_KEY_LS);
        }
        setLocalHasKey(false);
        setLocalLast4(null);
        toast.success("Đã xóa Gemini API Key khỏi trình duyệt này.");
      } else {
        const res = await fetch("/api/settings/gemini-key", { method: "DELETE" });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          throw new Error(data.error || "Không thể xóa Gemini API Key trên Cloud.");
        }
        setCloudHasKey(false);
        setCloudLast4(null);
        toast.success("Đã xóa Gemini API Key khỏi Cloud.");
      }
      setKeyTestResult(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Xóa API Key thất bại.");
    } finally {
      setDeletingKey(false);
    }
  };

  const handleTestGeminiKey = async () => {
    setTestingKey(true);
    setKeyTestResult(null);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      const typedKey = apiKeyInput.trim();
      const localKey =
        typeof window !== "undefined"
          ? window.localStorage.getItem(LOCAL_GEMINI_KEY_LS)?.trim() || ""
          : "";
      if (typedKey) {
        headers["x-gemini-api-key"] = typedKey;
      } else if (keyStorageMode === "local" && localKey) {
        headers["x-gemini-api-key"] = localKey;
      }

      const preferredModel =
        aiModelPreset === "__custom__" ? customAiModel.trim() : aiModelPreset;

      const res = await fetch("/api/ai/test-key", {
        method: "POST",
        headers,
        body: JSON.stringify({ model: preferredModel || undefined }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        model?: string;
        message?: string;
        error?: string;
      };

      if (res.ok && json.ok) {
        const msg =
          json.message ||
          `Kết nối Gemini AI thành công (model: ${json.model ?? preferredModel}).`;
        setKeyTestResult({ ok: true, message: msg, workingModel: json.model });
        toast.success(msg);
      } else {
        const errMsg =
          json.error || "Không thể kết nối Gemini AI với khóa hiện tại.";
        setKeyTestResult({ ok: false, message: errMsg });
        toast.error(errMsg);
      }
    } catch {
      const errMsg = "Không thể kết nối tới máy chủ để kiểm tra Gemini API Key.";
      setKeyTestResult({ ok: false, message: errMsg });
      toast.error(errMsg);
    } finally {
      setTestingKey(false);
    }
  };

  const cacheUsagePct =
    cacheState.limitBytes > 0
      ? Math.min(100, Math.round((cacheState.totalBytes / cacheState.limitBytes) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="relative overflow-hidden rounded-2xl border border-border bg-card p-5 shadow-sm sm:pr-14">
        <NoelStocking className="absolute right-3 top-2.5 hidden h-9 w-8 opacity-90 sm:block" />
        <h1 className="font-heading text-[26px] font-bold tracking-tight text-foreground sm:text-[32px]">
          Cài đặt
        </h1>
      </div>

      {/* 4 Clean Main Cards */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 1. Account & Theme Card */}
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-[19px]">
                  <UserCheck className="h-5 w-5 text-primary" />
                  Tài khoản
                </CardTitle>
                {(userEmail || isDemoMode) && (
                  <CardDescription className="text-[14px]">
                    {userEmail
                      ? `Đang đăng nhập: ${userEmail}`
                      : "Đang dùng chế độ dùng thử trên máy"}
                  </CardDescription>
                )}
              </div>
              <Badge variant={isDemoMode && !userEmail ? "warning" : "success"}>
                {userEmail ? "Đã đồng bộ" : "Dùng thử"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Student Profile Preview */}
            <div className="flex flex-col gap-3 rounded-2xl border border-border bg-background/60 p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-border bg-card text-2xl shadow-sm">
                  {profilePreview.avatarEmoji}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-heading text-[15px] font-bold text-foreground">
                    {profilePreview.displayName || "Sinh viên THA"}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[
                      profilePreview.studentId ? `MSSV: ${profilePreview.studentId}` : null,
                      profilePreview.major,
                      profilePreview.school,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Chưa cập nhật thông tin trường & chuyên ngành"}
                  </p>
                </div>
              </div>

              <Link
                href="/profile"
                className={cn(
                  buttonVariants({ variant: "secondary" }),
                  "min-h-[44px] w-full shrink-0 sm:w-auto"
                )}
              >
                <UserPen className="h-4 w-4" />
                Chỉnh sửa Hồ sơ cá nhân
              </Link>
            </div>

            <div
              role="radiogroup"
              aria-label="Chọn chế độ giao diện"
              className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
            >
              {THEME_OPTIONS.map((option) => {
                const Icon = option.icon;
                const selected = theme === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setTheme(option.value)}
                    className={cn(
                      "flex min-h-[76px] flex-col items-start justify-between rounded-xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected
                        ? "border-primary bg-primary/10 text-foreground shadow-sm"
                        : "border-border bg-background/60 text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                    )}
                  >
                    <Icon className={cn("h-4 w-4", selected && "text-primary")} />
                    <div className="mt-2">
                      <p className="text-[15px] font-semibold text-foreground">{option.label}</p>
                      <p className="text-[13px] text-muted-foreground">
                        {option.value === "light" && seasonalTheme === "noel"
                          ? "Nền tuyết sáng dịu mắt"
                          : option.value === "light" && seasonalTheme === "tet"
                            ? "Nền giấy kem ấm dịu mắt"
                            : option.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between gap-2">
                <p className="font-heading text-[15px] font-bold text-foreground">
                  Chủ đề giao diện
                </p>
                <span className="text-xs text-muted-foreground">
                  Hiệu ứng rơi tự tắt sau 3 phút
                </span>
              </div>
              <div
                role="radiogroup"
                aria-label="Chọn chủ đề giao diện lễ hội"
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
              >
                {(
                  [
                    {
                      value: "default",
                      label: "THA Mặc định",
                      description: "Hồng phấn dịu, tối giản",
                      swatches: ["#FFFAFB", "#D95E8B", "#FDE6F0"],
                    },
                    {
                      value: "noel",
                      label: "Giáng sinh (Noel)",
                      description: "Tuyết rơi & họa tiết Noel",
                      swatches: ["#F8FAF8", "#B91C3C", "#166534"],
                    },
                    {
                      value: "tet",
                      label: "Tết Nguyên Đán",
                      description: "Hoa đào mai & mèo múa lân",
                      swatches: ["#FFFBF5", "#C41E2E", "#D4941E"],
                    },
                  ] as Array<{
                    value: SeasonalTheme;
                    label: string;
                    description: string;
                    swatches: string[];
                  }>
                ).map((item) => {
                  const selected = seasonalTheme === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setSeasonalTheme(item.value)}
                      className={cn(
                        "flex min-h-[82px] flex-col items-start justify-between rounded-xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selected
                          ? "border-primary bg-primary/10 text-foreground shadow-sm"
                          : "border-border bg-background/60 text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="flex items-center gap-1" aria-hidden="true">
                          {item.swatches.map((hex) => (
                            <span
                              key={hex}
                              className="h-3.5 w-3.5 rounded-full border border-black/15 dark:border-white/25"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </span>
                        {item.value === "noel" && (
                          <Snowflake className="h-3.5 w-3.5 shrink-0 text-primary" />
                        )}
                        {item.value === "tet" && (
                          <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" />
                        )}
                      </div>
                      <div className="mt-2">
                        <p className="text-[14px] font-semibold text-foreground">
                          {item.label}
                        </p>
                        <p className="text-[12px] text-muted-foreground">
                          {item.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link
                href="/login"
                className={cn(buttonVariants({ variant: "outline" }), "min-h-[44px]")}
              >
                <Sparkles className="h-4 w-4" />
                {userEmail ? "Quản lý tài khoản" : "Đăng nhập"}
              </Link>

              <Button variant="ghost" onClick={handleSignOut} className="min-h-[44px] text-destructive">
                <LogOut className="h-4 w-4" />
                {isDemoMode && !userEmail ? "Thoát dùng thử" : "Đăng xuất"}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* 2. Google Drive Connection Card */}
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-[19px]">
                  <Cloud className="h-5 w-5 text-primary" />
                  Kết nối Google Drive
                </CardTitle>
              </div>
              {driveLoading ? (
                <Badge variant="outline">Đang kiểm tra...</Badge>
              ) : driveConnected ? (
                <Badge variant="success" className="gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Đã kết nối
                </Badge>
              ) : (
                <Badge variant="secondary">Chưa kết nối</Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-[14px] leading-relaxed text-muted-foreground">
              Ứng dụng chỉ lưu bài học vào một thư mục riêng mang tên{" "}
              <strong className="text-foreground">StudyOS_Library</strong>, hoàn toàn không đụng tới các tệp riêng tư khác của bạn.
            </p>

            {driveConnected && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-[14px] text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                <FolderCheck className="h-4 w-4 shrink-0" />
                <span className="font-semibold">Đã tạo thư mục lưu bài: StudyOS_Library</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              {driveConnected ? (
                <>
                  <a
                    href="/api/drive/auth"
                    className={cn(buttonVariants({ variant: "outline" }), "min-h-[44px]")}
                  >
                    <RefreshCw className="h-4 w-4" />
                    Kết nối lại Google Drive
                  </a>
                  <Button
                    type="button"
                    variant="destructive"
                    className="min-h-[44px]"
                    disabled={disconnectingDrive}
                    onClick={handleDisconnectDrive}
                  >
                    <Unlink className="h-4 w-4" />
                    {disconnectingDrive ? "Đang ngắt..." : "Ngắt kết nối"}
                  </Button>
                </>
              ) : (
                <a
                  href="/api/drive/auth"
                  className={cn(buttonVariants(), "min-h-[44px]")}
                >
                  <Cloud className="h-4 w-4" />
                  Kết nối Google Drive
                </a>
              )}
            </div>
          </CardContent>
        </Card>

        {/* 3. Gemini API Key Card */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-[19px]">
                  <Bot className="h-5 w-5 text-primary" />
                  Trợ lý AI tạo câu hỏi
                </CardTitle>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {aiLoading ? (
                  <Badge variant="outline">Đang kiểm tra...</Badge>
                ) : cloudHasKey || localHasKey ? (
                  <Badge variant="success" className="gap-1">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Đã lưu (••••{cloudLast4 ?? localLast4 ?? "****"})
                  </Badge>
                ) : (
                  <Badge variant="outline">Chưa có Key</Badge>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleSaveGeminiKey} className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="gemini-api-key"
                    className="text-[14px] font-semibold text-foreground"
                  >
                    Gemini API Key
                  </label>
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[14px] font-semibold text-primary hover:underline"
                  >
                    Lấy Gemini API Key miễn phí
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>

                <div className="relative">
                  <Input
                    id="gemini-api-key"
                    name="geminiApiKey"
                    type={showApiKey ? "text" : "password"}
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder={
                      cloudHasKey || localHasKey
                        ? `Đang lưu mã kết thúc bằng ••••${cloudLast4 ?? localLast4 ?? "****"} (dán mã mới để đổi)`
                        : "Dán Gemini API Key của bạn vào đây..."
                    }
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="pr-12 text-base"
                  />
                  <button
                    type="button"
                    aria-pressed={showApiKey}
                    aria-label={showApiKey ? "Ẩn API Key" : "Hiện API Key"}
                    onClick={() => setShowApiKey((prev) => !prev)}
                    className="absolute right-1.5 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" disabled={savingKey} className="min-h-[44px]">
                  <KeyRound className="h-4 w-4" />
                  {savingKey ? "Đang lưu..." : "Lưu Gemini API Key"}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void handleTestGeminiKey()}
                  disabled={testingKey || (!apiKeyInput.trim() && !cloudHasKey && !localHasKey)}
                  className="min-h-[44px]"
                >
                  {testingKey ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-primary" />
                  )}
                  {testingKey ? "Đang kiểm tra..." : "Kiểm tra Key & Kết nối AI"}
                </Button>

                {((keyStorageMode === "cloud" && cloudHasKey) ||
                  (keyStorageMode === "local" && localHasKey)) && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleDeleteGeminiKey}
                    disabled={deletingKey}
                    className="min-h-[44px] text-destructive hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                    {deletingKey ? "Đang xóa..." : "Xóa Key"}
                  </Button>
                )}

                <Link
                  href="/exams/generate"
                  className={cn(buttonVariants({ variant: "secondary" }), "min-h-[44px]")}
                >
                  <Sparkles className="h-4 w-4" />
                  Tạo đề ngay
                </Link>
              </div>

              {keyTestResult && (
                <div
                  role="status"
                  className={
                    keyTestResult.ok
                      ? "flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50/80 p-3 text-[13px] text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                      : "flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-[13px] text-destructive"
                  }
                >
                  {keyTestResult.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <span>{keyTestResult.message}</span>
                </div>
              )}

              <p className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 p-3 text-[13px] leading-relaxed text-muted-foreground">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>
                  {keyStorageMode === "cloud"
                    ? "Key được mã hóa tự động trên tài khoản, đồng bộ đa thiết bị."
                    : "Key chỉ lưu tạm trên thiết bị này. Nếu chưa có Key, bạn vẫn tạo đề miễn phí qua web Gemini."}
                </span>
              </p>
            </form>
          </CardContent>
        </Card>

        {/* 4. Daily Reminder Notification Card */}
        <Card id="notifications" className="scroll-mt-20">
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-[19px]">
                  {pushSubscribed ? (
                    <Bell className="h-5 w-5 text-primary" />
                  ) : (
                    <BellOff className="h-5 w-5 text-muted-foreground" />
                  )}
                  Nhắc lịch học &amp; lịch thi
                </CardTitle>
              </div>
              <Badge
                variant={
                  pushSubscribed && pushPermission === "granted"
                    ? "success"
                    : pushPermission === "denied"
                      ? "destructive"
                      : "secondary"
                }
              >
                {pushSubscribed && pushPermission === "granted"
                  ? "Đang bật"
                  : pushPermission === "denied"
                    ? "Đang bị chặn"
                    : pushEnabledInSettings
                      ? "Đã bật"
                      : "Chưa bật"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background/60 p-4">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-[15px] font-semibold text-foreground">
                  Nhận thông báo trên máy này
                </p>
                <p className="text-[13px] text-muted-foreground">{pushStatus}</p>
              </div>

              <div className="flex items-center gap-2.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={sendingTestPush}
                  onClick={() => void handleSendTestPush()}
                  className="min-h-[38px] text-xs font-semibold"
                >
                  {sendingTestPush ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Bell className="h-3.5 w-3.5 text-primary" />
                  )}
                  Gửi thử
                </Button>
                {pushBusy && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
                <Switch
                  checked={pushSubscribed}
                  disabled={pushBusy || !pushSupported}
                  onCheckedChange={(checked) => void handleToggleWebPush(checked)}
                  aria-label="Bật hoặc tắt thông báo nhắc học"
                />
              </div>
            </div>

            {/* Configurable Class Schedule & Exam/Milestone Lead-Time Settings */}
            <div className="space-y-3">
              {(
                [
                  {
                    kind: "class" as const,
                    title: "Nhắc lịch học theo TKB",
                    subtitle: "Tự bỏ qua buổi nghỉ và cập nhật nếu đổi lịch (tối đa 3 mốc)",
                    enabled: classReminderEnabled,
                    offsets: classReminderOffsets,
                    customAmount: customClassAmount,
                    customUnit: customClassUnit,
                    setCustomAmount: setCustomClassAmount,
                    setCustomUnit: setCustomClassUnit,
                    onToggle: (next: boolean) => {
                      setClassReminderEnabled(next);
                      void persistReminderPreferences({ class_reminder_enabled: next });
                    },
                  },
                  {
                    kind: "exam" as const,
                    title: "Nhắc lịch thi & cột mốc",
                    subtitle: "Kỳ thi, thực hành, deadline chưa hoàn thành (tối đa 3 mốc)",
                    enabled: examReminderEnabled,
                    offsets: examReminderOffsets,
                    customAmount: customExamAmount,
                    customUnit: customExamUnit,
                    setCustomAmount: setCustomExamAmount,
                    setCustomUnit: setCustomExamUnit,
                    onToggle: (next: boolean) => {
                      setExamReminderEnabled(next);
                      void persistReminderPreferences({ exam_reminder_enabled: next });
                    },
                  },
                ] as const
              ).map((section) => {
                const atLimit = section.offsets.length >= MAX_REMINDER_OFFSETS;
                return (
                  <div
                    key={section.kind}
                    className="space-y-2.5 rounded-xl border border-border bg-background/50 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground">
                          {section.title}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {section.subtitle}
                        </p>
                      </div>
                      <Switch
                        checked={section.enabled}
                        disabled={savingReminders}
                        onCheckedChange={section.onToggle}
                        aria-label={`Bật hoặc tắt ${section.title}`}
                      />
                    </div>

                    {section.enabled && (
                      <div className="space-y-2.5 pt-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-medium text-muted-foreground">
                            Nhắc trước:
                          </span>
                          {section.offsets.map((offsetMin) => (
                            <span
                              key={offsetMin}
                              className="inline-flex items-center gap-1 rounded-lg border border-primary/35 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary"
                            >
                              {formatReminderOffsetLabel(offsetMin)}
                              {section.offsets.length > 1 && (
                                <button
                                  type="button"
                                  disabled={savingReminders}
                                  aria-label={`Xóa mốc ${formatReminderOffsetLabel(offsetMin)}`}
                                  onClick={() =>
                                    void handleRemoveReminderOffset(section.kind, offsetMin)
                                  }
                                  className="ml-0.5 rounded px-1 text-primary/80 transition-colors hover:bg-primary/20 hover:text-primary"
                                >
                                  ×
                                </button>
                              )}
                            </span>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {REMINDER_OFFSET_PRESETS.map((preset) => {
                            const active = section.offsets.includes(preset.minutes);
                            return (
                              <button
                                key={preset.minutes}
                                type="button"
                                disabled={savingReminders || (!active && atLimit)}
                                onClick={() =>
                                  active
                                    ? void handleRemoveReminderOffset(
                                        section.kind,
                                        preset.minutes
                                      )
                                    : void handleAddReminderOffset(
                                        section.kind,
                                        preset.minutes
                                      )
                                }
                                className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-45 ${
                                  active
                                    ? "border-primary bg-primary text-primary-foreground"
                                    : "border-border bg-card text-foreground hover:bg-muted"
                                }`}
                              >
                                {active ? `✓ ${preset.label}` : `+ ${preset.label}`}
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Input
                            type="number"
                            min={1}
                            max={43200}
                            inputMode="numeric"
                            aria-label={`Nhập số thời gian nhắc trước (${section.title})`}
                            value={section.customAmount}
                            disabled={savingReminders || atLimit}
                            onChange={(e) => section.setCustomAmount(e.target.value)}
                            className="h-9 !w-20 shrink-0 text-sm"
                          />
                          <div className="w-24 shrink-0">
                            <Select
                              aria-label={`Đơn vị thời gian (${section.title})`}
                              value={section.customUnit}
                              disabled={savingReminders || atLimit}
                              onValueChange={(val) =>
                                section.setCustomUnit(val as CustomReminderUnit)
                              }
                              options={[
                                { value: "minutes", label: "Phút" },
                                { value: "hours", label: "Giờ" },
                                { value: "days", label: "Ngày" },
                              ]}
                              className="h-9 min-h-[36px] text-xs"
                            />
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={savingReminders || atLimit}
                            onClick={() => void handleAddCustomReminder(section.kind)}
                            className="h-9 shrink-0 text-xs font-semibold"
                          >
                            + Thêm mốc
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {pushPermission === "denied" && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-[13px] text-destructive"
              >
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  Trình duyệt đang chặn thông báo. Hãy bấm biểu tượng ổ khóa cạnh địa chỉ web để cho phép{" "}
                  <strong>Thông báo (Notifications)</strong> rồi bật lại công tắc.
                </p>
              </div>
            )}

            <div className="flex items-start gap-2.5 rounded-xl border border-primary/25 bg-accent/60 p-3.5 text-[13px] leading-relaxed text-foreground">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Mẹo nhận thông báo{" "}
                  {isStandalonePwa ? "(Đã thêm ra màn hình chính)" : "(Nên làm)"}
                </p>
                <p className="text-muted-foreground">
                  Trên trình duyệt di động (như <strong>Safari</strong>), chạm <strong>Chia sẻ</strong> →{" "}
                  <strong>Thêm vào Màn hình chính</strong> để dùng toàn màn hình và nhận nhắc học ổn định.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Sound Effects & Smooth Animations Settings Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-[19px]">
                {soundEnabled ? (
                  <Volume2 className="h-5 w-5 text-primary" />
                ) : (
                  <VolumeX className="h-5 w-5 text-muted-foreground" />
                )}
                Âm thanh
              </CardTitle>
            </div>
            <Badge variant={soundEnabled ? "success" : "secondary"}>
              {soundEnabled ? "Đang bật tiếng" : "Đã tắt tiếng"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-background/60 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <label
                  htmlFor="tha-mute-switch"
                  className="text-[15px] font-semibold text-foreground"
                >
                  Tắt tiếng
                </label>
                <p className="text-[13px] text-muted-foreground">
                  Tắt toàn bộ tiếng chạm nút, tick hoàn thành bài và thông báo thi thử.
                </p>
              </div>
              <Switch
                id="tha-mute-switch"
                checked={!soundEnabled}
                onCheckedChange={(muted) => setSoundEnabled(!muted)}
                aria-label="Tắt tiếng âm thanh tương tác"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-[44px]"
                onClick={() => playSfx("success", { force: true })}
              >
                <Volume2 className="h-4 w-4" />
                Nghe thử
              </Button>
              <span className="text-xs text-muted-foreground">
                {soundEnabled ? "Âm lượng nhẹ mặc định" : "Nút Nghe thử vẫn phát được để kiểm tra"}
              </span>
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-border bg-background/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[15px] font-semibold text-foreground">Giảm hiệu ứng</p>
              <Badge variant="outline" className="text-xs">
                {reduceMotion ? "Đang giảm chuyển động" : "Hiệu ứng mượt"}
              </Badge>
            </div>
            <p className="text-[13px] text-muted-foreground">
              Tắt hoặc giảm bớt hiệu ứng trượt, nảy và chuyển trang cho dịu mắt hơn.
            </p>
            <div
              role="radiogroup"
              aria-label="Chọn chế độ giảm hiệu ứng"
              className="grid grid-cols-1 gap-2 sm:grid-cols-3"
            >
              {(
                [
                  { value: "auto", label: "Tự động", hint: "Theo thiết bị" },
                  { value: "on", label: "Bật", hint: "Luôn giảm" },
                  { value: "off", label: "Tắt", hint: "Luôn mượt" },
                ] as Array<{ value: MotionPreference; label: string; hint: string }>
              ).map((opt) => {
                const selected = motionPreference === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setMotionPreference(opt.value)}
                    className={cn(
                      "flex min-h-[48px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected
                        ? "border-primary bg-primary/10 text-foreground shadow-sm"
                        : "border-border bg-card text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                    )}
                  >
                    <span className="text-sm font-semibold text-foreground">{opt.label}</span>
                    <span className="text-xs text-muted-foreground">{opt.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Collapsible Advanced Options */}
      <details className="group rounded-2xl border border-border bg-card p-5 shadow-sm">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 text-[16px] font-bold text-foreground">
          <span>Tùy chọn nâng cao (Chọn model Gemini, dọn bộ nhớ PDF, đặt lại dùng thử)</span>
          <span className="text-[14px] font-medium text-primary group-open:hidden">Mở rộng</span>
          <span className="hidden text-[14px] font-medium text-primary group-open:inline">Thu gọn</span>
        </summary>

        <div className="mt-5 grid grid-cols-1 gap-5 border-t border-border pt-5 lg:grid-cols-2">
          {/* Exact Gemini Model Selector (kept intact per user request) */}
          <div className="space-y-3 rounded-xl border border-border bg-background/60 p-4">
            <p className="text-[15px] font-semibold text-foreground">Model Gemini sử dụng</p>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1 space-y-1.5">
                <label
                  htmlFor="ai-model-select"
                  className="block text-[14px] font-medium text-muted-foreground"
                >
                  Chọn model Gemini
                </label>
                <Select
                  id="ai-model-select"
                  value={aiModelPreset}
                  onValueChange={setAiModelPreset}
                  options={GEMINI_MODEL_PRESETS.map((m) => ({
                    value: m.value,
                    label: m.label,
                  }))}
                />
              </div>

              {aiModelPreset === "__custom__" && (
                <div className="flex-1 space-y-1.5">
                  <label
                    htmlFor="ai-custom-model"
                    className="block text-[14px] font-medium text-muted-foreground"
                  >
                    Tên model tùy chỉnh
                  </label>
                  <Input
                    id="ai-custom-model"
                    value={customAiModel}
                    onChange={(e) => setCustomAiModel(e.target.value)}
                    placeholder="VD: gemini-2.5-flash-lite"
                    autoComplete="off"
                    spellCheck={false}
                    className="text-base"
                  />
                </div>
              )}

              <Button
                type="button"
                variant="outline"
                onClick={handleSaveAiModel}
                disabled={savingModel}
                className="min-h-[44px] shrink-0"
              >
                <Save className="h-4 w-4" />
                {savingModel ? "Đang lưu..." : "Lưu Model"}
              </Button>
            </div>
          </div>

          {/* Offline PDF Cache & Reset Trial */}
          <div className="space-y-4 rounded-xl border border-border bg-background/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
                  <HardDrive className="h-4 w-4 text-primary" />
                  Tài liệu lưu sẵn khi mất mạng
                </p>
                <p className="text-[13px] text-muted-foreground">
                  Tự dọn tệp cũ nhất nếu vượt quá 300 MB.
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={loadCacheStats}
                disabled={cacheState.loading}
                aria-label="Làm mới dung lượng tài liệu lưu sẵn"
              >
                <RefreshCw className={cn("h-4 w-4", cacheState.loading && "animate-spin")} />
              </Button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-[13px]">
                <span className="text-muted-foreground">
                  Đang lưu:{" "}
                  <strong className="font-mono text-foreground tabular-nums">
                    {cacheState.loading ? "Đang tính..." : formatBytes(cacheState.totalBytes)}
                  </strong>{" "}
                  ({cacheState.fileCount} tệp)
                </span>
                <span className="font-mono text-muted-foreground tabular-nums">
                  {formatBytes(cacheState.limitBytes)}
                </span>
              </div>
              <Progress value={cacheUsagePct} />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="outline"
                onClick={handleClearPdfCache}
                disabled={clearingCache}
                className="min-h-[44px]"
              >
                <Trash2 className="h-4 w-4" />
                {clearingCache ? "Đang dọn..." : "Dọn tài liệu lưu sẵn trên máy này"}
              </Button>

              {isDemoMode && (
                <Button
                  variant="secondary"
                  onClick={handleResetDemo}
                  disabled={resettingDemo}
                  className="min-h-[44px]"
                >
                  <RotateCcw className={cn("h-4 w-4", resettingDemo && "animate-spin")} />
                  Đặt lại dữ liệu dùng thử
                </Button>
              )}
            </div>
          </div>
        </div>
      </details>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-8 w-56 animate-pulse rounded-xl bg-muted" />
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="h-48 animate-pulse rounded-2xl bg-muted" />
            <div className="h-48 animate-pulse rounded-2xl bg-muted" />
          </div>
        </div>
      }
    >
      <SettingsPageInner />
    </Suspense>
  );
}
