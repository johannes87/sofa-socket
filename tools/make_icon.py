#!/usr/bin/env python3
"""Draws the app icon and writes macos/AppIcon.icns (needs Pillow: pip install pillow)."""
from pathlib import Path
from PIL import Image, ImageDraw

S = 1024
OUT = Path(__file__).resolve().parent.parent / "macos" / "AppIcon.icns"


def draw() -> Image.Image:
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    # background tile with a vertical gradient (macOS grid: 824 px tile, 100 px margin)
    pad, radius = 100, 185
    grad = Image.new("RGBA", (S, S))
    gd = ImageDraw.Draw(grad)
    for y in range(S):
        t = y / S
        gd.line([(0, y), (S, y)], fill=(int(30 - 12 * t), int(36 - 16 * t), int(46 - 20 * t), 255))
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([pad, pad, S - pad, S - pad], radius, fill=255)
    img.paste(grad, (0, 0), mask)

    d = ImageDraw.Draw(img)
    cx, cy, r = S // 2, S // 2 + 10, 255
    # d-pad ring
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(38, 44, 54, 255), outline=(61, 155, 233, 255), width=26)
    # play triangle
    d.polygon([(cx - 70, cy - 105), (cx - 70, cy + 105), (cx + 110, cy)], fill=(61, 155, 233, 255))
    # small arrows on the ring
    a = 34
    arrows = [
        (cx, cy - r + 70, [(0, -a), (-a, a / 1.2), (a, a / 1.2)]),
        (cx, cy + r - 70, [(0, a), (-a, -a / 1.2), (a, -a / 1.2)]),
        (cx - r + 70, cy, [(-a, 0), (a / 1.2, -a), (a / 1.2, a)]),
        (cx + r - 70, cy, [(a, 0), (-a / 1.2, -a), (-a / 1.2, a)]),
    ]
    for x, y, pts in arrows:
        d.polygon([(x + px, y + py) for px, py in pts], fill=(150, 158, 170, 255))
    return img


if __name__ == "__main__":
    draw().save(OUT, sizes=[(n, n) for n in (16, 32, 64, 128, 256, 512, 1024)])
    print(f"wrote {OUT}")
