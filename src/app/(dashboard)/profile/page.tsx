"use client";

import React, { Suspense, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  Save,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { resolveClientRepository } from "@/lib/data/repository";
import { playSfx } from "@/lib/sfx";
import {
  createSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const AVATAR_EMOJI_PRESETS = [
  "🩺",
  "🎓",
  "👩‍⚕️",
  "👨‍⚕️",
  "🌸",
  "📚",
  "✨",
  "🔬",
] as const;

function ProfilePageInner() {
  const formId = useId();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const displayNameRef = useRef<HTMLInputElement | null>(null);

  const isSetup = searchParams.get("setup") === "1";
  const fromGoogle = searchParams.get("from") === "google";

  const [avatarEmoji, setAvatarEmoji] = useState("🩺");
  const [displayName, setDisplayName] = useState("");
  const [studentId, setStudentId] = useState("");
  const [school, setSchool] = useState("");
  const [major, setMajor] = useState("");
  const [academicYear, setAcademicYear] = useState("");
  const [bio, setBio] = useState("");

  const [initialized, setInitialized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameTouched, setNameTouched] = useState(false);

  // App password state (linked to Google / Supabase user)
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const { data: profileData, isLoading } = useQuery({
    queryKey: ["user-profile-data"],
    queryFn: async () => {
      const repo = await resolveClientRepository();
      const [settings, sessionUser] = await Promise.all([
        repo.getUserSettings(),
        repo.getCurrentSessionUser(),
      ]);
      return { settings, sessionUser, repoMode: repo.mode };
    },
  });

  useEffect(() => {
    if (!profileData || initialized) return;
    const { settings, sessionUser } = profileData;
    setAvatarEmoji(settings?.avatar_emoji?.trim() || "🩺");
    setDisplayName(settings?.display_name ?? sessionUser?.displayName ?? "");
    setStudentId(settings?.student_id ?? "");
    setSchool(settings?.school ?? "");
    setMajor(settings?.major ?? "");
    setAcademicYear(settings?.academic_year ?? "");
    setBio(settings?.bio ?? "");
    setInitialized(true);
  }, [profileData, initialized]);

  const validateDisplayName = (val: string): string | null => {
    if (!val.trim()) return "Vui lòng nhập họ và tên của bạn.";
    if (val.trim().length < 2) return "Họ và tên cần ít nhất 2 ký tự.";
    return null;
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const err = validateDisplayName(displayName);
    if (err) {
      setNameTouched(true);
      setNameError(err);
      displayNameRef.current?.focus();
      return;
    }

    setSaving(true);
    setNameError(null);
    try {
      const repo = await resolveClientRepository();
      await repo.updateUserSettings({
        avatar_emoji: avatarEmoji.trim() || "🩺",
        display_name: displayName.trim(),
        student_id: studentId.trim() || null,
        school: school.trim() || null,
        major: major.trim() || null,
        academic_year: academicYear.trim() || null,
        bio: bio.trim() || null,
        profile_completed: true,
      });

      queryClient.invalidateQueries({ queryKey: ["user-profile-data"] });
      queryClient.invalidateQueries({ queryKey: ["user-settings-profile"] });
      queryClient.invalidateQueries({ queryKey: ["session-user"] });

      if (isSetup) {
        playSfx("success");
        toast.success("Đã hoàn tất hồ sơ! Chào mừng bạn đến với THA.");
        router.push("/");
        router.refresh();
      } else {
        playSfx("success");
        toast.success("Đã lưu hồ sơ cá nhân.");
      }
    } catch (submitErr) {
      toast.error(
        submitErr instanceof Error
          ? submitErr.message
          : "Không thể lưu hồ sơ cá nhân lúc này."
      );
    } finally {
      setSaving(false);
    }
  };

  const email = profileData?.sessionUser?.email ?? null;
  const isCloudAccountReady =
    isSupabaseConfigured() && profileData?.repoMode !== "demo";

  const handleSavePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPasswordError(null);

    if (!isCloudAccountReady) {
      setPasswordError("Cần kết nối Supabase để đặt mật khẩu tài khoản thật.");
      return;
    }

    if (newPassword.length < 6) {
      setPasswordError("Mật khẩu mới cần tối thiểu 6 ký tự.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("Hai lần nhập mật khẩu chưa khớp.");
      return;
    }

    setSavingPassword(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        setPasswordError(error.message || "Không thể lưu mật khẩu lúc này.");
        return;
      }

      setNewPassword("");
      setConfirmPassword("");
      playSfx("success");
      toast.success(
        "Đã lưu mật khẩu. Lần sau bạn có thể đăng nhập bằng email Google + mật khẩu này."
      );
    } catch {
      setPasswordError("Có lỗi kết nối máy chủ xác thực. Vui lòng thử lại.");
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!isSetup ? (
          <Link
            href="/settings"
            className="hidden min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:inline-flex"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại Cài đặt
          </Link>
        ) : (
          <span />
        )}

        {email && (
          <Badge variant="secondary" className="font-mono text-xs">
            {email}
          </Badge>
        )}
      </div>

      {isSetup && (
        <section
          role="status"
          className="rounded-2xl border border-primary/35 bg-gradient-to-br from-primary/10 via-card to-card p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <Sparkles className="h-5 w-5" />
            </span>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-heading text-base font-bold text-foreground sm:text-lg">
                  Chào mừng bạn! Hãy hoàn tất thông tin cá nhân để bắt đầu với THA
                </h2>
                {fromGoogle && (
                  <Badge variant="success" className="gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Đã kết nối Google
                  </Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                Điền nhanh thông tin sinh viên để cá nhân hóa góc học tập của bạn. Bạn luôn có thể
                chỉnh sửa lại trong phần Cài đặt.
              </p>
            </div>
          </div>
        </section>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl sm:text-2xl">
            <UserCheck className="h-5 w-5 text-primary" />
            Hồ sơ cá nhân
          </CardTitle>
          <CardDescription>
            Thông tin sinh viên hiển thị trên trang chủ và đồng bộ cùng tài khoản của bạn.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {isLoading && !initialized ? (
            <div className="space-y-4">
              <Skeleton className="h-20 w-full rounded-2xl" />
              <Skeleton className="h-12 w-full rounded-xl" />
              <Skeleton className="h-12 w-full rounded-xl" />
              <Skeleton className="h-24 w-full rounded-xl" />
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              {/* Live Preview Header */}
              <div className="flex items-center gap-4 rounded-2xl border border-border bg-muted/30 p-4">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-border bg-card text-3xl shadow-sm">
                  {avatarEmoji || "🩺"}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-heading text-lg font-bold text-foreground">
                    {displayName.trim() || "Tên sinh viên"}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {[
                      studentId.trim() ? `MSSV: ${studentId.trim()}` : null,
                      major.trim() || null,
                      school.trim() || null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Sinh viên THA"}
                  </p>
                </div>
              </div>

              {/* Avatar Emoji Picker */}
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium text-foreground">
                  Biểu tượng đại diện
                </legend>
                <div className="flex flex-wrap items-center gap-2">
                  {AVATAR_EMOJI_PRESETS.map((preset) => {
                    const selected = avatarEmoji === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAvatarEmoji(preset)}
                        aria-label={`Chọn biểu tượng đại diện ${preset}`}
                        aria-pressed={selected}
                        className={cn(
                          "inline-flex h-12 w-12 items-center justify-center rounded-xl border text-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          selected
                            ? "border-primary bg-primary/10 shadow-sm"
                            : "border-border bg-card hover:bg-muted/70"
                        )}
                      >
                        {preset}
                      </button>
                    );
                  })}
                  <Input
                    aria-label="Hoặc nhập biểu tượng khác"
                    name="avatar_emoji_custom"
                    value={avatarEmoji}
                    onChange={(e) => setAvatarEmoji(e.target.value)}
                    className="h-12 w-20 text-center text-xl"
                    maxLength={4}
                  />
                </div>
              </fieldset>

              {/* Name + Student ID */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor={`${formId}-display-name`}
                    className="block text-sm font-medium text-foreground"
                  >
                    Họ và tên <span aria-hidden="true" className="text-destructive">*</span>
                  </label>
                  <Input
                    ref={displayNameRef}
                    id={`${formId}-display-name`}
                    name="display_name"
                    type="text"
                    autoComplete="name"
                    required
                    value={displayName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDisplayName(val);
                      if (nameError) {
                        setNameError(validateDisplayName(val));
                      }
                    }}
                    onBlur={() => {
                      setNameTouched(true);
                      setNameError(validateDisplayName(displayName));
                    }}
                    aria-invalid={nameTouched && Boolean(nameError) ? "true" : undefined}
                    aria-describedby={nameError ? `${formId}-name-error` : undefined}
                    placeholder="VD: Nguyễn Minh Anh"
                  />
                  {nameTouched && nameError && (
                    <p
                      id={`${formId}-name-error`}
                      role="alert"
                      className="text-xs font-medium text-destructive"
                    >
                      {nameError}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor={`${formId}-student-id`}
                    className="block text-sm font-medium text-foreground"
                  >
                    Mã sinh viên
                  </label>
                  <Input
                    id={`${formId}-student-id`}
                    name="student_id"
                    type="text"
                    autoCorrect="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    placeholder="VD: 2451010099"
                    className="font-mono"
                  />
                </div>
              </div>

              {/* School + Major + Academic Year */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-1">
                  <label
                    htmlFor={`${formId}-school`}
                    className="block text-sm font-medium text-foreground"
                  >
                    Trường
                  </label>
                  <Input
                    id={`${formId}-school`}
                    name="school"
                    type="text"
                    autoComplete="organization"
                    value={school}
                    onChange={(e) => setSchool(e.target.value)}
                    placeholder="VD: ĐH Y Dược TP.HCM"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-1">
                  <label
                    htmlFor={`${formId}-major`}
                    className="block text-sm font-medium text-foreground"
                  >
                    Chuyên ngành
                  </label>
                  <Input
                    id={`${formId}-major`}
                    name="major"
                    type="text"
                    value={major}
                    onChange={(e) => setMajor(e.target.value)}
                    placeholder="VD: Điều dưỡng đa khoa"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-1">
                  <label
                    htmlFor={`${formId}-academic-year`}
                    className="block text-sm font-medium text-foreground"
                  >
                    Niên khóa
                  </label>
                  <Input
                    id={`${formId}-academic-year`}
                    name="academic_year"
                    type="text"
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    placeholder="VD: 2024–2028"
                    className="font-mono"
                  />
                </div>
              </div>

              {/* Bio / Study Goal */}
              <div className="space-y-1.5">
                <label
                  htmlFor={`${formId}-bio`}
                  className="block text-sm font-medium text-foreground"
                >
                  Mục tiêu học tập
                </label>
                <Textarea
                  id={`${formId}-bio`}
                  name="bio"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  rows={3}
                  placeholder="VD: Nắm chắc kiến thức giải phẫu & quy trình chăm sóc người bệnh, đạt học bổng kỳ này..."
                  className="min-h-[88px]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
                {!isSetup && (
                  <Link href="/settings">
                    <Button type="button" variant="outline" className="min-h-[44px]">
                      Hủy
                    </Button>
                  </Link>
                )}
                <Button type="submit" disabled={saving} className="min-h-[48px] px-6">
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Đang lưu...
                    </>
                  ) : isSetup ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      Hoàn tất
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      Lưu hồ sơ cá nhân
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {/* App Login Password Card (Google account + password fallback, no OTP) */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg sm:text-xl">
                <KeyRound className="h-5 w-5 text-primary" />
                Mật khẩu đăng nhập
              </CardTitle>
              <CardDescription>
                {isSetup
                  ? "Tuỳ chọn (có thể bỏ qua): đặt thêm mật khẩu để lần sau đăng nhập nhanh bằng email Google + mật khẩu này."
                  : "Đặt hoặc đổi mật khẩu app cho tài khoản Google của bạn. Nếu quên mật khẩu, chỉ cần đăng nhập lại bằng Google rồi đặt mật khẩu mới (không cần OTP)."}
              </CardDescription>
            </div>
            {email && (
              <Badge variant="outline" className="font-mono text-xs">
                {email}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {!isCloudAccountReady && (
            <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200">
              Cần kết nối Supabase (đăng nhập tài khoản thật) để đặt mật khẩu. Hiện tại đang ở chế độ dùng thử trên máy.
            </p>
          )}

          {passwordError && (
            <p
              role="alert"
              className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300"
            >
              {passwordError}
            </p>
          )}

          <form onSubmit={handleSavePassword} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor={`${formId}-new-password`}
                  className="block text-sm font-medium text-foreground"
                >
                  Mật khẩu mới (tối thiểu 6 ký tự)
                </label>
                <Input
                  id={`${formId}-new-password`}
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (passwordError) setPasswordError(null);
                  }}
                  placeholder="••••••••"
                  disabled={!isCloudAccountReady || savingPassword}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor={`${formId}-confirm-password`}
                  className="block text-sm font-medium text-foreground"
                >
                  Nhập lại mật khẩu
                </label>
                <Input
                  id={`${formId}-confirm-password`}
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (passwordError) setPasswordError(null);
                  }}
                  placeholder="••••••••"
                  disabled={!isCloudAccountReady || savingPassword}
                />
              </div>
            </div>

            <div className="flex items-center justify-end">
              <Button
                type="submit"
                variant="secondary"
                disabled={!isCloudAccountReady || savingPassword}
                className="min-h-[44px]"
              >
                {savingPassword ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Đang lưu mật khẩu...
                  </>
                ) : (
                  <>
                    <KeyRound className="h-4 w-4" />
                    Lưu mật khẩu đăng nhập
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl space-y-4">
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-96 w-full rounded-2xl" />
        </div>
      }
    >
      <ProfilePageInner />
    </Suspense>
  );
}
