import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import Link from "next/link";
import { StoreProvider } from "@/lib/store";
import { Header } from "@/components/header";
import { PwaRegister } from "@/components/pwa-register";
import { CloudErrorBanner, ImportPrompt } from "@/components/cloud-ui";
import { SplashLogo } from "@/components/splash-logo";
import { UpdateCheck } from "@/components/update-check";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Wicketline — Live Cricket Scoring & Tournaments",
  description: "Ball-by-ball live scoring, tournament management, points table and knockout bracket for long pitch and short pitch cricket.",
  applicationName: "Wicketline",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Wicketline", statusBarStyle: "black-translucent" },
  icons: { icon: "/icons/192", apple: "/icons/180" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#5b1220",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Critical splash CSS: splash is first paint, no homepage flash.
            Head script hides it pre-paint on repeat views in a session. */}
        <style dangerouslySetInnerHTML={{ __html:
          `.wl-splash{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;background:#5b1220}` +
          `html.wl-splash-done .wl-splash{display:none}` +
          `@keyframes wl-splash-failsafe{to{opacity:0;visibility:hidden}}` +
          `.wl-splash{animation:wl-splash-failsafe .4s ease 3s forwards}` }} />
        <script dangerouslySetInnerHTML={{ __html:
          `try{if(sessionStorage.getItem('wicketline:splash'))document.documentElement.classList.add('wl-splash-done')}catch(e){}` }} />
      </head>
      <body className={`${inter.variable} flex h-dvh flex-col overflow-hidden antialiased`}>
        <script dangerouslySetInnerHTML={{ __html:
          `try{if(localStorage.getItem('wicketline:theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}` }} />
        <SplashLogo />
        <UpdateCheck />
        <noscript><style>{`.wl-splash{display:none}`}</style></noscript>
        <PwaRegister />
        <StoreProvider>
          <Header />
          <CloudErrorBanner />
          <ImportPrompt />
          <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
          <footer className="hidden shrink-0 border-t border-line py-2 md:block [@media(max-height:700px)]:hidden">
            <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 text-[13px] text-muted">
              <p><span className="font-bold text-ink">Wicketline</span> · Live scoring and tournament management for long pitch and short pitch cricket.</p>
              <nav className="flex flex-wrap gap-4 font-semibold">
                <Link href="/create?tab=team" className="hover:text-brand">Teams</Link>
                <Link href="/create?tab=player" className="hover:text-brand">Players</Link>
                <Link href="/rules" className="hover:text-brand">Rules</Link>
                <Link href="/tournaments" className="hover:text-brand">Tournaments</Link>
                <Link href="/create" className="hover:text-brand">Start new</Link>
              </nav>
            </div>
          </footer>
        </StoreProvider>
      </body>
    </html>
  );
}
