"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CircleUserRound, Home, Menu, Moon, PlusCircle, Settings, Sun, Trophy, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { AuthForm } from "./cloud-ui";
import { SettingsModal } from "./settings-modal";
import { LogoMark } from "./logo";

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark size={36} />
      <span className="text-[19px] font-extrabold tracking-tight text-[#fffaf0]">Wicket<span className="text-[#d4af5f]">line</span></span>
    </span>
  );
}

const NAV = [
  { href: "/", label: "Home", icon: Home },
  { href: "/tournaments", label: "Tournaments", icon: Trophy },
  { href: "/create", label: "New match", icon: PlusCircle },
];

const MORE_LINKS = [
  { href: "/create?tab=team", label: "Teams" },
  { href: "/create?tab=player", label: "Players" },
  { href: "/rules", label: "Rules" },
];

export function Header() {
  const pathname = usePathname();
  const { user } = useStore();
  const [dark, setDark] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    if (!loginOpen && !moreOpen && !settingsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setLoginOpen(false); setMoreOpen(false); setSettingsOpen(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [loginOpen, moreOpen, settingsOpen]);
  useEffect(() => { setDark(document.documentElement.classList.contains("dark")); }, []);
  const toggleTheme = () => {
    const next = !dark; setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try { localStorage.setItem("wicketline:theme", next ? "dark" : "light"); } catch { /* noop */ }
  };

  return (
    <>
      <header className="z-40 shrink-0 bg-[#5b1220] shadow-[0_2px_12px_rgba(91,18,32,0.35)] dark:bg-[#3d0c16]"
        style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4">
          <Link href="/" aria-label="Wicketline home"><Logo /></Link>
          <nav className="ml-6 hidden items-center gap-1 md:flex">
            {NAV.map(({ href, label }) => (
              <Link key={href} href={href}
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${pathname === href ? "bg-white/10 text-[#d4af5f]" : "text-[#f3e9d7]/75 hover:text-[#fffaf0]"}`}>
                {label}
              </Link>
            ))}
            <span className="relative">
              <button type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}
                className="rounded-lg px-3 py-2 text-sm font-semibold text-[#f3e9d7]/75 transition hover:text-[#fffaf0]">
                More
              </button>
              {moreOpen && (
                <span className="absolute left-0 top-full z-50 mt-1 block w-48 overflow-hidden rounded-2xl border border-line bg-surface py-1.5 shadow-xl">
                  {MORE_LINKS.map(({ href, label }) => (
                    <Link key={href} href={href} onClick={() => setMoreOpen(false)}
                      className="block px-4 py-2.5 text-sm font-bold text-ink transition hover:bg-surface2">
                      {label}
                    </Link>
                  ))}
                  <button type="button" onClick={() => { setMoreOpen(false); setSettingsOpen(true); }}
                    className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm font-bold text-ink transition hover:bg-surface2">
                    <Settings size={16} /> Settings
                  </button>
                </span>
              )}
            </span>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <button onClick={() => setSettingsOpen(true)} aria-label="Settings"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#f3e9d7]/30 text-[#fffaf0] transition hover:bg-white/10">
              <Settings size={18} />
            </button>
            <button onClick={() => setLoginOpen(true)} aria-label="Login"
              className="flex min-h-10 items-center gap-1.5 rounded-xl border border-[#f3e9d7]/30 px-2.5 text-sm font-bold text-[#fffaf0] transition hover:bg-white/10 sm:px-3">
              <CircleUserRound size={18} /> <span className="hidden max-w-28 truncate sm:inline">{user ? user.name : "Login"}</span>
            </button>
            <button onClick={toggleTheme} aria-label="Dark / light mode"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#f3e9d7]/30 text-[#fffaf0] transition hover:bg-white/10">
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile bottom nav — one-thumb reachable */}
      {moreOpen && (
        <div className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-x-3 bottom-20 overflow-hidden rounded-2xl border border-line bg-surface py-2 shadow-xl"
            onClick={(e) => e.stopPropagation()}>
            {MORE_LINKS.map(({ href, label }) => (
              <Link key={href} href={href} onClick={() => setMoreOpen(false)}
                className="flex min-h-12 items-center px-5 text-[15px] font-extrabold text-ink transition hover:bg-surface2">
                {label}
              </Link>
            ))}
            <button type="button" onClick={() => { setMoreOpen(false); setSettingsOpen(true); }}
              className="flex min-h-12 w-full items-center gap-2 px-5 text-left text-[15px] font-extrabold text-ink transition hover:bg-surface2">
              <Settings size={18} /> Settings
            </button>
          </div>
        </div>
      )}
      <nav className="z-40 order-last shrink-0 bg-[#5b1220] shadow-[0_-2px_12px_rgba(91,18,32,0.35)] dark:bg-[#3d0c16] md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="grid grid-cols-4">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${pathname === href ? "text-[#d4af5f]" : "text-[#f3e9d7]/70"}`}>
              <Icon size={21} />{label}
            </Link>
          ))}
          <button type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${moreOpen ? "text-[#d4af5f]" : "text-[#f3e9d7]/70"}`}>
            <Menu size={21} />More
          </button>
        </div>
      </nav>

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <AnimatePresence>
        {loginOpen && (
          <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            onClick={() => setLoginOpen(false)}>
            <motion.div role="dialog" aria-label="About login"
              initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0, transition: { duration: 0.12 } }}
              transition={{ type: "spring", stiffness: 320, damping: 30 }}
              className="max-h-[calc(100dvh-1rem)] w-full max-w-md overflow-y-auto rounded-t-2xl bg-surface p-5 sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl"
              onClick={(e) => e.stopPropagation()}>
              <div className="mb-1 flex items-start justify-between">
                <h2 className="text-xl font-extrabold">{user ? "Your account" : "Supervisor login"}</h2>
                <button onClick={() => setLoginOpen(false)} aria-label="Close"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-surface2"><X size={18} /></button>
              </div>
              <AuthForm onDone={() => setLoginOpen(false)} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
