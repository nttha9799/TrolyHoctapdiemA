import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Nunito, Nunito_Sans } from "next/font/google";
import { Providers } from "@/components/providers";
import { cn } from "@/lib/utils";
import "./globals.css";

const nunito = Nunito({
  subsets: ["vietnamese", "latin"],
  weight: ["600", "700", "800"],
  variable: "--font-nunito",
  display: "swap",
});

const nunitoSans = Nunito_Sans({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-nunito-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#BE3463" },
    { media: "(prefers-color-scheme: dark)", color: "#141519" },
  ],
};

export const metadata: Metadata = {
  title: {
    default: "THA - Thietbi Hotro diemA",
    template: "%s | THA",
  },
  description:
    "THA (Terminal · Helping · Apparatus) — Thiết bị hỗ trợ điểm A: Thời khóa biểu, Tài liệu PDF, Ghi chú & Bảng viết tay, Cần hỏi lại và Phòng thi thử.",
  applicationName: "THA",
  icons: {
    icon: [
      { url: "/icons/favicon.ico", sizes: "any" },
      { url: "/icons/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/icons/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "THA",
  },
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('studyos-theme')||'system';var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;r.classList.toggle('dark',d);r.classList.toggle('light',!d);var m=document.querySelector('meta[name="color-scheme"]');if(m){m.setAttribute('content',d?'dark':'light');}var rm=localStorage.getItem('tha_reduce_motion')||'auto';var sysRm=window.matchMedia('(prefers-reduced-motion: reduce)').matches;r.dataset.reduceMotion=(rm==='on'||(rm==='auto'&&sysRm))?'true':'false';}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      suppressHydrationWarning
      className={cn(
        nunito.variable,
        nunitoSans.variable,
        jetbrainsMono.variable
      )}
    >
      <head>
        <meta name="color-scheme" content="light dark" />
        <meta name="theme-color" content="#BE3463" />
        <link rel="icon" href="/icons/favicon.ico" sizes="any" />
        <link rel="icon" href="/icons/favicon-32x32.png" sizes="32x32" type="image/png" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" sizes="180x180" />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-background text-foreground antialiased selection:bg-primary/20 selection:text-foreground">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
