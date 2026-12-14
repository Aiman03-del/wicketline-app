"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { AppData } from "./types";
import { guestAdapter, type StorageMode } from "./storage";
import { cloudConfigured, supabase } from "./supabase";
import { cloudLoad, cloudSave } from "./cloud";

export interface CloudUser { id: string; email: string; name: string }

interface Store {
  data: AppData | null;
  mode: StorageMode;
  user: CloudUser | null;
  cloudReady: boolean;
  cloudError: string | null;
  importPrompt: boolean;
  resolveImport: (yes: boolean) => void;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (email: string, password: string) => Promise<string | null>;
  signInGoogle: () => Promise<string | null>;
  signOut: () => Promise<void>;
  reloadCloud: () => Promise<void>;
  update: (fn: (d: AppData) => AppData) => void;
  clearAll: () => void;
  importData: (d: AppData) => void;
}
const Ctx = createContext<Store | null>(null);
const EMPTY: AppData = { teams: [], tournaments: [], matches: [] };
const DEMO_TEAM_IDS = new Set([
  "t-harbor", "t-agrabad", "t-pahartali", "t-halishahar", "t-patenga", "t-khulshi",
]);
export function stripDemoData(d: AppData): AppData {
  const tournaments = d.tournaments.filter((t) => !(t as { demo?: boolean }).demo);
  const matches = d.matches.filter((m) => !(m as { demo?: boolean }).demo);
  const used = new Set<string>();
  tournaments.forEach((t) => t.teamIds.forEach((id) => used.add(id)));
  matches.forEach((m) => { used.add(m.teamAId); used.add(m.teamBId); });
  const teams = d.teams.filter((t) => !DEMO_TEAM_IDS.has(t.id) || used.has(t.id));
  return { teams, tournaments, matches };
}
const hasData = (d: AppData | null) =>
  !!d && (d.teams.length > 0 || d.tournaments.length > 0 || d.matches.length > 0);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<AppData | null>(null);
  const [user, setUser] = useState<CloudUser | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [importPrompt, setImportPrompt] = useState(false);
  const guestData = useRef<AppData>(EMPTY);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mode: StorageMode = user ? "cloud" : "guest";

  const loadGuest = useCallback(async () => {
    const existing = await guestAdapter.load();
    const clean = existing ? stripDemoData(existing) : EMPTY;
    guestData.current = clean;
    setData(clean);
  }, []);

  const loadCloud = useCallback(async (u: CloudUser) => {
    try {
      const cloud = await cloudLoad(u.id);
      setData(stripDemoData(cloud));
      setCloudError(null);
      const decided = localStorage.getItem(`wicketline:import-decided:${u.id}`);
      if (!decided && hasData(guestData.current)) setImportPrompt(true);
    } catch (e) {
      setCloudError(e instanceof Error ? e.message : "Cloud load failed");
      setData(EMPTY);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await loadGuest();
      const sb = supabase();
      if (!sb) return;
      const { data: session } = await sb.auth.getSession();
      const su = session.session?.user;
      if (su) {
        const u = { id: su.id, email: su.email ?? "",
          name: (su.user_metadata?.full_name as string) || su.email?.split("@")[0] || "Supervisor" };
        setUser(u); await loadCloud(u);
      }
      sb.auth.onAuthStateChange((_event, sess) => {
        const nu = sess?.user;
        if (nu) {
          const u = { id: nu.id, email: nu.email ?? "",
            name: (nu.user_metadata?.full_name as string) || nu.email?.split("@")[0] || "Supervisor" };
          setUser((prev) => { if (prev?.id !== u.id) void loadCloud(u); return u; });
        } else {
          setUser(null); setImportPrompt(false); void loadGuest();
        }
      });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist: guest -> localStorage only; cloud -> Supabase (debounced).
  useEffect(() => {
    if (!data) return;
    if (!user) { guestData.current = data; void guestAdapter.save(data); return; }
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      cloudSave(user.id, data).catch((e) =>
        setCloudError(e instanceof Error ? e.message : "Cloud save failed"));
    }, 600);
  }, [data, user]);

  const resolveImport = useCallback((yes: boolean) => {
    setImportPrompt(false);
    if (!user) return;
    try { localStorage.setItem(`wicketline:import-decided:${user.id}`, yes ? "yes" : "no"); } catch {}
    if (yes) {
      setData((d) => {
        const base = d ?? EMPTY; const g = guestData.current;
        const merge = <T extends { id: string }>(a: T[], b: T[]) =>
          [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))];
        return { teams: merge(base.teams, g.teams),
          tournaments: merge(base.tournaments, g.tournaments),
          matches: merge(base.matches, g.matches) };
      });
    }
  }, [user]);

  const auth = async (fn: () => Promise<{ error: { message: string } | null }>) => {
    if (!cloudConfigured) return "Cloud login is not configured yet. Guest mode still works.";
    try { const { error } = await fn(); return error ? error.message : null; }
    catch (e) { return e instanceof Error ? e.message : "Login failed"; }
  };

  const value: Store = {
    data, mode, user, cloudReady: cloudConfigured, cloudError,
    importPrompt, resolveImport,
    signIn: (email, password) => auth(() => supabase()!.auth.signInWithPassword({ email, password })),
    signUp: async (email, password) => {
      const err = await auth(() => supabase()!.auth.signUp({ email, password }));
      return err;
    },
    signInGoogle: () => auth(() => supabase()!.auth.signInWithOAuth({
      provider: "google", options: { redirectTo: window.location.origin } })),
    signOut: async () => { await supabase()?.auth.signOut(); },
    reloadCloud: async () => { if (user) await loadCloud(user); },
    update: useCallback((fn: (d: AppData) => AppData) => {
      setData((d) => (d ? fn(JSON.parse(JSON.stringify(d)) as AppData) : d));
    }, []),
    clearAll: useCallback(() => setData(EMPTY), []),
    importData: useCallback((d: AppData) => setData(stripDemoData(d)), []),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside StoreProvider");
  return s;
}
export const teamById = (d: AppData, id?: string) => d.teams.find((t) => t.id === id);
