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
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))

    # Hintergrund: Verlauf Blau -> Dunkelblau
    bg = Image.new("RGB", (S, S))
    top, bottom = (33, 150, 243), (13, 71, 161)
    bd = ImageDraw.Draw(bg)
    for y in range(S):
        bd.line([(0, y), (S, y)], fill=lerp(top, bottom, y / (S - 1)))
    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    if rounded:
        md.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=255)
    else:
        md.rectangle([0, 0, S - 1, S - 1], fill=255)
    img.paste(bg, (0, 0), mask)

    d = ImageDraw.Draw(img)

    # Schatten unter dem Drucker
    d.rounded_rectangle([190, 800, 834, 860], radius=30, fill=(8, 40, 100, 120))

    # Druckerkörper (Desktop-Thermodrucker mit gewölbter Klappe)
    body = (38, 50, 56)
    cover = (55, 71, 79)
    d.rounded_rectangle([170, 520, 854, 830], radius=70, fill=body)
    d.rounded_rectangle([200, 430, 824, 600], radius=90, fill=cover)
    # Kante zwischen Klappe und Körper
    d.line([(210, 600), (814, 600)], fill=(30, 40, 45), width=10)

    # Etikett, das oben aus dem Schlitz kommt
    lx0, lx1, ly0, ly1 = 322, 702, 120, 470
    d.rounded_rectangle([lx0 + 10, ly0 + 14, lx1 + 10, ly1 + 14], radius=22, fill=(0, 0, 0, 70))
    d.rounded_rectangle([lx0, ly0, lx1, ly1], radius=22, fill=(255, 255, 255))
    ink = (33, 33, 33)
    # Adresszeilen
    d.rounded_rectangle([lx0 + 40, ly0 + 40, lx0 + 230, ly0 + 64], radius=10, fill=ink)
    d.rounded_rectangle([lx0 + 40, ly0 + 84, lx0 + 300, ly0 + 104], radius=9, fill=(120, 120, 120))
    d.rounded_rectangle([lx0 + 40, ly0 + 120, lx0 + 260, ly0 + 140], radius=9, fill=(120, 120, 120))
    # Barcode
    bx, by0, by1 = lx0 + 40, ly0 + 170, ly0 + 300
    widths = [8, 4, 4, 12, 4, 8, 4, 4, 12, 8, 4, 4, 8, 12, 4, 8, 4, 4, 8, 4, 12, 4, 8]
    x = bx
    for i, w in enumerate(widths):
        if i % 2 == 0:
            d.rectangle([x, by0, x + w - 1, by1], fill=ink)
        x += w + 4
        if x > lx1 - 40:
            break

    # Ausgabeschlitz über dem Etikett-Ende
    d.rounded_rectangle([270, 456, 754, 484], radius=14, fill=(18, 24, 28))
    # Etikett verschwindet im Schlitz
    d.rectangle([lx0, 456, lx1, 470], fill=(230, 230, 230))

    # Bedienelemente vorne
    d.ellipse([700, 680, 760, 740], fill=(76, 175, 80))
    d.rounded_rectangle([250, 690, 520, 730], radius=20, fill=(69, 90, 100))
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
    ImageDraw.Draw(logo).text((400, 200), "Labeldruck", font=font, fill=(13, 71, 161), anchor="lm")
    logo.resize((250, 100), Image.LANCZOS).save(ADDON / "logo.png", optimize=True)

    # PWA / iOS (iOS rundet selbst ab -> volle Fläche, kein Alpha)
    save(square, STATIC / "apple-touch-icon.png", (180, 180), bg=(13, 71, 161))
    save(square, STATIC / "icon-192.png", (192, 192), bg=(13, 71, 161))
    save(square, STATIC / "icon-512.png", (512, 512), bg=(13, 71, 161))
    save(rounded, STATIC / "favicon.png", (64, 64))


if __name__ == "__main__":
    main()
