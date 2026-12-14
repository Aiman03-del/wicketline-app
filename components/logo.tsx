import { LOGO_A_SRC } from "@/lib/logo-image";

/** Wicketline Logo A — the actual ChatGPT image Siam chose (cream stumps
 *  + bails, brass ball, maroon ground). Same image on website header,
 *  splash/loading, hero, favicon/PWA icons and the Android app. */
export function LogoMark({ size = 36, rounded = true }: { size?: number; rounded?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={LOGO_A_SRC} alt="Wicketline logo" width={size} height={size}
      style={{ width: size, height: size, objectFit: "cover", display: "block",
        borderRadius: rounded ? size * 0.22 : 0 }} />
  );
}
