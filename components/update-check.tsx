"use client";
import { useEffect, useState } from "react";

/** In-app update check: compares this build's version with the latest
 *  GitHub Release of wicketline-app and prompts to download the new APK. */
export const APP_VERSION = "1.0.0";
const RELEASES_API =
  "https://api.github.com/repos/Aiman03-del/wicketline-app/releases/latest";
export const APK_URL =
  "https://github.com/Aiman03-del/wicketline-app/releases/latest/download/wicketline.apk";

function newer(latest: string, current: string) {
  const a = latest.replace(/^v/, "").split(".").map(Number);
  const b = current.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if ((a[i] || 0) > (b[i] || 0)) return true;
    if ((a[i] || 0) < (b[i] || 0)) return false;
  }
  return false;
}

export function UpdateCheck() {
  const [latest, setLatest] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch(RELEASES_API)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d?.tag_name && newer(d.tag_name, APP_VERSION))
          setLatest(d.tag_name.replace(/^v/, ""));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  if (!latest || dismissed) return null;
  return (
    <div className="fixed inset-x-3 bottom-20 z-[70] mx-auto max-w-md rounded-2xl bg-[#5b1220] p-4 text-[#f3e9d7] shadow-xl">
      <p className="font-semibold">Update available — v{latest}</p>
      <p className="mt-1 text-sm opacity-80">
        A newer Wicketline app is ready. Download and install it over this
        version; your data stays.
      </p>
      <div className="mt-3 flex gap-2">
        <a
          href={APK_URL}
          className="rounded-xl bg-[#b08d3c] px-4 py-2 text-sm font-semibold text-[#2a0a10]"
        >
          Download update
        </a>
        <button
          onClick={() => setDismissed(true)}
          className="rounded-xl border border-[#f3e9d7]/40 px-4 py-2 text-sm"
        >
          Later
        </button>
      </div>
    </div>
  );
}
