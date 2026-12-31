import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Nunito, Nunito_Sans } from "next/font/google";
import { Providers } from "@/components/providers";
import { cn } from "@/lib/utils";
import "./globals.css";
import "@excalidraw/excalidraw/index.css";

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
    { media: "(prefers-color-scheme: light)", color: "#D95E8B" },
    { media: "(prefers-color-scheme: dark)", color: "#141519" },
  ],
};

export const metadata: Metadata = {
  title: {
    default: "THA - Thietbi Hotro diemA",
    template: "%s | THA",
  },
  description:
    "THA (Terminal · Helping · Apparatus) — Thiết bị hỗ trợ điểm A.",
  applicationName: "THA",
  icons: {
    icon: [
      { url: "/icons/favicon.ico?v=2", sizes: "any" },
      { url: "/icons/favicon-16x16.png?v=2", sizes: "16x16", type: "image/png" },
      { url: "/icons/favicon-32x32.png?v=2", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png?v=2", sizes: "180x180", type: "image/png" },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "THA",
  },
};

import { getDefaultSeasonalThemeByDate } from "@/lib/seasonal-theme";

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('studyos-theme')||'system';var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var st=localStorage.getItem('tha_seasonal_theme');var sr=localStorage.getItem('tha_seasonal_theme_rollout');var vn=new Date(Date.now()+7*3600000);var y=vn.getUTCFullYear();var m=vn.getUTCMonth()+1;var dy=vn.getUTCDate();var def=(m===12&&dy>=10&&dy<=26)?'noel':((m===12&&dy>=27)||m===1||m===2)?'tet':'default';var rk=def==='tet'?((m===12?y+1:y)+'-tet'):(y+'-'+def);var s=def;if(sr===rk&&(st==='default'||st==='noel'||st==='tet')){s=st;}else{localStorage.setItem('tha_seasonal_theme',def);localStorage.setItem('tha_seasonal_theme_rollout',rk);}var r=document.documentElement;r.classList.toggle('dark',d);r.classList.toggle('light',!d);r.dataset.seasonalTheme=s;var mc=document.querySelector('meta[name="color-scheme"]');if(mc){mc.setAttribute('content',d?'dark':'light');}var tc=document.querySelector('meta[name="theme-color"]');if(tc){tc.setAttribute('content',s==='tet'?(d?'#191112':'#c41e2e'):s==='noel'?(d?'#0f1915':'#b91c3c'):(d?'#141519':'#D95E8B'));}var rm=localStorage.getItem('tha_reduce_motion')||'auto';var sysRm=window.matchMedia('(prefers-reduced-motion: reduce)').matches;r.dataset.reduceMotion=(rm==='on'||(rm==='auto'&&sysRm))?'true':'false';}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      data-seasonal-theme={getDefaultSeasonalThemeByDate()}
      suppressHydrationWarning
      className={cn(
        nunito.variable,
        nunitoSans.variable,
        jetbrainsMono.variable
      )}
    >
      <head>
        <meta name="color-scheme" content="light dark" />
        <meta name="theme-color" content="#b91c3c" />
        <link rel="icon" href="/icons/favicon.ico?v=2" sizes="any" />
        <link rel="icon" href="/icons/favicon-32x32.png?v=2" sizes="32x32" type="image/png" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png?v=2" sizes="180x180" />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-background text-foreground antialiased selection:bg-primary/20 selection:text-foreground">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
