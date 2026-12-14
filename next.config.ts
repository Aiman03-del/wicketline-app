import type { NextConfig } from "next";
// Web (Vercel) build is unchanged. CAPACITOR=1 produces a static export
// in out/ for the Android app wrap — same codebase, no fork.
const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(process.env.CAPACITOR === "1"
    ? { output: "export" as const, images: { unoptimized: true } }
    : {}),
};
export default nextConfig;
