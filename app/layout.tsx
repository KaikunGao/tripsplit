import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";
import { UiHost } from "@/components/UiHost";
import "./globals.css";

/*
 * 西文和数字用 Red Hat Display，等宽用同一家族的 Red Hat Mono（都是 SIL OFL，许可见 app/fonts/OFL.txt；字体文件随仓库走，不依赖外网）。
 * 中文仍交给系统字体。unicode-range 只圈住 ASCII 和 ¥，中文标点（“”、—、·）不会被西文字体抢走。
 */
const latin = localFont({ src: "./fonts/red-hat-display-latin.woff2", variable: "--font-latin", weight: "300 900", display: "swap", adjustFontFallback: false, declarations: [{ prop: "unicode-range", value: "U+0020-007E, U+00A5" }] });
const code = localFont({ src: "./fonts/red-hat-mono-latin.woff2", variable: "--font-code", weight: "300 700", display: "swap", adjustFontFallback: false, declarations: [{ prop: "unicode-range", value: "U+0020-007E, U+00A5" }] });

export const metadata: Metadata = {
  title: "TripSplit · 旅游分账助手",
  description: "多人自由行 AA 记账助手：多模态录入、历史账目检索、核账、最少转账结算。",
  applicationName: "TripSplit",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "TripSplit", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e6ecfb" },
    { media: "(prefers-color-scheme: dark)", color: "#070b1a" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

/* 首屏前应用已保存的主题，避免深色用户看到白屏闪一下。 */
const THEME_SCRIPT = `try{var t=localStorage.getItem("tripsplit.theme");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t;}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" className={`${latin.variable} ${code.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-screen">
        {/* 环境光：一盏顶光、一道缓慢移动的柔光、一层很细的颗粒 */}
        <div className="ambient" aria-hidden="true">
          <div className="ambient-rays" />
          <div className="ambient-beam" />
          <div className="ambient-grain" />
        </div>

        <header className="sticky top-0 z-30 px-3 pt-3 sm:px-4">
          <div className="glass mx-auto flex max-w-6xl items-center justify-between rounded-full py-1.5 pl-2 pr-1.5">
            <Link href="/" className="flex items-center gap-2.5 rounded-full pr-3 font-semibold tracking-tight">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-ink-900 text-[15px] font-bold text-surface shadow-[inset_0_1px_0_rgb(255_255_255/0.18)]">T</span>
              TripSplit
              <span className="hidden text-sm font-normal text-ink-400 sm:inline">旅游分账助手</span>
            </Link>
            <nav className="flex items-center gap-0.5 text-sm text-ink-600">
              <Link href="/about" className="rounded-full px-3 py-1.5 transition-colors hover:bg-fill hover:text-ink-900">
                关于
              </Link>
              <ThemeToggle />
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 pb-36 pt-6 md:pb-16 md:pt-9">{children}</main>
        <UiHost />
      </body>
    </html>
  );
}
