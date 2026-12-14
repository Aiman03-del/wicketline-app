import { ImageResponse } from "next/og";
import { LOGO_A_SRC } from "@/lib/logo-image";

/** PWA / apple-touch / favicon icons: the actual Logo A image Siam
 *  chose, served text-route (embedded data URI) so the repo stays
 *  text-only. Maskable gets maroon padding for the safe zone. */
export const dynamic = "force-static";

export function generateStaticParams() {
  return [{ size: "180" }, { size: "192" }, { size: "512" }, { size: "maskable-512" }];
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ size: string }> }
) {
  const { size: raw } = await params;
  const maskable = raw.startsWith("maskable");
  const size = maskable ? 512 : Math.min(512, Math.max(48, Number(raw) || 192));
  const img = maskable ? Math.round(size * 0.78) : size;
  const off = Math.round((size - img) / 2);
  return new ImageResponse(
    (
      <div style={{ width: size, height: size, display: "flex", background: "#5b1220", position: "relative" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO_A_SRC} alt="" width={img} height={img}
          style={{ position: "absolute", left: off, top: off, width: img, height: img }} />
      </div>
    ),
    { width: size, height: size }
  );
}
