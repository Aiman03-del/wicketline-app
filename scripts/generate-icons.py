#!/usr/bin/env python3
"""Generate Android launcher icons + splash PNGs from the embedded Logo A
data URI in lib/logo-image.ts, so the repo stays text-only."""
import base64, io, os, re
from PIL import Image

src = open("lib/logo-image.ts").read()
b64 = "".join(re.findall(r'"([A-Za-z0-9+/=]{40,})"', src))
logo = Image.open(io.BytesIO(base64.b64decode(b64))).convert("RGB")
MAROON = (0x5B, 0x12, 0x20)
RES = "android/app/src/main/res"

def save(img, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, "PNG")

# Launcher icons (legacy + round + adaptive foreground)
for density, size in [("mdpi",48),("hdpi",72),("xhdpi",96),("xxhdpi",144),("xxxhdpi",192)]:
    icon = logo.resize((size,size), Image.LANCZOS)
    save(icon, f"{RES}/mipmap-{density}/ic_launcher.png")
    save(icon, f"{RES}/mipmap-{density}/ic_launcher_round.png")
    fg_size = int(size*108/48)
    fg = Image.new("RGB",(fg_size,fg_size),MAROON)
    inner = logo.resize((int(fg_size*0.72),)*2, Image.LANCZOS)
    fg.paste(inner, ((fg_size-inner.width)//2,)*2)
    save(fg, f"{RES}/mipmap-{density}/ic_launcher_foreground.png")

# Splash screens: maroon canvas, logo centered (zoom handled in-app)
for name,w,h in [("drawable",480,800),
                 ("drawable-port-mdpi",320,480),("drawable-port-hdpi",480,800),
                 ("drawable-port-xhdpi",720,1280),("drawable-port-xxhdpi",960,1600),
                 ("drawable-port-xxxhdpi",1280,1920),
                 ("drawable-land-mdpi",480,320),("drawable-land-hdpi",800,480),
                 ("drawable-land-xhdpi",1280,720),("drawable-land-xxhdpi",1600,960),
                 ("drawable-land-xxxhdpi",1920,1280)]:
    canvas = Image.new("RGB",(w,h),MAROON)
    side = int(min(w,h)*0.55)
    img = logo.resize((side,side), Image.LANCZOS)
    canvas.paste(img, ((w-side)//2,(h-side)//2))
    save(canvas, f"{RES}/{name}/splash.png")
print("icons + splash generated")
