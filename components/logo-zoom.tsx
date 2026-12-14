"use client";
import { LOGO_A_SRC } from "@/lib/logo-image";

/** Logo A image with a simple smooth zoom in/out (CSS, ~1.2s) for the
 *  home hero. Reduced-motion: static image, no animation. */
export function LogoZoom({ size = 240 }: { size?: number }) {
  return (
    <div className="overflow-hidden shadow-[0_18px_40px_rgba(91,18,32,0.35)]"
      style={{ width: size, height: size, borderRadius: size * 0.14, background: "#5b1220" }}
      role="img" aria-label="Wicketline logo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={LOGO_A_SRC} alt="" width={size} height={size}
        className="wl-logo-zoom"
        style={{ width: size, height: size, objectFit: "cover", display: "block", transform: "scale(1.45)" }} />
    </div>
  );
}
