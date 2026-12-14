"use client";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Download, Trash2, Upload, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { btnGhost, btnPrimary } from "./ui";
import { LoginModal } from "./cloud-ui";

/** Settings modal, opened from the header gear / More menu. */
export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, user, clearAll, importData } = useStore();
  const [msg, setMsg] = useState<string | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = user ? "wicketline-account-data.json" : "wicketline-data.json";
    a.click();
    URL.revokeObjectURL(a.href);
    setMsg("Backup downloaded.");
  };
  const importJson = (file: File) => {
    file.text().then((text) => {
      try {
        const parsed = JSON.parse(text);
        const missing = ["teams", "tournaments", "matches"]
          .filter((k) => !parsed || !Array.isArray(parsed[k]));
        if (missing.length === 0) {
          importData(parsed); setMsg("Backup imported.");
        } else {
          setMsg(`This file is not Wicketline data — it is missing ${missing.join(", ")}. Import a backup exported from Wicketline.`);
        }
      } catch { setMsg("Could not read the file."); }
    });
  };

  const row = "flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface2/60 px-4 py-3.5";
  return (
    <>
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.12 } }}
          onClick={onClose}>
          <motion.div role="dialog" aria-label="Settings"
            initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0, transition: { duration: 0.12 } }}
            transition={{ type: "spring", stiffness: 320, damping: 30 }}
            className="max-h-[calc(100dvh-1rem)] w-full max-w-md overflow-y-auto rounded-t-2xl bg-surface p-5 sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}>
            <div className="mb-1 flex items-start justify-between">
              <h2 className="text-xl font-extrabold">Settings</h2>
              <button onClick={onClose} aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-surface2"><X size={18} /></button>
            </div>
            <p className="text-sm text-muted">
              {user
                ? <>Logged in as <span className="font-semibold text-ink">{user.email}</span> — your data is saved in the cloud.</>
                : "Log in to save your data in the cloud and share live links."}
            </p>

            {!user && (
              <button onClick={() => setLoginOpen(true)} className={`${btnPrimary} mt-4 w-full`}>
                Log in
              </button>
            )}
            <div className="mt-4 space-y-2.5">
              <div className={row}>
                <div className="min-w-0">
                  <p className="font-bold">Backup export</p>
                  <p className="text-[13px] text-muted">Download a copy of all your data.</p>
                </div>
                <button onClick={exportJson} className={`${btnGhost} shrink-0`}><Download size={16} /> Export</button>
              </div>
              <div className={row}>
                <div className="min-w-0">
                  <p className="font-bold">Backup import</p>
                  <p className="text-[13px] text-muted">Restore data from a backup file.</p>
                </div>
                <label className={`${btnGhost} shrink-0 cursor-pointer`}>
                  <Upload size={16} /> Import
                  <input type="file" accept="application/json" className="hidden"
                    onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
                </label>
              </div>
              <div className={row}>
                <div className="min-w-0">
                  <p className="font-bold">Delete all data</p>
                  <p className="text-[13px] text-muted">
                    {user ? "Deletes everything, including from the cloud." : "Deletes all teams, tournaments and matches."}
                  </p>
                </div>
                <button
                  onClick={() => {
                    if (confirm(user
                      ? "All your account data will be deleted from the cloud too. This cannot be undone. Are you sure?"
                      : "All your data will be deleted. This cannot be undone. Are you sure?")) {
                      clearAll(); setMsg("All data deleted.");
                    }
                  }}
                  className={`${btnGhost} shrink-0 text-live`}>
                  <Trash2 size={16} /> Delete
                </button>
              </div>
            </div>
            {msg && <p className="mt-4 rounded-xl bg-surface2 px-4 py-3 text-sm font-bold">{msg}</p>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
    {loginOpen && !user && (
      <LoginModal title="Log in" onClose={() => setLoginOpen(false)}
        onDone={() => setLoginOpen(false)} />
    )}
    </>
  );
}
