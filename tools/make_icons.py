#!/usr/bin/env python3
"""Erzeugt die Icons (Labeldrucker-Symbol) für Add-on und PWA.

Aufruf aus dem Repository-Wurzelverzeichnis:
    python3 tools/make_icons.py
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ADDON = ROOT / "labeldruck"
STATIC = ADDON / "app" / "static"

S = 1024  # Arbeitsgröße, wird danach heruntergerechnet


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def draw_icon(rounded: bool) -> Image.Image:
    """Minimalistisches Symbol: Etikett mit Barcode kommt aus einem Druckerschlitz."""
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))

    # Hintergrund: weicher Verlauf (oben hell, unten kräftig)
    bg = Image.new("RGB", (S, S))
    top, bottom = (92, 156, 255), (40, 84, 232)
    bd = ImageDraw.Draw(bg)
    for y in range(S):
        bd.line([(0, y), (S, y)], fill=lerp(top, bottom, y / (S - 1)))
    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    if rounded:
        md.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.225), fill=255)
    else:
        md.rectangle([0, 0, S - 1, S - 1], fill=255)
    img.paste(bg, (0, 0), mask)

    # Glasartiger Druckerkörper
    layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    ld.rounded_rectangle([196, 566, 828, 812], radius=84, fill=(255, 255, 255, 70))
    ld.rounded_rectangle([196, 566, 828, 812], radius=84, outline=(255, 255, 255, 120), width=6)
    img = Image.alpha_composite(img, layer)
    d = ImageDraw.Draw(img)

    # Etikett
    lx0, lx1, ly0, ly1 = 352, 672, 196, 628
    shadow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([lx0, ly0 + 18, lx1, ly1 + 18], radius=40, fill=(10, 30, 120, 70))
    img = Image.alpha_composite(img, shadow)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([lx0, ly0, lx1, ly1], radius=40, fill=(255, 255, 255))
    ink = (40, 84, 232)
    d.rounded_rectangle([lx0 + 52, ly0 + 56, lx0 + 190, ly0 + 82], radius=13, fill=ink)
    d.rounded_rectangle([lx0 + 52, ly0 + 104, lx0 + 250, ly0 + 124], radius=10, fill=(170, 190, 245))
    # Barcode
    x = lx0 + 52
    for w in [16, 8, 8, 20, 8, 14, 8, 20, 8, 12, 16]:
        d.rounded_rectangle([x, ly0 + 168, x + w - 1, ly0 + 330], radius=3, fill=ink)
        x += w + 10
        if x > lx1 - 60:
            break

    # Schlitz, in dem das Etikett verschwindet
    d.rounded_rectangle([292, 612, 732, 646], radius=17, fill=(22, 48, 160))
    return img


def save(img: Image.Image, path: Path, size, bg=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    out = img.resize(size, Image.LANCZOS)
    if bg is not None:
        flat = Image.new("RGB", out.size, bg)
        flat.paste(out, (0, 0), out)
        out = flat
    out.save(path, optimize=True)


def main():
    rounded = draw_icon(rounded=True)
    square = draw_icon(rounded=False)

    # Home Assistant Add-on Store
    save(rounded, ADDON / "icon.png", (128, 128))

    # Logo 250x100: Symbol + Schriftzug
    logo = Image.new("RGBA", (1000, 400), (0, 0, 0, 0))
    logo.paste(rounded.resize((360, 360), Image.LANCZOS), (20, 20))
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 98)
    except OSError:
        font = ImageFont.load_default()
    ImageDraw.Draw(logo).text((400, 200), "Labeldruck", font=font, fill=(40, 84, 232), anchor="lm")
    logo.resize((250, 100), Image.LANCZOS).save(ADDON / "logo.png", optimize=True)

    # PWA / iOS (iOS rundet selbst ab -> volle Fläche, kein Alpha)
    save(square, STATIC / "apple-touch-icon.png", (180, 180), bg=(40, 84, 232))
    save(square, STATIC / "icon-192.png", (192, 192), bg=(40, 84, 232))
    save(square, STATIC / "icon-512.png", (512, 512), bg=(40, 84, 232))
    save(rounded, STATIC / "favicon.png", (64, 64))


if __name__ == "__main__":
    main()
