"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  BookOpenCheck,
  HelpCircle,
  KeyRound,
  Loader2,
  Moon,
  Sparkles,
  Sun,
} from "lucide-react";
import { toast } from "sonner";
import { useTheme } from "@/components/providers";
import { NoelSantaHat, NoelSnowCap } from "@/components/shared/NoelDecorations";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { clearLastWorkspace } from "@/lib/last-workspace";
import {
  createSupabaseBrowserClient,
  isSupabaseConfigured,
  setDemoCookieClient,
} from "@/lib/supabase/client";

function sanitizeNextPath(rawNext: string | null): string {
  if (!rawNext) return "/";
  if (rawNext.startsWith("/") && !rawNext.startsWith("//")) {
    return rawNext;
  }
  return "/";
}

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { resolvedTheme, toggleTheme } = useTheme();

  const [supabaseReady, setSupabaseReady] = useState(false);
  const [authTab, setAuthTab] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loadingAction, setLoadingAction] = useState<"signin" | "signup" | "google" | "demo" | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);

  useEffect(() => {
    setSupabaseReady(isSupabaseConfigured());
  }, []);

  useEffect(() => {
    if (searchParams.get("error") === "oauth_failed") {
      setErrorMsg(
        "Đăng nhập Google không hoàn tất hoặc liên kết đã hết hạn. Vui lòng thử lại."
      );
    }
  }, [searchParams]);

  const nextPath = sanitizeNextPath(searchParams.get("next"));

  const handleDemoLogin = () => {
    setLoadingAction("demo");
    setErrorMsg(null);
    try {
      setDemoCookieClient(true);
      if (typeof window !== "undefined") {
        window.localStorage.setItem("studyos_demo", "1");
      }
      queryClient.clear();
      clearLastWorkspace();
      toast.success("Đã bật Demo Mode với dữ liệu mẫu đại học Việt Nam.");
      router.push(nextPath);
      router.refresh();
    } catch {
      setErrorMsg("Không thể kích hoạt Demo Mode trên trình duyệt này.");
      setLoadingAction(null);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!supabaseReady) {
      setErrorMsg("Supabase chưa được cấu hình. Hãy dùng Demo Mode hoặc điền biến môi trường.");
      return;
    }

    if (!email.trim() || !password) {
      setErrorMsg("Vui lòng nhập đầy đủ email và mật khẩu.");
      return;
    }

    setLoadingAction("signin");
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        const lower = (error.message || "").toLowerCase();
        if (lower.includes("invalid login credentials")) {
          setErrorMsg(
            "Email hoặc mật khẩu chưa đúng, hoặc tài khoản chưa đặt mật khẩu app. Hãy đăng nhập bằng Google lần đầu rồi đặt mật khẩu trong Hồ sơ."
          );
        } else {
          setErrorMsg(error.message || "Đăng nhập thất bại. Vui lòng kiểm tra lại thông tin.");
        }
        return;
      }

      setDemoCookieClient(false);
      if (typeof window !== "undefined") {
        window.localStorage.removeItem("studyos_demo");
      }
      queryClient.clear();
      clearLastWorkspace();
      toast.success("Đăng nhập thành công!");
      router.push(nextPath);
      router.refresh();
    } catch {
      setErrorMsg("Có lỗi kết nối máy chủ xác thực. Vui lòng thử lại.");
    } finally {
      setLoadingAction(null);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!supabaseReady) {
      setErrorMsg("Supabase chưa được cấu hình. Hãy dùng Demo Mode hoặc điền biến môi trường.");
      return;
    }

    if (!email.trim() || password.length < 6) {
      setErrorMsg("Vui lòng nhập email hợp lệ và mật khẩu tối thiểu 6 ký tự.");
      return;
    }

    setLoadingAction("signup");
    try {
      const supabase = createSupabaseBrowserClient();
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            display_name: fullName.trim() || undefined,
          },
          emailRedirectTo: origin ? `${origin}/profile?setup=1` : undefined,
        },
      });

      if (error) {
        setErrorMsg(error.message || "Không thể đăng ký tài khoản.");
        return;
      }

      if (data.session) {
        setDemoCookieClient(false);
        queryClient.clear();
        clearLastWorkspace();
        toast.success("Đăng ký thành công! Hãy hoàn tất hồ sơ cá nhân.");
        router.push("/profile?setup=1");
        router.refresh();
      } else {
        setInfoMsg(
          "Đã gửi email xác nhận tài khoản. Vui lòng kiểm tra hộp thư để kích hoạt trước khi đăng nhập."
        );
        toast.success("Đã tạo tài khoản. Vui lòng kiểm tra email xác thực.");
      }
    } catch {
      setErrorMsg("Có lỗi kết nối máy chủ xác thực. Vui lòng thử lại.");
    } finally {
      setLoadingAction(null);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);

    if (!supabaseReady) {
      setErrorMsg("Cần cấu hình Supabase trước khi đăng nhập bằng Google OAuth.");
      return;
    }

    setLoadingAction("google");
    try {
      const supabase = createSupabaseBrowserClient();
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${origin}/auth/callback?next=${encodeURIComponent("/profile?setup=1&from=google")}`,
        },
      });
      if (error) {
        setErrorMsg(error.message || "Không thể khởi tạo Google OAuth.");
        setLoadingAction(null);
      }
    } catch {
      setErrorMsg("Không thể kết nối Google OAuth lúc này.");
      setLoadingAction(null);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col justify-between bg-background px-4 py-6 sm:px-6 lg:px-8">
      {/* Top Bar */}
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="relative shrink-0">
            <img
              src="/icons/icon-192.png"
              alt="Logo THA"
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-xl object-cover shadow-sm"
            />
            <NoelSantaHat className="absolute -left-2 -top-3.5 h-7 w-8 -rotate-[18deg]" />
          </span>
          <div>
            <p className="font-heading text-lg font-extrabold tracking-tight text-foreground">
              THA
            </p>
            <p className="text-xs text-muted-foreground">Thietbi Hotro diemA</p>
          </div>
        </div>

        <Button
          variant="outline"
          size="icon"
          onClick={toggleTheme}
          aria-label={
            resolvedTheme === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"
          }
        >
          {resolvedTheme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </Button>
      </div>

      {/* Main Content */}
      <div className="mx-auto my-6 grid w-full max-w-5xl grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-10">
        {/* Left Intro & Instant Demo Bento Panel */}
        <div className="space-y-5 lg:col-span-6">
          <Badge variant="default" className="px-3.5 py-1.5 text-[14px]">
            <BookOpenCheck className="h-4 w-4" />
            THA · T – Terminal · H – Helping · A – Apparatus
          </Badge>

          <div className="space-y-2.5">
            <h1 className="font-heading text-[28px] font-extrabold tracking-tight text-foreground sm:text-[36px]">
              Học sâu, ghi chú dễ dàng và ôn thi không xao nhãng
            </h1>
            <p className="text-[15px] leading-relaxed text-muted-foreground sm:text-[16px]">
              Theo dõi lịch học, đọc giáo trình kể cả khi mất mạng, ghi chú trực tiếp và tự động
              nhắc ôn bài trước kỳ thi.
            </p>
          </div>

          {/* Prominent Instant Trial Mode Card */}
          <Card className="border-primary/30 bg-gradient-to-br from-primary/10 via-card to-card">
            <CardContent className="space-y-3 p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="flex items-center gap-1.5 font-heading text-[18px] font-bold text-foreground">
                    <Sparkles className="h-4 w-4 text-primary" />
                    Dùng thử ngay không cần tạo tài khoản
                  </p>
                  <p className="text-[14px] leading-relaxed text-muted-foreground">
                    Có sẵn bộ môn Điều dưỡng mẫu (Giải phẫu học, Sinh lý học, Điều dưỡng cơ bản),
                    lịch đi lâm sàng, tình huống ca bệnh và giáo trình mẫu.
                  </p>
                </div>
              </div>

              <Button
                size="lg"
                onClick={handleDemoLogin}
                disabled={loadingAction !== null}
                className="min-h-[48px] w-full justify-between text-[15px] font-semibold"
              >
                <span className="flex min-w-0 items-center gap-2">
                  {loadingAction === "demo" ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4 shrink-0" />
                  )}
                  <span className="truncate">Dùng thử ngay</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Right Auth Card */}
        <Card className="relative overflow-hidden lg:col-span-6">
          <NoelSnowCap className="absolute inset-x-0 top-0" />
          <CardHeader className="pt-7">
            <CardTitle className="text-[20px]">Đăng nhập tài khoản cá nhân</CardTitle>
            <CardDescription className="text-[15px]">
              Đăng nhập để đồng bộ bài học trên mọi thiết bị và kết nối Google Drive.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {!supabaseReady && (
              <div
                role="status"
                className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 text-[14px] leading-relaxed text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                <div className="space-y-1">
                  <p className="font-semibold">Cần kết nối Supabase để dùng mật khẩu hoặc Google</p>
                  <p>
                    Bạn hãy bấm nút <strong>Bắt đầu dùng thử ngay</strong> bên cạnh để trải nghiệm
                    trọn vẹn toàn bộ ứng dụng mà không cần đăng nhập.
                  </p>
                </div>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {infoMsg && (
              <div
                role="status"
                className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-200"
              >
                {infoMsg}
              </div>
            )}

            {/* Primary Login Action: Google One-Tap */}
            <div className="space-y-2">
              <Button
                type="button"
                variant="default"
                size="lg"
                className="min-h-[48px] w-full text-[15px] font-semibold"
                onClick={handleGoogleLogin}
                disabled={!supabaseReady || loadingAction !== null}
              >
                {loadingAction === "google" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-white shadow-sm">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                  </span>
                )}
                Đăng nhập bằng Google
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Lần đầu đăng nhập bằng Google để tạo hồ sơ và đặt mật khẩu app.
              </p>
            </div>

            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card px-2.5 text-muted-foreground">
                  Hoặc đăng nhập bằng Email
                </span>
              </div>
            </div>

            <Tabs
              value={authTab}
              onValueChange={(v) => {
                setAuthTab(v as "signin" | "signup");
                setErrorMsg(null);
                setInfoMsg(null);
              }}
            >
              <TabsList>
                <TabsTrigger value="signin">Đăng nhập</TabsTrigger>
                <TabsTrigger value="signup">Đăng ký</TabsTrigger>
              </TabsList>

              <TabsContent value="signin">
                <form onSubmit={handleSignIn} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <label htmlFor="signin-email" className="text-xs font-medium text-foreground">
                      Email Google
                    </label>
                    <Input
                      id="signin-email"
                      type="email"
                      autoComplete="email"
                      placeholder="tenban@gmail.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={!supabaseReady || loadingAction !== null}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="signin-password"
                        className="text-xs font-medium text-foreground"
                      >
                        Mật khẩu app
                      </label>
                      <button
                        type="button"
                        onClick={() => setForgotOpen((prev) => !prev)}
                        aria-expanded={forgotOpen}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-1.5 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <HelpCircle className="h-3.5 w-3.5" />
                        Quên mật khẩu?
                      </button>
                    </div>
                    <Input
                      id="signin-password"
                      type="password"
                      autoComplete="current-password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={!supabaseReady || loadingAction !== null}
                    />
                  </div>

                  {forgotOpen && (
                    <div
                      role="region"
                      aria-label="Hướng dẫn lấy lại mật khẩu không cần OTP"
                      className="space-y-2.5 rounded-xl border border-primary/25 bg-accent/50 p-3 text-xs leading-relaxed text-foreground"
                    >
                      <p className="flex items-start gap-2">
                        <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        <span>
                          <strong>Không cần mã OTP:</strong> bấm{" "}
                          <strong>Đăng nhập bằng Google</strong> bằng đúng email đó, sau đó vào{" "}
                          <strong>Hồ sơ cá nhân</strong> → đặt lại mật khẩu mới.
                        </span>
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-[40px] w-full"
                        onClick={handleGoogleLogin}
                        disabled={!supabaseReady || loadingAction !== null}
                      >
                        Đăng nhập bằng Google để đặt lại mật khẩu
                      </Button>
                    </div>
                  )}

                  <Button
                    type="submit"
                    variant="secondary"
                    className="w-full"
                    disabled={!supabaseReady || loadingAction !== null}
                  >
                    {loadingAction === "signin" && <Loader2 className="h-4 w-4 animate-spin" />}
                    Đăng nhập
                  </Button>
                </form>
              </TabsContent>

              <TabsContent value="signup">
                <form onSubmit={handleSignUp} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <label htmlFor="signup-name" className="text-xs font-medium text-foreground">
                      Họ và tên (tuỳ chọn)
                    </label>
                    <Input
                      id="signup-name"
                      type="text"
                      autoComplete="name"
                      placeholder="Nguyễn Thị Thái Hà"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      disabled={!supabaseReady || loadingAction !== null}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="signup-email" className="text-xs font-medium text-foreground">
                      Email Google
                    </label>
                    <Input
                      id="signup-email"
                      type="email"
                      autoComplete="email"
                      placeholder="tenban@gmail.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={!supabaseReady || loadingAction !== null}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-password"
                      className="text-xs font-medium text-foreground"
                    >
                      Mật khẩu app (tối thiểu 6 ký tự)
                    </label>
                    <Input
                      id="signup-password"
                      type="password"
                      autoComplete="new-password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={!supabaseReady || loadingAction !== null}
                    />
                  </div>

                  <Button
                    type="submit"
                    variant="secondary"
                    className="w-full"
                    disabled={!supabaseReady || loadingAction !== null}
                  >
                    {loadingAction === "signup" && <Loader2 className="h-4 w-4 animate-spin" />}
                    Tạo tài khoản THA
                  </Button>
                </form>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>

      {/* Footer */}
      <p className="mx-auto w-full max-w-5xl text-center text-[13px] text-muted-foreground">
        THA - Thietbi Hotro diemA (T · Terminal · H · Helping · A · Apparatus)
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background p-6 text-sm text-muted-foreground">
          Đang tải trang đăng nhập...
        </div>
      }
    >
      <LoginFormInner />
    </Suspense>
  );
}
