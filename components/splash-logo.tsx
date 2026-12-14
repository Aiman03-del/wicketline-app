"use client";
import { useEffect, useState } from "react";
import { LOGO_A_SRC } from "@/lib/logo-image";

/** App-style splash / loading screen: Logo A image zooming in/out
 *  smoothly (~1.2s) once per session, then fades out. Rendered in the
 *  root layout server-side so it is the very first thing painted (no
 *  homepage flash before it); inline critical CSS in layout + a head
 *  script hide it pre-paint on repeat views. Tap skips.
 *  Reduced-motion: static image, quick fade. */
export function SplashLogo() {
  const [show, setShow] = useState(true);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem("wicketline:splash")) { setShow(false); return; }
      sessionStorage.setItem("wicketline:splash", "1");
    } catch { /* private mode: still show once */ }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hold = reduced ? 500 : 1250;
    const t1 = setTimeout(() => setFading(true), hold);
    const t2 = setTimeout(() => setShow(false), hold + 350);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);

  if (!show) return null;
  return (
    <div role="presentation" aria-hidden
      onClick={() => { setFading(true); setTimeout(() => setShow(false), 200); }}
      className="wl-splash fixed inset-0 z-[60] flex items-center justify-center bg-[#5b1220] transition-opacity duration-300"
      style={{ opacity: fading ? 0 : 1 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={LOGO_A_SRC} alt="" width={220} height={220}
        className="wl-logo-zoom rounded-[32px] shadow-[0_24px_60px_rgba(0,0,0,0.45)]"
        style={{ width: 220, height: 220, objectFit: "cover" }} />
    </div>
  );
}
